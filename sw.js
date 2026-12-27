// Opens Short Final without internet from the copy that js/offline.js keeps. With signal the newest page comes first, so updates arrive at once.
const KEEP = 'short-final-offline', MAP = 'keep/map', WAIT = 4000; let mem = null;
const scope = () => self.registration.scope, key = k => scope() + 'keep/' + k;
async function map(fresh) { if (mem && !fresh) return mem; try { const r = await (await caches.open(KEEP)).match(scope() + MAP); mem = r ? await r.json() : null; } catch (e) { mem = null; } return mem; }
async function kept(p) { const m = await map(), k = m && m.files[p]; return k ? (await caches.open(KEEP)).match(key(k)) : undefined; }
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
// The page from the internet, but only if it is really ours (not a wifi sign-in page) and the program it asks for can be had too.
async function newest(m) {
  const r = await fetch(scope() + 'index.html', { cache: 'no-cache' }); if (!r.ok || r.redirected) throw 0; const t = await r.text(), v = /js(\d+)\/main\.js/.exec(t); if (!v || !t.includes('<title>Short Final')) throw 0;
  if (+v[1] !== m.v) { const j = await fetch(scope() + 'v13/js' + v[1] + '/main.js', { cache: 'no-cache' }); if (!j.ok || !/javascript/.test(j.headers.get('content-type') || '')) throw 0; }
  return new Response(t, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
async function page(req) {
  const m = await map(true), old = m && await kept('index.html'); if (!old) return fetch(req); if (self.navigator && navigator.onLine === false) return old;
  return Promise.race([newest(m).catch(() => old), new Promise(r => setTimeout(() => r(old), WAIT))]);
}
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || !r.url.startsWith(scope())) return; const p = r.url.slice(scope().length).split('#')[0];
  if (r.mode === 'navigate') { if (/^(index\.html)?(\?.*)?$/.test(p)) e.respondWith(page(r)); return; }
  if (!/^(v13\/|icon-|manifest)/.test(p) || r.cache === 'reload' || r.cache === 'no-store') return;
  e.respondWith(kept(p).then(a => a || fetch(r)));
});
