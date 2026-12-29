const V='v1';
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
/* big fixed files come from the cache; everything else from this site is fetched fresh and kept for offline use */
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
 e.respondWith((async()=>{const c=await caches.open(V),big=u.pathname.includes('/vendor/');if(big){const h=await c.match(e.request);if(h)return h}
  try{const r=await fetch(e.request);if(r.ok)c.put(e.request,r.clone());return r}catch(x){const h=await c.match(e.request,{ignoreSearch:true});if(h)return h;throw x}})())});
