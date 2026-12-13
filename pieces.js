/* Local photo geometry and sequential sending. No storage or network API. */
(function(root){
'use strict';
function segments(w,h,mode,position=50,which='both'){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0)throw Error('사진 크기를 확인해 주세요.');
 if(mode==='whole')return [{key:'whole',name:'원본',box:[0,0,w,h]}];
 if(!['lr','tb'].includes(mode)||!Number.isFinite(position)||position<10||position>90||!['both','first','last'].includes(which))throw Error('구분선 위치를 확인하세요.');
 const lr=mode==='lr',n=lr?w:h;
 if(n<2)throw Error('사진이 너무 작아요.');
 const cut=Math.max(1,Math.min(n-1,Math.round(n*position/100)));
 const areas=[
  {key:'first',name:lr?'왼쪽':'위쪽',box:lr?[0,0,cut,h]:[0,0,w,cut]},
  {key:'last',name:lr?'오른쪽':'아래쪽',box:lr?[cut,0,w-cut,h]:[0,cut,w,h-cut]}
 ];
 return areas.filter(a=>which==='both'||a.key===which);
}
// A dark strip between two light sheets is a starting point, never a receipt count.
function gap(profile){
 const n=profile.length;
 let best=0,split=50;
 const mean=(a,b)=>profile.slice(a,b).reduce((s,x)=>s+x,0)/(b-a);
 const unit=Math.round(n*.08);
 for(let i=Math.ceil(n*.28);i<n*.72;i++){
  const left=mean(i-2*unit,i-unit),right=mean(i+unit,i+2*unit);
  const mid=mean(i-1,i+2),contrast=Math.min(left,right)-mid;
  const score=contrast-60*Math.abs(i/n-.5);
  if(Math.min(left,right)>134&&contrast>=42&&score>best){best=score;split=Math.round(i/n*100)}
 }
 return split;
}
function initial(img,lr){
 try{
  const c=document.createElement('canvas');c.width=200;c.height=120;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  if(!lr){ctx.translate(200,0);ctx.rotate(Math.PI/2)}
  ctx.drawImage(img,0,0,lr?200:120,lr?120:200);
  const a=ctx.getImageData(0,0,200,120).data,profile=[];
  for(let i=0;i<200;i++){
   let v=0;for(let j=16;j<104;j++)v+=a[4*(j*200+i)+1];
   profile.push(v/88);
  }
  return lr?gap(profile):100-gap(profile);
 }catch{return 50}
}
// Propose light sheets on a darker surface. These boxes are editable hints only.
// Work on a thumbnail so the full-resolution JPEG is decoded for cropping just once.
function paperBoxes(gray,w,h){
 const size=w*h;
 if(w<12||h<12||gray.length!==size)return [];
 const border=[],hist=new Uint32Array(256);
 for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
  hist[gray[i]]++;
  if(x<2||x>=w-2||y<2||y>=h-2)border.push(gray[i]);
 }
 border.sort((a,b)=>a-b);
 const floor=border[Math.floor(border.length*.35)];
 let high=255,count=hist[255];
 while(high>0&&count<size*.04)count+=hist[--high];
 if(high-floor<36||high<128)return [];
 const threshold=Math.max(115,floor+.48*(high-floor));
 const mask=new Uint8Array(size),queue=new Int32Array(size),found=[];
 // Suppress print and speckle without connecting across narrow dark gaps.
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=y*w+x;
  const v=(gray[i]*4+gray[i-1]+gray[i+1]+gray[i-w]+gray[i+w])/8;
  if(v>=threshold)mask[i]=1;
 }
 function add(i){if(mask[i]){mask[i]=0;queue[tail++]=i}}
 let tail;
 for(let i=0;i<size;i++){
  if(!mask[i])continue;
  let l=w,r=0,t=h,d=0;
  tail=0;add(i);
  for(let k=0;k<tail;k++){
   const p=queue[k],x=p%w,y=Math.floor(p/w);
   l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);d=Math.max(d,y+1);
   add(p-1);add(p+1);add(p-w);add(p+w);
  }
  const bw=r-l,bh=d-t,area=bw*bh;
  if(bw<w*.058||bh<h*.065||area<size*.018||tail<area*.46||area>size*.95)continue;
  found.push([l,t,bw,bh]);
 }
 // Group the centres into rows for a stable left-to-right reading order.
 const result=[];
 found.sort((a,b)=>a[1]+a[3]/2-b[1]-b[3]/2);
 while(found.length){
  const base=found.shift(),row=[base];
  for(let i=found.length-1;i>=0;i--){
   const b=found[i];
   if(Math.abs(b[1]+b[3]/2-base[1]-base[3]/2)<.42*Math.max(b[3],base[3]))row.push(...found.splice(i,1));
  }
  result.push(...row.sort((a,b)=>a[0]-b[0]));
 }
 return margins(result,w,h);
}
function margins(result,w,h){
 return result.map(([x,y,bw,bh])=>{
  // Shadows can hide a corner. Keep a margin up to the midpoint of the next sheet.
  const px=Math.max(2,Math.round(.13*bw)),py=Math.max(2,Math.round(.12*bh));
  let l=Math.max(0,x-px),t=Math.max(0,y-py),r=Math.min(w,x+bw+px),d=Math.min(h,y+bh+py);
  for(const [a,b,c,e] of result){
   if(b<y+bh&&b+e>y){
    if(a+c<=x)l=Math.max(l,Math.round((x+a+c)/2));
    if(a>=x+bw)r=Math.min(r,Math.round((x+bw+a)/2));
   }
   if(a<x+bw&&a+c>x){
    if(b+e<=y)t=Math.max(t,Math.round((y+b+e)/2));
    if(b>=y+bh)d=Math.min(d,Math.round((y+bh+b)/2));
   }
  }
  return [l,t,r-l,d-t];
 });
}
function proposals(img){
 try{
  const W=img.naturalWidth,H=img.naturalHeight,s=Math.min(1,512/Math.max(W,H));
  const c=document.createElement('canvas'),w=c.width=Math.round(W*s),h=c.height=Math.round(H*s);
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(img,0,0,w,h);
  const rgba=ctx.getImageData(0,0,w,h).data,g=new Uint8Array(w*h);
  for(let i=0;i<g.length;i++)g[i]=(77*rgba[4*i]+150*rgba[4*i+1]+29*rgba[4*i+2])>>8;
  return paperBoxes(g,w,h).map(([x,y,bw,bh])=>rectangle(W,H,[x/w,y/h],[(x+bw)/w,(y+bh)/h]));
 }catch{return []}
}
function rectangle(w,h,a,b){
 const clamp=n=>Math.min(1,Math.max(0,n));
 const l=Math.round(clamp(Math.min(a[0],b[0]))*w),t=Math.round(clamp(Math.min(a[1],b[1]))*h);
 const r=Math.round(clamp(Math.max(a[0],b[0]))*w),d=Math.round(clamp(Math.max(a[1],b[1]))*h);
 return [l,t,r-l,d-t];
}
function sameArea([x,y,w,h],[a,b,c,d]){
 const overlap=Math.max(0,Math.min(x+w,a+c)-Math.max(x,a))*Math.max(0,Math.min(y+h,b+d)-Math.max(y,b));
 return overlap>.72*Math.min(w*h,c*d);
}
function autoSelect(boxes,w,h){
 // Avoid splitting a single receipt because a small patch of background is bright.
 // With very different sheet sizes the user can still open the suggestions manually.
 const sizes=boxes.map(b=>b[2]*b[3]);
 return sizes.length>=2&&Math.min(...sizes)>=.25*Math.max(...sizes)&&sizes.reduce((s,n)=>s+n,0)>=.3*w*h;
}

// Use the centres marked on this photograph. Partition at the widest gap within each
// row or column and retain the original tap order. No region is sent during editing.
function centreBoxes(w,h,points){
 if(!points.length)return [];
 const result=[];
 function divide(items,l,t,r,b){
  if(items.length===1){
   result[items[0].index]=[l,t,r-l,b-t];return;
  }
  let best=null;
  for(const axis of ['y','x']){
   const sorted=items.slice().sort((a,b)=>a[axis]-b[axis]);
   const span=axis==='x'?r-l:b-t;
   for(let i=1;i<sorted.length;i++){
    const a=sorted[i-1][axis],z=sorted[i][axis],gap=(z-a)/span;
    if(a===z||best&&gap<=best.gap)continue;
    best={gap,axis,cut:Math.ceil((a+z)/2),first:sorted.slice(0,i),last:sorted.slice(i)};
   }
  }
  if(!best)throw Error('위치가 너무 가까워요.');
  const {cut,axis,first,last}=best;
  if(axis==='x'){divide(first,l,t,cut,b);divide(last,cut,t,r,b)}
  else{divide(first,l,t,r,cut);divide(last,l,cut,r,b)}
 }
 divide(points.map(([x,y],index)=>({index,x:Math.min(w-1,Math.max(0,Math.floor(x*w))),
   y:Math.min(h-1,Math.max(0,Math.floor(y*h)))})),0,0,w,h);
 return result;
}

function locatedBoxes(rows,w,h){
 if(!Array.isArray(rows)||rows.length>40)throw Error('locations');
 const boxes=rows.map(row=>{
  if(!Array.isArray(row)||row.length!==4||row.some(n=>!Number.isInteger(n)||n<0||n>10000))throw Error('location');
  const [l,t,r,b]=row;
  if(l>=r||t>=b)throw Error('order');
  const box=rectangle(w,h,[l/10000,t/10000],[r/10000,b/10000]);
  if(!box[2]||!box[3])throw Error('empty');
  return box;
 });
 return margins(boxes,w,h);
}
async function crop(img,box,limit,maxSide=4096,quality=.96){
 const [x,y,w,h]=box,scale=Math.min(1,maxSide/Math.max(w,h)),c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
 const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
 ctx.drawImage(img,x,y,w,h,0,0,c.width,c.height);
 const blob=await new Promise(ok=>c.toBlob(ok,'image/jpeg',quality));
 c.width=c.height=1;
 if(!blob||blob.size>limit)throw Error('사진 크기를 줄여 주세요.');
 return new Uint8Array(await blob.arrayBuffer());
}
function create(scope,sendId){
 const $=id=>scope.querySelector('#'+id);
 const guide=$('guide'),img=$('preview'),stage=$('guideMedia'),button=$(sendId);
 const panel=document.createElement('div');panel.id='cuts';panel.hidden=true;
 panel.innerHTML='<div class="cutTop"><b id="cutTitle">한 사진에 몇 장이 있나요?</b><button type="button" id="clearCut">사진 지우기</button></div>'+
 '<div id="cutAlbum" hidden></div><div id="cutSingle">'+
 '<div id="locatePanel" hidden><button type="button" id="findPapers">영수증 찾기</button>'+
 '<div id="locateHint">사진 전체의 축소본을 연결된 PC로 보내 YOLO로 위치만 찾아요. 이 단계에서는 저장하지 않아요.</div></div>'+
 '<div id="cutModes" role="group" aria-label="영수증 배치">'+
 '<button type="button" data-cut="whole">원본</button><button type="button" data-cut="lr">좌우 2장</button><button type="button" data-cut="tb">위아래 2장</button><button type="button" data-cut="areas">여러 장</button></div>'+
 '<div id="centreTools" hidden><b id="centreCount" role="status"></b><div>사진에서 영수증 가운데를 한 장에 한 번씩 눌러 주세요. 점을 다시 누르면 지워져요.</div>'+
 '<div class="areaActions"><button type="button" id="cancelCentres">취소</button><button type="button" id="applyCentres">나누기 적용</button></div></div>'+
 '<div id="areaTools" hidden><button type="button" id="startCentres">한 칸에 여러 장? 눌러서 나누기</button>'+
 '<div class="cutTop"><b id="areaCount"></b><button type="button" id="toggleAreas">모두 선택</button></div>'+
 '<div id="areaHelp">번호를 누르면 선택하거나 뺄 수 있어요. 빠진 영수증은 사진 위에서 대각선으로 그려 추가하세요.</div>'+
 '<div class="areaActions"><button type="button" id="resetAreas">처음 위치로</button><button type="button" id="drawAreas">처음부터 그리기</button></div></div>'+
 '<div id="cutAdjust" hidden><label for="cutPoint" id="cutLabel"></label><input type="range" min="10" max="90" value="50" step="1" id="cutPoint">'+
 '<label for="cutSide">보낼 범위</label><select id="cutSide"><option value="both">두 장 모두</option><option value="first">왼쪽만</option><option value="last">오른쪽만</option></select></div></div>'+
 '<div id="cutInfo" role="status"></div>';
 guide.insertBefore(panel,$('guideReport'));
 const line=document.createElement('div');line.id='cutLine';line.hidden=true;
 line.innerHTML='<b id="cutA"></b><b id="cutB"></b>';stage.append(line);
 const layer=document.createElement('div');layer.id='areaLayer';layer.hidden=true;stage.append(layer);
 const draft=document.createElement('div');draft.id='areaDraft';draft.hidden=true;stage.append(draft);
 $('album').multiple=true;
 const modes=Array.from(panel.querySelectorAll('[data-cut]'));
 let mode='whole',files=[],locked=false,active=false,urls=[],completed=new Set(),onClear;
 let suggestions=[],areas=[],serial=0,drag=null,warning='',onLocate=null,found=null;
 let centres=null,manual=false;
 const done=()=>completed.size>0;
 const which=()=>$('cutSide').value;
 const processed=a=>completed.has(a.key);
 const sentArea=()=>areas.some(processed);
 function appendArea(box,selected=true){
  const id=++serial;
  areas.push({box,key:'area'+id,name:'영역 '+id,id,selected,region:!!onLocate});
 }
 function startAreas(boxes){
  areas=areas.filter(processed);
  if(!areas.length)serial=0;
  for(const box of boxes){
   if(!areas.some(a=>sameArea(a.box,box)))appendArea(box,!completed.has('whole'));
  }
 }
 function plans(){
  if(!files.length||!img.naturalWidth||mode==='find'||centres)return [];
  if(files.length>1)return files.map((f,i)=>({key:'photo'+i,name:'사진 '+(i+1),file:f})).filter(a=>!completed.has(a.key));
  if(mode==='areas')return areas.filter(a=>a.selected&&!processed(a));
  if(mode!=='whole'&&completed.has('whole')&&which()==='both')return [];
  return segments(img.naturalWidth,img.naturalHeight,mode,Number($('cutPoint').value),which()).filter(a=>!completed.has(a.key));
 }
 function place(node,[x,y,w,h]){
  const px=v=>100*v/img.naturalWidth+'%',py=v=>100*v/img.naturalHeight+'%';
  Object.assign(node.style,{left:px(x),top:py(y),width:px(w),height:py(h)});
 }
 function showAreas(n){
  const pending=areas.filter(a=>!processed(a));
  $('startCentres').hidden=sentArea();
  $('startCentres').disabled=locked;
  $('startCentres').textContent=areas.length===1?'한 칸에 여러 장? 눌러서 나누기':'한 장씩 눌러서 나누기';
  $('areaCount').textContent='보낼 영역 '+n+'개'+(sentArea()?' · 처리 '+(areas.length-pending.length)+'개':'');
  $('toggleAreas').textContent=n?'선택 해제':'모두 선택';
  $('toggleAreas').disabled=locked||!pending.length;
  $('drawAreas').disabled=locked||!pending.length;
  $('resetAreas').disabled=locked||!suggestions.length;
  layer.replaceChildren();
  for(const area of areas){
   const marker=document.createElement('button'),label=document.createElement('span');
   marker.type='button';marker.dataset.key=area.key;
   marker.setAttribute('aria-pressed',String(!processed(area)&&area.selected));
   marker.setAttribute('aria-label',area.name+(processed(area)?' 처리 완료':area.selected?' 선택됨':' 제외됨'));
   marker.disabled=locked||processed(area);marker.dataset.done=String(processed(area));
   label.textContent=area.id+(processed(area)?' ✓':'');
   marker.append(label);place(marker,area.box);layer.append(marker);
   marker.onclick=e=>{if(e.detail===0&&!marker.disabled){area.selected=!area.selected;changed()}};
  }
 }
 function showCentres(){
  const boxes=centreBoxes(img.naturalWidth,img.naturalHeight,centres);
  layer.replaceChildren();
  for(const [i,box] of boxes.entries()){
   const tile=document.createElement('div'),dot=document.createElement('b');
   tile.className='centreTile';place(tile,box);
   dot.className='centreDot';dot.textContent=i+1;
   dot.style.left=100*centres[i][0]+'%';dot.style.top=100*centres[i][1]+'%';
   layer.append(tile);layer.append(dot);
  }
  $('centreCount').textContent=centres.length?'표시한 영수증 '+centres.length+'장':'영수증마다 가운데를 눌러 주세요';
  $('applyCentres').textContent=centres.length>1?centres.length+'장으로 나누기':'두 장 이상 표시하세요';
  $('applyCentres').disabled=locked||centres.length<2;
  $('cancelCentres').disabled=locked;
 }
 function markCentre(p){
  const rect=layer.getBoundingClientRect();
  const near=centres.findIndex(c=>Math.hypot((c[0]-p[0])*rect.width,(c[1]-p[1])*rect.height)<14||
   (Math.floor(c[0]*img.naturalWidth)===Math.floor(p[0]*img.naturalWidth)&&Math.floor(c[1]*img.naturalHeight)===Math.floor(p[1]*img.naturalHeight)));
  if(near!==-1)centres.splice(near,1);
  else if(centres.length>=40){changed('한 번에 40장까지 표시할 수 있어요.');return}
  else centres.push(p);
  changed();
 }
 $('startCentres').onclick=()=>{
  if(locked||sentArea())return;
  centres=[];changed();
  stage.scrollIntoView?.({block:'center',behavior:'smooth'});
 };
 $('cancelCentres').onclick=()=>{if(!locked){centres=null;changed()}};
 $('applyCentres').onclick=()=>{
  if(locked||!centres||centres.length<2||sentArea())return;
  const boxes=centreBoxes(img.naturalWidth,img.naturalHeight,centres);
  startAreas(boxes);centres=null;manual=true;
  changed(completed.has('whole')?'빠진 영수증 번호만 선택하세요.':'초록색 칸마다 영수증이 한 장씩 들어갔는지 확인하세요.');
 };
 function paint(){
  const album=files.length>1,waiting=mode==='find',divided=mode!=='whole'&&!album,lr=mode==='lr',multi=mode==='areas';
  panel.hidden=!files.length||active;
  guide.dataset.divided=String(divided&&!active);
  guide.dataset.many=String(album&&!active);
  line.hidden=!divided||multi||waiting||active;
  layer.hidden=!multi||active;
  $('areaTools').hidden=!multi||!!centres;
  $('centreTools').hidden=!centres;
  $('cutModes').hidden=!!centres;
  if(active||locked||!multi){drag=null;draft.hidden=true}
  $('cutSingle').hidden=album;$('cutAlbum').hidden=!album;
  $('cutTitle').textContent=album?'사진 '+files.length+'개 선택':waiting?'1단계 · 영수증 위치 찾기':
   centres?'터치로 나누기':manual&&multi?'직접 지정한 영역':found!==null&&multi?'YOLO · 후보 '+found+'개':'사진 속 영수증 배치';
  $('locatePanel').hidden=!onLocate||album||!!centres||found!==null||sentArea()||completed.has('first')||completed.has('last');
  $('findPapers').disabled=locked||active||!files.length;
  $('cutAdjust').hidden=!divided||multi||waiting;
  button.hidden=waiting||!!centres;
  const n=plans().length;
  for(const b of modes){
   b.disabled=locked||((completed.has('first')||completed.has('last')||sentArea())&&mode!==b.dataset.cut);
   b.setAttribute('aria-pressed',String(mode===b.dataset.cut));
  }
  $('cutPoint').disabled=locked;
  $('cutSide').disabled=locked;$('clearCut').disabled=locked;
  if(centres)showCentres();
  else if(multi)showAreas(n);
  else if(divided&&!waiting){
   const p=$('cutPoint').value;
   line.dataset.direction=mode;line.style.setProperty('--pos',p+'%');
   $('cutA').textContent=lr?'왼쪽':'위쪽';$('cutB').textContent=lr?'오른쪽':'아래쪽';
   $('cutSide').options[1].textContent=$('cutA').textContent+'만';
   $('cutSide').options[2].textContent=$('cutB').textContent+'만';
   $('cutLabel').textContent='경계선 위치 '+p+'% · 숫자가 잘리지 않게 맞춰 주세요.';
  }
  button.textContent=album?'사진 '+n+'개 순서대로 보내기':multi?(n?'선택한 '+n+'장 보내기':'보낼 영수증을 선택하세요'):divided?(n===2?'두 장 나눠 보내기':n===1?plans()[0].name+'만 보내기':'보낼 쪽을 선택하세요'):'PC로 보내고 분류하기';
  $('cutInfo').textContent=album?'사진마다 한 장씩 담았을 때 사용하세요. 한 사진을 나누려면 그 사진만 선택하세요.':
   done()?(completed.has('whole')?'원본을 이미 보냈어요. 빠진 영수증이 있으면 배치를 고르고 그쪽만 보내세요.':'처리된 쪽은 다시 보내지 않아요.'):
   divided?'구분선 양쪽에 영수증을 한 장씩 맞추세요. 겹친 부분은 따로 촬영해 주세요.':'한 사진에 여러 장이면 ‘여러 장’에서 영역을 확인하세요.';
  if(multi&&areas.length&&areas.every(processed))button.textContent='선택한 영역 처리 완료';
  if(multi)$('cutInfo').textContent=warning||(completed.has('whole')?'원본을 이미 보냈어요. 빠진 영수증만 선택하세요.':
   found===0&&!areas.length?'영수증을 못 찾았어요. 사진 위에 영역을 직접 그리거나 다시 찍어 주세요.':
   !areas.length?'네 모서리와 금액이 모두 들어가도록 한 장씩 그려 주세요.':
   sentArea()?'체크된 영역은 처리됐어요. 누락된 장이 있으면 영역을 그려 추가하세요.':
   '초록색 테두리 한 칸에 영수증 한 장씩 담겼는지 확인하세요.');
  if(waiting)$('cutInfo').textContent='세금계산서는 ‘원본’을 선택하세요. 직접 나누려면 배치를 고르세요.';
  if(centres)$('cutInfo').textContent=warning||'나누기 전에 경계가 영수증 사이에 있는지 확인하세요.';
  if(!n)button.disabled=true;
 }
 function changed(note){
  warning=typeof note==='string'?note:'';
  $('attest').checked=false;paint();
  button.disabled=locked||active||!plans().length;
 }
 const point=e=>{
  const r=layer.getBoundingClientRect();
  return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];
 };
 const asBox=e=>rectangle(img.naturalWidth,img.naturalHeight,drag.start,point(e));
 layer.onpointerdown=e=>{
  if(locked||active||drag||e.button!==0||!e.isPrimary)return;
  const key=e.target.closest('button')?.dataset.key;
  drag={start:point(e),id:e.pointerId,key,x:e.clientX,y:e.clientY};
  try{layer.setPointerCapture(e.pointerId)}catch{}
 };
 layer.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId||centres)return;
  if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>7){
   draft.hidden=false;place(draft,asBox(e));
  }
 };
 layer.onlostpointercapture=layer.onpointercancel=e=>{
  if(drag?.id===e.pointerId){drag=null;draft.hidden=true}
 };
 layer.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const box=asBox(e),start=drag;
  drag=null;draft.hidden=true;
  if(centres){markCentre(start.start);return}
  if(Math.hypot(e.clientX-start.x,e.clientY-start.y)<=7){
   const a=areas.find(v=>v.key===start.key);
   if(a&&!processed(a)){a.selected=!a.selected;changed()}
   return;
  }
  if(box[2]<.045*img.naturalWidth||box[3]<.045*img.naturalHeight){
   changed('너무 작은 영역이에요. 종이 전체를 감싸도록 그려 주세요.');return;
  }
  const overlap=areas.filter(a=>sameArea(a.box,box));
  if(overlap.some(processed)){changed('이미 처리한 영역과 겹쳐요. 빠진 부분만 그려 주세요.');return}
  const replacing=overlap.length===1&&box[2]*box[3]<.72*overlap[0].box[2]*overlap[0].box[3];
  if(!replacing&&overlap.some(a=>a.selected)){changed('선택한 영역과 겹쳐요. 기존 번호를 눌러 뺀 뒤 다시 그려 주세요.');return}
  areas=areas.filter(a=>!overlap.includes(a));
  if(!areas.length)serial=0;
  manual=true;appendArea(box);changed(replacing?'큰 영역을 방금 그린 한 장으로 바꿨어요. 나머지도 그려 주세요.':'');
 };
 $('toggleAreas').onclick=()=>{
  if(locked)return;
  const select=!plans().length;
  for(const a of areas)if(!processed(a))a.selected=select;
  changed();
 };
 $('drawAreas').onclick=()=>{if(!locked){startAreas([]);manual=true;changed()}};
 $('resetAreas').onclick=()=>{if(!locked){startAreas(suggestions);manual=false;changed()}};
 for(const b of modes)b.onclick=()=>{
  if(locked||b.disabled||b.dataset.cut===mode)return;
  mode=b.dataset.cut;$('cutSide').value='both';
  if(mode==='lr'||mode==='tb')$('cutPoint').value=initial(img,mode==='lr');
  changed();
 };
 $('cutSide').onchange=changed;$('cutPoint').oninput=changed;
 $('clearCut').onclick=()=>{if(!locked)onClear?.()};
 $('findPapers').onclick=()=>{if(!locked&&!active&&files.length===1&&!$('locatePanel').hidden)onLocate?.()};
 function detected(rows){
  if(!onLocate||files.length!==1||sentArea()||completed.has('first')||completed.has('last'))throw Error('photo');
  suggestions=locatedBoxes(rows,img.naturalWidth,img.naturalHeight);
  startAreas(suggestions);
  found=areas.length;mode='areas';centres=null;manual=false;
  changed();
  return found;
 }
 function reset(){
  for(const u of urls)URL.revokeObjectURL(u);
  urls=[];$('cutAlbum').replaceChildren();layer.replaceChildren();
  suggestions=[];areas=[];serial=0;warning='';drag=null;draft.hidden=true;found=null;centres=null;manual=false;
  completed.clear();mode='whole';files=[];$('cutSide').value='both';paint();
 }
 function load(items){
  reset();files=Array.from(items);
  if(files.length>1){
   for(const [i,f] of files.entries()){
    const u=URL.createObjectURL(f),pic=document.createElement('img');
    urls.push(u);pic.alt='선택한 사진 '+(i+1);pic.loading='lazy';pic.src=u;$('cutAlbum').append(pic);
   }
  }else if(files.length===1&&onLocate){
   mode='find';
  }else if(files.length===1){
   const candidate=proposals(img);
   suggestions=candidate.filter((box,i)=>!candidate.some((b,j)=>j!==i&&sameArea(b,box)&&
    (b[2]*b[3]>box[2]*box[3]||b[2]*b[3]===box[2]*box[3]&&j<i)));
   if(suggestions.length>1){
    startAreas(suggestions);
    if(autoSelect(suggestions,img.naturalWidth,img.naturalHeight))mode='areas';
   }else suggestions=[];
  }
  paint();
 }
 async function bytes(task,max){
  if(!task.file)return crop(img,task.box,max);
  const image=new Image(),url=URL.createObjectURL(task.file);
  try{
   image.src=url;await image.decode();
   return await crop(image,[0,0,image.naturalWidth,image.naturalHeight],max);
  }finally{URL.revokeObjectURL(url)}
 }
 function acknowledge(task,states){
  if(states.length&&states.every(s=>['ready','review','skip','duplicate','separate'].includes(s))){
   completed.add(task.key);
   if(task.key==='whole')for(const a of areas)a.selected=false;
  }
  warning='';
  paint();
 }
 return {reset,load,plans,bytes,acknowledge,setClear(fn){onClear=fn},
  setLocator(fn){onLocate=fn},detected,waiting:()=>mode==='find',
  thumbnail:()=>crop(img,[0,0,img.naturalWidth,img.naturalHeight],2*1024*1024,1280,.90),
  controls(busy,video){locked=!!busy;active=!!video;paint()},
  many:()=>files.length>1,divided:()=>mode!=='whole',finished:()=>completed.size===files.length&&files.length>1||completed.has('first')&&completed.has('last')};
}
root.TaxLensPieces={segments,gap,create,paperBoxes,rectangle,autoSelect,locatedBoxes,centreBoxes};
})(globalThis);
