// Always asks the network first, so updates arrive at once. The copy kept here is only for when there is no signal.
const KEEP = 'home-quarter';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(r).then(a => { if (a.ok) { const c = a.clone(); e.waitUntil(caches.open(KEEP).then(k => k.put(r, c))); } return a; }).catch(() => caches.open(KEEP).then(k => k.match(r, { ignoreSearch: true })).then(a => a || Response.error())));
});
