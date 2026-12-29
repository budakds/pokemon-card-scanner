/* Finds the card in each camera frame, matches it to the official images and decides which printing it is. */
importScripts('engine.js','vendor/opencv.js');
const E=self.Engine;let cv,DB,IX,NM,NET,ready=false,S,locked=null;
let lastOk=0,odd=null;const fails=new Map,SEEN=.62,LIMIT=30,cache=new Map;
const fresh=()=>({votes:new Map,reads:new Map,best:new Map,frames:0,t0:Date.now(),ocr:0,cands:[],net:0});S=fresh();
const setOf=k=>DB.sets[DB.cards[k][0]],dexOf=k=>DB.cards[k].slice(4);
const imgUrl=k=>{const c=DB.cards[k],s=setOf(k);return c[3]===1?`https://assets.tcgdex.net/${s[1]}/${s[5]}/${c[1]}/high.webp`:c[3]===2?`https://images.pokemontcg.io/${DB.alt[s[0]]}/${c[1].replace(/^0+/,'')}.png`:null};
async function init(){cv=await self.cv;if(!cv.Mat)await new Promise(r=>cv.onRuntimeInitialized=r);
 const[a,b]=await Promise.all([fetch('data/cards.json').then(r=>r.json()),fetch('data/index.bin').then(r=>r.arrayBuffer())]);DB=a;IX=new Int8Array(b);NM=E.norms(IX);
 cv.FS_createDataFile('/','num.onnx',new Uint8Array(await fetch('data/number.onnx').then(r=>r.arrayBuffer())),true,false,false);NET=cv.readNetFromONNX('num.onnx');
 if(DB.dim!==E.DIM||NM.length!==DB.rows.length)throw Error('Card index does not match the app version');
 DB.byDex=new Map;DB.byNum=new Map;DB.byName=new Map;const push=(m,a,k)=>(m.get(a)||m.set(a,[]).get(a)).push(k);DB.cards.forEach((c,k)=>{const d=c.slice(4);d.forEach(x=>push(DB.byDex,x,k));if(/^\d+$/.test(c[1]))push(DB.byNum,+c[1]+'/'+DB.sets[c[0]][3],k);push(DB.byName,DB.sets[c[0]][1]+c[2],k)});ready=true;postMessage({t:'ready',n:DB.cards.length,img:DB.rows.length})}
/* printings with the same name that could not be compared by picture: only the printed number can rule them out */
const rivals=k=>(DB.byName.get(setOf(k)[1]+DB.cards[k][2])||[]).filter(x=>x!==k&&(!DB.cards[x][3]||S.gone?.has(x)));
async function official(k){if(cache.has(k)){const v=cache.get(k);cache.delete(k);cache.set(k,v);return v}
 const u=imgUrl(k);if(!u)return null;const p=(async()=>{const c=new AbortController,t=setTimeout(()=>c.abort(),6000);try{const r=await fetch(u,{signal:c.signal});if(!r.ok)return null;const b=await createImageBitmap(await r.blob()),o=new OffscreenCanvas(E.VW,E.VH),x=o.getContext('2d',{willReadFrequently:true});x.fillStyle='#888';x.fillRect(0,0,E.VW,E.VH);x.drawImage(b,0,0,E.VW,E.VH);lastOk=Date.now();fails.delete(k);return E.prep(x.getImageData(0,0,E.VW,E.VH).data)}catch{cache.delete(k);const n=(fails.get(k)||0)+1;fails.set(k,n);return n>2&&Date.now()-lastOk<8000?null:'net'}finally{clearTimeout(t)}})();
 cache.set(k,p);while(cache.size>LIMIT)cache.delete(cache.keys().next().value);return p}
function pose(m,w,h){const qs=E.detect(cv,m,4).map(x=>x.q);const gw=Math.min(w*.8,h*.8*.716),gh=gw/.716,gx=(w-gw)/2,gy=(h-gh)/2;let best=null;
 const tryQ=(q,g)=>{const d=E.warp(cv,m,q);for(const f of[0,1]){const c=E.search(E.describe(f?E.flip(d,E.W,E.H):d,E.W,E.H),IX,NM,12);if(!best||c[0].s>best.c[0].s)best={q,f,c,g}}};
 qs.forEach(q=>tryQ(q,0));if(!best||best.c[0].s<SEEN)tryQ([[gx,gy],[gx+gw,gy],[gx+gw,gy+gh],[gx,gy+gh]],1);
 best.c=best.c.map(x=>({k:DB.rows[x.i],s:x.s}));best.any=qs[0];return best}
const crop=(m,b,W,H)=>{const d=E.warp(cv,m,b.q,W,H);return b.f?E.flip(d,W,H):d};
async function frame(msg){
 const{w,h,still}=msg,m=cv.matFromImageData({data:new Uint8ClampedArray(msg.buf),width:w,height:h});
 try{const b=pose(m,w,h),top=b.c[0];
  if(top.s<SEEN){S.miss=(S.miss||0)+1;if(S.miss>=4){S=fresh();locked=null}
   // a card-shaped object that stays in view without matching anything is reported, not guessed
   if(!still&&b.any){odd??={n:0,t:Date.now()};if(++odd.n>=10&&Date.now()-odd.t>4000)return{state:'unknown',q:b.any,s:top.s,photo:odd.sent?null:(odd.sent=1,shot(m,b)),guesses:b.c.slice(0,5).map(x=>x.k)}}else if(!still&&S.miss>=3)odd=null;
   return{state:b.any?'card':'none',q:b.any,s:top.s,...(still?{unresolved:1,guesses:b.c.slice(0,5).map(x=>x.k),photo:shot(m,b)}:{})}}
  S.miss=0;odd=null;const cands=b.c.filter(x=>x.s>top.s-.14&&x.s>.55).slice(0,10);
  if(locked){if(locked.has(top.k)){locked.diff=0;return{state:locked.aside?'aside':'locked',q:b.q}}if((locked.diff=(locked.diff||0)+1)<2)return{state:locked.aside?'aside':'locked',q:b.q};locked=null;S=fresh()}
  S.frames++;S.cands=[...new Set([...cands.map(x=>x.k),...S.cands])].slice(0,14);
  const a=E.prep(crop(m,b,E.VW,E.VH)),of=await Promise.all(cands.map(x=>official(x.k)));let net=0;
  const r=[];cands.forEach((x,i)=>{if(of[i]==='net')net=1;else if(!of[i])(S.gone??=new Set).add(x.k);else{const v=E.verify(a,of[i]);r.push({k:x.k,m:(v.name+v.text+2*v.foot)/4,f:v.foot,n:v.name})}});
  r.sort((x,y)=>y.m-x.m);for(const x of r)S.best.set(x.k,Math.max(x.m,S.best.get(x.k)||0));S.net=net;
  const got=net?null:readNumber(crop(m,b,1000,1397));if(got)count(got);
  if(!net){if(r[0]){const x=r[0],gap=x.m-(r[1]?.m||0),strong=x.m>.74&&gap>.12&&x.f>.6,pass=x.m>.6&&gap>.05&&x.f>.5;
    if((strong||pass)&&!denied(x.k)){const v=(S.votes.get(x.k)||0)+(strong||still?2:1);S.votes.set(x.k,v);if(v>=2&&clear(x))return accept(x.k,'image',b.q,x.m,m,b)}}
   const k=byNumber(still);if(k!=null)return accept(k,'number',b.q,S.best.get(k)||0,m,b)}
  if(still)return net?{state:'offline'}:giveUp(b.q,shot(m,b));
  if(!net&&S.frames>=16&&Date.now()-S.t0>4500)return giveUp(b.q,shot(m,b));
  return{state:net?'offline':'checking',q:b.q,s:top.s,m:r[0]?.m||0,num:got?.join('/')}}finally{m.delete()}}
const shot=(m,b)=>{const d=crop(m,b,360,503);return{w:360,h:503,buf:d.buffer}};
function lock(){locked=new Set(S.cands);S=fresh()}
function accept(k,by,q,score,m,b){const o={state:'accepted',k,by,q,score,photo:m?shot(m,b):S.shot};lock();return o}
function giveUp(q,photo){const t=loudest(),top=S.cands.slice(0,10),n=t&&t[1]>=2?options(t[0].split('/').map(Number)).sort((a,b)=>kin(b,top)-kin(a,top)).slice(0,6):[];const g=[...new Set([...n,...[...S.best].sort((a,b)=>b[1]-a[1]).map(x=>x[0]),...S.cands])].slice(0,10);const o={state:'unresolved',unresolved:1,q,guesses:g,photo};lock();if(locked)locked.aside=1;return o}
/* The printed collector number, read by a small network trained on official card scans: left corner on newer cards, right corner on older ones. */
function readNumber(d){let best=null;for(const[x0,y0]of[[110,1296],[698,1300]]){const w=256,h=72,g=new Float32Array(w*h);let s=0,t=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=((y+y0)*1000+x+x0)*4,v=.299*d[i]+.587*d[i+1]+.114*d[i+2];g[y*w+x]=v;s+=v;t+=v*v}
  const n=w*h,mean=s/n,sd=Math.sqrt(Math.max(0,t/n-mean*mean))+8,a=cv.matFromArray(h,w,cv.CV_32FC1,g.map(v=>(v-mean)/sd)),b=cv.blobFromImage(a);NET.setInput(b);const o=NET.forward(),p=o.data32F,T=p.length/12;let prev=0,txt='',conf=1;
  for(let j=0;j<T;j++){let m=0,sum=0;for(let c=1;c<12;c++)if(p[c*T+j]>p[m*T+j])m=c;for(let c=0;c<12;c++)sum+=Math.exp(p[c*T+j]-p[m*T+j]);if(m&&m!==prev){txt+='0123456789/'[m-1];conf=Math.min(conf,1/sum)}prev=m}
  a.delete();b.delete();o.delete();const q=txt.match(/^(\d{1,3})\/(\d{2,3})$/);if(q&&conf>.6&&(!best||conf>best[2]))best=[+q[1],+q[2],conf]}return best}
const fits=(k,g)=>{const n=DB.cards[k][1];return/^\d+$/.test(n)&&+n===g[0]&&setOf(k)[3]===g[1]};
const weight=g=>g[2]>.9?3:g[2]>.75?2:1;
function count(g){const key=g[0]+'/'+g[1];S.reads.set(key,(S.reads.get(key)||0)+weight(g))}
const numOf=k=>+DB.cards[k][1]+'/'+setOf(k)[3],heard=k=>S.reads.get(numOf(k))||0,loudest=()=>[...S.reads].sort((a,b)=>b[1]-a[1])[0];
/* the number was read clearly and it belongs to another printing */
const denied=k=>{const t=loudest();return!!t&&t[1]>=6&&t[0]!==numOf(k)&&/^\d+$/.test(DB.cards[k][1])&&heard(k)<t[1]/2};
const clear=x=>{const v=rivals(x.k);if(!v.length||setOf(x.k)[1]==='en'&&x.f>.75)return true;const t=heard(x.k);return t>=3&&t===loudest()[1]&&v.every(y=>numOf(y)!==numOf(x.k))};
const kin=(k,top)=>top.slice(0,6).filter(x=>DB.cards[x][2]===DB.cards[k][2]||dexOf(x).some(d=>dexOf(k).includes(d))).length>=2;
/* every printing with this number that the pictures have not ruled out. A card with an official picture that is not even among the closest pictures is ruled out. */
function options(g){const top=S.cands.slice(0,10);return(DB.byNum.get(g[0]+'/'+g[1])||[]).filter(k=>DB.cards[k][3]&&!S.gone?.has(k)?top.includes(k)&&!(S.best.get(k)<.45):true)}
function byNumber(still){const t=loudest();if(!t||t[1]<3)return null;const g=t[0].split('/').map(Number),top=S.cands.slice(0,10),l=options(g);if(!l.length)return null;
 const sc=k=>S.best.get(k)||0,o=[...l].sort((a,b)=>sc(b)-sc(a));let k;
 if(sc(o[0])>.5&&(o.length<2||sc(o[0])-sc(o[1])>.1)&&(o.length<2||DB.cards[o[1]][2]!==DB.cards[o[0]][2]||DB.cards[o[1]][3]))k=o[0];
 else if(l.length===1)k=l[0];else{const m=l.filter(x=>kin(x,top));if(m.length!==1)return null;k=m[0]}
 // twins share name, number and set size: only a better picture match can tell them apart
 if((DB.byName.get(setOf(k)[1]+DB.cards[k][2])||[]).some(x=>x!==k&&fits(x,g)&&!(sc(k)-(S.best.get(x)??1)>.1)))return null;
 // the less the picture says, the more often the same number must have been read
 const need=sc(k)>.5?3:kin(k,top)?6:9,next=Math.max(0,...[...S.reads].filter(x=>x[0]!==t[0]).map(x=>x[1]));return t[1]>=(still?Math.min(need,3):need)&&t[1]>=3*next?k:null}
onmessage=async e=>{const d=e.data;try{
 if(d.t==='init')return await init();
 if(d.t==='reset'){odd=null;S=fresh();locked=null;return}
 if(d.t==='frame'){if(d.still){S=fresh();locked=null}const t=performance.now(),r=await frame(d);r.t='res';r.id=d.id;r.ms=performance.now()-t;return postMessage(r)}
}catch(x){postMessage({t:'error',id:d.id,message:String(x?.message||x)})}};
