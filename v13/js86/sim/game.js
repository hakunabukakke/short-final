// The simulation. See SPEC.md for the contract. Everything the renderer and UI need is in game.state.
import { carve } from './vale.js';
import { ERAS, era, useEra } from '../eras.js';
import { setTower, command, strips } from './local.js';
import { schoolTick, schoolNight } from './school.js';
import { N, UPGRADES, AIRLINES, TIME, ITEMS } from '../config.js';
import { clamp, rr, idx, money } from './util.js';
import { startSweep, sweepTick, sweepCost, taxiSnow, rampSnow, firstSnow, taxiShut } from './sweep.js';
import { generateWorld, STARTER, AIRFIELD, HAYFIELD } from './worldgen.js';
import { showMinute, stepShow } from './airshow.js';
import { useCalendar, calShift } from './calendar.js';
import { initWeather, weatherTick, report, seasonOf } from './weather.js';
import { graphOf } from './graph.js';
import * as B from './build.js';
import * as E from './economy.js';
import * as F from './flights.js';
import { useRegion, regionOf, DESTS } from '../regions.js';
import { incidentTick, crewsHome } from './incident.js';
import * as O from './airline.js';
import * as X from './extras.js';
import { stepAircraft, controlTraffic, rebuildQueues, tryApproach, rampsFor } from './aircraft.js';
import { navigate } from './arrive.js';
import { stepHelis, heliMinute, inspectHeli } from './heli.js';
import { cityTick } from './city.js';
import { stepVehicles, crewTick, spawnCars, seedCars, startPlough } from './vehicles.js';
import { inspect, inspectAircraft, board, wayOf, blocker } from './inspect.js';
import { toSave, fromSave } from './save.js';
import { news } from './news.js';
import { dev, FAST, PURSE, FREE } from './dev.js';

const STEP = .1, CTRL = .25;

export class Game {
  constructor(opts = {}) {
    this.events = []; this._q = new Map(); this._ac = new Map(); this._veh = new Map(); this._paths = new Map(); this._vp = new Map(); this._depLoad = new Map(); this._arrLoad = new Map(); this._movers = 0; this._arrWait = null;
    if (opts.__save) { const j = opts.__save; this.state = j.state; this.x = j.x; this.state.era = useEra(j.state.era); this.state.region = useRegion(j.state.region); { const s = this.state; if (s.cal === undefined) s.cal = calShift(s.time); useCalendar(s.cal); } this.x.reserve = null; this.debug = j.debug || { ghosts: 0, recovered: 0 }; { const st = this.state; st.season = st.season || seasonOf(st.time); if (st.autoPlough === undefined) st.autoPlough = true; st.unlocks = st.unlocks || {}; st.helis = st.helis || []; } this._paxDay = this.x.paxDay || 0; this._crowd = this.x.crowd || 0; B.refresh(this); B.trimRamps(this); if (!this.x.rsn) { this.x.rsn = 1; if (this.state.tsnow) firstSnow(this); } rebuildQueues(this); for (const v of this.state.vehicles) this._veh.set(v.id, v); this.flags(); return; }
    useCalendar(0); const now = useEra(opts.era), seed = (Number.isFinite(+opts.seed) ? +opts.seed : Math.floor(Math.random() * 1e9)) >>> 0, t0 = 7 * 60;
    this.debug = { ghosts: 0, recovered: 0 }; this._paxDay = 0; this._crowd = 0;
    this.x = { rng: (seed ^ 0x5bd1e995) | 0, rsn: 1, sim: 0, play: 0, ctl: 0, min: t0, nid: 0, aid: 0, vid: 0, cid: 0, pid: 0, ord: 0, undo: [], reserve: null, nextOffer: t0 + 14, nextGA: t0 + 75, spec: {}, goals: {}, newsAt: {}, newsI: {}, bump: 0, lateAvg: .12, paxFlow: 0, paxDay: 0, crowd: 0, fuelMean: 900, fuelDay: 0, red: 0, signed: 0, block: 0, runwayBusy: 0, now: 1, plough: null, fire: null, letters: {}, flow: {}, inMin: {} };
    const up = {}; for (const k in UPGRADES) up[k] = 0;
    this.state = {
      time: t0, speed: 1, name: String(opts.name || 'Short Final Field').slice(0, 32), icao: fixIcao(opts.icao), cash: 1500000, loan: 0, level: 1, rating: 48, seed, region: useRegion(opts.region), era: now,
      ground: new Uint8Array(N * N), occ: new Uint16Array(N * N), scen: new Uint8Array(N * N), height: new Uint8Array((N + 1) * (N + 1)), owned: new Uint8Array(25), look: new Uint8Array(N * N), under: new Uint8Array(N * N), tsnow: new Uint8Array(N * N), mapRev: 1, objects: {}, aircraft: [], helis: [], vehicles: [], contracts: [], offers: [],
      fuel: { tonnes: 0, cap: 0, price: 900, avgCost: 900, markup: .15, history: [900], auto: false }, weather: null, fees: { landing: 1, pax: 1, parking: 1 }, upgrades: up, own: null, season: seasonOf(t0), autoPlough: true, unlocks: {},
      stats: { today: E.freshDay(), yesterday: null, total: { pax: 0, flights: 0, cargo: 0, onTime: 1, onT: 0, sch: 0 }, history: [], income: {}, expense: {}, construction: 0, best: 0 }, log: [], spotted: {}, goals: [], advice: [],
    };
    generateWorld(this.state, opts.start === 'free'); { const v = opts.vale || regionOf(this.state.region).floor; if (v) { carve(this.state, v); if (opts.start === 'regional' || !opts.start) for (const i of [14, 19]) this.state.owned[i] = 1; } } this.x.town = this.state.town; delete this.state.town; B.refresh(this); initWeather(this);
    this.state.cal = 0; useCalendar(0); this.x.stages = 1; this.x.kerb = 1; this.x.rw2 = 2; this.x.ga2 = 1; if (opts.start === 'free') { this.state.level = 4; this.x.free = 1; this.x.rich = +opts.purse === -1 ? 2 : 0; this.state.cash = this.x.rich ? FREE : clamp(+opts.purse || 250e6, 1e6, FREE); } else if (now) { this.state.cash = era.cash; this.state.rating = era.rating; } else if (opts.start === 'field') { this.state.cash = 420000; this.state.rating = 42; } else this.state.level = 2; if (opts.starter !== false && opts.start !== 'free') this.starter(opts.start === 'field' || !!now); this.flags(); E.goalsTick(this); E.adviceTick(this); seedCars(this, 9); this.events.length = 0;
  }
  classNeeds() { return era.id ? [] : E.classNeeds(this); }
  starter(field) {
    const g = this, st = this.state, P = (item, ...a) => { const r = B.place(g, item, ...a, true); if (!r.ok) throw new Error('starter: ' + item + ' ' + r.reason); return r; };
    (era.id ? HAYFIELD : field ? AIRFIELD : STARTER).steps({ runway: (x, y, len) => st.vale ? (P('runway', 50, 42, 0, 50 + Math.round(len / Math.SQRT2), 42 + Math.round(len / Math.SQRT2)), P('taxi', 48, 50, 0, 51, 47)) : P('runway', x, y + 1, 0, x + len - 1, y + 1), line: (it, x, y, x2, y2) => st.vale && it === 'taxi' && y < 50 ? null : P(it, x, y, 0, x2, y2), rect: (it, x, y, x2, y2) => P(it, x, y, 0, x2, y2), at: (it, x, y, rot) => { const I = ITEMS[it], w = rot & 1 ? I.h : I.w, h = rot & 1 ? I.w : I.h; return P(it, x + Math.floor(w / 2), y + Math.floor(h / 2), rot, undefined, undefined); } });
    for (const id in st.objects) { const o = st.objects[id], I = ITEMS[o.type]; o.paid = o.type === 'runway' ? Math.round(I.cost * o.len) : I.cost; o.paid = Math.round(o.paid * .25); } // the county paid for these, and wants most of it back
    for (const s of this._stands) s.code = ''; this.x.letters = {}; st.fuel.tonnes = era.id ? 6 : field ? 25 : 60; st.mapRev = 1; B.refresh(this);
    if (era.id) { this.x.nextGA = st.time + 20; this.x.nextOffer = st.time + 25; this.log('info', 'Welcome to ' + st.name + ', ' + era.name + '. One strip of dirt, and the whole sky.'); return; }
    if (field) { this.x.nextGA = st.time + 6; this.x.nextOffer = st.time + 300; this.log('info', 'Welcome to ' + st.name + '. A short runway, two empty hangars and all the time in the world.'); return; }
    const o = F.makeOffer(this, 'PRL', 'dh8d', { perDay: 4, night: false, dest: (this.state.region === 'wcan' ? 'YXE' : (DESTS.filter(d => d.km > 250 && d.km < 1300)[1] || DESTS[0]).id), days: 7 }); o.num = 210; o.fee = Math.round(F.baseFee('dh8d') / 50) * 50; const c = F.addContract(this, o); const t = st.time; c.slots = [476, 660, 860, 1070]; c.due = c.slots.slice(); // first aircraft is on final seconds after the start
    void t; this.log('info', 'Welcome to ' + st.name + '. Prairie Link is already inbound.');
  }
  static load(json) { const g = new Game({ __save: fromSave(json) }); if (!g.x.kerb) { g.x.kerb = 1; B.kerbOld(g); } B.squareUp(g); X.terms(g); return g; }
  save() { this.x.paxDay = this._paxDay; this.x.crowd = this._crowd; return toSave(this); }

  // ---- helpers used by the modules
  emit(e) { this.events.push(e); if (this.events.length > 600) this.events.splice(0, 200); }
  log(kind, text) { const L = this.state.log; L.push({ time: this.state.time, kind, text }); if (L.length > 60) L.shift(); }
  conns(id) { return graphOf(this).conns[id] || []; }
  strandText(c) { return c ? B.strandText(c) : ''; }
  exits(id) { return B.realExits(this, id); }   // taxiways off this runway that lead to a stand
  kindOf(o) { return B.kindOf(o); }
  touching(o, rot) { return B.touching(o, rot); }
  flags() { const h = this.state.time % 1440 / 60, w = this.state.weather; this._night = h >= 22 || h < 6; this._dark = h >= 20.5 || h < 6.5 || w.visSM < 2; this._visBad = w.visSM < 3 || w.kind === 'storm' || (w.ceiling != null && w.ceiling < 900); }

  // ---- time
  tick(rs) {
    rs = +rs; if (!(rs > 0)) return; rs = Math.min(rs, 20); if (this.skipTo) return this.leap(); const sp = this.state.speed; if (!sp) return; this.x.play += rs; const T = rs * sp, n = Math.max(1, Math.ceil(T / STEP - 1e-9)), dt = T / n; for (let i = 0; i < n; i++) this.step(dt);
  }
  leap() { const t0 = performance.now(); while (this.state.time < this.skipTo && performance.now() - t0 < 22) this.step(STEP); if (this.state.time >= this.skipTo) this.skipTo = 0; }   // dev mode: as fast as the phone can, up to an hour of its choice
  step(dt) {
    const st = this.state, x = this.x; x.sim += dt; st.time += dt * TIME.minPerSec; navigate(this, dt); const L = st.aircraft; let gone = false;
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (a.phase !== 'inbound' && a.phase !== 'hold') stepAircraft(this, a, dt); if (a.gone) gone = true; }
    stepHelis(this, dt); stepVehicles(this, dt); if (x.show && x.show.st === 'pass') stepShow(this); if (x.plough || x.fire) crewTick(this, dt); if (x.tw) sweepTick(this, dt); if (x.inc) incidentTick(this, dt); if (x.crewHome && x.crewHome.length) crewsHome(this, dt);
    x.ctl += dt; if (x.ctl >= CTRL) { const d = x.ctl; x.ctl = 0; if (x.mig) B.stretchOld(this); if (x.orders && x.orders.length && B.orderTick(this)) this.after(); controlTraffic(this); for (let i = 0; i < L.length; i++) if (L[i].phase === 'turnaround') { F.turnaroundTick(this, L[i], d * TIME.minPerSec); if (L[i].gone) gone = true; } spawnCars(this, d); cityTick(this, d); }
    while (x.min < Math.floor(st.time)) { x.min++; this.minute(x.min); } for (let i = 0; i < L.length; i++) if (L[i].gone) { gone = true; break; }
    if (gone) { for (const a of L) if (a.gone) { if (a.kind === 'own') O.ownGone(this, a, false); this._ac.delete(a.id); this._paths.delete(a.id); } st.aircraft = L.filter(a => !a.gone); }
  }
  minute(m) {
    const st = this.state, x = this.x; this.flags(); if (x.rich) st.cash = Math.max(st.cash, x.rich === 2 ? FREE : PURSE); if (m % 1440 === 0 || !st.season) { const s = seasonOf(m), old = st.season; st.season = s; if (old && old.key !== s.key) { this.emit({ type: 'season', key: s.key, name: s.name }); news(this, s.key); this.log('info', s.name + ' has arrived.'); } } if (x.reserve && st.time > x.reserve.until) { x.reserve = null; this.log('warn', 'The construction hold ran out and traffic is moving again.'); } if (x.sqTip) { const T = x.sqTip; delete x.sqTip; const text = 'Only terminals, concourses, stands and ramps turn 45 degrees now. Taken down and paid back in full, ' + '$' + T.paid.toLocaleString('en-US') + ': ' + Object.entries(T.names).map(([k, n]) => k + (n > 1 ? ' x' + n : '')).join(', ') + '.' + (T.wait ? ' ' + T.wait + (T.wait > 1 ? ' of them come' : ' of them comes') + ' down once empty.' : ''); this.log('info', text); this.emit({ type: 'incident', ok: true, text }); } if (x.rwTip) { delete x.rwTip; const text = 'Airplanes ask for their real takeoff length now. Airlines that already fly here keep coming, with less fuel on board.'; this.log('info', text); this.emit({ type: 'incident', ok: true, text }); } era.id || showMinute(this); F.scheduleTick(this); F.flightTick(this, 1); era.id || heliMinute(this); O.ownTick(this, 1);
    if (m % 10 === 0) { X.basedTick(this); schoolTick(this); if (m % 1440 === 1320) { X.basedNight(this); schoolNight(this); } const k = weatherTick(this, 10); if (k === 'snow' || k === 'fog' || k === 'storm') news(this, k); if (x.wx.cur.kind === 'chinook' && !x.chin) news(this, 'chinook'); x.chin = x.wx.cur.kind === 'chinook'; this._crowd = this._termCap ? x.paxFlow * .65 / this._termCap : x.paxFlow > 5 ? 2 : 0; if (st.autoPlough !== false && !x.reserve && !x.plough && this._byKind.snow) { const rw = this._rws.filter(r => (r.snow || 0) > .26).sort((a, b) => b.snow - a.snow)[0]; if (rw) startPlough(this, rw); }
      if (st.autoPlough !== false && !x.tw && this._byKind.snow && taxiSnow(this) > .2) startSweep(this); }
    for (const rw of this._rws) if (rw.queue > 3) x.runwayBusy += .15;
    x.block = Math.min(10, x.block) * .97; x.crewWait = Math.min(62, x.crewWait || 0) * .97; x.runwayBusy = Math.min(5.8, x.runwayBusy) * .97; // delays are forgotten in half an hour or so: a warning is about now
    if (m % 60 === 0) { E.hourTick(this); B.trimRamps(this); } if (m % 30 === 0) F.offerTick(this); if (m % 5 === 0) { E.goalsTick(this); E.unlockTick(this); E.levelCheck(this); } if (m % 3 === 0) E.adviceTick(this); if (m % 1440 === 0) E.dayEnd(this);
  }

  // ---- actions. All return {ok, reason?, ...} and never throw on bad input.
  canPlace(item, x, y, rot, x2, y2) { const r = B.later(this, B.canPlace(this, item, x, y, rot, x2, y2), item, x, y, rot, x2, y2); delete r.put; return r; }
  place(item, x, y, rot, x2, y2) { if (this.x.orders && this.x.orders.length) { const c = this.canPlace(item, x, y, rot, x2, y2); if (!c.ok) return { ...c, preview: c.preview }; } const r = B.place(this, item, x, y, rot, x2, y2); if (r.ok) this.after(); return r; }
  ploughCost(id) { const rw = this.state.objects[id]; return !rw || rw.type !== 'runway' ? 0 : this._byKind.snow && this._byKind.snow.length ? 0 : (5000 + 180 * Math.round(rw.len)) * (era.id ? .35 : 1); }
  plough(id) {
    const rw = this.state.objects[id], cost = this.ploughCost(id); if (!rw || rw.type !== 'runway') return { ok: false, reason: 'No such runway' }; if (this.x.plough) return { ok: false, reason: this.x.plough.rw === rw.id ? 'Plows are already on their way' : 'The plows are busy on another runway' };
    if ((rw.snow || 0) < .08) return { ok: false, reason: 'There is no snow worth clearing' };
    if (!startPlough(this, rw, true)) return { ok: false, reason: 'Plows cannot reach the runway' }; if (cost) E.spend(this, 'snow', cost); const more = startSweep(this, true).ok || this.x.tw; this.log('info', (cost ? 'A contractor is' : 'Plows are') + ' on the way to runway ' + rw.names.join('/') + (more ? ', the taxiways and the ramps.' : '.')); return { ok: true, cost };
  }
  sweepCost() { return sweepCost(this); }
  sweep() { const cost = sweepCost(this), r = startSweep(this, true); if (!r.ok) return r; if (cost) E.spend(this, 'snow', cost); this.log('info', (cost ? 'A contractor is' : 'Plows are') + ' on the way to the taxiways and ramps.'); return { ok: true, cost }; }
  taxiSnow() { return Math.max(taxiSnow(this), rampSnow(this)); }
  taxiShut() { return !this.x.tw && taxiShut(this); }
  setAutoPlough(v) { this.state.autoPlough = !!v; return { ok: true }; }
  specials() { return E.specialList(this); }
  reserveBuild(item, x, y, rot, x2, y2) { return B.reserveBuild(this, item, x, y, rot, x2, y2); } // hold new traffic so a busy spot can be built on
  clearReserve() { return B.clearReserve(this); }
  order(item, x, y, rot, x2, y2, id) { const r = B.order(this, item, x, y, rot, x2, y2, id); if (r.ok) this.after(); return r; }   // do it as soon as nobody is using it
  cancelOrder(n) { return B.cancelOrder(this, n); }
  cancelOrders() { return B.cancelAll(this); }
  jobs() { return B.jobs(this); }   // what the crews still have to do
  setClosed(on) { const r = F.setClosed(this, on); this.after(); return r; }   // nobody in, everybody out
  canDemolish(x, y, x2, y2) { return B.canDemolish(this, x, y, x2, y2); }
  demolish(x, y, x2, y2) { const r = B.demolish(this, x, y, x2, y2); if (r.ok) this.after(); return r; }
  canMove(id, x, y, rot) { const r = B.later(this, B.canMove(this, id, x, y, rot), 'move', x, y, rot, x, y, id); delete r.put; return r; }
  paint(id, c1, c2, all) { const r = B.paint(this, id, c1, c2, all); if (r.ok) this.after(); return r; }
  move(id, x, y, rot) { const r = B.move(this, id, x, y, rot); if (r.ok) this.after(); return r; }
  undoInfo() { return B.undoInfo(this); }   // {text, cash} or null
  undo() { const r = B.undo(this); if (r.ok) this.after(); return r; }
  after() { E.goalsTick(this); E.adviceTick(this); for (const o of this.state.offers) o.needs = F.needsFor(this, o); }
  tower(on, rw, pos) { return setTower(this, on, rw, pos); }   // the player takes the tower: for one runway or for all, as 'g'round, 't'ower, 'a'pproach
  command(id, what) { return command(this, id, what); }     // 'clear', 'hold', 'slow', 'fast', 'round', 'first'
  strips() { return strips(this); }
  
  useRunway(id, use) { return B.useRunway(this, id, use); }   // '' the tower decides, 'mix', 'arr', 'dep'
  upgradeRunway(id, key) { const r = B.upgradeRunway(this, id, key); if (r.ok) this.after(); return r; }
  buyUpgrade(key) { const r = B.buyUpgrade(this, key); if (r.ok) this.after(); return r; }
  buyParcel(px, py) { return B.buyParcel(this, px, py); }
  parcelPrice(px, py) { return B.parcelPrice(this, px, py); }
  acceptOffer(id) { const r = F.acceptOffer(this, id); if (r.ok) { this.x.signed++; this.after(); } return r; }
  declineOffer(id) { const L = this.state.offers, i = L.findIndex(o => o.id === id); if (i < 0) return { ok: false, reason: 'That offer is no longer open' }; L.splice(i, 1); return { ok: true }; }
  setRamp(id, open) { const r = X.setRamp(this, id, open); if (r.ok) this.after(); return r; }
  setShut(id, on) { const r = X.setShut(this, id, on); if (r.ok) this.after(); return r; }   // one runway or stand, like a notice to pilots
  shutTaxi(t, on) { return X.shutTaxi(this, t, on); }
  stretch(t) { return X.stretch(this, t); }
  closedList() { return X.closedList(this); }
  openAll() { const r = X.openAll(this); this.after(); return r; }
  mood(c) { return X.moodOf(this, c); }
  answerContract(id, yes) { return F.answerContract(this, id, yes); }
  letRunOut(id, on) { return F.letRunOut(this, id, on); }
  cancelContract(id) { return F.cancelContract(this, id); }
  buyFuel(t) { return E.buyFuel(this, t); }
  setFuelMarkup(v) { v = +v; if (!(v === v)) return { ok: false, reason: 'Bad value' }; this.state.fuel.markup = clamp(v, 0, 1); return { ok: true }; }
  setAutoFuel(b) { this.state.fuel.auto = !!b; return { ok: true }; }
  setFee(k, v) { const f = this.state.fees; v = +v; if (!Object.prototype.hasOwnProperty.call(f, k) || !(v === v)) return { ok: false, reason: 'Bad value' }; f[k] = clamp(v, .5, 2); return { ok: true }; }
  borrow(a) { return E.borrow(this, a); }
  repay(a) { return E.repay(this, a); }
  loanLimit() { return E.LOAN_LIMIT[this.state.level]; }
  foundAirline(o) { const r = O.foundAirline(this, o); if (r.ok) this.after(); return r; }
  foundCost() { return O.FOUND_COST; }
  buyPlane(t) { return O.buyPlane(this, t); }
  sellPlane(id) { return O.sellPlane(this, id); }
  setHome(id, hangar) { return O.setHome(this, id, hangar); }   // which hangar one of your own lives in
  homeOf(p) { return O.homeOf(this, p); }
  hangars() { return O.hangars(this); }
  fitsIn(s, type) { return O.fitsIn(s, type); }
  assignRoute(id, d, fare) { return O.assignRoute(this, id, d, fare); }
  routeEstimate(t, d, fare) { return O.routeEstimate(this, t, d, fare); }
  renameAirport(name, icao) { const st = this.state; if (name != null && String(name).trim()) st.name = String(name).trim().slice(0, 32); if (icao != null) st.icao = fixIcao(icao); report(this); return { ok: true }; }
  dev(what, v) { return dev(this, what, v); }
  whileAway(hours) { return E.awayPay(this, hours); }
  setSpeed(n) { n = +n; if (!TIME.speeds.includes(n) && !(this.x.dev && FAST.includes(n))) return { ok: false, reason: 'Bad speed' }; this.state.speed = n; return { ok: true }; }
  inspect(x, y, id) { return id !== undefined && id !== null ? this.inspectAircraft(id) : inspect(this, x, y); }
  inspectAircraft(id) { const a = this._ac.get(id); if (a) return inspectAircraft(this, a); const h = (this.state.helis || []).find(h => h.id === id); return h ? inspectHeli(this, h) : null; }
  board() { return board(this); }
  fullness(o = null) { return F.fullness(this, o); }
  breakFee(id) { const c = this.state.contracts.find(c => c.id === id); return c ? F.breakFee(this, c) : 0; }
  dayPlan() { return F.dayPlan(this); } // booked flights by the hour, and how full the runways are
  rampsFor(o) { return rampsFor(this, o); }   // the ramps of a private terminal or a company lounge
  wayOf(id) { const a = this._ac.get(id); return a ? wayOf(this, a) : null; }   // where it still has to taxi
  blocker(id) { const a = this._ac.get(id); return a ? blocker(this, a) : null; }
  based() { return { list: (this.state.based || []).filter(b => b.came), room: X.basedRoom(this) }; }
  ratingParts() { return E.ratingParts(this); }
  dailyCosts() { return { upkeep: Math.round(E.upkeepPerDay(this)), staff: Math.round(E.staffPerDay(this)), crowd: Math.round(E.crowdStaff(this)) }; }
}
function fixIcao(s) { s = String(s || 'CYSF').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); return s.length === 4 ? s : 'CYSF'; }
