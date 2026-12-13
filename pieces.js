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
async function crop(img,box,limit){
 const [x,y,w,h]=box,scale=Math.min(1,4096/Math.max(w,h)),c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
 const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
 ctx.drawImage(img,x,y,w,h,0,0,c.width,c.height);
 const blob=await new Promise(ok=>c.toBlob(ok,'image/jpeg',.96));
 c.width=c.height=1;
 if(!blob||blob.size>limit)throw Error('사진 크기를 줄여 주세요.');
 return new Uint8Array(await blob.arrayBuffer());
}
function create(scope,sendId,say){
 const $=id=>scope.querySelector('#'+id);
 const guide=$('guide'),img=$('preview'),stage=$('guideMedia'),button=$(sendId);
 const panel=document.createElement('div');panel.id='cuts';panel.hidden=true;
 panel.innerHTML='<div class="cutTop"><b id="cutTitle">한 사진에 몇 장이 있나요?</b><button type="button" id="clearCut">사진 지우기</button></div>'+
 '<div id="cutAlbum" hidden></div><div id="cutSingle"><div id="cutModes" role="group" aria-label="영수증 배치">'+
 '<button type="button" data-cut="whole">원본</button><button type="button" data-cut="lr">좌우 2장</button><button type="button" data-cut="tb">위아래 2장</button></div>'+
 '<div id="cutAdjust" hidden><label for="cutPoint" id="cutLabel"></label><input type="range" min="10" max="90" value="50" step="1" id="cutPoint">'+
 '<label for="cutSide">보낼 범위</label><select id="cutSide"><option value="both">두 장 모두</option><option value="first">왼쪽만</option><option value="last">오른쪽만</option></select></div></div>'+
 '<div id="cutInfo" role="status"></div>';
 guide.insertBefore(panel,$('guideReport'));
 const line=document.createElement('div');line.id='cutLine';line.hidden=true;
 line.innerHTML='<b id="cutA"></b><b id="cutB"></b>';stage.append(line);
 $('album').multiple=true;
 const modes=Array.from(panel.querySelectorAll('[data-cut]'));
 let mode='whole',files=[],locked=false,active=false,urls=[],completed=new Set(),onClear;
 const done=()=>completed.size>0;
 const which=()=>$('cutSide').value;
 function plans(){
  if(!files.length||!img.naturalWidth)return [];
  if(files.length>1)return files.map((f,i)=>({key:'photo'+i,name:'사진 '+(i+1),file:f})).filter(a=>!completed.has(a.key));
  if(mode!=='whole'&&completed.has('whole')&&which()==='both')return [];
  return segments(img.naturalWidth,img.naturalHeight,mode,Number($('cutPoint').value),which()).filter(a=>!completed.has(a.key));
 }
 function paint(){
  const album=files.length>1,divided=mode!=='whole'&&!album,lr=mode==='lr';
  panel.hidden=!files.length||active;
  guide.dataset.divided=String(divided&&!active);
  guide.dataset.many=String(album&&!active);
  line.hidden=!divided||active;
  $('cutSingle').hidden=album;$('cutAlbum').hidden=!album;
  $('cutTitle').textContent=album?'사진 '+files.length+'개 선택':'사진 속 영수증 배치';
  $('cutAdjust').hidden=!divided;
  const n=plans().length;
  for(const b of modes){
   b.disabled=locked||((completed.has('first')||completed.has('last'))&&mode!==b.dataset.cut);
   b.setAttribute('aria-pressed',String(mode===b.dataset.cut));
  }
  $('cutPoint').disabled=locked;
  $('cutSide').disabled=locked;$('clearCut').disabled=locked;
  if(divided){
   const p=$('cutPoint').value;
   line.dataset.direction=mode;line.style.setProperty('--pos',p+'%');
   $('cutA').textContent=lr?'왼쪽':'위쪽';$('cutB').textContent=lr?'오른쪽':'아래쪽';
   $('cutSide').options[1].textContent=$('cutA').textContent+'만';
   $('cutSide').options[2].textContent=$('cutB').textContent+'만';
   $('cutLabel').textContent='경계선 위치 '+p+'% · 숫자가 잘리지 않게 맞춰 주세요.';
  }
  button.textContent=album?'사진 '+n+'개 순서대로 보내기':divided?(n===2?'두 장 나눠 보내기':n===1?plans()[0].name+'만 보내기':'보낼 쪽을 선택하세요'):'PC로 보내고 분류하기';
  $('cutInfo').textContent=album?'사진마다 한 장씩 담았을 때 사용하세요. 한 사진을 나누려면 그 사진만 선택하세요.':
   done()?(completed.has('whole')?'원본을 이미 보냈어요. 빠진 영수증이 있으면 배치를 고르고 그쪽만 보내세요.':'처리된 쪽은 다시 보내지 않아요.'):
   divided?'구분선 양쪽에 영수증을 한 장씩 맞추세요. 겹친 부분은 따로 촬영해 주세요.':'두 장을 함께 찍었으면 배치를 골라 나눠 보내세요.';
  if(!n)button.disabled=true;
 }
 function changed(){
  $('attest').checked=false;paint();
  button.disabled=locked||active||!plans().length;
 }
 for(const b of modes)b.onclick=()=>{
  if(locked||b.disabled||b.dataset.cut===mode)return;
  mode=b.dataset.cut;$('cutSide').value='both';
  if(mode!=='whole')$('cutPoint').value=initial(img,mode==='lr');
  changed();
 };
 $('cutSide').onchange=changed;$('cutPoint').oninput=changed;
 $('clearCut').onclick=()=>{if(!locked)onClear?.()};
 function reset(){
  for(const u of urls)URL.revokeObjectURL(u);
  urls=[];$('cutAlbum').replaceChildren();
  completed.clear();mode='whole';files=[];$('cutSide').value='both';paint();
 }
 function load(items){
  reset();files=Array.from(items);
  if(files.length>1){
   for(const [i,f] of files.entries()){
    const u=URL.createObjectURL(f),pic=document.createElement('img');
    urls.push(u);pic.alt='선택한 사진 '+(i+1);pic.loading='lazy';pic.src=u;$('cutAlbum').append(pic);
   }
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
  if(states.length&&states.every(s=>['ready','review','skip','duplicate','separate'].includes(s)))completed.add(task.key);
  paint();
 }
 return {reset,load,plans,bytes,acknowledge,setClear(fn){onClear=fn},
  controls(busy,video){locked=!!busy;active=!!video;paint()},
  many:()=>files.length>1,divided:()=>mode!=='whole',finished:()=>completed.size===files.length&&files.length>1||completed.has('first')&&completed.has('last')};
}
root.TaxLensPieces={segments,gap,create};
})(globalThis);
