// Builds data/cards.json and data/index.bin from TCGdex (plus pokemontcg.io images where TCGdex has none).
// Existing rows are reused, so a weekly run only downloads images of new cards.
const fs=require('fs'),path=require('path'),sharp=require('sharp');
const ROOT=fs.existsSync(path.join(__dirname,'../engine.js'))?path.join(__dirname,'..'):path.join(__dirname,'../site');
const {Engine:E}=require(ROOT+'/engine.js');const D=ROOT+'/data/',CACHE=process.env.IMG_CACHE;
const get=async(u,json)=>{for(let i=0;;i++)try{const r=await fetch(u);if(r.status===404||r.status===403)return null;if(!r.ok)throw Error(r.status+' '+u);return json?await r.json():Buffer.from(await r.arrayBuffer())}catch(e){if(i>=4)throw e;await new Promise(r=>setTimeout(r,1000*2**i))}};
const pool=async(l,f,n=8)=>{let i=0;await Promise.all(Array.from({length:n},async()=>{while(i<l.length)await f(l[i++])}))};
const ALT={'sm3.5':'sm35','sm7.5':'sm75','swsh12.5gg':'swsh12pt5gg','swsh4.5sv':'swsh45sv',swsh9tg:'swsh9tg',swsh10tg:'swsh10tg',swsh11tg:'swsh11tg',swsh12tg:'swsh12tg',svp:'svp',smp:'smp',hgssp:'hsp',ecard2:'ecard2',ecard3:'ecard3',pop6:'pop6',sve:'sve'};
const API='https://api.tcgdex.net/v2/';
(async()=>{fs.mkdirSync(D,{recursive:true});
 const old={};if(fs.existsSync(D+'cards.json')){const c=JSON.parse(fs.readFileSync(D+'cards.json')),b=fs.readFileSync(D+'index.bin');c.rows.forEach((k,i)=>{const x=c.cards[k];old[c.sets[x[0]][1]+'|'+c.sets[x[0]][0]+'|'+x[1]]={v:b.subarray(i*E.DIM,(i+1)*E.DIM),f:x[3]}})}
 const dex={en:{},ja:{}},jobs=[];for(let d=1;d<=1025;d++)for(const l of['en','ja'])jobs.push([l,d]);
 await pool(jobs,async([l,d])=>{for(const c of await get(`${API}${l}/cards?dexId=eq:${d}`,1)||[])(dex[l][c.id]??=[]).push(d)});
 const pocket=new Set((await get(API+'en/series/tcgp',1)).sets.map(s=>s.id)),out={built:new Date().toISOString().slice(0,10),dim:E.DIM,sets:[],cards:[],rows:[],names:{}},todo=[],vec=[];
 for(const l of['en','ja']){const sets=(await get(API+l+'/sets',1)).filter(s=>l==='ja'||!pocket.has(s.id)),by={};sets.forEach(s=>by[s.id]=s);const idx={};
  for(const c of await get(API+l+'/cards',1)){const s=by[c.id.slice(0,c.id.length-c.localId.length-1)];if(!s)continue;
   if(!(s.id in idx)){idx[s.id]=out.sets.length;out.sets.push([s.id,l,s.name,s.cardCount?.official||0,s.cardCount?.total||0,''])}
   const S=out.sets[idx[s.id]],m=c.image&&c.image.match(/net\/\w+\/([^/]+)\/([^/]+)\/([^/]+)$/),x=[idx[s.id],c.localId,c.name,0,...(dex[l][c.id]||[])],k=out.cards.length;out.cards.push(x);
   if(l==='en'&&x.length===5){const n=out.names[x[4]];if(!n||c.name.length<n.length)out.names[x[4]]=c.name}
   if(m){S[5]=m[1]+'/'+m[2]}
   const o=old[l+'|'+s.id+'|'+c.localId];if(o){x[3]=o.f;vec[k]=o.v;continue}
   if(m)todo.push([k,c.image+'/low.webp',1,`${l}_${c.id}`]);else if(l==='en'&&ALT[s.id])todo.push([k,`https://images.pokemontcg.io/${ALT[s.id]}/${c.localId.replace(/^0+/,'')}.png`,2,`${l}_${c.id}`])}}
 let bad=0;console.log('cards',out.cards.length,'reused',vec.filter(Boolean).length,'to index',todo.length);
 await pool(todo,async([k,u,f,n])=>{let b=null;for(const e of['.webp','.png']){const p=CACHE&&path.join(CACHE,n.replace(/[^\w.-]/g,'_')+e);if(p&&fs.existsSync(p))b=fs.readFileSync(p)}
  try{b??=await get(u);if(!b)throw 0;const{data,info}=await sharp(b).flatten({background:'#888'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});if(info.width>info.height)throw 0;const q=E.quant(E.describe(data,info.width,info.height));vec[k]=Buffer.from(q.buffer,q.byteOffset,q.length);out.cards[k][3]=f}catch{bad++}},12);
 const bufs=[];out.cards.forEach((c,k)=>{if(vec[k]){out.rows.push(k);bufs.push(vec[k])}});
 out.alt=ALT;fs.writeFileSync(D+'index.bin',Buffer.concat(bufs));fs.writeFileSync(D+'cards.json',JSON.stringify(out));console.log('indexed',out.rows.length,'failed',bad)})()
