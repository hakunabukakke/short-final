// Keeps a whole copy of the game on the phone, so that it opens without internet. Only where the page says so (the website does, elsewhere this stays off).
// The copy is swapped in one go once every file is here and checked; until then the old one stays.
const KEEP = 'short-final-offline', tag = document.querySelector('meta[name=offline]'), V = +(/\/js(\d+)\//.exec(import.meta.url) || [])[1] || 0;
export const offline = { on: !!(tag && V && 'serviceWorker' in navigator && 'caches' in window && window.crypto && crypto.subtle), ready: false, pct: 0, busy: false, why: '', watch: new Set(), onReady: null, next: 0, onNext: null };
export const version = V > 3 ? '13.' + (V - 2) : ''; // as it is called in the release notes
const root = tag ? new URL(tag.content, document.baseURI).href : '', key = k => root + 'keep/' + k, MAP = root + 'keep/map', tell = () => { for (const f of offline.watch) f(); }; let tries = 0;
const sum = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
async function have(c) { const r = await c.match(MAP), m = r ? await r.json() : null; if (!m) return null; const K = new Set((await c.keys()).map(q => q.url)); return { m, K, whole: Object.values(m.files).every(k => K.has(key(k))) }; }
async function grab(p, k, more) { for (const cache of ['default', 'reload']) { const r = await fetch(root + p, { cache }); if (!r.ok) continue; let b, n = 0; if (r.body && r.body.getReader) { const R = r.body.getReader(), L = []; for (;;) { const { done, value } = await R.read(); if (done) break; L.push(value); n += value.length; more(value.length); } b = await new Blob(L).arrayBuffer(); } else b = await r.arrayBuffer(); if (await sum(b) === k) return new Response(b, { headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream' } }); more(-n); } throw new Error('not the file it should be: ' + p); }
// What lets the page open without signal. Asked for in the first moment (index.html does it too): on a phone a game that was open for only a few seconds must have it already.
export const setUp = () => navigator.serviceWorker.register(root + 'sw.js', { scope: root });
export async function keepCopy() {
  if (!offline.on || offline.busy) return; offline.busy = true; offline.why = ''; tell();
  try {
    await setUp(); const c = await caches.open(KEEP), h = await have(c); offline.ready = !!(h && h.whole); tell(); // an older copy is a copy too
    if (navigator.onLine === false) throw new Error('no signal');
    const l = await (await fetch(root + 'offline.json', { cache: 'no-store' })).json(); if (l.v < V) { offline.why = 'late'; return; } // a newer one than this is out: fetch it whole, so that the next start has it however bad the line is
    if (!(h && h.whole && h.m.v === l.v)) {
      const K = new Set((await c.keys()).map(q => q.url)), F = Object.entries(l.files), all = F.reduce((s, f) => s + f[1][1], 0); let got = 0;
      const say = () => { const q = Math.min(99, Math.max(0, Math.floor(got / all * 100))); if (q !== offline.pct) { offline.pct = q; tell(); } }; // counted as it comes in, so that a big file on a slow line does not look stuck
      const next = async () => { for (let f; (f = F.shift());) { const [p, [k, n]] = f; let part = 0; if (!K.has(key(k))) { await c.put(key(k), await grab(p, k, v => { part += v; got += v; say(); })); K.add(key(k)); } got += n - part; say(); } };
      await Promise.all([next(), next(), next()]); // three at a time
      const files = Object.fromEntries(Object.entries(l.files).map(([p, f]) => [p, f[0]])); await c.put(MAP, new Response(JSON.stringify({ v: l.v, files }), { headers: { 'content-type': 'application/json' } }));
      const use = new Set([MAP, ...Object.values(files).map(key)]); for (const q of await c.keys()) if (!use.has(q.url)) await c.delete(q);
      const first = !h; offline.pct = 100; offline.ready = true; tries = 0; if (first && l.v === V && offline.onReady) offline.onReady();
    }
    if (l.v > V && offline.next !== l.v) { offline.next = l.v; tell(); if (offline.onNext) offline.onNext(); }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // asks the phone not to tidy it away, saves included
  } catch (e) { offline.why = 'net'; if (navigator.onLine !== false && tries < 6) setTimeout(keepCopy, 4000 * ++tries); } finally { offline.busy = false; tell(); }
}
// After the start has settled, and not over a connection that asks to be spared.
export function startOffline() { if (!offline.on) return; const c = navigator.connection; setUp().catch(() => {}); setTimeout(() => { if (!(c && c.saveData)) keepCopy(); }, 2500); addEventListener('online', () => { if (offline.why === 'net') setTimeout(keepCopy, 3000); });
  // The phone cuts a download off when the game goes to the background: carry on when it is back.
  // And look for a new version then, and now and again while it is open.
  let last = Date.now(); const again = () => { if (document.hidden || c && c.saveData || offline.next || Date.now() - last < 120000) return; last = Date.now(); keepCopy(); }; setInterval(again, 600000);
  addEventListener('visibilitychange', () => { if (document.hidden) return; if (offline.why === 'net') { tries = 0; setTimeout(keepCopy, 1500); } else setTimeout(again, 1500); });
}
