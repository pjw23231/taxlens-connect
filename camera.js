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
 function clear(){
  if(url)URL.revokeObjectURL(url);
  url='';file=null;$('attest').checked=false;guide?.reset();
 }
 function controls(){
  const active=guide?.active();
  for(const name of ['camera','album','attest'])$(name).disabled=busy||loading||active;
  $('sendPhoto').disabled=!file||busy||loading||!ready||active;
  guide?.disable(busy||loading);
 }
 function stop(reason){
  ++token;stopPoll();clearTimeout(timeout);room='';sealed='';handled=false;
  ready=false;busy=false;loading=false;clear();controls();
  if(pc){pc.onconnectionstatechange=null;pc.close();pc=null}
  if(ch){ch.onclose=null;ch.close();ch=null}
  $('badge').textContent='연결 전';$('badge').dataset.connected='no';
  $('photo').hidden=true;$('intro').hidden=false;$('join').disabled=false;$('code').disabled=false;
  status(reason||'PC와의 연결을 종료했어요.',!!reason);
 }
 async function select(f){
  if(!f||!ready||busy||loading)return;
  const t=token;
  loading=true;clear();controls();
  try{
   url=URL.createObjectURL(f);
   const report=await guide.photo(url);
   if(t!==token)return;
   if(!report){clear();status('다른 JPG 또는 PNG 사진을 골라 주세요.',true);return}
   file=f;status('사진을 확인하고 전송 버튼을 눌러 주세요.');
  }finally{if(t===token){loading=false;controls()}}
 }
 async function jpeg(){
  const img=$('preview'),scale=Math.min(1,4096/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.96));
  if(!blob||blob.size>peer.MAX)throw Error('size');
  return new Uint8Array(await blob.arrayBuffer());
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
     stopPoll();clearTimeout(timeout);ready=true;
     $('intro').hidden=true;$('photo').hidden=false;$('code').value='';
     $('badge').textContent='PC 연결됨';$('badge').dataset.connected='yes';
     ch.send('ready');controls();status('연결됐어요. 촬영하거나 앨범에서 한 장을 고르세요.');return;
    }
    if(typeof e.data!=='string'||e.data.length>2048)throw Error('header');
    const h=JSON.parse(e.data);
    if(!ready&&h.type==='guide'){model=peer.buffer(h,200000);return}
    if(!ready||!busy)throw Error('state');
    clearTimeout(timeout);busy=false;
    if(h.type==='error'){controls();status('PC에서 처리하지 못했어요. 작업대 상태와 사진을 확인한 뒤 다시 보내세요.',true);return}
    if(h.type!=='result'||!Array.isArray(h.states))throw Error('result');
    const line=h.states.map(s=>names[s]||'PC 확인').join(' · ');
    const entry=document.createElement('li');entry.textContent=(++count)+'번째 사진 · '+line;
    $('history').prepend(entry);$('past').hidden=false;clear();controls();status(line+' · PC 작업대에서 확인하세요.');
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
 for(const name of ['camera','album'])$(name).onchange=e=>{const f=e.target.files[0];e.target.value='';select(f)};
 $('sendPhoto').onclick=async()=>{
  if(!file||!ready||busy||loading||guide?.active())return;
  const t=token;busy=true;controls();status('사진을 PC로 직접 보내고 있어요.');
  try{
   const bytes=await jpeg();
   if(t!==token)return;
   await peer.write(ch,bytes,{type:'photo',checked:$('attest').checked});
   if(t!==token)return;
   status('PC에서 판독 중이에요. 첫 장은 시간이 더 걸려요.');
   timeout=setTimeout(()=>{if(t===token&&busy)stop('판독 결과를 받지 못했어요. PC 목록을 먼저 확인하세요.')},150000);
  }catch{if(t===token)stop('전송을 완료하지 못했어요. PC의 수신 내역을 확인하세요.')}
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
