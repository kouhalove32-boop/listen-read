// App shell: served from a cache named after VERSION, so every file comes from the same release.
// A new version is downloaded in the background and waits until the user accepts it (src/update.js).
// Data: network first (falls back to cache offline). Audio: cached by the page itself.
// VERSION is a hash of the shell. After editing any shell file run: node tools/stamp_sw.mjs
const VERSION='19636ef1fd';
const CACHE='lr-shell-'+VERSION;
const SHELL=['./','index.html','src/parser.js','src/update.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png',
  'fonts/literata-latin-400-normal.woff2','fonts/literata-latin-600-normal.woff2','fonts/ibm-plex-mono-latin-500-normal.woff2'];
const DATA=['data/problems.json','audio/voices.json'];
const SHELL_URLS=new Set(SHELL.map(p=>new URL(p,self.registration.scope).href));
self.addEventListener('install',e=>{e.waitUntil((async()=>{
  // cache:'reload' skips the browser's HTTP cache. A failed download fails the install, and the old version stays.
  const c=await caches.open(CACHE);
  await c.addAll([...SHELL,...DATA].map(p=>new Request(p,{cache:'reload'})));
  // Pages of the old network-first worker have no update notice, so take over from it at once.
  if(await caches.has('lr-shell-v2'))await self.skipWaiting();
})())});
self.addEventListener('message',e=>{if(e.data==='skipWaiting')self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('lr-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  if(/\/audio\/[^/]+\/[^/]+\.(mp3|json)$/.test(u.pathname))return; // page handles audio caching
  e.respondWith((async()=>{
    const c=await caches.open(CACHE);
    if(SHELL_URLS.has(u.origin+u.pathname)){
      const hit=await c.match(e.request,{ignoreSearch:true});
      if(hit)return hit;
    }
    try{
      const r=await fetch(e.request);
      if(r.ok){const copy=r.clone();e.waitUntil(c.put(e.request,copy).catch(()=>{}))}
      return r;
    }catch(err){
      const hit=await c.match(e.request,{ignoreSearch:true})||(e.request.mode==='navigate'&&await c.match('index.html'));
      if(hit)return hit;
      throw err;
    }
  })());
});
