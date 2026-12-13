/* Capture lifecycle shared by the phone intake and the local camera lab. */
(function(root){
'use strict';
const message={
 normal:['촬영 상태가 양호해요','번호와 금액이 모두 보이는지 확인해 주세요.'],
 tilt:['카메라 각도를 맞춰 주세요','종이와 카메라를 평행하게 맞추고 위에서 찍어 보세요.'],
 bend:['종이를 고르게 펴 주세요','구김이나 좁은 그림자가 있는지 금액 줄을 확인해 주세요.'],
 blur:['초점을 다시 맞춰 주세요','금액 줄에 초점을 맞추고 흔들리지 않게 찍어 보세요.'],
 frame:['영수증을 화면에 맞춰 주세요','주변에 여백을 남겨 주세요. 여러 장이면 촬영 후 영역을 확인하세요.'],
 check:['글자와 모서리를 확인해 주세요','촬영 상태가 분명하지 않아요. 빛과 각도를 조금 바꿔 보세요.'],
 hold:['카메라를 잠시 고정해 주세요','연속 화면에서 촬영 상태를 확인하고 있어요.'],
 idle:['촬영 상태 확인','번호와 금액을 모두 담고 영수증이 겹치지 않게 놓아 주세요.'],
 busy:['사진 확인 중','이 기기에서 글자와 영수증 위치를 살펴보고 있어요.'],
 pending:['카메라 연결 중','카메라 사용을 허용하면 미리보기가 시작돼요.'],
 fail:['실시간 카메라를 열지 못했어요','권한을 확인하거나 기본 카메라로 촬영한 사진을 선택해 주세요.'],
 readError:['사진을 열지 못했어요','다른 JPG 또는 PNG 파일을 선택해 주세요.'],
 paused:['카메라를 닫았어요','다시 시작하거나 촬영한 사진을 선택하세요.']
};

function create(onFile,onActive,scope){
 const by=id=>scope.querySelector('#'+id);
 const core=root.TaxLensGuide, inspect=core.model(root.TaxLensWeights);
 const camera=by('guideVideo'), preview=by('preview'), box=by('guideBox'), stage=by('guideMedia');
 const start=by('guideStart'),stop=by('guideStop'),snap=by('guideSnap');
 const canvas=document.createElement('canvas');canvas.width=core.W;canvas.height=core.H;
 const ctx=canvas.getContext('2d',{willReadFrequently:true,alpha:false});
 const supported=Boolean(root.isSecureContext&&navigator.mediaDevices&&navigator.mediaDevices.getUserMedia);
 let stream=null,timer=0,seq=0,active=false,still=null,announce='',stabilize=null;
 by('guideActions').hidden=!supported;
 const status=(code,kind='',rect=null)=>{
  if(announce!==code){
   const [headline,note]=message[code]||message.check;
   by('guideReport').dataset.state=code;
   by('guideLabel').textContent=headline;by('guideHint').textContent=note;announce=code;
  }
  const mode=kind||(supported?'미리보기는 이 기기에서만 처리해요.':'이 연결에서는 촬영한 사진을 선택하면 바로 검사해요.');
  if(by('guideMode').textContent!==mode)by('guideMode').textContent=mode;
  box.hidden=!rect;
  if(rect){
   const [l,t,r,d]=rect;
   Object.assign(box.style,{left:(l*100)+'%',top:(t*100)+'%',width:((r-l)*100)+'%',height:((d-t)*100)+'%'});
  }
  by('guideArea').textContent=rect?'민트색 테두리 · 추정 영역':'';
 };
 function check(source){
  ctx.fillStyle='#fff';ctx.fillRect(0,0,core.W,core.H);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(source,0,0,core.W,core.H);
  return inspect(core.grayscale(ctx.getImageData(0,0,core.W,core.H).data));
 }
 function showStill(){
  camera.hidden=true;preview.hidden=!still;stage.hidden=!still;
  if(still)status(still.code,'선택한 사진 · 기기 내 검사',still.code==='frame'?null:still.box);
  else status('idle');
 }
 function close(reason){
  ++seq;clearTimeout(timer);
  const tracks=stream?.getTracks()||[];stream=null;
  for(const track of tracks){track.onended=null;track.stop()}
  camera.pause();camera.srcObject=null;
  active=false;by('guide').dataset.active='no';onActive(false);
  start.hidden=false;stop.hidden=true;snap.hidden=true;
  ctx.clearRect(0,0,core.W,core.H);
  showStill();
  if(reason)status(reason);
 }
 function loop(ticket){
  if(ticket!==seq||!stream)return;
  if(camera.readyState>=2&&camera.videoWidth&&camera.videoHeight){
   try{
    const sample=check(camera),code=stabilize(sample);
    status(code,'실시간 · 기기 내 검사',code==='frame'?null:sample.box);
    snap.disabled=false;
   }catch{close('fail');return}
  }
  timer=setTimeout(()=>loop(ticket),260);
 }
 start.onclick=async()=>{
  if(active||!supported)return;
  const ticket=++seq;
  active=true;by('guide').dataset.active='yes';onActive(true);
  start.hidden=true;stop.hidden=false;snap.hidden=false;snap.disabled=true;
  stage.hidden=true;preview.hidden=true;status('pending');
  try{
   const media=await navigator.mediaDevices.getUserMedia({
     video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}},audio:false});
   if(ticket!==seq||document.hidden){for(const t of media.getTracks())t.stop();if(ticket===seq)close('paused');return}
   stream=media;
   for(const t of media.getVideoTracks())t.onended=()=>{if(ticket===seq)close('paused')};
   camera.srcObject=media;camera.hidden=false;stage.hidden=false;
   await camera.play();
   if(ticket!==seq)return;
   stabilize=core.stable();loop(ticket);
  }catch{if(ticket===seq)close('fail')}
 };
 stop.onclick=()=>close();
 snap.onclick=()=>{
  if(!active||!stream||snap.disabled||!camera.videoWidth)return;
  const ticket=seq;
  snap.disabled=true;clearTimeout(timer);
  try{
   const shot=document.createElement('canvas');
   shot.width=camera.videoWidth;shot.height=camera.videoHeight;
   shot.getContext('2d').drawImage(camera,0,0);
   shot.toBlob(blob=>{
    if(ticket!==seq)return;
    if(!blob){close('fail');return}
    close();onFile(blob,true);
   },'image/jpeg',.96);
  }catch{close('fail')}
 };
 function reset(){
  still=null;close();preview.removeAttribute('src');
 }
 async function photo(url){
  reset();const ticket=seq;
  status('busy');preview.src=url;
  try{
   await preview.decode();
   if(seq!==ticket)return null;
   still=check(preview);showStill();
   ctx.clearRect(0,0,core.W,core.H);
   return still;
  }catch{
   if(seq===ticket){status('readError');preview.hidden=true;stage.hidden=true}
   return null;
  }
 }
 const pause=()=>{if(active)close('paused')};
 document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
 root.addEventListener('pagehide',pause);
 status('idle');
 return {reset,photo,stop:pause,active:()=>active,disable:disabled=>{start.disabled=disabled},supported};
}
root.TaxLensCamera={create,message};
})(globalThis);
