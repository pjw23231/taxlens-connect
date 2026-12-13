/* Only postSignal reaches Streamlit. The photo path uses a WebRTC data channel. */
export default function(component){
 const {parentElement:scope,data}=component, root=scope.querySelector('#mobile');
 if(!root)return;
 if(!root.taxlens){
  root.taxlens=install(scope,root);
 }
 root.taxlens.update(component,data||{});
}
function install(scope,root){
 const $=id=>scope.querySelector('#'+id), peer=globalThis.TaxLensPeer;
 const embedded=window.parent!==window&&new URLSearchParams(location.search).get('desk')==='1';
 let ui,room='',side=embedded?'desk':'phone',sealed='',pollId,deadline=0,handled=false;
 let pc,ch,token=0,ready=false,guide,url='',file=null,busy=false,loading=false,timeout,count=0;
 const status=(s,error=false)=>{$('status').textContent=s;$('status').dataset.error=error?'yes':'no'};
 const stopPoll=()=>{clearTimeout(pollId);pollId=null};
 function postSignal(){
  stopPoll();
  if(!root.isConnected||!room)return;
  if(Date.now()>=deadline){stop('연결 시간이 지났어요. PC에서 새 코드를 만들어 주세요.');return}
  ui.setTriggerValue('exchange',{room,side,sealed});
  pollId=setTimeout(postSignal,1800);
 }
 function deskSignal(data){
  if(data.peer&&room===data.room){
   stopPoll();
   window.top.postMessage({kind:'tl-answer',room,box:data.peer},deskOrigin);
  }
 }
 let deskOrigin='';
 if(embedded){
  root.hidden=true;
  window.addEventListener('message',e=>{
   const msg=e.data;
   if(e.source!==window.top||!/^http:\/\/127\.0\.0\.1:\d+$/.test(e.origin)||msg?.kind!=='tl-offer'||room)return;
   if(!/^[a-f0-9]{64}$/.test(msg.room)||!/^[a-zA-Z0-9_-]{80,16384}$/.test(msg.box))return;
   deskOrigin=e.origin;room=msg.room;sealed=msg.box;deadline=Date.now()+900000;postSignal();
  });
  window.top.postMessage({kind:'tl-hello'},'*');
  return {update(component,data){ui=component;deskSignal(data);
   if(data.error&&deskOrigin){
    stopPoll();window.top.postMessage({kind:'tl-fail',room},deskOrigin);
   }
  }};
 }
 const cuts=globalThis.TaxLensPieces.create(scope,'sendPhoto');
 let pending=null,live=null,canScan=false;
 cuts.setClear(()=>{clear();controls();status('선택한 사진을 지웠어요.')});
 function clear(){
  cuts.reset();
  if(url)URL.revokeObjectURL(url);
  url='';file=null;$('attest').checked=false;guide?.reset();
 }
 function controls(){
  const scanning=!!live?.busy(),active=guide?.active()||scanning;
  $('photosOnly').hidden=scanning;
  live?.disable(!ready||busy||loading||!!guide?.active()||!!file);
  for(const name of ['camera','album','attest'])$(name).disabled=busy||loading||active;
  $('sendPhoto').disabled=!file||busy||loading||!ready||active;
  guide?.disable(busy||loading||scanning);cuts.controls(busy||loading,active);
 }
 function stop(reason){
  ++token;stopPoll();clearTimeout(timeout);room='';sealed='';handled=false;
  if(pending){pending.reject(Error('closed'));pending=null}
  ready=false;busy=false;loading=false;live?.clear();clear();controls();
  if(pc){pc.onconnectionstatechange=null;pc.close();pc=null}
  if(ch){ch.onclose=null;ch.close();ch=null}
  $('badge').textContent='연결 전';$('badge').dataset.connected='no';
  $('photo').hidden=true;$('intro').hidden=false;$('join').disabled=false;$('code').disabled=false;
  status(reason||'PC와의 연결을 종료했어요.',!!reason);
 }
 async function select(f,shot=false,group=[f]){
  if(!f||!ready||busy||loading)return;
  const t=token;
  loading=true;clear();controls();
  try{
   url=URL.createObjectURL(f);
   const report=await guide.photo(url);
   if(t!==token)return;
   if(!report){clear();status('다른 JPG 또는 PNG 사진을 골라 주세요.',true);return}
   file=f;cuts.load(group);status(group.length>1?'선택한 사진을 확인하고 전송하세요.':cuts.waiting()?'‘영수증 찾기’를 누른 뒤 표시된 위치를 확인하세요.':'이전 PC 버전이에요. 자동 탐지는 새 작업대에서 이용하세요.');
  }finally{if(t===token){loading=false;controls()}}
 }
 const names={ready:'우선 입력',review:'확인 필요',skip:'임시 제외',retry:'재촬영',separate:'별도 확인',duplicate:'이미 받은 사진'};
 function onChannel(channel,t){
  if(ch||t!==token||channel.label!=='taxlens-v1'){channel.close();return}
  ch=channel;ch.binaryType='arraybuffer';
  let model=null;
  ch.onopen=()=>{stopPoll();status('PC에 연결됐어요. 촬영 안내를 준비하고 있어요.')};
  ch.onclose=()=>{if(t===token)stop('PC 연결이 끊겼어요. 전송 결과는 작업대에서 확인하세요.')};
  ch.onmessage=e=>{
   if(t!==token)return;
   try{
    if(model){
     const raw=model(e.data);
     if(!raw)return;
     model=null;
     globalThis.TaxLensWeights=JSON.parse(new TextDecoder().decode(raw));
     guide??=globalThis.TaxLensCamera.create(select,controls,scope);
     if(canScan)live??=globalThis.TaxLensLive.create(scope,sendLive,controls);
     $('liveArea').hidden=!canScan;
     stopPoll();clearTimeout(timeout);ready=true;
     $('intro').hidden=true;$('photo').hidden=false;$('code').value='';
     $('badge').textContent='PC 연결됨';$('badge').dataset.connected='yes';
     ch.send('ready');controls();status(canScan?'연속 스캔 또는 사진을 선택하세요.':'연결됐어요. 라이브 스캔은 새 PC 작업대에서 연결하세요.');return;
    }
    if(typeof e.data!=='string'||e.data.length>2048)throw Error('header');
    const h=JSON.parse(e.data);
    if(!ready&&h.type==='guide'){
     canScan=h.live===1;
     cuts.setLocator(h.locate===1?findPapers:null);
     model=peer.buffer(h,200000);return;
    }
    if(ready&&canScan&&h.type==='read'){live.settle(h.id,h);return}
    if(!ready||!pending||(!busy&&!pending.live))throw Error('state');
    clearTimeout(timeout);
    const ack=pending;pending=null;
    if(h.type==='error'){ack.reject(Error('reader'));return}
    if(ack.live){
     if(h.type!=='live'){ack.reject(Error('frame'));return}
     ack.resolve(h);return;
    }
    if(ack.finding){
     if(h.type!=='locations'||!Array.isArray(h.boxes)){ack.reject(Error('locations'));return}
     ack.resolve(h.boxes);return;
    }
    if(h.type!=='result'||!Array.isArray(h.states)){ack.reject(Error('reply'));return}
    ack.resolve(h.states);
   }catch{stop('연결 상태를 확인하고 새 코드로 다시 시도해 주세요.')}
  };
 }
 async function accept(box,t){
  handled=true;stopPoll();
  try{
   const local=pc;
   const offer=await keys.open(box,'offer');
   if(t!==token)return;
   await local.setRemoteDescription(offer);
   const answer=await keys.seal(await peer.gather(local,'answer'));
   if(t!==token)return;
   sealed=answer;postSignal();status('PC와 직접 연결하는 중이에요.');
  }catch{if(t===token)stop('연결 정보를 확인하지 못했어요. 새 코드로 시도해 주세요.')}
 }
 let keys;
 $('join').onclick=async()=>{
  const code=$('code').value.replace(/[\s-]/g,'').toUpperCase();
  if(!peer.valid(code)){status('PC에서 발급한 연결 코드 20자리를 확인하세요.',true);return}
  if(!globalThis.RTCPeerConnection||!globalThis.crypto?.subtle){status('이 브라우저에서 직접 연결을 지원하지 않아요. 최신 브라우저에서 열어 보세요.',true);return}
  const t=++token;$('code').disabled=$('join').disabled=true;
  try{
   status('PC에서 보낸 연결 정보를 기다리고 있어요.');
   keys=await peer.credentials(code);if(t!==token)return;
   room=keys.room;deadline=Date.now()+60000;pc=peer.peer();pc.ondatachannel=e=>onChannel(e.channel,t);
   pc.onconnectionstatechange=()=>{if(t===token&&pc.connectionState==='failed')stop('직접 연결이 막혔어요. 네트워크를 바꾸거나 PC에서 사진을 가져오세요.')};
   timeout=setTimeout(()=>{if(t===token&&!ready)stop('연결을 맺지 못했어요. PC 화면과 코드를 확인하거나 다른 네트워크에서 시도해 주세요.')},60000);
   postSignal();
  }catch{if(t===token)stop('브라우저에서 연결을 시작하지 못했어요.')}
 };
 $('leave').onclick=()=>stop();
 for(const name of ['camera','album'])$(name).onchange=e=>{
  const group=Array.from(e.target.files);e.target.value='';select(group[0],false,group);
 };
 function sendLive(op,bytes,id){
  if(!ready||busy||pending||!canScan||!ch)throw Error('closed');
  return transmit(bytes,{type:'live',op,id},token,'');
 }
 function transmit(bytes,tag,t,afterWrite){
  return new Promise((resolve,reject)=>{
   const finding=tag.type==='locate';
   pending={resolve,reject,finding,live:tag.type==='live'};
   timeout=setTimeout(()=>{
    if(t===token&&pending)stop(finding?'탐지 응답이 없어요. PC 연결을 확인하세요.':'판독 결과를 받지 못했어요. PC 목록부터 확인해 주세요.');
   },finding||tag.type==='live'?60000:150000);
   peer.write(ch,bytes,tag).then(()=>{
    if(afterWrite&&t===token&&pending?.resolve===resolve)status(afterWrite);
   }).catch(()=>{if(t===token)stop('전송이 끊겼어요. 이미 처리된 쪽은 PC에서 확인하세요.')});
  });
 }
 async function findPapers(){
  if(!file||!ready||busy||loading||guide?.active()||cuts.many())return;
  const t=token;
  busy=true;controls();status('PC로 사진 축소본을 보내고 있어요.');
  try{
   const bytes=await cuts.thumbnail();
   if(t!==token)return;
   const boxes=await transmit(bytes,{type:'locate'},t,'PC가 YOLO로 영수증을 찾고 있어요.');
   if(t!==token)return;
   const n=cuts.detected(boxes);
   status(n===1?'후보 한 개를 찾았어요. 실제로 여러 장이면 ‘눌러서 나누기’를 선택하세요.':n?'후보 '+n+'개를 찾았어요. 번호와 실제 영수증을 대조한 뒤 선택한 장을 보내세요.':'후보가 없어요. ‘한 장씩 눌러서 나누기’로 구분하거나 직접 영역을 그리세요.');
  }catch{
   if(t===token)status('위치를 찾을 수 없어요. 다시 시도하거나 사진에서 직접 영역을 지정하세요.',true);
  }finally{if(t===token){busy=false;controls()}}
 }
 $('sendPhoto').onclick=async()=>{
  if(!file||!ready||busy||loading||guide?.active())return;
  const tasks=cuts.plans();
  if(!tasks.length)return;
  const t=token,checked=$('attest').checked;
  const notes=[];
  busy=true;controls();
  try{
   for(const [i,task] of tasks.entries()){
    const prefix=task.name+' ('+(i+1)+'/'+tasks.length+')';
    status(prefix+' · PC로 직접 보내고 있어요.');
    const bytes=await cuts.bytes(task,peer.MAX);
    if(t!==token)return;
    const states=await transmit(bytes,{type:'photo',checked,region:!!task.region},t,prefix+' · PC에서 판독 중이에요.');
    if(t!==token)return;
    cuts.acknowledge(task,states);
    const n=states.filter(s=>['review','ready','skip'].includes(s)).length;
    const line=task.name+' · '+(n?n+'건 · ':'')+states.map(s=>names[s]||'PC 확인').join(' / ');
    const entry=document.createElement('li');entry.textContent=(++count)+'. '+line;
    $('history').prepend(entry);$('past').hidden=false;notes.push(line);
   }
   if(cuts.finished())clear();
   else $('attest').checked=false;
   status(notes.join('  /  ')+' · PC 작업대에서 확인하세요.');
  }catch{
   if(t===token)status('처리하지 못한 사진이 있어요. 이번 전송 내역을 확인하고 남은 쪽만 다시 보내세요.',true);
  }finally{if(t===token){busy=false;controls()}}
 };
 const fragment=location.hash.slice(1);
 if(peer.valid(fragment)){$('code').value=fragment;status('QR을 읽었어요. 내 PC의 코드인지 확인하고 연결하세요.')}
 window.addEventListener('pagehide',()=>stop());
 return {update(component,data){
  ui=component;
  if(!room||ready)return;
  if(data.error){stop(data.error==='paired'?'이미 사용 중인 코드예요. 새 코드를 만들어 주세요.':'연결 요청이 처리되지 않았어요. PC에서 새 코드를 만들어 주세요.');return}
  if(data.room!==room)return;
  if(!handled&&data.peer)accept(data.peer,token);
  if(handled&&sealed&&data.saved)stopPoll();
 }};
}
