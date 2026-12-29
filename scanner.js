/* Camera and frame loop. Emits: status, box, card, unresolved. */
class Scanner{
 constructor(video,on){this.v=video;this.on=on;this.seq=0;this.wait=new Map;this.c=document.createElement('canvas');this.x=this.c.getContext('2d',{willReadFrequently:true});this.running=false}
 load(){if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'||typeof WebAssembly==='undefined')return Promise.reject(Error('This browser is too old for the scanner. On iPhone, update to iOS 16.4 or newer.'));return this.loading??=new Promise((ok,no)=>{this.w=new Worker('worker.js');this.w.onmessage=e=>{const d=e.data;if(d.t==='ready'){this.info=d;ok(d)}else if(d.t==='error'&&d.id==null)no(Error(d.message));else{const f=this.wait.get(d.id);this.wait.delete(d.id);f?.(d)}};this.w.onerror=e=>no(Error(e.message||'The scanner could not start'));this.w.postMessage({t:'init'})}).catch(e=>{this.loading=null;this.w?.terminate();throw Error(/fetch|load|network/i.test(e.message)?'The card database could not be downloaded. Check your connection and try again.':e.message)})}
 ask(m,tr){const id=++this.seq;return new Promise(r=>{this.wait.set(id,r);this.w.postMessage({...m,id},tr||[])})}
 static problem(e){return{NotAllowedError:'Camera access is blocked. Allow the camera for this site in your browser settings, then tap Start camera.',NotFoundError:'No camera was found on this device.',NotReadableError:'Another app is using the camera. Close it, then tap Start camera.',OverconstrainedError:'This camera is not supported.'}[e?.name]||('The camera could not start. '+(e?.message||''))}
 async start(deviceId){
  if(!isSecureContext||!navigator.mediaDevices?.getUserMedia)throw{name:'x',message:'Open this page over HTTPS in Chrome or Safari.'};
  this.stop();const token=this.token={};const base={width:{ideal:2560},height:{ideal:1440},frameRate:{ideal:30}};
  let s;try{s=await navigator.mediaDevices.getUserMedia({audio:false,video:deviceId?{...base,deviceId:{exact:deviceId}}:{...base,facingMode:{ideal:'environment'}}})}catch(e){if(!deviceId||e.name==='NotAllowedError')throw e;s=await navigator.mediaDevices.getUserMedia({audio:false,video:{...base,facingMode:{ideal:'environment'}}})}
  if(this.token!==token){s.getTracks().forEach(t=>t.stop());return}
  this.s=s;this.track=s.getVideoTracks()[0];this.v.srcObject=s;this.v.muted=true;this.v.playsInline=true;await this.v.play().catch(()=>{});
  const cap=this.track.getCapabilities?.()||{};if(cap.focusMode?.includes('continuous'))this.track.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{});this.torch=!!cap.torch;this.lit=false;
  this.cams=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');this.dev=this.track.getSettings().deviceId;
  this.track.onended=()=>{if(this.running){this.stop();this.on.status('stopped')}};this.running=true;await this.load();if(this.token===token)this.loop(token)}
 stop(){this.running=false;this.token=null;this.s?.getTracks().forEach(t=>t.stop());this.s=null;this.v.srcObject=null}
 next(){const i=this.cams.findIndex(c=>c.deviceId===this.dev);return this.start(this.cams[(i+1)%this.cams.length].deviceId)}
 light(){this.lit=!this.lit;return this.track.applyConstraints({advanced:[{torch:this.lit}]}).catch(()=>{this.lit=false})}
 /* only what the preview shows is analysed */
 grab(max=1500){const v=this.v,W=v.videoWidth,H=v.videoHeight,a=v.clientWidth/v.clientHeight;let w=W,h=H;if(W/H>a)w=H*a;else h=W/a;const k=Math.min(1,max/Math.max(w,h));this.c.width=Math.round(w*k);this.c.height=Math.round(h*k);this.x.drawImage(v,(W-w)/2,(H-h)/2,w,h,0,0,this.c.width,this.c.height);return this.x.getImageData(0,0,this.c.width,this.c.height)}
 async loop(token){this.w.postMessage({t:'reset'});while(this.token===token){
   if(document.hidden||this.v.readyState<2||!this.v.videoWidth||!this.auto||this.busy){await new Promise(r=>setTimeout(r,200));continue}
   const t=performance.now(),f=this.grab();const r=await this.ask({t:'frame',buf:f.data.buffer,w:f.width,h:f.height},[f.data.buffer]);if(this.token!==token)return;if(!this.auto||this.busy)continue;
   this.on.box(r.q,f.width,f.height,r.state);this.emit(r);await new Promise(q=>setTimeout(q,Math.max(30,170-(performance.now()-t))))}}
 emit(r){if(r.state==='accepted')this.on.card(r);else if(r.unresolved)this.on.unresolved(r);else if(r.state==='unknown')this.on.unknown(r);else this.on.status(r.t==='error'?'error':r.state,r.message)}
 /* takes three quick frames and answers at once; the search runs later from these saved frames */
 async snap(){const v=this.v;if(!this.running||v.readyState<2||!v.videoWidth)throw Error('The camera is not ready yet.');
  const f=[];for(let i=0;i<3;i++){if(i)await new Promise(r=>setTimeout(r,90));if(!this.running)break;const d=this.grab(1700),c=document.createElement('canvas');c.width=d.width;c.height=d.height;c.getContext('2d').putImageData(d,0,0);f.push(c)}
  const o=[];for(const c of f){const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.94));if(b)o.push(b)}if(!o.length)throw Error('The photo could not be taken. Try again.');return o}
 /* searches saved photos of one card, one job at a time */
 search(blobs){const go=async()=>{this.busy=true;try{await this.load();let r,f=[...blobs];if(f.length===1)f=[f[0],f[0]];
   for(let i=0;i<f.length;i++){let b;try{b=await createImageBitmap(f[i],{imageOrientation:'from-image'})}catch{throw Error('This photo could not be read.')}
    const k=Math.min(1,1700/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=b.width*k|0;c.height=b.height*k|0;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(b,0,0,c.width,c.height);b.close?.();const d=x.getImageData(0,0,c.width,c.height);
    r=await this.ask({t:'frame',still:1,first:i===0,last:i===f.length-1,buf:d.data.buffer,w:d.width,h:d.height},[d.data.buffer]);if(r.t==='error')throw Error(r.message);if(r.state==='accepted'||r.state==='unresolved')return r}
   if(r.state==='offline')throw Error('No connection to the card database.');return r}finally{this.w?.postMessage({t:'reset'});this.busy=false}};
  return this.jobs=(this.jobs||Promise.resolve()).then(go,go)}
}
