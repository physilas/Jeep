const CACHE='rubicon-v0.3.1';
const FILES=['./','./index.html','./style.css','./game.js','./vehicle-spec.js','./expedition-world.js','./gl-renderer.js','./manifest.webmanifest','./icon.png','./terrain-materials.webp'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(url=>new Request(url,{cache:"reload"}))))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('rubicon-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('message',e=>{if(e.data==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.location.origin)||new URL(e.request.url).pathname.endsWith('/version.json'))return;
 const url=new URL(e.request.url); if(url.pathname.endsWith('/sw.js'))return;
 e.respondWith(caches.open(CACHE).then(async c=>{const hit=await c.match(e.request,{ignoreSearch:true});if(hit)return hit;try{const res=await fetch(e.request);return res;}catch(err){if(e.request.mode==='navigate')return c.match('./index.html');throw err;}}));
});
