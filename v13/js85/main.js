import { everybody, withJets } from './sim/util.js';
import { Game } from './sim/game.js';
import { UI } from './ui/ui.js';
import { AudioEngine } from './audio.js';
import { Renderer, housed } from './render/renderer.js';
import { ToolState, bindInput } from './input.js';
import { view, mount, setForce, onView } from './view.js';
import { AIRCRAFT, ITEMS, AIRLINES, SPECIAL_OPERATORS, isHangar } from './config.js';
import { centreOf } from './sim/geom.js';
import { Area, ICAO } from './area.js';
import { topsSheet } from './ui/icons.js';
import { offline, startOffline } from './offline.js';
import { FIELDS, fieldFile, STORY, SANDBOX, MAX, modeOf } from './fields.js';
import { era, ERAS, eraYear } from './eras.js';
import { seasonOf, moneyS } from './ui/dom.js';

const MINE = 'shortfinal.save.v1', SLOT = 'shortfinal.slot.v1', SKEY = 'shortfinal.settings.v1', VKEY = 'shortfinal.view.v1', $ = id => document.getElementById(id);
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };

const app = {
  touch: matchMedia('(pointer: coarse)').matches, game: null, follow: 0, fling: null, settings: { volume: .5, news: true, pauseAlerts: false, labels: true, sideways: false },
  unfollow() { if (this.follow) { this.follow = 0; this.renderer.overlay.sel = this.renderer.overlay.selId = null; } },
  act(name, ...a) { const g = this.game; if (typeof g[name] !== 'function') return { ok: false, reason: 'Not available' }; let r; try { r = g[name](...a); } catch (e) { console.error(name, e); r = { ok: false, reason: 'That did not work' }; } if (r && r.ok === false && r.reason) { r.reason = r.reason.replace('Opens at level', 'Opens at class'); this.audio.play('error'); } this.dirty = true; return r; },
  middle() { return this.renderer.toWorld(view.W / 2, view.H * (view.mode === 'phone' ? .42 : .5)); },
  get tops() { return topsSheet(); },
  // an aircraft still up in the sky is on the area map, everything else is here
  focus(x, y, id) { const a = id && everybody(this.game.state).find(a => a.id === id); if (a && (a.far || a.phase === 'inbound' || a.phase === 'hold' || a.phase === 'goaround' && !(a.cw && a.x > -4 && a.y > -4 && a.x < 100 && a.y < 100) || a.phase === 'approach' && a.u < -16 || a.phase === 'climb' && a.z > 5)) { this.area.open(id); this.area.follow = id; return; } this.area.close(); this.renderer.centre(x, y); if (view.mode === 'phone') this.renderer.cam.y += 90 * this.renderer.view.dpr / this.renderer.cam.s; this.follow = id || 0; this.fling = null; if (!id) this.ping = { x, y, t: 1.6 }; },
  tap(cx, cy) {
    const R = this.renderer, st = this.game.state, bay = this.ui.bay.man && this.ui.bay; let best = 0, bd = 1e9;
    if (bay) for (const [id, t] of this.tags || []) { if (!t.up || t.X === undefined) continue; const dx = Math.abs(cx - t.X) - t.W / 2, dy = Math.max(t.Y - t.H - cy, cy - t.Y); if (dx < 7 && dy < 7) { const d = Math.max(dx, dy, 0); if (d < bd) { const a = st.aircraft.find(a => a.id === id); if (a) { bd = d; best = a; } } } }   // the name plate is as good as the airplane
    for (const a of everybody(st)) { if (a.visible === false || a.x === undefined || a.inH) continue; const [sx, sy] = R.toScreen(a.x, a.y, a.z + .15), r = Math.max(20, AIRCRAFT[a.type].len / 18 * 26 * R.cam.s / R.view.dpr), d = Math.hypot(sx - cx, sy - cy); if (d < r && d < bd) { bd = d; best = a; } }
    const [x, y] = R.toWorld(cx, cy), tx = Math.floor(x), ty = Math.floor(y); this.audio.play('click'); this.tapped = 0;
    if (bay && !(best && !this.game._ac.has(best.id))) { if (best) bay.pick(best.id); else bay.drop(); return; }   // working the tower: an airplane opens its strip, and a miss opens nothing
    if (best) { const info = this.game.inspect(best.x, best.y, best.id) || null; R.overlay.selId = best.id; this.ui.showInspect(info && info.kind === 'aircraft' ? info : { ...(info || {}), kind: 'aircraft', id: best.id, title: best.callsign || best.flight, lines: info ? info.lines : [], actions: [] }); return; }
    R.overlay.selId = null; const o = R.pick(st, cx, cy), mid = o && centreOf(o), info = o ? this.game.inspect(mid[0], mid[1]) : this.game.inspect(x, y); this.tapped = o ? o.id : 0; this.ui.showInspect(info || null);
  },
};
window.__app = app;
// Auto starts with everything and takes a step down when the phone cannot keep up; the others stay as chosen.
const GFX = { high: 0, medium: 1, low: 2 };
app.graphics = function () { this.auto = !(this.settings.gfx in GFX); this.step_ = GFX[this.settings.gfx] || 0; this.renderer.setQuality(this.step_); };

async function boot() {
  const bar = $('bar'), msg = $('loadmsg'), cv = $('map');
  try { Object.assign(app.settings, JSON.parse(store.get(SKEY) || '{}')); } catch (e) {}
  mount($('stage'), app.settings.sideways === true);
  try { app.renderer = new Renderer(cv); app.graphics(); } catch (e) { msg.textContent = 'This game needs WebGL 2, which this browser does not offer. Try a current version of Safari, Chrome, Edge or Firefox.'; return; }
  try { await app.renderer.load('assets/', p => { bar.style.width = Math.min(100, p * 100).toFixed(0) + '%'; }); }
  catch (e) { console.error(e); msg.textContent = 'The artwork did not finish loading. Check your connection and reload the page.'; return; }
  app.audio = new AudioEngine(); app.audio.setVolume(app.settings.volume); app.audio.setMusic(app.settings.music ?? .5);
  const hot = window.claude && window.claude.hot; let snap = hot && hot.data; if (hot && hot.ready) await Promise.race([new Promise(r => hot.ready(d => { snap = d; r(); })), new Promise(r => setTimeout(r, 800))]);
  let slot = (snap && snap.slot) ?? store.get(SLOT) ?? '', ask = null; try { ask = new URLSearchParams(location.search).get('airport'); if (ask !== null) history.replaceState(null, '', location.pathname + location.hash); } catch (e) {} // ?airport=mesa opens a ready-made one, ?airport=1928 the career
  for (const k of ['cyyc', 'cyeg', 'cyqf']) for (const e of ['', '.at', '.sum']) store.del(MINE + '.' + k + e); /* airports that came with the game before */ if (!snap && store.get(MINE + '.maps') !== '2') { for (const k in FIELDS) for (const e of ['', '.at', '.sum']) store.del(MINE + '.' + k + e); store.set(MINE + '.maps', '2'); } /* laid out anew in 13.82 */
  if (!isSlot(slot)) slot = ''; ask = ask && ask.toLowerCase(); if (ask === '1928') ask = STORY; if (ask !== STORY && !(ask in FIELDS)) ask = null; const have = app.runs(), there = ask && have.find(r => r.mode === ask); let game = null, fresh = false, full = null, made = false;
  if (there) { slot = there.id; if (snap && (snap.slot || '') !== slot) snap = null; } else if (ask && have.length >= MAX) full = ask; else if (ask) try { game = await app.make(ask); made = true; slot = app.free(); snap = null; } catch (e) { console.warn(e); ask = null; }   // a link starts a new game there, or goes on with the one that is running
  snap = snap && snap.save || null; if (!game && !snap && !store.get(keyOf(slot)) && have.length) slot = have[0].id; const local = made ? null : store.get(keyOf(slot)); app.bootAt = made ? 0 : +store.get(keyOf(slot) + '.at') || 0;
  for (const s of [snap, local]) { if (!s || game) continue; try { const o = typeof s === 'string' ? JSON.parse(s) : s; game = Game.load(o); if (slot in FIELDS) game.x.map = slot; if (o.held) game.setSpeed(o.held); } catch (e) { console.warn('save not readable', e); } }
  if (!game) { game = starter(); fresh = true; slot = app.free(); } app.slot = slot; if (!fresh) store.set(SLOT, slot);
  for (const o of Object.values(game.state.objects)) { const q = housed(o); if (app.renderer.late(q)) app.renderer.ready(q.type + '_r' + (q.rot || 0)); }
  if (game.state.aircraft.some(a => !app.renderer.ready(a.type)) || era.id && !app.renderer.ready(era.planes[0])) { msg.textContent = 'Fetching the big ones'; await Promise.race([app.renderer.rest.then(() => Promise.all([...game.state.aircraft.map(a => a.type), ...(era.planes || [])].map(a => { const s = app.renderer.atlas.sprites[a + '@0']; return s && app.renderer.atlas.want(s.page); }))), new Promise(r => setTimeout(r, 9000))]); }
  app.menu = full || !ask && !snap && (fresh || Date.now() - app.bootAt > 300000);   // the menu first, unless a link says where to go or the phone only dropped the page for a moment
  app.game = game; app.fresh = fresh; app.tool = new ToolState(app); if (hot && hot.snapshot) hot.snapshot(() => ({ save: app.fresh ? null : app.game.save(), slot: app.slot }));
  app.ui = new UI($('ui'), {
    game: () => app.game, act: (n, ...a) => app.act(n, ...a), tool: app.tool, area: () => app.area, overlay: () => app.renderer && app.renderer.overlay, focus: (x, y, id) => app.focus(x, y, id), following: () => app.area && app.area.on ? app.area.follow : app.follow, unfollow: () => { app.unfollow(); if (app.area) app.area.follow = 0; }, audio: app.audio, saveNow: () => app.save(true), settings: app.settings, fresh: () => app.fresh, runs: () => app.runs(), begin: (mode, o, over) => app.begin(mode, o, over), drop: id => app.drop(id), shown: () => { if (app.owed) { const t = app.owed; app.owed = 0; app.away(t); } },
    setSetting(k, v) { app.settings[k] = v; store.set(SKEY, JSON.stringify(app.settings)); if (k === 'volume') app.audio.setVolume(v); if (k === 'music') app.audio.setMusic(v); if (k === 'sideways') setForce(v === true); if (k === 'gfx') app.graphics(); },
    exportSave: () => app.exportSave(), importSave: (t, over) => app.importSave(t, over),
    slot: () => app.slot, fly: id => app.fly(id),
    aircraftIcon: (type, w, h, c1, c2) => { const L = Object.values(AIRLINES).find(a => a.types.includes(type)) || SPECIAL_OPERATORS[type] || {}; return app.renderer.atlas.icon(type + '@2', w, h, c1 || L.c1, c2 || L.c2); },
    itemIcon: (id, w, h) => { const it = ITEMS[id], P = app.renderer.paver, n = it && (id === 'taxi_g' || id === 'tarmac' || id === 'brick' || id === 'flowers' || id === 'lawn' ? P.sample(id) : id === 'letters' ? 'g_grass_0' : it.cat === 'stands' ? `g_${id}_r1` : it.tool === 'place' ? id + (it.rots > 1 ? '_r1' : '_r0') : { taxi: 'g_taxi_5', road: 'g_road_15', apron: 'g_apron_0', runway: 'g_rwy_0_n09', trees: 's_3' }[id]); return n ? app.renderer.atlas.icon(n, w, h) : null; },
  });
  app.renderer.onThunder = () => setTimeout(() => app.audio.play('thunder'), 700);
  app.area = new Area(app, $('area')); app.start(game, true); if (app.menu) full ? app.ui.title.open('full', 'setup', full) : app.ui.title.open(); else if (made) app.save(); bindInput(app, cv); $('load').remove(); document.body.classList.add('on');
  let last = performance.now(), slow = 1, frames = 0, touched = last; for (const e of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'wheel', 'keydown', 'resize', 'orientationchange']) addEventListener(e, () => { touched = performance.now(); }, { capture: true, passive: true });
  // How many pictures a second are worth the battery: all of them under a finger, half while watching, all again while something fast is in sight, a few when nothing moves.
  app.pace = now => {
    if (now - touched < 1100 || app.fling || app.area && app.area.fling || app.ping) return app.renderer.lean > 1 ? 40 : 60; const st = app.game.state; if (st.speed && !app.area.on && app.renderer.time - (app.renderer.fast ?? -9) < .4) return 60; /* somebody lands or takes off in sight */ const w = st.weather.kind, u = app.ui; if (st.speed || u.board && u.board.el.isConnected) return 30; return !app.area.on && (w === 'rain' || w === 'snow' || w === 'storm') ? 20 : 8;
  };
  const loop = now => {
    requestAnimationFrame(loop); if (document.hidden) return; const fps = app.pace(now), real = (now - last) / 1000; if (real < 1 / fps - .004) return; last = now; const dt = Math.min(real, .1);
    try { app.step(dt); } catch (e) { app.errs = (app.errs || 0) + 1; if (app.errs < 5) console.error(e); }
    if (app.auto && fps === 30 && ++frames > 60 && real < .5) { slow = slow * .97 + real * 30 * .03; if (slow > 1.4 && app.step_ < 2 && frames > 240) { app.renderer.setQuality(++app.step_); slow = 1; frames = 60; } } // it cannot even manage thirty
  };
  requestAnimationFrame(loop); setInterval(() => { if (!document.hidden) app.save(); }, 20000); addEventListener('visibilitychange', () => { if (document.hidden) { app.hid = Date.now(); app.save(); } else { app.away(app.hid); app.hid = 0; wake(); } }); if (!fresh) app.away(app.bootAt); addEventListener('pageshow', e => { if (e.persisted) wake(); });
  // Back from the background. If the pictures cannot be brought back the page starts over from the save made on the way out, at most once a minute.
  const R = app.renderer, again = () => { const t = +store.get(MINE + '.re') || 0; if (document.hidden || Date.now() - t < 60000) return; store.set(MINE + '.re', String(Date.now())); app.save(); location.reload(); };
  const watch = () => { setTimeout(() => { if (R.gl.isContextLost()) again(); }, 5000); setTimeout(() => { if (!R.ok) again(); }, 20000); }, wake = () => { touched = performance.now(); R.check(); if (!R.ok || R.gl.isContextLost()) watch(); }; R.onBlank = again; cv.addEventListener('webglcontextlost', watch);
  addEventListener('pagehide', () => app.save()); cloud(); offline.onReady = () => app.ui.toast('Saved to your phone. The game now opens without internet.', 'good'); offline.onNext = () => app.ui.newVersion(); if (offline.on) app.ui.savingNote(offline); startOffline();
}

// The whole airport as one line of text, to carry it to another browser or a fresh Home Screen icon.
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }, pipe = async (u, S) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(S)).arrayBuffer());
app.exportSave = async function () { const s = new TextEncoder().encode(JSON.stringify(this.game.save())); try { return 'SF1.' + b64(await pipe(s, new CompressionStream('deflate-raw'))); } catch (e) { return 'SF0.' + b64(s); } };
app.importSave = async function (text, over) {
  try {
    const m = /SF([01])\.([A-Za-z0-9+/=\s]+)/.exec(String(text || '')); if (!m) return { ok: false, reason: 'That is not a save code. It is long, and starts with SF1.' }; let u = Uint8Array.from(atob(m[2].replace(/\s/g, '')), c => c.charCodeAt(0)); if (m[1] === '1') u = await pipe(u, new DecompressionStream('deflate-raw'));
    const j = JSON.parse(new TextDecoder().decode(u)); if (j.app !== 'short-final') throw new Error('not a save'); const no = this.room(over); if (no) return no; this.enter(Game.load(j), over); this.ui.title.close(true); return this.save(true) ? { ok: true } : { ok: false, reason: 'Storage is full, so this airport cannot be saved.' };
  } catch (e) { console.warn('code not readable', e); return { ok: false, reason: 'The code is damaged or cut short. Copy it again, all of it.' }; }
};

// Three games can be running, of any kind. Each has a place with a save of its own: '', g2, g3 and so on; before 13.83 the places were called after what was in them.
const keyOf = slot => MINE + (slot ? '.' + slot : ''), viewOf = slot => VKEY + (slot ? '.' + slot : ''), OLD = [STORY, SANDBOX, ...Object.keys(FIELDS)], PLACES = ['', ...Array.from({ length: 12 }, (_, i) => 'g' + (i + 2))], isSlot = s => PLACES.includes(s) || OLD.includes(s);
const sumOf = g => { const st = g.state, q = seasonOf(st); return { mode: modeOf(st, g.x), name: st.name, when: `${q.name} ${q.day}, ${st.era ? eraYear(q) : 'year ' + q.year}`, money: moneyS(st.cash) }; };
// Every game that is running, the last one played first. A few words about each are kept next to its save, so nobody has to unpack that.
app.runs = function () {
  const L = []; for (const id of [...PLACES, ...OLD]) {
    if (this.game && id === this.slot) { if (!this.fresh) L.push({ id, at: Date.now(), ...sumOf(this.game) }); continue; }
    const k = keyOf(id), at = +store.get(k + '.at') || 0; let t = null; try { t = JSON.parse(store.get(k + '.sum') || 'null'); } catch (e) {} const raw = store.get(k); if (!raw) { if (!id && this.mine) L.push({ id, at: this.mine.at, mode: '', name: 'Your airport' }); continue; }
    if (!t) try { const j = JSON.parse(raw); t = { name: j.state.name, mode: id in FIELDS ? id : modeOf(j.state, j.x) }; } catch (e) { t = { name: 'Saved airport' }; } L.push({ mode: OLD.includes(id) ? id : '', ...t, id, at });
  } return L.sort((a, b) => b.at - a.at);
};
app.free = function () { const R = this.runs(); return PLACES.find(p => !R.some(r => r.id === p)) || ''; };
app.erase = function (id) { for (const e of ['', '.at', '.sum']) store.del(keyOf(id) + e); store.del(viewOf(id)); if (id) return; this.mine = null; this.rowAt = 0; store.set(MINE + '.gone', String(Date.now())); if (this.row) this.row.set({ save: null, at: Date.now() }).catch(() => {}); };
// A new game: on a bare field, in 1928, or at one of the ready-made airports on its first morning.
app.make = async function (mode, o = {}, first) {   // first: what has to be done for the airport that is open before this one is built, since the year, the region and the calendar belong to one game at a time
  let t = null; if (mode in FIELDS) { const r = await fetch(fieldFile(mode)); if (!r.ok) throw new Error('airport ' + r.status); t = await r.json(); } if (first) first();
  const seed = (Math.random() * 1e9) | 0; if (mode === STORY) return new Game({ seed, era: Object.keys(ERAS)[0], name: 'Prairie Field', icao: 'CYPF' });
  if (mode in FIELDS) { const g = Game.load(t); g.x.rng = seed; g.x.map = mode; return g; }
  return new Game({ seed, name: o.name || 'Short Final', icao: o.icao || 'CYSF', region: o.region, start: mode === SANDBOX ? 'free' : o.start || 'field', purse: o.purse });
};
// What the open airport earned while the game was closed belongs to that one, also when the player goes straight on to another.
app.settle = function () { const t = this.owed; this.owed = 0; if (t > 0 && !this.fresh) this.game.whileAway((Date.now() - t) / 3600000); };
// Is there room for one more? over: the one that makes way.
app.room = function (over) { if (over === undefined && this.runs().length >= MAX) return { ok: false, full: true, reason: 'You have three games running. Load the code from the main menu, where you can choose the one that makes room.' }; this.settle(); return !this.fresh && over !== this.slot && !this.save(true) ? { ok: false, reason: 'The airport that is open could not be saved first. Storage may be full.' } : null; };
app.enter = function (g, over) { const to = over === undefined ? this.free() : over; if (over !== undefined) this.erase(over); this.slot = to; store.set(SLOT, to); this.fresh = false; this.ui.held = 0; this.start(g); };
app.begin = async function (mode, o, over) {
  if (this.flying) return { ok: false, reason: 'One moment' }; this.flying = true;
  try {
    let g, no = null, got = false; try { g = await this.make(mode, o, () => { got = true; no = this.room(over); if (no) throw new Error('no room'); }); } catch (e) { if (no) return no; if (got) throw e; return { ok: false, reason: 'That airport could not be fetched. Check your connection.' }; }
    this.enter(g, over); return this.save() ? { ok: true } : { ok: false, reason: 'Storage is full, so this airport cannot be saved.' };
  } catch (e) { console.error(e); return { ok: false, reason: 'That did not work.' }; } finally { this.flying = false; }
};
// From one running game to another.
app.fly = async function (id) {
  if (this.flying || !isSlot(id) || id === this.slot && !this.fresh) return { ok: false, reason: 'You are there already' }; this.flying = true;
  try {
    let s = store.get(keyOf(id)), at = +store.get(keyOf(id) + '.at') || 0; if (!id && this.mine) { s = this.mine.save; at = this.mine.at; } if (!s) return { ok: false, reason: 'That airport is not there any more.' };
    const o = JSON.parse(s); this.settle(); if (!this.fresh && !this.save(true)) return { ok: false, reason: 'This airport could not be saved first, so you stay here. Storage may be full.' }; const g = Game.load(o); if (id in FIELDS) g.x.map = id;
    this.slot = id; store.set(SLOT, id); if (!id) this.mine = null; this.fresh = false; if (o.held) g.setSpeed(o.held); this.ui.held = 0; this.start(g, true); this.away(at); this.save(); return { ok: true };
  } catch (e) { console.error(e); return { ok: false, reason: 'That airport could not be opened.' }; } finally { this.flying = false; }
};
app.drop = function (id) { const here = id === this.slot && !this.fresh; if (here) { this.owed = 0; this.fresh = true; this.ui.held = 0; this.start(starter()); this.game.setSpeed(0); } this.erase(id); if (this.fresh) { const r = this.runs()[0]; this.slot = this.free(); store.set(SLOT, r ? r.id : ''); } };
const starter = () => new Game({ seed: (Math.random() * 1e9) | 0, name: 'Short Final', icao: 'CYSF', starter: true, start: 'field' });

// Closed or in the background since at: the airport earned on in real time.
app.away = function (at) { if (this.ui && this.ui.title.on) { this.owed = this.owed || at; return; } if (!(at > 0) || this.fresh || !this.game) return; const r = this.game.whileAway((Date.now() - at) / 3600000); if (r) { this.ui.whileAway(r); this.save(); } };
app.start = function (game, first) {
  this.ui.dress();
  if (this.area) { this.area.close(); this.area.sel = 0; this.area.cam.set = 0; this.area.paths.clear(); this.area.own.clear(); this.area.seen.clear(); } this.game = game; this.follow = 0; const R = this.renderer, st = game.state; R.rev = -1; R.parts = []; R.overlay.sel = R.overlay.selId = null; this.tool.select(null); R.resize();
  let x = 48, y = 56, n = 0; const t = [0, 0]; for (const id in st.objects) { const o = st.objects[id]; t[0] += o.x + o.w / 2; t[1] += o.y + o.h / 2; n++; } if (n) { x = t[0] / n; y = t[1] / n; }
  R.cam.s = R.view.dpr * (view.mode === 'desk' ? .7 : .46); R.centre(x, y); this.pops = [];
  if (first) try { const v = JSON.parse(store.get(viewOf(app.slot)) || 'null'); if (v && v.seed === st.seed && isFinite(v.x + v.y + v.z)) { R.cam.x = v.x; R.cam.y = v.y; R.zoomAt(R.view.w / R.view.dpr / 2, R.view.h / R.view.dpr / 2, v.z * R.view.dpr / R.cam.s); } } catch (e) {} // come back to the same view
};
app.step = function (dt) {
  const g = this.game, R = this.renderer, st = g.state, k = this.keys || {}; g.tick(dt);
  for (const e of g.events.splice(0)) this.event(e);
  const v = 620 * dt * R.view.dpr / R.cam.s, ax = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0), ay = (k.s || k.arrowdown ? 1 : 0) - (k.w || k.arrowup ? 1 : 0); if (ax || ay) { R.cam.x += ax * v; R.cam.y += ay * v; R.bound(); this.unfollow(); }
  if (this.fling) { const f = this.fling; R.cam.x -= f[0] * dt * R.view.dpr / R.cam.s; R.cam.y -= f[1] * dt * R.view.dpr / R.cam.s; f[0] *= Math.exp(-dt * 5); f[1] *= Math.exp(-dt * 5); if (Math.hypot(...f) < 12) this.fling = null; R.bound(); }
  const O = R.overlay, sid = this.follow || O.selId, a = sid && everybody(st).find(q => q.id === sid);
  if (a && a.visible !== false && a.x !== undefined) { O.sel = { x: a.x, y: a.y, r: AIRCRAFT[a.type].len / 36 + .25 }; if (this.follow) { const tx = (a.x - a.y) * 48, ty = (a.x + a.y) * 24 - a.z * 58.79 + (view.mode === 'phone' ? 70 * R.view.dpr / R.cam.s : 0), q = 1 - Math.exp(-dt * 5); R.cam.x += (tx - R.cam.x) * q; R.cam.y += (ty - R.cam.y) * q; R.bound(); } } else { O.sel = null; if (sid) { this.follow = 0; O.selId = null; } }
  if (this.ping) { this.ping.t -= dt; if (this.ping.t <= 0) this.ping = null; else O.sel = { x: this.ping.x, y: this.ping.y, r: .6 + (this.ping.t % .8) }; }
  if (this.tool.p && (this.rt = (this.rt || 0) + dt) > (this.tool.armed ? .12 : .5)) { this.rt = 0; this.tool.refresh(); } // a busy runway clears, cash comes in: the verdict must follow
  this.area.frame(dt); if (!this.area.on) { R.frame(g, dt); this.labels(dt); } this.ui.frame(dt);
  { const [x, y] = this.middle(), z = R.cam.s / R.view.dpr; this.audio.setListener(x, y, z, dt); this.audio.engineUpdate(withJets(st), st.speed); this.at = (this.at || 0) + dt; if (this.at > .25) { this.at = 0; this.audio.setCrowd(this.indoors(x, y, z)); } }
};
// How much of a terminal you can hear: tap one and you are inside, or lean in close to it.
app.indoors = function (x, y, z) {
  const g = this.game, st = g.state; let v = 0; if (this.tapped && !this.ui.wins.get('inspect')) this.tapped = 0; const o = st.objects[this.tapped], I = o && ITEMS[o.type]; if (I && (I.terminal || I.concourse || o.type === 'fbo')) v = .85;
  if (z > .8) for (const id in st.objects) { const q = st.objects[id], J = ITEMS[q.type]; if (!J || !(J.terminal || J.concourse || q.type === 'fbo')) continue; const dx = Math.max(q.x - x, 0, x - q.x - q.w), dy = Math.max(q.y - y, 0, y - q.y - q.h); v = Math.max(v, Math.min(1, (z - .8) / .9) * Math.max(0, 1 - Math.hypot(dx, dy) / 3.2) * (q.type === 'fbo' ? .5 : .8)); }
  const h = st.time % 1440 / 60; return v * (h < 5 || h > 23.3 ? .35 : 1) * (.6 + .4 * Math.min(1, (g._crowd || 0) * 1.4));
};
app.event = function (e) {
  const R = this.renderer; if (e.type === 'touchdown' && e.x !== undefined) { R.puff(e.x, e.y, 0, 14); } else if (e.type === 'cash' && e.x !== undefined) this.pop(e);
  try { this.ui.onEvent(e); } catch (er) { console.error(er); } if (e.type === 'levelup') this.save();
};
// floating money labels and stand codes, a small fixed pool of DOM nodes
app.pop = function (e) { const [x, y] = this.renderer.toScreen(e.x, e.y); if (x < 0 || y < 0 || x > view.W || y > view.H || this.pops.length > 7) return; const n = Math.round(e.amount * era.money); if (Math.abs(n) < 1) return; this.pops.push({ x: e.x, y: e.y, t: 0, s: (n < 0 ? '-$' : '+$') + Math.abs(n).toLocaleString('en-CA'), bad: n < 0 }); };
app.labels = function (dt) {
  const L = $('labels'), R = this.renderer, st = this.game.state; this.plates = R.cam.s / R.view.dpr > (this.plates ? .4 : .43); if (!this.pool) { this.pool = []; for (let i = 0; i < 90; i++) { const d = document.createElement('div'); L.append(d); this.pool.push({ d, s: '', c: '', on: false, tr: '' }); } }
  let i = 0; const W = view.W, H = view.H, set = (s, c, x, y, o = 1, edge = '') => { if (i >= this.pool.length) return; const p = this.pool[i++]; if (p.s !== s) p.d.textContent = p.s = s; if (p.c !== c) p.d.className = p.c = c; const k = R.view.dpr || 1, tr = `translate(${Math.round(x * k) / k}px,${Math.round(y * k) / k}px) translate(-50%,-50%)`; if (p.tr !== tr) p.d.style.transform = p.tr = tr; if (p.o !== o) p.d.style.opacity = p.o = o; if (p.e !== edge) p.d.style.borderLeftColor = p.e = edge; if (!p.on) { p.d.style.display = 'block'; p.on = true; } };
  for (let j = this.pops.length - 1; j >= 0; j--) { const p = this.pops[j]; p.t += dt; if (p.t > 1.7) { this.pops.splice(j, 1); continue; } const [x, y] = R.toScreen(p.x, p.y, .5); set(p.s, p.bad ? 'pop bad' : 'pop', x, y - p.t * 26, p.t > 1.2 ? (1.7 - p.t) * 2 : 1); }
  if (this.settings.labels && this.plates) for (const id in st.objects) { const o = st.objects[id]; if (!o.code || (o.size === 'S' && R.cam.s / R.view.dpr < .8)) continue; const m = centreOf(o), [x, y] = R.toScreen(m[0], m[1]); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue; if (o.aircraft && !isHangar(o)) continue; set(o.code, o.linked === false ? 'code off' : 'code', x, y); }
  // Every airplane in sight has a tag that stays right above it, however the map is zoomed. Where two would cover each other the lesser one goes under its airplane, and only fades when that is taken too; from further up
  // a tag is one line, and from high up they all go, together with the stand codes: only the chosen one keeps its own.
  const z = R.cam.s / R.view.dpr, T = this.tags || (this.tags = new Map()), first = a => a.id === R.overlay.selId || a.id === this.follow ? 0 : a.phase === 'turnaround' ? 2 : 1, put = [], q = R.view.dpr || 1; this.short = z < (this.short ? .86 : .78); const hh = this.short ? 14 : 25; for (const t of T.values()) t.seen = false;
  const bay = this.ui.bay.man && this.ui.bay, asks = bay ? bay.asks : null, rank = a => asks && asks.has(a.id) && first(a) ? .5 : first(a);   // with the tower in hand everybody shows a name, and says on it what it wants
  if (this.settings.labels || bay) for (const a of everybody(st).filter(a => a.visible !== false && a.x !== undefined && !a.inH && (this.plates || bay || !first(a))).sort((a, b) => rank(a) - rank(b) || (T.get(b.id)?.up ? 1 : 0) - (T.get(a.id)?.up ? 1 : 0) || a.id - b.id)) {
    const [x, y] = R.toScreen(a.x, a.y, a.z + .55 + Math.max(0, AIRCRAFT[a.type].len / 18 - 1) * .4); if (x < -40 || y < -10 || x > W + 40 || y > H + 40) continue; let t = T.get(a.id); if (!t) { const d = document.createElement('div'); d.style.opacity = 0; d.style.display = 'block'; L.append(d); T.set(a.id, t = { d, s: '', c: '', tr: '', up: false }); }
    const wd = asks && asks.has(a.id) ? 78 : 50, m = t.up ? -2 : 5, len = AIRCRAFT[a.type].len / 18, yb = R.toScreen(a.x, a.y, a.z)[1] + z * (10 + len * 7) + hh, clear = (v, m) => !put.some(p => Math.abs(p[0] - x) < (p[2] + wd) / 2 + m && Math.abs(p[1] - v) < hh + m), top = clear(y, t.lo ? 5 : m), low = !top && clear(yb, t.lo ? -2 : 3), up = top || low, Y = low ? yb : y; t.lo = low; if (up) put.push([x, Y, wd]); /* the place above it is taken: just under it */ t.seen = true; const n = a.phase === 'turnaround' && bay ? a.outF || a.flight || a.reg : a.flight || a.reg, k = asks && asks.get(a.id), s = k ? n + '\n' + (k.back || k.text) : this.short ? n : n + '\n' + (ICAO[a.type] || a.type.toUpperCase()), c = (first(a) ? 'tag' : 'tag on') + (k ? k.back || k.said ? ' told' : k.urgent ? ' ask now' : ' ask' : ''), tr = `translate(${Math.round(x * q) / q}px,${Math.round(Y * q) / q}px) translate(-50%,-100%)`, e = a.c1 || '#c9ccd2';
    if (t.s !== s) t.d.textContent = t.s = s; if (t.c !== c) t.d.className = t.c = c; if (t.tr !== tr) t.d.style.transform = t.tr = tr; if (t.e !== e) t.d.style.borderLeftColor = t.e = e; t.X = x; t.Y = Y; t.W = wd; t.H = k ? 25 : hh; if (t.up !== up) { t.up = up; t.d.style.opacity = up ? 1 : 0; } }
  for (const [id, t] of T) if (!t.seen) { t.d.remove(); T.delete(id); }
  for (; i < this.pool.length; i++) { const p = this.pool[i]; if (p.on) { p.d.style.display = 'none'; p.on = false; } }
};
// ---- saving: this browser first, then the viewer's private row in the page's database when there is one
app.save = function (loud) { if (!this.game || this.fresh) return false; let s; try { const o = this.game.save(); if (this.ui && this.ui.held) o.held = this.ui.held; s = JSON.stringify(o); } catch (e) { console.error(e); return false; } const KEY = keyOf(this.slot), ok = store.set(KEY, s) || !this.slot && !!app.row; if (!this.owed) store.set(KEY + '.at', String(Date.now())); store.set(KEY + '.sum', JSON.stringify(sumOf(this.game))); { const c = this.renderer.cam; store.set(viewOf(app.slot), JSON.stringify({ seed: this.game.state.seed, x: c.x, y: c.y, z: c.s / this.renderer.view.dpr })); } if (app.row && !this.slot && (loud || Date.now() - (app.rowAt || 0) > 120000)) { app.rowAt = Date.now(); if (!app.rowBusy) { app.rowBusy = true; app.row.set({ save: s, day: Math.floor(this.game.state.time), at: Date.now() }).catch(() => {}).finally(() => { app.rowBusy = false; }); } } return ok; };
async function cloud() {
  try {
    if (!window.claude || !window.claude.use) return; const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]); if (!db || !user) return; const id = await user.id(); if (!id) return;
    const row = db.doc('data/users/' + id + '/save'), snap = await row.get(); let d = snap.exists ? snap.data() : null; if (d && d.at <= (+store.get(MINE + '.gone') || 0)) d = null;
    if (app.slot) { if (d && d.save && d.at > (+store.get(MINE + '.at') || 0) + 5000) app.mine = d; if (!snap.metadata || !snap.metadata.fromCache) app.row = row; return; } // looking around elsewhere: kept for the way home
    const newer = d && d.save && !app.fresh && !app.dirty && d.at > app.bootAt + 5000 && performance.now() < 90000;   // played later on another device
    if (d && d.save && (app.fresh && app.game.state.time < 480 || newer)) { const g = Game.load(JSON.parse(d.save)); app.fresh = false; app.start(g); app.ui.title.on ? app.ui.title.view('main') : app.ui.toast('Welcome back. Your saved airport is loaded.', 'good'); store.set(keyOf(app.slot), d.save); if (newer) app.away(d.at); }
    if (!snap.metadata || !snap.metadata.fromCache) app.row = row;
  } catch (e) { /* saving in this browser still works */ }
}
boot();
