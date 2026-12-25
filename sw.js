self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method==='POST'&&url.pathname.endsWith('/share')){
    e.respondWith((async()=>{
      const file=(await e.request.formData()).get('image');
      if(file)await (await caches.open('shared')).put('file',new Response(file));
      return Response.redirect('./?shared=1',303);
    })());
  }
});
