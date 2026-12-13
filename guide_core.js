/* The camera and the evaluation runner share this exact inference path. No network calls. */
(function(root){
'use strict';
const W=576,H=768;
function unpack(s){
 const v=atob(s), bytes=new Uint8Array(v.length);
 for(let i=0;i<v.length;i++)bytes[i]=v.charCodeAt(i);
 return new Float32Array(bytes.buffer);
}
function inputs(g){
 const a=new Float32Array(W*H/3);
 let u=0;
 for(let y=0;y<H;y+=3)for(let x=0;x<W;x+=3){
  const i=y*W+x,j=i+W,k=j+W;
  const sum=g[i]+g[i+1]+g[i+2]+g[j]+g[j+1]+g[j+2]+g[k]+g[k+1]+g[k+2];
  const v=sum/9;
  const diff=Math.abs(g[i]-v)+Math.abs(g[i+1]-v)+Math.abs(g[i+2]-v)+
    Math.abs(g[j]-v)+Math.abs(g[j+1]-v)+Math.abs(g[j+2]-v)+
    Math.abs(g[k]-v)+Math.abs(g[k+1]-v)+Math.abs(g[k+2]-v);
  a[u++]=(v/255-.55)*2;
  a[u++]=Math.min(3,diff*10/(9*255));
  a[u++]=Math.min(3,Math.abs(g[i+1]+g[j]+g[j+2]+g[k+1]-4*g[j+1])*3/255);
 }
 return a;
}
function convolve(a,h,w,c,b){
 const s=b.step,m=b.channels,f=b.kernel,o=b.bias;
 const cols=w/s,rows=h/s;
 const xpad=new Float32Array((w+2)*(h+2)*c);
 const stride=(w+2)*c;
 for(let i=0;i<h;i++)xpad.set(a.subarray(i*w*c,(i+1)*w*c),(i+1)*stride+c);
 const result=new Float32Array(rows*cols*m);
 let u=0;
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
  const p=(y*stride+x*c)*s;
  for(let z=0;z<m;z++){
   let v=o[z],k=z*c*9;
   for(let r=0;r<3;r++){
    const from=p+r*stride,stop=from+3*c;
    for(let t=from;t<stop;t++)v+=xpad[t]*f[k++];
   }
   result[u++]=v>0?v:0;
  }
 }
 return result;
}
function model(raw){
 const layers=raw.layers.map(b=>({...b,kernel:unpack(b.kernel),bias:unpack(b.bias)}));
 const border=unpack(raw.mask),offset=unpack(raw.offset)[0],head=unpack(raw.head),prior=unpack(raw.prior);
 return function inspect(g){
  if(g.length!==W*H)throw Error('size');
  let a=inputs(g),h=H/3,w=W/3,c=3,box=null,area=0;
  let ink=0;
  for(let i=1;i<a.length;i+=3)if(a[i]>.24)ink++;
  for(let i=0;i<layers.length;i++){
   const b=layers[i];
   a=convolve(a,h,w,c,b);h/=b.step;w/=b.step;c=b.channels;
   if(i===4){
    const xs=new Int16Array(w),ys=new Int16Array(h);
    for(let n=0;n<h*w;n++){
     let v=offset;
     for(let j=0;j<c;j++)v+=a[n*c+j]*border[j];
     if(v>=0){area++;xs[n%w]++;ys[Math.floor(n/w)]++}
    }
    let l=0,r=w,t=0,d=h;
    while(l<r&&xs[l]<2)l++;while(r>l&&xs[r-1]<2)r--;
    while(t<d&&ys[t]<2)t++;while(d>t&&ys[d-1]<2)d--;
    if(r-l>=2&&d-t>=3)box=[l/w,t/h,r/w,d/h];
    area/=w*h;
   }
  }
  const scores=Array.from(prior);
  for(let j=0;j<c;j++){
   let q=0;
   for(let i=0;i<w*h;i++)q+=a[i*c+j];
   for(let k=0;k<scores.length;k++)scores[k]+=q/(w*h)*head[k*c+j];
  }
  const top=Math.max(...scores),index=scores.indexOf(top);
  const probs=scores.map(v=>Math.exp(v-top)),total=probs.reduce((a,b)=>a+b,0);
  const certainty=1/total;
  const detail=ink/(W*H/9);
  let code=raw.labels[index];
  if(!box||area<.095||detail<.005)code='frame';
  else if(certainty<.50)code='check';
  return {code,box,detail,area,guess:raw.labels[index],scores:probs.map(v=>v/total)};
 };
}
function grayscale(rgba){
 if(rgba.length!==W*H*4)throw Error('rgba');
 const g=new Uint8Array(W*H);
 for(let i=0,j=0;i<g.length;i++,j+=4)g[i]=(77*rgba[j]+150*rgba[j+1]+29*rgba[j+2]+128)>>8;
 return g;
}
function stable(){
 let recent=[],last=null;
 return function(sample){
  recent.push(sample.code);
  if(recent.length>3)recent.shift();
  if(recent.length<3)return 'hold';
  const match=recent.filter(z=>z===sample.code).length;
  if(match>=2)last=sample.code;
  // Never show a previous green light over a new warning.
  if(last==='normal'&&match!==3)return 'hold';
  return last||'hold';
 };
}
const api={model,grayscale,stable,W,H};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.TaxLensGuide=api;
})(globalThis);
