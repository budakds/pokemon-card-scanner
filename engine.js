/* Card detection, straightening and matching. Runs in a Web Worker, and in Node for building and testing the index. */
(function(root){
const W=256,H=358; // straightened card size, 63 x 88 mm
const FW=32,FH=44,KX=13,KY=16,CX=6,CY=8,DIM=KX*KY-1+2*(CX*CY-1);
const cosT=(n,k)=>{const t=[];for(let u=0;u<k;u++){t.push(new Float32Array(n));for(let x=0;x<n;x++)t[u][x]=Math.cos((2*x+1)*u*Math.PI/(2*n))*(u?1:Math.SQRT1_2)}return t};
const TX=cosT(FW,KX),TY=cosT(FH,KY);
function dct(p,kx,ky){const tmp=new Float32Array(FH*kx),o=new Float32Array(kx*ky);
 for(let y=0;y<FH;y++)for(let u=0;u<kx;u++){let s=0;for(let x=0;x<FW;x++)s+=p[y*FW+x]*TX[u][x];tmp[y*kx+u]=s}
 for(let v=0;v<ky;v++)for(let u=0;u<kx;u++){let s=0;for(let y=0;y<FH;y++)s+=tmp[y*kx+u]*TY[v][y];o[v*kx+u]=s}return o}
/* rgba: pixels of a straightened card of any size. Returns a unit vector. */
function describe(rgba,w,h){
 const Y=new Float32Array(FW*FH),B=new Float32Array(FW*FH),R=new Float32Array(FW*FH),mx=.035,my=.025;
 for(let j=0;j<FH;j++)for(let i=0;i<FW;i++){
  const x0=Math.floor((mx+(1-2*mx)*i/FW)*w),x1=Math.max(x0+1,Math.floor((mx+(1-2*mx)*(i+1)/FW)*w)),y0=Math.floor((my+(1-2*my)*j/FH)*h),y1=Math.max(y0+1,Math.floor((my+(1-2*my)*(j+1)/FH)*h));
  let r=0,g=0,b=0,n=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const k=(y*w+x)*4;r+=rgba[k];g+=rgba[k+1];b+=rgba[k+2];n++}
  r/=n;g/=n;b/=n;const l=.299*r+.587*g+.114*b,s=r+g+b+30;Y[j*FW+i]=Math.log(l+12);B[j*FW+i]=b/s;R[j*FW+i]=r/s}
 // even out lighting: remove the local mean, divide by the local contrast
 const N=new Float32Array(FW*FH),q=6;
 for(let j=0;j<FH;j++)for(let i=0;i<FW;i++){let s=0,t=0,n=0;for(let y=Math.max(0,j-q);y<=Math.min(FH-1,j+q);y++)for(let x=Math.max(0,i-q);x<=Math.min(FW-1,i+q);x++){const v=Y[y*FW+x];s+=v;t+=v*v;n++}
  const m=s/n,d=Math.sqrt(Math.max(0,t/n-m*m))+.08;N[j*FW+i]=Math.max(-2.5,Math.min(2.5,(Y[j*FW+i]-m)/d))}
 const o=new Float32Array(DIM);let k=0;
 const put=(c,wt)=>{let s=0;for(let i=1;i<c.length;i++)s+=c[i]*c[i];s=wt/(Math.sqrt(s)||1);for(let i=1;i<c.length;i++)o[k++]=c[i]*s};
 put(dct(N,KX,KY),.88);put(dct(B,CX,CY),.336);put(dct(R,CX,CY),.336);return o}
const quant=v=>{const o=new Int8Array(v.length);for(let i=0;i<v.length;i++)o[i]=Math.max(-127,Math.min(127,Math.round(v[i]*400)));return o};
/* index: Int8Array n*DIM, norms Float32Array n */
function norms(index){const n=index.length/DIM,o=new Float32Array(n);for(let i=0;i<n;i++){let s=0;for(let k=i*DIM,e=k+DIM;k<e;k++)s+=index[k]*index[k];o[i]=Math.sqrt(s)||1}return o}
function search(v,index,nm,top=12){const n=nm.length,b=[];for(let i=0;i<n;i++){let s=0,k=i*DIM;for(let j=0;j<DIM;j++)s+=v[j]*index[k+j];s/=nm[i];if(b.length<top||s>b[b.length-1].s){b.push({i,s});b.sort((x,y)=>y.s-x.s);if(b.length>top)b.pop()}}return b}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function order(p){const c=[0,1].map(i=>p.reduce((s,q)=>s+q[i],0)/4);p=[...p].sort((a,b)=>Math.atan2(a[1]-c[1],a[0]-c[0])-Math.atan2(b[1]-c[1],b[0]-c[0]));
 let k=0,m=1e9;p.forEach((q,i)=>{if(q[0]+q[1]<m){m=q[0]+q[1];k=i}});p=[0,1,2,3].map(i=>p[(i+k)%4]);
 if(dist(p[0],p[1])>dist(p[1],p[2])*1.02)p=[p[3],p[0],p[1],p[2]];return p}
function fitLine(pts){let mx=0,my=0;for(const p of pts){mx+=p[0];my+=p[1]}mx/=pts.length;my/=pts.length;let a=0,b=0,c=0;for(const p of pts){const x=p[0]-mx,y=p[1]-my;a+=x*x;b+=x*y;c+=y*y}const t=.5*Math.atan2(2*b,a-c);return[mx,my,Math.cos(t),Math.sin(t)]}
function cross(l,m){const d=l[2]*m[3]-l[3]*m[2];if(Math.abs(d)<.2)return null;const t=((m[0]-l[0])*m[3]-(m[1]-l[1])*m[2])/d;return[l[0]+t*l[2],l[1]+t*l[3]]}
/* rounded corners: fit each side using the middle of the outline, then intersect */
function refine(q,out){const L=[];for(let i=0;i<4;i++){const a=q[i],b=q[(i+1)%4],d=dist(a,b),ux=(b[0]-a[0])/d,uy=(b[1]-a[1])/d,s=[];for(const p of out){const t=((p[0]-a[0])*ux+(p[1]-a[1])*uy)/d,o=Math.abs((p[0]-a[0])*uy-(p[1]-a[1])*ux);if(t>.1&&t<.9&&o<d*.035)s.push(p)}if(s.length<6)return q;L.push(fitLine(s))}
 const r=[0,1,2,3].map(i=>cross(L[(i+3)%4],L[i]));return r.every((p,i)=>p&&dist(p,q[i])<dist(q[0],q[2])*.09)?r:q}
/* returns up to `max` card-shaped outlines, best first, in source pixels */
function detect(cv,src,max=4){
 const k=480/Math.max(src.cols,src.rows),s=new cv.Mat(),g=new cv.Mat(),e=new cv.Mat(),all=new cv.Mat(),ch=new cv.MatVector(),hsv=new cv.Mat(),ker=cv.Mat.ones(3,3,cv.CV_8U);const found=[];
 try{cv.resize(src,s,new cv.Size(Math.round(src.cols*k),Math.round(src.rows*k)),0,0,cv.INTER_AREA);cv.cvtColor(s,g,cv.COLOR_RGBA2RGB);cv.cvtColor(g,hsv,cv.COLOR_RGB2HSV);cv.split(hsv,ch);const area=s.cols*s.rows;
  for(const [c,lo,hi] of[[2,30,90],[2,75,190],[1,45,130]]){const m=ch.get(c);cv.GaussianBlur(m,m,new cv.Size(5,5),0);cv.Canny(m,e,lo,hi);cv.dilate(e,all,ker);m.delete();
   const cs=new cv.MatVector(),hi2=new cv.Mat();cv.findContours(all,cs,hi2,cv.RETR_LIST,cv.CHAIN_APPROX_NONE);
   for(let i=0;i<cs.size();i++){const ct=cs.get(i);if(ct.rows<150){ct.delete();continue}
    const hull=new cv.Mat();cv.convexHull(ct,hull);const ha=cv.contourArea(hull);
    if(ha>area*.07&&ha<area*.97){const per=cv.arcLength(hull,true),ap=new cv.Mat();for(const ep of[.02,.035,.055]){cv.approxPolyDP(hull,ap,ep*per,true);if(ap.rows<=4)break}
     if(ap.rows===4){let q=[];for(let j=0;j<4;j++)q.push([ap.data32S[j*2],ap.data32S[j*2+1]]);q=order(q);const out=[];for(let j=0;j<ct.rows;j++)out.push([ct.data32S[j*2],ct.data32S[j*2+1]]);q=refine(q,out);
      const t=dist(q[0],q[1]),r=dist(q[1],q[2]),b=dist(q[2],q[3]),l=dist(q[3],q[0]),asp=(t+b)/(r+l),par=Math.min(t,b)/Math.max(t,b)*Math.min(l,r)/Math.max(l,r);
      let qa=0;for(let j=0;j<4;j++){const a=q[j],c2=q[(j+1)%4];qa+=a[0]*c2[1]-c2[0]*a[1]}qa=Math.abs(qa)/2;const fill=Math.min(ha/qa,qa/ha);
      if(asp>.52&&asp<.92&&par>.55&&fill>.88)found.push({q,score:fill*par*(1-Math.min(1,Math.abs(asp-.716)*2.2))*Math.sqrt(qa/area)})}
     ap.delete()}
    hull.delete();ct.delete()}
   cs.delete();hi2.delete()}
 }finally{for(const m of[s,g,e,all,ch,hsv,ker])m.delete()}
 found.sort((a,b)=>b.score-a.score);const o=[];for(const f of found){if(o.length>=max)break;if(o.every(x=>x.q.reduce((s,p,i)=>s+dist(p,f.q[i]),0)>14))o.push(f)}
 return o.map(f=>({q:f.q.map(p=>[p[0]/k,p[1]/k]),score:f.score}))}
function warp(cv,src,q,w=W,h=H){const a=cv.matFromArray(4,1,cv.CV_32FC2,q.flat()),b=cv.matFromArray(4,1,cv.CV_32FC2,[0,0,w,0,w,h,0,h]),m=cv.getPerspectiveTransform(a,b),o=new cv.Mat();cv.warpPerspective(src,o,m,new cv.Size(w,h),cv.INTER_LINEAR,cv.BORDER_REPLICATE);a.delete();b.delete();m.delete();const d=new Uint8ClampedArray(o.data);o.delete();return d}
const flip=(d,w,h)=>{const s=new Uint32Array(d.buffer,d.byteOffset,w*h);return new Uint8ClampedArray(new Uint32Array(s).reverse().buffer)};
/* variance of the Laplacian: how sharp the card is */
function sharp(d,w,h){let s=0,t=0,n=0;const L=(x,y)=>d[(y*w+x)*4+1];for(let y=1;y<h-1;y+=2)for(let x=1;x<w-1;x+=2){const v=4*L(x,y)-L(x-1,y)-L(x+1,y)-L(x,y-1)-L(x,y+1);s+=v;t+=v*v;n++}return t/n-(s/n)**2}
root.Engine={W,H,DIM,describe,quant,norms,search,detect,warp,flip,sharp,order};
})(typeof module!=='undefined'?module.exports:self);
/* Close comparison of a scanned card with one official image: same printing or only the same picture? */
(function(root){const E=root.Engine;const VW=488,VH=682;
const ZONES={name:[.05,.03,.72,.062],text:[.07,.56,.86,.28],foot:[.03,.895,.94,.075]};
function gray(d,w,h){const g=new Float32Array(w*h);for(let i=0;i<g.length;i++)g[i]=.299*d[i*4]+.587*d[i*4+1]+.114*d[i*4+2];return g}
// high-pass so light, colour and foil matter less than printed shapes
function edges(g,w,h){const r=4,I=new Float64Array((w+1)*(h+1));for(let y=0;y<h;y++){let s=0;for(let x=0;x<w;x++){s+=g[y*w+x];I[(y+1)*(w+1)+x+1]=I[y*(w+1)+x+1]+s}}
 const o=new Float32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const x0=Math.max(0,x-r),x1=Math.min(w,x+r+1),y0=Math.max(0,y-r),y1=Math.min(h,y+r+1);o[y*w+x]=g[y*w+x]-(I[y1*(w+1)+x1]-I[y0*(w+1)+x1]-I[y1*(w+1)+x0]+I[y0*(w+1)+x0])/((x1-x0)*(y1-y0))}return o}
function prep(d,w=VW,h=VH){return edges(gray(d,w,h),w,h)}
/* best normalised correlation of one zone, split in tiles that may each move a little */
function zone(a,b,z){const X=z[0]*VW|0,Y=z[1]*VH|0,Wd=z[2]*VW|0,Hh=z[3]*VH|0,tw=Wd/Math.max(1,Math.round(Wd/80))|0,th=Math.min(Hh,Hh/Math.max(1,Math.round(Hh/44))|0);let sum=0,wt=0;
 for(let ty=Y;ty+th<=Y+Hh+1;ty+=th)for(let tx=X;tx+tw<=X+Wd+1;tx+=tw){let best=-1,en=0;
  for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){let s=0,p=0,q=0;for(let y=ty;y<ty+th;y++){const yy=y+dy;if(yy<0||yy>=VH||y>=VH)continue;for(let x=tx;x<tx+tw;x++){const u=a[yy*VW+Math.max(0,Math.min(VW-1,x+dx))],v=b[y*VW+x];s+=u*v;p+=u*u;q+=v*v}}
   const c=s/(Math.sqrt(p*q)+1e-6);if(c>best)best=c;en=q}
  const w=Math.sqrt(en/(tw*th));sum+=best*w;wt+=w}
 return wt?sum/wt:0}
function verify(a,b){const o={};for(const k in ZONES)o[k]=zone(a,b,ZONES[k]);return o}
Object.assign(E,{VW,VH,prep,verify});
})(typeof module!=='undefined'?module.exports:self);
