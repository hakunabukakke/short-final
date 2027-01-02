// Opens from the copy kept on the phone. With signal it takes the newest page first, for up to 1.5 seconds, so updates arrive at once.
const CACHE = 'fuel-converter-2', WAIT = 1500;
const FILES = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('fuel-converter-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
// Only keeps the page if it is really ours, not a wifi sign-in page.
async function newest(c) {
  const r = await fetch('./', { cache: 'no-cache' }); if (!r.ok || r.redirected) throw 0;
  if (!(await r.clone().text()).includes('<title>Fuel converter')) throw 0;
  await c.put('./', r.clone()); return r;
}
async function page(req) {
  const c = await caches.open(CACHE), old = await c.match('./');
  if (!old) return fetch(req);
  if (navigator.onLine === false) return old;
  return Promise.race([newest(c).catch(() => old), new Promise(r => setTimeout(() => r(old), WAIT))]);
}
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return;
  e.respondWith(r.mode === 'navigate' ? page(r) : caches.open(CACHE).then(c => c.match(r, { ignoreSearch: true })).then(a => a || fetch(r)));
});
