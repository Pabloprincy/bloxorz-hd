const prefix='umbra-forja-', key=prefix+'3';
const files=['./index.html','./eclipse.png','./atlas.png','./manifest.webmanifest'];
self.oninstall=e=>e.waitUntil((async()=>{
 const cache=await caches.open(key);
 await cache.addAll(files.map(p=>new Request(new URL(p,self.location),{cache:'reload'})));
 await self.skipWaiting();
})());
self.onactivate=e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==key)await caches.delete(k);
 await self.clients.claim();
})());
self.onfetch=e=>{
 const url=new URL(e.request.url);
 if(e.request.method!=='GET'||!url.href.startsWith(self.registration.scope))return;
 const path=url.pathname.slice(new URL(self.registration.scope).pathname.length)||'index.html';
 if(!files.includes('./'+path))return;
 e.respondWith((async()=>{
  const cache=await caches.open(key);
  return await cache.match('./'+path)||fetch(e.request);
 })());
};
