// The farm: fields, work, workers, machines, storage, markets and the train. Knows nothing of the screen.
import { N, DAYS, DAY_SEC, T, S, CROPS, GRAINS, MACHINES, ITEMS, ELEVATORS, MARKETS, DEALER, NAMES, LAST, HERDS, GLASS, FEED, FEED_PRICE, HEAT, WAGE, HIRE, TILL_COST, SPRAY_COST, ROAD_COST, SELL_BACK, LOAN_MAX, LOAN_RATE, money, num, dateText } from './config.js';
import { clamp, rnd, pick, hash, angDiff, packArr, unpackArr } from './util.js';
import { makeWorld, PARCELS, CROSS, westBlock, placeAt, place3, ang, at, inside, blockOf, route, roundOff, dims, tilesOf, spotOf, frontOf, goCost, homeBlock, isRoad, TRACK_Z } from './world.js';
import { initWeather, weatherDay, weatherStep, falling } from './weather.js';

const STEP = .1, ARR = { g: Uint8Array, soil: Uint8Array, fid: Uint8Array, occ: Uint16Array, deco: Uint8Array, extra: Uint8Array };
export const OPS = { till: 'Cultivating', seed: 'Seeding', plant: 'Planting', spray: 'Spraying', reap: 'Harvesting', dig: 'Harvesting', pick: 'Picking' };
const NEED = { till: 'cultivator', seed: 'seed drill', plant: 'row planter', spray: 'sprayer', reap: 'combine', dig: 'vegetable harvester', pick: 'fruit picker' };
export const reapOp = c => CROPS[c].kind === 'grain' ? 'reap' : CROPS[c].kind === 'veg' ? 'dig' : 'pick';
export const sowOp = c => CROPS[c].kind === 'grain' ? 'seed' : 'plant';
const fail = reason => ({ ok: false, reason });

export class Game {
  constructor(o = {}) { this.events = []; this.rev = 1; this.acc = 0; this.disp = 0; if (o.save) this.st = o.save; else this.fresh(o); this.index(); }
  fresh({ seed = 7, name = 'Home Quarter' }) {
    const st = this.st = { v: 4, rng: seed | 0, t: 12.25, speed: 1, name, cash: 60000, loan: 0, nid: 1, objs: {}, fields: {}, mach: {}, men: [], orders: [], stock: {}, spoil: {}, log: [], tally: {}, years: [], done: {}, flags: {} };
    makeWorld(st); initWeather(st); st.price = {}; st.push = {}; st.hist = {}; for (const c in CROPS) { st.price[c] = .92 + rnd(st) * .2; st.push[c] = 0; st.hist[c] = []; for (let i = 24; i--;) this.priceStep(c, 12 - i + DAYS); }
    st.elev = ELEVATORS.map(() => ({ q: 3000 + rnd(st) * 3000, off: (rnd(st) - .5) * .06 })); st.train = { x: -40, v: 0, s: 'away', t: 1.2 + 12.25 };
    for (const b of [homeBlock, westBlock]) st.land[b].own = true; this.index();
    for (let z = 41; z < 58; z++) for (let x = 90; x < 98; x++) st.g[at(x, z)] = T.YARD;
    for (let x = 91; x < 98; x++) st.g[at(x, 49)] = T.LANE; const P = (t, x, z, r = 0) => this.put(t, x, z, r); P('house', 95, 43, 0); P('shed', 91, 45, 0); P('binS', 95, 47, 0); P('binS', 96, 47, 0); P('pad', 91, 50, 2); P('tree', 91, 43); P('tree', 92, 43); P('tree', 93, 43); P('poplar', 94, 43); P('garden', 96, 54); P('poplar', 94, 46);
    for (let x = 95; x < 98; x++) st.g[at(x, 46)] = T.LANE; st.g[at(94, 47)] = st.g[at(94, 48)] = T.LANE; 
    this.fieldFrom(this.blockTiles(homeBlock), 'wheat'); for (let i = 0; i < N * N; i++) if (st.fid[i]) st.soil[i] = S.TILLED; this.fieldFrom(this.blockTiles(westBlock), 'canola');
    for (const m of ['tractorS', 'cultS', 'drillS', 'combineS', 'truckS']) this.addMachine(m); this.addMan(); this.addMan(); this.newYear(true);
  }
  index() { const st = this.st; this.flist = Object.values(st.fields); this.mlist = Object.values(st.mach); this.rev++; }
  save() { const st = { ...this.st }; for (const k in ARR) st[k] = packArr(st[k]); return { app: 'home-quarter', st: JSON.parse(JSON.stringify(st)) }; }
  static load(j) {
    if (typeof j === 'string') j = JSON.parse(j); if (!j || j.app !== 'home-quarter') throw new Error('not a save'); const st = j.st; if ((st.v || 1) < 4) return Game.moved(st);
    for (const k in ARR) st[k] = unpackArr(st[k], ARR[k], N * N); for (const c in CROPS) if (!st.price[c]) { st.price[c] = 1; st.push[c] = 0; st.hist[c] = [CROPS[c].price]; } const g = new Game({ save: st }); for (const m of st.men) if (!m.last) { m.name = ''; Object.assign(m, g.newName()); } return g;
  }
  static moved(old) { // what the old farm was worth, over and above what everyone starts with
    const g = new Game({ seed: (Math.random() * 1e9) | 0 }), worth = st => { let v = st.cash - st.loan; for (const l of st.land) if (l && l.own) v += l.price; for (const o of Object.values(st.objs)) { const I = ITEMS[o.type]; if (I) v += I.cost + (o.n ? o.n * HERDS[I.herd].each : 0); } for (const m of Object.values(st.mach)) if (MACHINES[m.type]) v += MACHINES[m.type].price * (.5 + .5 * m.cond); for (const c in st.stock) if (CROPS[c]) v += st.stock[c] * CROPS[c].price * ((st.v || 1) < 3 && CROPS[c].unit === 'lb' ? 25 : 1); return v; };
    const more = Math.max(0, Math.round((worth(old) - worth(g.st)) / 100) * 100), st = g.st; st.cash += more; st.done = old.done || {}; old.men.forEach((m, i) => { if (i < 2 && m.last) { st.men[i].name = m.name; st.men[i].last = m.last; } }); st.moved = 1; g.say('This is the new map: two towns, a river and fields of every size.' + (more ? ' Your old farm was sold, and you have ' + money(more) + ' extra for it' : ''), 'good'); return g;
  }
  emit(k, o = {}) { this.events.push({ k, ...o }); if (this.events.length > 200) this.events.shift(); }
  say(text, tone = '', at) { const L = this.st.log; L.unshift({ t: this.st.t, text, tone, at }); if (L.length > 50) L.pop(); this.emit('say', { text, tone, at }); }
  once(key, days, fn) { const F = this.st.flags; if (F[key] && this.st.t - F[key] < days) return; F[key] = this.st.t; fn(); }
  get day() { return this.st.t % DAYS; }

  // ---- money
  pay(key, v) { const st = this.st; st.cash -= v; st.tally[key] = (st.tally[key] || 0) - v; }
  earn(key, v) { const st = this.st; st.cash += v; st.tally[key] = (st.tally[key] || 0) + v; }
  newYear(first) { const st = this.st; if (!first) { st.years.unshift({ y: Math.floor(st.t / DAYS), tally: st.tally }); st.years.length = Math.min(st.years.length, 12); } st.tally = {}; }
  borrow(v) { const st = this.st; v = Math.min(v, LOAN_MAX - st.loan); if (v <= 0) return fail('The bank will not lend more than ' + money(LOAN_MAX)); st.loan += v; st.cash += v; return { ok: true }; }
  repay(v) { const st = this.st; v = Math.min(v, st.loan, Math.max(0, st.cash)); if (v <= 0) return fail(st.loan ? 'Not enough cash' : 'Nothing is owed'); st.loan -= v; st.cash -= v; return { ok: true }; }

  // ---- prices. Each one wanders round its usual level, drops when you flood it and is a little better in spring.
  priceStep(c, day) { const st = this.st, C = CROPS[c], y = day % DAYS, sea = C.kind === 'grain' ? 1 + .07 * Math.sin((y - 6) / DAYS * Math.PI * 2) : C.fresh ? 1 + .2 * Math.cos((y - 2) / DAYS * Math.PI * 2) : 1, mid = sea; let p = st.price[c]; p += (mid - p) * .06 + (rnd(st) - .5) * (C.kind === 'grain' ? .075 : .10); if (rnd(st) < .018) p += (rnd(st) < .5 ? -1 : 1) * (.1 + rnd(st) * .16); st.price[c] = clamp(p, .58, 1.65); st.push[c] *= .86; if (st.push[c + '@']) st.push[c + '@'] *= .86; const H = st.hist[c]; H.push(+this.priceOf(c).toFixed(2)); if (H.length > DAYS) H.shift(); }
  pk(c, dest) { return dest === 'hamlet' ? c + '@' : c; }
  priceOf(c, dest) { const st = this.st, C = CROPS[c]; let p = C.price * st.price[c] * (1 - (st.push[this.pk(c, dest)] || 0)); if (MARKETS[dest]) p *= MARKETS[dest].pay; else if (dest !== undefined && st.elev) { const e = st.elev[dest], full = e.q / ELEVATORS[dest].cap; p *= (1 + e.off) * ELEVATORS[dest].pay * (full > .8 ? .93 : full < .3 ? 1.03 : 1); } return p; }
  push(c, q, dest) { return Math.min(.55, q / ((CROPS[c].demand || 26000) * (MARKETS[dest]?.demand || 1)) * (CROPS[c].kind === 'grain' ? .3 : .34)); }
  quote(c, q, dest) { return this.priceOf(c, dest) * (1 - this.push(c, q, dest) / 2); }
  free(c) { const st = this.st; let q = st.stock[c] || 0; for (const o of st.orders) if (o.c === c) q -= o.left; return Math.max(0, q); }
  sell(c, q, dest) {
    const st = this.st; q = Math.min(Math.floor(q), Math.floor(this.free(c))); if (q <= 0) return fail('None of it is in storage'); const p = this.quote(c, q, dest), haul = CROPS[c].kind === 'grain' ? 'grain' : 'produce';
    st.orders.push({ id: st.nid++, c, q, left: q, out: 0, done: 0, dest, p, t: st.t }); const k = this.pk(c, dest); st.push[k] = Math.min(.6, (st.push[k] || 0) + this.push(c, q, dest)); this.goal('sell');
    return { ok: true, text: num(q) + ' ' + CROPS[c].unit + ' sold for ' + money(p * q), warn: this.mlist.some(m => MACHINES[m.type].haul === haul) ? '' : haul === 'grain' ? 'You need a grain truck to haul it' : 'You need a produce truck to haul it' };
  }
  cancelOrder(id) { const st = this.st, o = st.orders.find(o => o.id === id); if (!o) return fail('Already gone'); if (o.out) { o.q -= o.left; o.left = 0; } else st.orders = st.orders.filter(x => x !== o); return { ok: true }; }

  // ---- storage
  caps() { let grain = 0, produce = 0, cool = false; for (const o of Object.values(this.st.objs)) { const I = ITEMS[o.type]; grain += I.grain || 0; produce += I.produce || 0; cool = cool || I.cool; } return { grain, produce, cool }; }

  kindOf(c) { return CROPS[c].kind === 'grain' ? 'grain' : 'produce'; }
  storeNear(kind, x, z, me, c) { let b = null, bd = 1e9; const used = new Set(this.st.men.filter(m => m !== me && m.steps[0] && m.steps[0].b).map(m => m.steps[0].b)); for (const o of Object.values(this.st.objs)) if (ITEMS[o.type][kind]) { const [fx, fz] = frontOf(o), d = Math.hypot(fx - x, fz - z) + (used.has(o.id) ? 6 : 0) + (c && kind === 'produce' ? this.maker(o, c) ? -500 : ITEMS[o.type].herd || ITEMS[o.type].glass ? 60 : 0 : 0); if (d < bd) { bd = d; b = o; } } return b; }

  // ---- fields
  blockTiles(b) { const st = this.st, o = []; for (const [x, z, l] of PARCELS[b].runs) for (let k = 0; k < l; k++) { const i = at(x + k, z); if (st.g[i] === T.FIELD && !st.fid[i]) o.push(i); } return o; }
  fieldFrom(tiles, crop) { const st = this.st; if (!tiles.length) return null; let id = 1; while (st.fields[id]) id++; if (id > 250) return null; const f = st.fields[id] = { id, plan: crop || null, crop: null, grow: 0, water: 0, wn: 0, rough: 0, sprayed: 0, hurt: 1, age: 0, last: null, sown: 0, got: 0, till: true }; for (const i of tiles) { st.fid[i] = id; st.g[i] = T.FIELD; } this.bound(f); this.index(); return f; }
  parts(tiles) { const left = new Set(tiles), out = []; for (const s of tiles) { if (!left.has(s)) continue; left.delete(s); const q = [s]; for (let k = 0; k < q.length; k++) for (const d of [1, -1, N, -N]) if (left.has(q[k] + d)) { left.delete(q[k] + d); q.push(q[k] + d); } if (q.length > 5) out.push(q); } return out.sort((a, b) => b.length - a.length); } // a slanting road makes two fields of a parcel
  bound(f) { const st = this.st; let x0 = 99, z0 = 99, x1 = -1, z1 = -1, n = 0; for (let i = 0; i < N * N; i++) if (st.fid[i] === f.id) { const x = i % N, z = (i / N) | 0; n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } f.n = n; f.box = [x0, z0, x1, z1]; f.dir = x1 - x0 >= z1 - z0 ? 0 : 1; if (!n) { delete st.fields[f.id]; this.index(); } return n; } // dir 0: rows run along x
  count(f) { const st = this.st, c = [0, 0, 0, 0, 0], [x0, z0, x1, z1] = f.box; for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const i = at(x, z); if (st.fid[i] === f.id) { c[st.soil[i]]++; if (st.soil[i] === S.SOWN && st.extra[i] & 1) c[4]++; } } return c; } // [4]: sown tiles already picked this year
  mid(f) { return [(f.box[0] + f.box[2] + 1) / 2, (f.box[1] + f.box[3] + 1) / 2]; }
  setCrop(id, crop) {
    const f = this.st.fields[id]; if (!f) return fail('No such field'); const C = CROPS[f.crop];
    if (f.crop && C.perennial && crop !== f.crop) return fail('Pull out the ' + C.name.toLowerCase() + ' first'); f.plan = crop; this.goal('crop'); this.rev++; return { ok: true };
  }
  plough(id) { const st = this.st, f = st.fields[id]; if (!f) return fail('No such field'); for (let i = 0; i < N * N; i++) if (st.fid[i] === id) { st.soil[i] = S.STUBBLE; st.extra[i] = 0; } this.clearCrop(f); f.plan = null; this.rev++; return { ok: true }; }
  clearCrop(f) { if (f.crop) f.last = f.crop; f.crop = null; f.grow = 0; f.water = 0; f.wn = 0; f.rough = 0; f.sprayed = 0; f.hurt = 1; f.age = 0; f.sown = 0; f.ripe = 0; }
  // first and last day this crop can go in, as days from the start of the year
  window(c) { return CROPS[c].plant; }
  // how good the crop is, tile for tile, as a share of the usual
  yieldOf(f) { const w = f.wn ? f.water / f.wn : .85, C = CROPS[f.crop], r = f.sown ? f.rough / f.sown : 0; return (.55 + .5 * w) * (1 - .18 * r) * (1 + .13 * (f.n ? Math.min(1, f.sprayed / f.n) : 0)) * (f.last === f.crop && !C.perennial ? .88 : 1) * f.hurt * (C.perennial ? clamp((f.age - C.perennial + 1) * .8, .0, 1) : 1); }
  ripe(f) { const C = CROPS[f.crop]; if (!C) return false; if (C.perennial) { const d = this.day; return f.age >= C.perennial && d >= C.season[0] && d <= C.season[1] + 1; } return f.grow >= 1; }
  // everything that could be done in a field right now
  ops(f) {
    const st = this.st, d = this.day, c = this.count(f), out = [], frozen = st.temp < -5 && (d < 11 || d > 43) || st.snow > .25; f.c = c;
    if (f.crop) {
      const C = CROPS[f.crop]; if (this.ripe(f)) { const left = c[S.SOWN] - (C.perennial ? c[4] : 0); if (left) out.push({ op: reapOp(f.crop), left, stop: C.kind !== 'fruit' && st.wet > .4 ? 'Too wet to harvest' : st.snow > .35 ? 'Snow on the field' : '', end: C.perennial ? C.season[1] + 1 : null, pri: 90 }); }
      else if (!C.perennial && d >= 20 && d < 28 && f.grow > .15 && f.grow < .8 && f.sprayed < f.n * .97 && c[S.SOWN]) out.push({ op: 'spray', left: Math.max(1, c[S.SOWN] - f.sprayed), stop: falling(st) ? 'Waiting for the rain to stop' : '', end: 28, pri: 40, extra: true });
    }
    const p = f.plan; if (p && (!f.crop || f.crop === p && !this.ripe(f) && (f.grow < .2 || CROPS[p].perennial))) {
      const w = CROPS[p].plant, open = d >= w[0] && d < w[1] + 1, soon = d >= Math.max(11.5, w[0] - 5) && d < w[0], raw = c[S.STUBBLE] + c[S.CUT], rush = w[1] + 1 - d, tiller = this.mlist.some(m => MACHINES[m.type].job === 'till');
      const till = raw && f.till && tiller && !(this.hurry && d > w[0] - 1), stop = frozen ? 'The ground is frozen' : st.wet > .75 ? 'Too wet to work' : '';
      if ((open || soon) && till) out.push({ op: 'till', left: raw, stop, end: w[1] + 1, pri: open ? 72 : 50 });
      const ready = c[S.TILLED] + (till ? 0 : raw); if (open && ready && (!till || ready > 40 || this.mlist.filter(m => MACHINES[m.type].pull && m.at === 'slot').length)) out.push({ op: sowOp(p), left: ready, stop, end: w[1] + 1, pri: 80, rough: !till });
    }
    if (!f.crop && !out.length && f.till && d >= 32 && d < 43 && f.plan) { const raw = c[S.STUBBLE] + c[S.CUT]; if (raw) out.push({ op: 'till', left: raw, stop: frozen ? 'The ground is frozen' : st.wet > .75 ? 'Too wet to work' : '', end: 43, pri: 25, extra: true }); }
    return out;
  }
  wants(f, op, i) { const s = this.st.soil[i]; switch (op.op) { case 'till': return s === S.STUBBLE || s === S.CUT; case 'seed': case 'plant': return s === S.TILLED || op.rough && (s === S.STUBBLE || s === S.CUT); case 'spray': return s === S.SOWN && !(this.st.extra[i] & 2); default: return s === S.SOWN && !(this.st.extra[i] & 1); } }

  // ---- a machine does one tile
  doTile(f, op, i, m) {
    const st = this.st;
    switch (op.op) {
      case 'till': st.soil[i] = S.TILLED; this.pay('Fuel and spray', TILL_COST); break;
      case 'seed': case 'plant': { const C = CROPS[f.plan]; if (!f.crop) { const L = f.last; this.clearCrop(f); f.last = L; f.crop = f.plan; } if (st.soil[i] !== S.TILLED) f.rough++; st.soil[i] = S.SOWN; st.extra[i] = 0; f.sown++; this.pay('Seed and fertilizer', C.seed); break; }
      case 'spray': st.extra[i] |= 2; f.sprayed++; this.pay('Fuel and spray', SPRAY_COST); break;
      default: { const C = CROPS[f.crop], q = C.yield * this.yieldOf(f) * (.9 + .2 * hash(i, f.id)); if (!m.load || m.load.c !== f.crop) m.load = { c: f.crop, q: 0 }; m.load.q += q; f.got += q; if (C.perennial) st.extra[i] |= 1; else st.soil[i] = S.CUT; }
    }
    m.cond = Math.max(.15, m.cond - .00022); st.touch = (st.touch || 0) + 1;
  }
  fieldDone(f, op) { // was that the last of it?
    const c = this.count(f), C = CROPS[f.crop]; if (op === 'reap' || op === 'dig' || op === 'pick') { if (C && !(c[S.SOWN] - (C.perennial ? c[4] : 0))) { this.say(C.name + ': harvest done, ' + num(f.got) + ' ' + C.unit, 'good', this.mid(f)); this.goal('harvest'); f.got = 0; if (!C.perennial) this.clearCrop(f); } } else if ((op === 'seed' || op === 'plant') && !(c[0] + c[1] + c[3])) this.once('sown' + f.id, 6, () => this.say(CROPS[f.crop].name + ': all in the ground', 'good', this.mid(f)));
  }

  // ---- building
  canPut(type, x, z, rot, x2, z2) {
    const st = this.st, I = ITEMS[type]; if (!I) return fail('Nothing picked'); const list = []; let ok = true, reason = ''; const keep = new Set(); if (!I.line) for (const o of Object.values(st.objs)) { const J = ITEMS[o.type]; if (J.park) for (let i = 0; i < J.park; i++) { const s = spotOf(o, i); keep.add(Math.floor(s.fx) + ',' + Math.floor(s.fz)); } else if (J.grain || J.produce || J.beds) keep.add(frontOf(o).map(Math.floor).join()); }
    const test = (tx, tz) => { let r = ''; if (!inside(tx, tz)) r = 'Off the map'; else { const i = at(tx, tz), b = blockOf(tx, tz), g = st.g[i]; if (b < 0 || !st.land[b] || !st.land[b].own) r = 'You do not own this land'; else if (st.occ[i]) r = 'Something is in the way'; else if (g === T.WATER) r = 'That is water'; else if (st.deco[i]) r = 'Trees are in the way'; else if (g === T.FIELD && st.soil[i] === S.SOWN) r = 'A crop is growing here'; else if (keep.has(tx + ',' + tz)) r = 'This would block a door'; else if (I.line && g === T.LANE) r = 'There is a lane already'; else if (!I.line && this.mlist.some(m => m.at !== 'slot' && Math.abs(m.x - tx - .5) < .8 && Math.abs(m.z - tz - .5) < .8)) r = 'A machine is in the way'; } list.push([tx, tz, !r]); if (r && !(I.line && r === 'There is a lane already')) { ok = false; reason = reason || r; } return !r; };
    if (I.line) { let n = 0; for (const [a, b] of linePts(x, z, x2, z2)) if (test(a, b)) n++; if (!n) { ok = false; reason = reason || 'There is a lane already'; } const cost = n * I.cost; if (ok && st.cash < cost) return { ok: false, reason: 'You need ' + money(cost - st.cash) + ' more', tiles: list, cost }; return { ok, reason, tiles: list, cost }; }
    for (const [a, b] of tilesOf(type, x, z, rot)) test(a, b); if (ok && I.limit && Object.values(st.objs).filter(o => o.type === type).length >= I.limit) { ok = false; reason = 'One is enough'; }
    if (ok && st.cash < I.cost) { ok = false; reason = 'You need ' + money(I.cost - st.cash) + ' more'; } let note = ''; if (ok && (I.park || I.grain || I.produce)) { const [fx, fz] = frontOf({ type, x, z, rot }), tx = Math.floor(fx), tz = Math.floor(fz); if (!inside(tx, tz) || !goCost(st, tx, tz)) note = 'The front is blocked: turn it round'; }
    return { ok, reason, tiles: list, cost: I.cost, note };
  }
  put(type, x, z, rot) { const st = this.st, id = st.nid++, o = st.objs[id] = { id, type, x, z, rot }; for (const [a, b] of tilesOf(type, x, z, rot)) { const i = at(a, b); this.unfield(i); st.g[i] = T.BUILD; st.occ[i] = id; if (type === 'pad') st.g[i] = rot > 3 ? T.YARD : T.LANE; } this.rev++; return o; }
  unfield(i) { const st = this.st, f = st.fields[st.fid[i]]; st.fid[i] = 0; st.soil[i] = 0; st.extra[i] = 0; if (f) this.bound(f); }
  build(type, x, z, rot, x2, z2) {
    const r = this.canPut(type, x, z, rot, x2, z2); if (!r.ok) return r; const st = this.st, I = ITEMS[type]; this.pay('Buildings', r.cost);
    if (I.line) { for (const [a, b, ok] of r.tiles) if (ok) { const i = at(a, b); this.unfield(i); st.g[i] = T.LANE; } this.rev++; } else { const o = this.put(type, x, z, rot); this.emit('built', { x, z }); if (!I.keep) this.goal('build'); return { ok: true, id: o.id }; } return { ok: true };
  }
  canClear(id) { const st = this.st, o = st.objs[id]; if (!o) return fail('Nothing there'); const I = ITEMS[o.type]; if (o.n > 0) return fail('Sell the animals first'); if (st.men.some(m => m.steps.some(q => q.o === id && (q.k === 'go' || q.k === 'care') || q.b === id))) return fail('Someone is working there'); if (I.park) { let need = 0; for (const m of this.mlist) if (m.slot && m.slot[0] === id) need++; if (need > this.spots().length) return fail('Its machines have nowhere else to park'); if (this.mlist.some(m => m.slot && m.slot[0] === id && m.at !== 'slot')) return fail('One of its machines is out working'); } if (I.beds && st.men.length > this.beds() - I.beds) return fail('Workers live here'); const C = this.caps(); if (I.grain && this.heldQty('grain') > C.grain - I.grain) return fail('There is grain in it'); if (I.produce && this.heldQty('produce') > C.produce - I.produce) return fail('There is produce in it'); return { ok: true, back: Math.round(I.cost * .4) }; }
  clear(id) { const r = this.canClear(id); if (!r.ok) return r; const st = this.st, o = st.objs[id], was = this.mlist.filter(m => m.slot && m.slot[0] === id); for (const [a, b] of tilesOf(o.type, o.x, o.z, o.rot)) { const i = at(a, b); st.occ[i] = 0; st.g[i] = T.YARD; } delete st.objs[id]; this.earn('Buildings', r.back); for (const m of was) { m.slot = null; m.slot = this.spots()[0]; if (m.at === 'slot') this.toSlot(m); } this.rev++; return r; }
  clearLane(x, z) { const st = this.st, i = at(x, z); if (st.g[i] === T.LANE && !st.occ[i] && blockOf(x, z) >= 0) { st.g[i] = T.YARD; this.rev++; return { ok: true }; } if (st.deco[i] && st.land[blockOf(x, z)]?.own) { if (st.cash < 150) return fail('Clearing trees costs $150'); this.pay('Buildings', 150); st.deco[i] = 0; st.g[i] = T.YARD; this.rev++; return { ok: true }; } return fail('Nothing to clear here'); }
  // a rectangle of open ground of yours becomes a field
  canField(x, z, x2, z2, turn) { const st = this.st, tiles = []; let a = Math.min(x, x2), b = Math.max(x, x2), c = Math.min(z, z2), d = Math.max(z, z2), n = 0; const u0 = Math.min(x + z, x2 + z2), u1 = Math.max(x + z, x2 + z2), v0 = Math.min(x - z, x2 - z2), v1 = Math.max(x - z, x2 - z2); if (turn) { a = Math.floor((u0 + v0) / 2); b = Math.ceil((u1 + v1) / 2); c = Math.floor((u0 - v1) / 2); d = Math.ceil((u1 - v0) / 2); } for (let k = c; k <= d; k++) for (let i = a; i <= b; i++) { if (turn && (i + k < u0 || i + k > u1 || i - k < v0 || i - k > v1)) continue; const j = inside(i, k) ? at(i, k) : -1, bl = j < 0 ? -1 : blockOf(i, k), ok = bl >= 0 && st.land[bl] && st.land[bl].own && !st.occ[j] && !st.deco[j] && (st.g[j] === T.YARD || st.g[j] === T.GRASS || st.g[j] === T.FIELD) && !st.fid[j]; tiles.push([i, k, ok]); if (ok) n++; } const w = b - a + 1, h = d - c + 1; return n < 9 || Math.min(w, h) < 3 ? { ok: false, reason: n ? 'Make it at least 3 tiles wide' : 'Drag over open ground you own', tiles } : { ok: true, tiles, acres: n / 4 }; }
  makeField(x, z, x2, z2, turn) { const r = this.canField(x, z, x2, z2, turn); if (!r.ok) return r; const f = this.fieldFrom(r.tiles.filter(t => t[2]).map(t => at(t[0], t[1])), null); return f ? { ok: true, id: f.id } : fail('That is all the fields there can be'); }
  removeField(id) { const st = this.st, f = st.fields[id]; if (!f) return fail('No such field'); if (st.men.some(m => m.work && m.work.f === id)) return fail('Someone is working in it'); for (let i = 0; i < N * N; i++) if (st.fid[i] === id) { st.fid[i] = 0; st.g[i] = T.YARD; st.soil[i] = 0; st.extra[i] = 0; } delete st.fields[id]; this.index(); return { ok: true }; }
  buyLand(b) { const st = this.st, L = st.land[b]; if (!L) return fail('Not for sale'); if (L.own) return fail('You own this already'); if (st.cash < L.price) return fail('You need ' + money(L.price - st.cash) + ' more'); this.pay('Land', L.price); L.own = true; const f = this.parts(this.blockTiles(b)).map(t => this.fieldFrom(t, null))[0]; this.goal('land'); for (const O of st.land) if (O && !O.own) O.price = Math.round(O.price * 1.05 / 500) * 500; return { ok: true, id: f && f.id }; }

  // ---- machines
  spots() { const st = this.st, used = new Set(this.mlist.filter(m => m.slot).map(m => m.slot.join())), o = []; for (const b of Object.values(st.objs).sort((a, b) => (ITEMS[b.type].roof ? 1 : 0) - (ITEMS[a.type].roof ? 1 : 0))) for (let i = 0; i < (ITEMS[b.type].park || 0); i++) if (!used.has(b.id + ',' + i)) o.push([b.id, i]); return o; }
  parking() { let n = 0; for (const o of Object.values(this.st.objs)) n += ITEMS[o.type].park || 0; return n; }
  spot(m) { return spotOf(this.st.objs[m.slot[0]], m.slot[1]); }
  toSlot(m) { const s = this.spot(m); m.x = s.x; m.z = s.z; m.h = s.h; m.at = 'slot'; m.tow = 0; m.by = 0; }
  addMachine(type) { const st = this.st, id = st.nid++, m = st.mach[id] = { id, type, cond: 1, load: null, slot: this.spots()[0] || null, x: 0, z: 0, h: 0, at: 'slot', by: 0, tow: 0, imp: 0 }; this.index(); if (m.slot) this.toSlot(m); return m; }
  buy(type) {
    const st = this.st, M = MACHINES[type]; if (st.cash < M.price) return fail('You need ' + money(M.price - st.cash) + ' more'); if (!this.spots().length) return fail('Every parking spot is taken. Build a shed or parking spots first');
    this.pay('Equipment', M.price); const m = this.addMachine(type); m.at = 'dealer'; const k = this.mlist.filter(q => q.at === 'dealer').length - 1; m.x = 33.2 - (k % 3) * 1.15; m.z = 25.2 - ((k / 3) | 0) * 1.2; m.h = Math.PI / 2; this.goal('buy'); return { ok: true, m };
  }
  canSellMachine(id) { const m = this.st.mach[id]; if (!m) return fail('Gone'); if (m.at !== 'slot' || m.by) return fail('It is out working'); if (m.load && m.load.q > 1) return fail('It still has a load in it'); return { ok: true, back: Math.round(MACHINES[m.type].price * SELL_BACK * (.5 + .5 * m.cond)) }; }
  sellMachine(id) { const r = this.canSellMachine(id); if (!r.ok) return r; delete this.st.mach[id]; this.earn('Equipment', r.back); this.index(); return r; }
  serviceCost(m) { return Math.round((1 - m.cond) * MACHINES[m.type].price * .12); }
  service(id) { const m = this.st.mach[id], c = this.serviceCost(m); if (c < 1) return fail('It is in good shape'); if (this.st.cash < c) return fail('Not enough cash'); this.pay('Repairs', c); m.cond = 1; return { ok: true }; }

  serviceAll() { const L = this.mlist.filter(m => m.cond < .9), c = L.reduce((a, m) => a + this.serviceCost(m), 0); if (!L.length) return fail('Everything is in good shape'); if (this.st.cash < c) return fail('Not enough cash'); this.pay('Repairs', c); for (const m of L) m.cond = 1; return { ok: true, text: 'Serviced for ' + money(c) }; }

  // ---- workers
  beds() { let n = 0; for (const o of Object.values(this.st.objs)) n += ITEMS[o.type].beds || 0; return n; }
  newName() { const used = new Set(this.st.men.map(m => m.name)), any = L => L[Math.floor(Math.random() * L.length)], free = NAMES.filter(n => !used.has(n)); return { name: any(free.length ? free : NAMES), last: any(LAST) }; }
  addMan() { const st = this.st, h = Object.values(st.objs).find(o => ITEMS[o.type].beds), [x, z] = frontOf(h), m = { id: st.nid++, ...this.newName(), x: x + (rnd(st) - .5), z: z + rnd(st) * .4, h: 0, steps: [], veh: 0, role: 'any', look: Math.floor(rnd(st) * 6), task: '', why: '' }; st.men.push(m); this.rev++; return m; }
  hire() { const st = this.st; if (st.men.length >= this.beds()) return fail('No free bed. Build a bunkhouse or a farmhouse'); if (st.cash < HIRE) return fail('Hiring costs ' + money(HIRE)); this.pay('Wages', HIRE); const m = this.addMan(); this.goal('hire'); return { ok: true, m }; }
  fire(id) { const st = this.st, m = st.men.find(m => m.id === id); if (!m) return fail('Gone'); if (m.steps.length) return fail(m.name + ' is out working. Try again when the job is done'); if (st.men.length < 2) return fail('Someone has to run the place'); st.men = st.men.filter(x => x !== m); this.rev++; return { ok: true }; }
  setRole(id, r) { const m = this.st.men.find(m => m.id === id); if (m) m.role = r; return { ok: true }; }

  // ---- barns and greenhouses. A worker looks in once a week: feeds, cleans, and brings what is ready out onto pallets.
  maker(o, c) { const I = ITEMS[o.type]; return I.herd ? c in HERDS[I.herd].makes : !!I.glass && o.crop === c; }
  chores() { return Object.values(this.st.objs).filter(o => ITEMS[o.type].herd ? o.n > 0 : ITEMS[o.type].glass && o.crop); }
  buyHerd(id, n) { const st = this.st, o = st.objs[id], H = o && HERDS[ITEMS[o.type].herd]; if (!H) return fail('Not a barn'); n = Math.min(n, H.cap - (o.n || 0)); if (n < 1) return fail('The barn is full'); const c = n * H.each; if (st.cash < c) return fail('You need ' + money(c - st.cash) + ' more'); this.pay('Animals', c); if (!o.n) { o.care = .8; o.seen = st.t; o.made = {}; o.due = {}; } o.n = (o.n || 0) + n; this.goal('herd'); this.rev++; return { ok: true, text: num(n) + ' ' + (n > 1 ? H.many : H.one) + ' in the barn' }; }
  sellHerd(id, n) { const st = this.st, o = st.objs[id], H = o && HERDS[ITEMS[o.type].herd]; if (!H || !o.n) return fail('No animals here'); n = Math.min(n, o.n); const v = Math.round(n * H.each * .6); o.n -= n; if (!o.n) { o.made = {}; o.due = {}; } this.earn('Animals', v); this.rev++; return { ok: true, text: num(n) + ' ' + (n > 1 ? H.many : H.one) + ' sold for ' + money(v) }; }
  setGlass(id, c) { const o = this.st.objs[id]; if (!o || !GLASS[c]) return fail('It does not grow here'); if (o.crop === c) return { ok: true }; const was = o.crop; o.crop = c; o.grow = 0; o.sown = 0; if (!was) { o.care = .8; o.seen = this.st.t - 1; } this.goal('glass'); this.rev++; return { ok: true }; }
  room() { return Math.max(0, this.caps().produce - this.heldQty('produce')); }
  tended1(o) { // what a visit does
    const st = this.st, I = ITEMS[o.type]; o.seen = st.t; const put = (c, q) => { q = Math.min(q, this.room()); if (q > 0) st.stock[c] = (st.stock[c] || 0) + q; return q; }, full = () => this.once('nopallet', 7, () => this.say('No room for more pallets. Sell some or build a produce shed', 'bad', frontOf(o)));
    if (I.herd) { const H = HERDS[I.herd]; for (const c in H.makes) { if (H.on[c] && !o.due[c] || !(o.made[c] > .5)) continue; const all = o.made[c], q = put(c, all); o.made[c] -= q; if (q < all - 1) full(); else { if (H.on[c]) this.say(num(q) + ' lb of ' + CROPS[c].name.toLowerCase() + ' ready to sell', 'good', frontOf(o)); o.due[c] = 0; } } return; }
    const G = GLASS[o.crop]; if (!G) return; if (o.sown && o.grow >= 1) { const want = G.crop * (.4 + .6 * o.care) - (o.out || 0), q = put(o.crop, want); o.out = (o.out || 0) + q; if (q < want - 1) return full(); o.out = 0; o.sown = 0; this.say(num(q) + ' lb of ' + CROPS[o.crop].name.toLowerCase() + ' picked', 'good', frontOf(o)); } if (!o.sown) { this.pay('Seed and fertilizer', G.seed); o.sown = 1; o.grow = 0; }
  }
  barnDay(d) {
    const st = this.st; for (const o of this.chores()) { const I = ITEMS[o.type], late = st.t - o.seen; o.care = clamp(o.care + (late < 1.35 ? .15 : -.15), .1, 1); if (late > 2.5) this.once('late' + o.id, 5, () => this.say('Nobody has been to the ' + I.name.toLowerCase() + ' for ' + Math.floor(late) + ' weeks', 'bad', frontOf(o)));
      if (I.glass) { if (o.sown) o.grow = Math.min(1, o.grow + (.55 + .5 * o.care) / GLASS[o.crop].cycle); if (st.temp < 8) this.pay('Heating', HEAT); continue; }
      const H = HERDS[I.herd]; let need = H.feed * o.n / H.cap; for (const c of FEED) { const q = Math.min(need, this.free(c)); if (q > 0) { st.stock[c] -= q; need -= q; } } if (need > .01) this.pay('Feed', need * FEED_PRICE);
      for (const c in H.makes) { const k = H.makes[c] * o.n * (.3 + .7 * o.care), top = H.makes[c] * H.cap * (H.on[c] ? DAYS : 6); o.made[c] = Math.min(top, (o.made[c] || 0) + k); if (H.on[c] && H.on[c].includes(d)) o.due[c] = 1; } }
  }

  // ---- who does what
  idle(type) { return this.mlist.filter(m => m.at === 'slot' && !m.by && MACHINES[m.type].job === type); }
  tractor(need, has) { const l = this.mlist.filter(m => MACHINES[m.type].pull >= need && (m.id === has || m.at === 'slot' && !m.by)); if (has && l.some(m => m.id === has)) return this.st.mach[has]; return l.sort((a, b) => MACHINES[a.type].pull - MACHINES[b.type].pull)[0]; }
  // All open work, best first. why: what each thing is waiting for.
  work() {
    const st = this.st, L = [], out = {}; for (const m of st.men) if (m.work) { const k = m.work.f + m.work.op; out[k] = (out[k] || 0) + 1; }
    for (const f of this.flist) for (const o of this.ops(f)) { const crew = out[f.id + o.op] || 0; L.push({ k: 'field', f: f.id, ...o, crew, why: o.stop || '' }); }
    for (const m of this.mlist) { if (m.at === 'dealer' && !m.by) L.push({ k: 'fetch', m: m.id, pri: 85, why: '' }); if ((m.full || m.call) && !m.help && m.load) L.push({ k: 'meet', m: m.id, pri: 95, why: '' }); if (m.at === 'slot' && !m.by && m.load && m.load.q > 1 && !m.tow) { const k = this.kindOf(m.load.c); L.push({ k: 'dump', m: m.id, pri: 60, why: this.caps()[k] - this.heldQty(k) < 1 ? k === 'grain' ? 'The bins are full' : 'No room for more pallets' : '' }); } }
    for (const m of this.mlist) { const M = MACHINES[m.type]; if (M.job && M.hold && m.at === 'out') { const s = this.reaping(m); if (s && !this.tended(m)) L.push({ k: 'follow', m: m.id, c: st.fields[s.f]?.crop, pri: 78, why: '' }); } }
    for (const o of this.chores()) { const late = st.t - o.seen; if (late > .85) L.push({ k: 'tend', o: o.id, pri: 74 + Math.min(14, (late - 1) * 5), why: '' }); }
    for (const o of st.orders) if (o.left > 0) L.push({ k: 'haul', o: o.id, pri: 70 + Math.min(12, (st.t - o.t) * 3), why: '' }); return L.sort((a, b) => b.pri - a.pri);
  }
  // Is there time to cultivate everything before seeding? If not, they seed straight into the stubble and take the smaller crop.
  haste() {
    const d = this.day; let need = 0, end = 99, from = 99; for (const f of this.flist) { const p = f.plan && CROPS[f.plan].plant; if (!p || f.crop && f.crop !== f.plan || d < p[0] - 5 || d >= p[1] + 1) continue; const c = this.count(f), raw = c[S.STUBBLE] + c[S.CUT]; if (!raw && !c[S.TILLED]) continue; need += raw * (f.till ? 2 : 1) + c[S.TILLED]; end = Math.min(end, p[1] + 1); }
    if (!need) { this.hurry = false; return; } let rate = 0, n = 0; const wide = k => Math.max(0, ...this.mlist.filter(m => MACHINES[m.type].job === k).map(m => MACHINES[m.type].wide)), w = Math.min(wide('till') || 2, wide('seed') || wide('plant') || 2); for (const m of this.mlist) { const M = MACHINES[m.type]; if (M.pull && n < this.st.men.length) { n++; rate += M.pace * w * .75 * DAY_SEC; } } const k = need / Math.max(1, rate * (end - Math.max(d, 11.5))); this.hurry = this.hurry ? k > .75 : k > 1;
  }
  dispatch() {
    this.haste(); const st = this.st, L = this.work(); this.jobs = L; let men = st.men.filter(m => !m.steps.length);
    for (const j of L) {
      if (j.why) continue; const ok = men.filter(m => m.role === 'any' || m.role === (j.k === 'field' || j.k === 'fetch' ? 'field' : j.k === 'tend' ? 'barn' : 'haul')); const r = this.plan(j, ok); if (r.why) { j.why = r.why; continue; } men = men.filter(m => m !== r.man);
    }
    for (const m of men) { if (m.why !== 'home') { m.why = 'home'; m.task = 'At home'; } this.potter(m); }
  }
  near(men, x, z) { return men.slice().sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]; }
  plan(j, men, held) { // held: {man, tractor} when someone already sits on a tractor and wants the next job
    const st = this.st; const W = (m) => ({ why: '', man: m });
    if (j.k === 'field') {
      const crew = j.crew || 0; if (crew && j.left < crew * 14 + 8) return { why: 'Being worked on' }; const f = st.fields[j.f], [cx, cz] = this.mid(f), M = MACHINES; let list = this.idle(j.op); if (!list.length) return { why: crew ? 'Being worked on' : this.mlist.some(m => M[m.type].job === j.op) ? 'The ' + NEED[j.op] + ' is busy' : 'Needs a ' + NEED[j.op] }; list = list.sort((a, b) => M[b.type].wide - M[a.type].wide);
      for (const imp of list) { if (M[imp.type].self) { const man = held ? null : this.near(men, imp.x, imp.z); if (!man) return { why: 'Waiting for a worker' }; this.take(man, imp); man.steps = [{ k: 'walk', m: imp.id }, { k: 'board', m: imp.id }, { k: 'field', f: f.id, op: j.op }, { k: 'home' }]; man.task = OPS[j.op] + ' ' + CROPS[f.crop || f.plan].name.toLowerCase(); man.work = { f: f.id, op: j.op }; j.crew = crew + 1; return W(man); }
        const tr = this.tractor(M[imp.type].need, held && held.tr.id); if (!tr) continue; const man = held ? held.man : this.near(men, tr.x, tr.z); if (!man) return { why: 'Waiting for a worker' }; this.take(man, tr); imp.by = man.id; man.steps = [...(held ? [] : [{ k: 'walk', m: tr.id }, { k: 'board', m: tr.id }]), { k: 'hitch', m: imp.id }, { k: 'field', f: f.id, op: j.op }, { k: 'home' }]; man.task = OPS[j.op] + ' ' + CROPS[f.crop || f.plan].name.toLowerCase(); man.work = { f: f.id, op: j.op }; j.crew = crew + 1; return W(man); }
      const need = Math.min(...list.map(m => M[m.type].need)); return { why: this.mlist.some(m => M[m.type].pull >= need) ? 'Waiting for a tractor' : 'Needs a stronger tractor' };
    }
    if (j.k === 'tend') { if (held) return { why: 'Waiting for a worker' }; const o = st.objs[j.o], p = frontOf(o), man = this.near(men, p[0], p[1]); if (!man) return { why: 'Waiting for a worker' }; man.why = ''; man.path = null; man.wait = 0; man.steps = [{ k: 'go', o: o.id }, { k: 'care', o: o.id }]; man.task = 'Looking after the ' + ITEMS[o.type].name.toLowerCase(); return W(man); }
    if (held) { const m = j.k === 'fetch' && st.mach[j.m]; if (!m || !MACHINES[m.type].need) return { why: 'Waiting for a worker' }; m.by = held.man.id; held.man.steps = [{ k: 'hitch', m: m.id }, { k: 'home' }]; held.man.task = 'Fetching the ' + MACHINES[m.type].name.toLowerCase(); return W(held.man); }
    if (j.k === 'fetch') { const m = st.mach[j.m]; if (MACHINES[m.type].self || MACHINES[m.type].pull) { const man = this.near(men, m.x, m.z); if (!man) return { why: 'Waiting for a worker' }; this.take(man, m); man.steps = [{ k: 'walk', m: m.id }, { k: 'board', m: m.id }, { k: 'home' }]; man.task = 'Fetching the ' + MACHINES[m.type].name.toLowerCase(); return W(man); } const tr = this.tractor(1); if (!tr) return { why: this.mlist.some(m => MACHINES[m.type].pull) ? 'Waiting for a tractor' : 'Needs a tractor to pull it home' }; const man = this.near(men, tr.x, tr.z); if (!man) return { why: 'Waiting for a worker' }; this.take(man, tr); m.by = man.id; man.steps = [{ k: 'walk', m: tr.id }, { k: 'board', m: tr.id }, { k: 'hitch', m: m.id }, { k: 'home' }]; man.task = 'Fetching the ' + MACHINES[m.type].name.toLowerCase(); return W(man); }
    if (j.k === 'dump') { const m = st.mach[j.m]; if (MACHINES[m.type].need) { const tr = this.tractor(1); if (!tr) return { why: 'Waiting for a tractor' }; const man = this.near(men, tr.x, tr.z); if (!man) return { why: 'Waiting for a worker' }; this.take(man, tr); m.by = man.id; man.steps = [{ k: 'walk', m: tr.id }, { k: 'board', m: tr.id }, { k: 'hitch', m: m.id }, { k: 'store' }, { k: 'home' }]; man.task = 'Emptying the ' + MACHINES[m.type].name.toLowerCase(); return W(man); } const man = this.near(men, m.x, m.z); if (!man) return { why: 'Waiting for a worker' }; this.take(man, m); man.steps = [{ k: 'walk', m: m.id }, { k: 'board', m: m.id }, { k: 'store' }, { k: 'home' }]; man.task = 'Emptying the ' + MACHINES[m.type].name.toLowerCase(); return W(man); }
    if (j.k === 'follow' && !j.c) return { why: 'Being worked on' }; const c = j.k === 'follow' ? j.c : j.k === 'haul' ? st.orders.find(o => o.id === j.o).c : st.mach[j.m].load.c, kind = this.kindOf(c), all = this.mlist.filter(m => MACHINES[m.type].haul === kind), tr = all.filter(m => m.at === 'slot' && !m.by && !(m.load && m.load.q > 1)).sort((a, b) => MACHINES[b.type].hold - MACHINES[a.type].hold)[0];
    if (!tr) return { why: all.length ? 'The truck is busy' : kind === 'grain' ? 'Needs a grain truck' : 'Needs a produce truck' }; const man = this.near(men, tr.x, tr.z); if (!man) return { why: 'Waiting for a worker' }; this.take(man, tr);
    if (j.k === 'follow') { man.steps = [{ k: 'walk', m: tr.id }, { k: 'board', m: tr.id }, { k: 'again', m: j.m }]; man.task = 'Trucking ' + CROPS[c].name.toLowerCase() + ' home from the field'; return W(man); }
    if (j.k === 'meet') { st.mach[j.m].help = man.id; man.steps = [{ k: 'walk', m: tr.id }, { k: 'board', m: tr.id }, { k: 'meet', m: j.m, stay: j.m }, { k: 'store' }, { k: 'again', m: j.m }]; man.task = 'Meeting the ' + MACHINES[st.mach[j.m].type].name.toLowerCase(); }
    else { man.steps = [{ k: 'walk', m: tr.id }, { k: 'board', m: tr.id }, { k: 'load', o: j.o }, { k: 'sell', o: j.o }, { k: 'home' }]; man.task = 'Hauling ' + CROPS[c].name.toLowerCase(); } return W(man);
  }
  take(man, m) { m.by = man.id; man.why = ''; man.path = null; }
  potter(m) { if (m.path || rnd(this.st) > .012) return; const h = Object.values(this.st.objs).filter(o => ITEMS[o.type].beds)[m.id % 2] || Object.values(this.st.objs).find(o => ITEMS[o.type].beds), [x, z] = frontOf(h); m.path = this.way(m.x, m.z, x + (rnd(this.st) - .5) * 1.8, z + rnd(this.st) * .7, true); m.quad = 0; if (this.len(m.path) > 7) m.quad = 1; }

  // ---- moving along a line of points
  way(x0, z0, x1, z1, foot) { const p = route(this.st, x0, z0, x1, z1, foot); return { p, i: 0 }; }
  line(pts) { return { p: pts, i: 0 }; }
  len(w) { let d = 0; for (let i = 1; i < w.p.length; i++) d += Math.hypot(w.p[i][0] - w.p[i - 1][0], w.p[i][1] - w.p[i - 1][1]); return d; }
  // moves e on by d; returns what is left over once it is there
  along(e, w, d, back) {
    while (d > 0 && w.i < w.p.length - 1) { const b = w.p[w.i + 1], dx = b[0] - e.x, dz = b[1] - e.z, l = Math.hypot(dx, dz); if (l < 1e-4) { w.i++; continue; } const h = Math.atan2(dx, dz) + (back ? Math.PI : 0), s = Math.min(l, d); e.h += clamp(angDiff(e.h, h), -s * 3.4 - .05, s * 3.4 + .05); e.x += dx / l * s; e.z += dz / l * s; d -= s; if (s >= l - 1e-6) w.i++; } return w.i >= w.p.length - 1;
  }
  tow(m) { const i = this.st.mach[m.imp]; if (!i) return; const back = MACHINES[m.type].pull === 3 ? .62 : .47, L = .73, hx = m.x - Math.sin(m.h) * back, hz = m.z - Math.cos(m.h) * back, dx = hx - i.x, dz = hz - i.z; if (Math.hypot(dx, dz) > .02) i.h = Math.atan2(dx, dz); const k = angDiff(m.h, i.h); if (Math.abs(k) > 1.35) i.h = m.h + Math.sign(k) * 1.35; i.x = hx - Math.sin(i.h) * L; i.z = hz - Math.cos(i.h) * L; }
  // the towns: how much is in the way at this time of day
  traffic(m) { const p = placeAt(Math.floor(m.x), Math.floor(m.z)); if (!p) return 1; const f = this.st.t % 1; return p.big ? f > .3 && f < .8 ? .5 : .68 : .8; }
  speed(m, field) { const M = MACHINES[m.type], imp = this.st.mach[m.imp], c = Math.min(m.cond, imp ? imp.cond : 1); let v = field ? M.pace : isRoad(this.st, Math.floor(m.x), Math.floor(m.z)) ? M.road : M.road * .55; if (c < .5) v *= .6 + c * .8; if (field && this.hasShop) v *= 1.1; if (this.st.snow > .4) v *= .8; return field ? v : v * this.traffic(m); }
  // someone ahead going the same way, or a train at the crossing
  jam(m) { const sx = Math.sin(m.h), sz = Math.cos(m.h); for (const o of this.mlist) { if (o === m || o.id === m.imp || !o.v || o.at !== 'out') continue; const dx = o.x - m.x, dz = o.z - m.z, f = dx * sx + dz * sz; if (f > 0 && f < 1.5 && Math.abs(dx * sz - dz * sx) < .3 && Math.cos(o.h - m.h) > .6) return true; } return false; }
  heldQty(kind) { let q = 0; for (const c in this.st.stock) if (this.kindOf(c) === kind) q += this.st.stock[c]; return q; }

  // ---- getting a truck into place. F: where it must stand and which way it must face. back: it reverses in.
  curve(x0, z0, h0, x1, z1, h1, k) { const o = [], a = [x0 + Math.sin(h0) * k, z0 + Math.cos(h0) * k], b = [x1 - Math.sin(h1) * k, z1 - Math.cos(h1) * k]; for (let i = 0; i <= 14; i++) { const t = i / 14, u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, D = t * t * t; o.push([A * x0 + B * a[0] + C * b[0] + D * x1, A * z0 + B * a[1] + C * b[1] + D * z1]); } return this.line(o); }
  dock(f, s, m, dt, drive, F) {
    const st = this.st, go = (x, z) => inside(Math.floor(x), Math.floor(z)) && goCost(st, Math.floor(x), Math.floor(z)) > 0; m.v = 1;
    if (!s.d) { const g = go(F.gx, F.gz) ? [F.gx, F.gz] : F.front; if (!drive(g[0], g[1])) return false; s.d = 1; f.path = null; if (F.back) { const sx = Math.sin(F.h), sz = Math.cos(F.h), side = Math.sin(m.h) * sz - Math.cos(m.h) * sx, q = [Math.sign(side) || 1, -(Math.sign(side) || 1), 0].map(k => [F.x + sx * .75 + sz * k * 1.05, F.z + sz * .75 - sx * k * 1.05, k]).find(p => go(p[0], p[1])) || [F.x + sx, F.z + sz, 0]; s.p = [q[0], q[1], q[2] ? F.h + q[2] * .95 : F.h]; f.path = this.curve(m.x, m.z, m.h, ...s.p, .45); } else f.path = this.curve(m.x, m.z, m.h, F.x, F.z, F.h, Math.min(.8, Math.hypot(F.x - m.x, F.z - m.z) * .4)); return false; }
    if (s.d === 1) { if (!f.path) f.path = this.line([[m.x, m.z], F.back && s.p ? s.p : [F.x, F.z]]); if (this.along(m, f.path, dt * 1.5)) { s.d = F.back ? 2 : 3; f.path = F.back ? this.curve(m.x, m.z, m.h + Math.PI, F.x, F.z, F.h + Math.PI, .5) : null; } }
    else if (s.d === 2) { if (!f.path) f.path = this.line([[m.x, m.z], [F.x, F.z]]); if (this.along(m, f.path, dt * 1.15, true)) { s.d = 3; f.path = null; } }
    else { const a = angDiff(m.h, F.h); m.h += clamp(a, -dt * 3, dt * 3); if (Math.abs(a) < .04) { m.v = 0; f.path = null; f.x = m.x; f.z = m.z; return true; } } f.x = m.x; f.z = m.z; return false;
  }
  // A bin has its auger in front: a hopper on the ground, with the loading spout right above it.
  binDock(b, m, load) {
    const I = ITEMS[b.type], a = I.h / 2 + .5, t = m.type, A = b.rot > 3 ? 0 : 0, at = (x, z, h, back, g) => { const [X, Z] = place3(b, x, z), [gx, gz] = place3(b, 0, g); return { x: X, z: Z, h: ang(b.rot) + h, back, gx, gz, front: frontOf(b) }; };
    if (t === 'van') return at(0, I.h / 2 + .74, 0, true, I.h / 2 + 1.15); if (t === 'truckS') return load ? at(0, a + .25, 0, true, a + .65) : at(0, a + .66, 0, true, a + .65); if (t === 'truckL') { const k = Math.cos(m.h - ang(b.rot) - Math.PI / 2) >= 0 ? 1 : -1; return at(-k * .02, a, k * Math.PI / 2, false, a); }
    const k = MACHINES[t].side || .95; return at(.25, a + k, Math.PI / 2, false, a + k);
  }
  pour(m, k) { m.flow = k; m.flowT = this.st.t; }
  // is a truck looking after this harvester?
  tended(h) { return this.st.men.some(q => q.steps.some(t => (t.k === 'stand' || t.k === 'again' || t.k === 'meet') && t.m === h.id)); }
  reaping(h) { const q = h && h.at === 'out' && this.st.men.find(q => q.id === (h.tow && this.st.mach[h.tow] ? this.st.mach[h.tow].by : h.by)); return q && q.steps[0] && (q.steps[0].k === 'field' || q.steps[1] && q.steps[1].k === 'field') ? q.steps.find(t => t.k === 'field') : null; }
  waitSpot(h, F) { const st = this.st, [x0, z0, x1, z1] = F.box; let b = null, bd = 1e9; for (let z = z0 - 2; z <= z1 + 2; z++) for (let x = x0 - 2; x <= x1 + 2; x++) { if (!inside(x, z) || st.fid[at(x, z)] || !goCost(st, x, z)) continue; const d = Math.hypot(x + .5 - h.x, z + .5 - h.z) + (isRoad(st, x, z) ? 0 : 2.5); if (d < bd) { bd = d; b = [x + .5, z + .5]; } } return b || [h.x, h.z]; }

  // ---- a worker's day: the first step of his list, until it is done
  man(f, dt) {
    const st = this.st, s = f.steps[0], m = st.mach[f.veh]; if (!s) { if (f.path) { if (this.along(f, f.path, dt * (f.quad ? 3 : .9))) { f.path = null; f.quad = 0; } } return; }
    const next = () => { f.steps.shift(); f.path = null; f.wait = 0; }, drive = (x, z, field) => { if (!f.path) f.path = this.way(m.x, m.z, x, z); if (f.hold > 0) { f.hold -= dt; m.v = 0; return false; } const ax = Math.floor(m.x + Math.sin(m.h) * .85), az = Math.floor(m.z + Math.cos(m.h) * .85), ck = az * N + ax; if (CROSS.has(ck) && f.cross !== ck) { f.cross = ck; const big = CROSS.get(ck), u = rnd(st); f.hold = big ? u < .3 ? 0 : .5 + u * 1.8 : u < .5 ? 0 : .5; } else if (!CROSS.has(ck)) f.cross = 0; const v = (this.jam(m) ? .25 : 1) * (field && s.k === 'field' ? 1.3 : 1); m.v = 1; const d = this.speed(m, field) * v * dt, done = this.along(m, f.path, d); this.pay('Fuel and spray', d * ROAD_COST); this.tow(m); f.x = m.x; f.z = m.z; if (done) { f.path = null; m.v = 0; } return done; };
    switch (s.k) {
      case 'walk': { const t = st.mach[s.m]; let x = t.x, z = t.z; if (t.at === 'slot') { const p = this.spot(t); x = p.fx; z = p.fz; } if (!f.path) { f.path = this.way(f.x, f.z, x, z, true); f.quad = this.len(f.path) > 6.5 ? 1 : 0; } if (this.along(f, f.path, dt * (f.quad ? 3.1 : 1))) { f.quad = 0; next(); } break; }
      case 'go': { const o = st.objs[s.o]; if (!o) { f.steps = []; f.path = null; f.task = ''; break; } if (!f.path) { const p = frontOf(o); f.path = this.way(f.x, f.z, p[0], p[1], true); f.quad = this.len(f.path) > 6.5 ? 1 : 0; } if (this.along(f, f.path, dt * (f.quad ? 3.1 : 1))) { f.quad = 0; next(); } break; }
      case 'care': { const o = st.objs[s.o]; f.wait = (f.wait || 0) + dt; if (!o) { f.steps = []; f.task = ''; break; } if (f.wait < (this.hasShop ? 3.6 : 4)) break; this.tended1(o); f.steps = []; f.path = null; f.wait = 0; f.task = ''; break; }
      case 'board': { const t = st.mach[s.m]; f.wait = (f.wait || 0) + dt; if (f.wait < .7) break; f.veh = t.id; if (t.at === 'slot') { const p = this.spot(t); f.steps[0] = { k: 'back', x: p.fx, z: p.fz }; f.path = null; f.wait = 0; } else next(); t.at = 'out'; t.by = f.id; break; }
      case 'back': { if (!f.path) { const h = m.h; f.path = this.line([[m.x, m.z], [s.x, s.z], [s.x - Math.sin(h) * .35, s.z - Math.cos(h) * .35]]); } m.v = 1; if (this.along(m, f.path, dt * 1.1, true)) { f.x = m.x; f.z = m.z; next(); } break; }
      case 'hitch': { const i = st.mach[s.m], p = i.at === 'slot' ? this.spot(i) : { fx: i.x + 1.3, fz: i.z }; if (!drive(p.fx, p.fz)) break; f.wait = (f.wait || 0) + dt; f.path = this.line([[m.x, m.z], [m.x, m.z]]); if (f.wait < .6) break; m.imp = i.id; i.tow = m.id; i.at = 'out'; i.by = f.id; this.tow(m); next(); break; }
      case 'field': this.fieldStep(f, s, m, dt, drive, next); break;
      case 'stand': { // by the field with the truck, until a harvester calls
        const h = st.mach[s.m], run = this.reaping(h), M = MACHINES[m.type], q = m.load ? m.load.q : 0, room = M.hold - q, C = room > 5 && this.mlist.filter(o => MACHINES[o.type].job && o.load && o.load.q > 1 && o.at === 'out' && (o.full || o.call) && !o.help && this.kindOf(o.load.c) === M.haul && (q < 1 || m.load.c === o.load.c)).sort((a, b) => (a === h ? 0 : 1) - (b === h ? 0 : 1) || Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z))[0];
        if (C) { C.help = f.id; f.steps[0] = { k: 'meet', m: C.id, stay: s.m }; f.path = null; f.why = ''; break; } if (!run || room < 5 || !st.fields[run.f] || q > 1 && m.load.c !== (h.load && h.load.q > 1 ? h.load.c : st.fields[run.f].crop || m.load.c)) { f.why = ''; next(); break; }
        if (s.f !== run.f) { s.f = run.f; s.w = this.waitSpot(h, st.fields[run.f]); s.on = 0; f.path = null; } if (!s.on) { if (drive(s.w[0], s.w[1])) s.on = 1; } else { m.v = 0; f.why = 'Waiting for the ' + MACHINES[h.type].name.toLowerCase() + ' to fill up'; } break; }
      case 'again': { const h = st.mach[s.m]; f.steps = this.reaping(h) ? [{ k: 'stand', m: s.m }, { k: 'store' }, { k: 'again', m: s.m }, { k: 'home' }] : [{ k: 'home' }]; f.path = null; break; }
      case 'meet': {
        const h = st.mach[s.m], done = () => { const M = MACHINES[m.type], left = M.hold - (m.load ? m.load.q : 0); if (s.stay && this.reaping(st.mach[s.stay]) && left > .3 * Math.min(M.hold, MACHINES[(h || m).type].hold)) { f.steps[0] = { k: 'stand', m: s.stay }; f.path = null; f.wait = 0; } else next(); };
        if (!h || !h.load || h.at !== 'out' || !(h.full || h.call) || h.help !== f.id) { if (h && h.help === f.id) { h.help = 0; h.pour = 0; } done(); break; }
        if (!s.on) { // up from behind, then alongside, on the side the auger swings out
          const sx = Math.sin(h.h), sz = Math.cos(h.h), k = MACHINES[h.type].side || .95, l = m.type === 'truckL' ? -.45 : 0, tx = h.x + sz * k + sx * l, tz = h.z - sx * k + sz * l, near = Math.hypot(tx - m.x, tz - m.z); if (near < 2.6) h.pour = 1;
          if (s.d) { if (!f.path || this.along(m, f.path, dt * 1.7)) { const a = angDiff(m.h, h.h); m.h += clamp(a, -dt * 3, dt * 3); m.v = 0; if (Math.abs(a) < .05) { s.on = 1; f.path = null; } } else m.v = 1; f.x = m.x; f.z = m.z; break; }
          const bx = tx - sx * 1.5, bz = tz - sz * 1.5; if (f.path) { const e = f.path.p[f.path.p.length - 1]; if (Math.hypot(e[0] - bx, e[1] - bz) > (near < 5 ? .5 : 4)) f.path = null; } if (drive(bx, bz) && h.pour) { s.d = 1; f.path = this.curve(m.x, m.z, m.h, tx, tz, h.h, .55); } break; }
        f.wait = (f.wait || 0) + dt; h.pour = 1; if (f.wait < .7) break; const M = MACHINES[m.type], q = Math.min(h.load.q, dt * MACHINES[h.type].hold / 3.6, M.hold - (m.load ? m.load.q : 0)); if (!m.load) m.load = { c: h.load.c, q: 0 }; m.load.q += q; h.load.q -= q; this.pour(h, M.haul === 'grain' ? 1 : 5); h.into = m.id; if (h.load.q < .5 || m.load.q >= M.hold - .5) { if (h.load.q < .5) h.load = null; h.full = 0; h.call = 0; h.help = 0; h.pour = 0; done(); } break; }
      case 'store': { const c = m.imp && st.mach[m.imp].load ? st.mach[m.imp] : m; if (!c.load || c.load.q < .5) { c.load = null; next(); break; } const kind = this.kindOf(c.load.c); if (!s.on) { const b = st.objs[s.b] || this.storeNear(kind, m.x, m.z, f, c.load.c); if (!b) { f.why = kind === 'grain' ? 'No grain bin to unload in' : 'Nowhere to put pallets'; this.once('nobin' + kind, 3, () => this.say(kind === 'grain' ? 'There is no grain bin to unload in' : 'There is nowhere to put the pallets. Build a produce shed', 'bad', [m.x, m.z])); m.v = 0; break; } s.b = b.id; if (c === m) { if (this.dock(f, s, m, dt, drive, this.binDock(b, m))) { s.on = 1; f.wait = 0; } break; } const p = frontOf(b); if (drive(p[0], p[1])) { s.on = 1; f.wait = 0; } break; }
        if ((s.w = (s.w || 0) + dt) < .8) break; const sold = f.wait > 5 ? st.orders.reduce((a, o) => a + (this.kindOf(o.c) === kind ? o.left : 0), 0) : 0, room = this.caps()[kind] + sold - this.heldQty(kind), q = Math.min(c.load.q, dt * MACHINES[c.type].hold / 4.2, room); if (q <= .001) {
          const o = st.orders.find(o => o.c === c.load.c && o.left > .5); if (o && c === m && MACHINES[m.type].haul) { const t = Math.min(o.left, m.load.q); o.left -= t; o.out += t; f.steps = [{ k: 'sell', o: o.id }, { k: 'home' }]; f.path = null; f.why = ''; f.task = 'Hauling ' + CROPS[o.c].name.toLowerCase(); break; } // sold already: no need to store it first
          f.wait = (f.wait || 0) + dt; if (f.wait > 5 && st.orders.some(o => o.left > .5 && this.mlist.some(t => MACHINES[t.type].haul === this.kindOf(o.c) && t.at === 'slot' && !t.by)) && !st.men.some(q => !q.steps.length)) { f.steps = [{ k: 'home', tried: 1 }]; f.path = null; f.wait = 0; f.why = ''; break; } // leave it loaded, take a truck instead
          f.why = kind === 'grain' ? 'The bins are full' : 'No room for more pallets'; this.once('full' + kind, 2, () => this.say(kind === 'grain' ? 'The grain bins are full. Sell some or build another' : 'No room for more pallets. Sell some or build a produce shed', 'bad', [m.x, m.z])); break; } f.why = ''; this.pour(c, kind === 'grain' ? c === m && MACHINES[m.type].haul ? 2 : 3 : 6); c.load.q -= q; st.stock[c.load.c] = (st.stock[c.load.c] || 0) + q; if (c.load.q < .5) { c.load = null; next(); } break; }
      case 'load': { const o = st.orders.find(o => o.id === s.o); if (!o || o.left <= 0) { f.steps = m.load ? f.steps : [{ k: 'home' }]; if (m.load) next(); else f.path = null; break; } if (!s.on) { const b = st.objs[s.b] || this.storeNear(this.kindOf(o.c), m.x, m.z, f, o.c); if (!b) { next(); break; } s.b = b.id; if (ITEMS[b.type].grain || m.type === 'van') { if (this.dock(f, s, m, dt, drive, this.binDock(b, m, true))) s.on = 1; break; } const p = frontOf(b); if (drive(p[0], p[1])) s.on = 1; break; } if ((s.w = (s.w || 0) + dt) < .5) break; const M = MACHINES[m.type]; if (!m.load) m.load = { c: o.c, q: 0 }; const q = Math.min(o.left, M.hold - m.load.q, dt * M.hold / 5, st.stock[o.c] || 0); if (q > .001) this.pour(m, this.kindOf(o.c) === 'grain' ? 4 : 7); m.load.q += q; m.load.c = o.c; s.got = (s.got || 0) + q; o.left -= q; o.out += q; st.stock[o.c] -= q; if (q < .001 || o.left < .01 || m.load.q >= M.hold - .01) { if (o.left < .01) o.left = 0; if (st.stock[o.c] < .01) delete st.stock[o.c];
          if (M.haul === 'produce') { if (s.got > .01) (m.cargo ||= []).push({ o: o.id, c: o.c, q: s.got, q0: s.got, p: o.p, dest: o.dest }); s.got = 0; const more = M.hold - m.load.q > 150 && st.orders.find(z => z.id !== o.id && z.dest === o.dest && z.left > .5 && this.kindOf(z.c) === 'produce' && st.stock[z.c] > .5); if (more) { const b = this.storeNear('produce', m.x, m.z, f, more.c); s.o = more.id; if (b && b.id !== s.b) { s.b = b.id; s.on = 0; s.d = 0; } s.w = 0; f.path = null; f.task = 'Loading for ' + (MARKETS[o.dest] || MARKETS.market).name; break; } }
          if (m.load.q < .01) m.load = null; next(); } break; }
      case 'sell': if (m.cargo && m.cargo.length) { const C = m.cargo, D = MARKETS[C[0].dest] || MARKETS.market, n = D.stops.length; s.i ||= 0; s.j ||= 0; f.task = 'Delivering to ' + D.name + (n > 1 ? ', stop ' + (s.i + 1) + ' of ' + n : ''); if (!s.on) { const d = D.stops[s.i]; if (drive(d[0] + .5, d[1] + .5)) { s.on = 1; s.w = 0; } break; } if ((s.w = (s.w || 0) + dt) < .9) break;
        const it = C[s.j], floor = it ? it.q0 * (1 - (s.i + 1) / n) : 0; if (!it) { s.j = 0; s.on = 0; f.path = null; if (++s.i >= n) { m.load = null; m.cargo = null; this.emit('paid', { x: m.x, z: m.z, v: s.paid || 0 }); next(); } break; } const o = st.orders.find(o => o.id === it.o), q = Math.min(it.q - floor, dt * MACHINES[m.type].hold / 4.6); if (q <= .01) { s.j++; break; }
        it.q -= q; m.load.c = it.c; m.load.q = Math.max(.01, m.load.q - q); s.paid = (s.paid || 0) + q * it.p; this.pour(m, 6); this.earn(CROPS[it.c].kind === 'barn' ? 'Barns' : 'Produce', q * it.p); if (o) { o.out -= q; o.done += q; if (o.left < .01 && o.out < .05) { st.orders = st.orders.filter(x => x !== o); this.say(num(o.done) + ' lb of ' + CROPS[o.c].name.toLowerCase() + ' delivered: ' + money(o.done * o.p), 'good', [m.x, m.z]); } } break; }
        { const o = st.orders.find(o => o.id === s.o); if (!m.load || !o) { if (!m.load) next(); else f.steps[0] = { k: 'store' }; break; } const grain = this.kindOf(o.c) === 'grain', D = grain ? ELEVATORS[o.dest] : MARKETS[o.dest] || MARKETS.market; if (!s.on) { if (!grain) { if (s.q0 === undefined) { s.q0 = m.load.q; s.i = 0; } const d = D.stops[s.i] || D.stops[0]; if (drive(d[0] + .5, d[1] + .5)) { s.on = 1; s.w = 0; } break; }
          const px = D.x + 1.85, F = { x: px, z: D.z + 2.35 - (m.type === 'truckL' ? .79 : .62), h: Math.PI, gx: px, gz: D.z + 4.7, front: [D.dock[0] + .5, D.dock[1] + .5] }; if (s.d === 1 && !s.in) { if (st.men.some(q => q !== f && q.steps[0] && q.steps[0].k === 'sell' && q.steps[0].in && q.steps[0].dest === o.dest)) { m.v = 0; break; } s.in = 1; s.dest = o.dest; } if (this.dock(f, s, m, dt, drive, F)) s.on = 1; break; } if ((s.w = (s.w || 0) + dt) < .9) break; const out = () => { if (grain && s.in) f.steps.unshift({ k: 'rev', x: D.x + 1.85, z: D.z + 4.2 }); f.path = null; };
        const floor = grain || !s.q0 ? 0 : Math.round(s.q0 * (1 - (s.i + 1) / D.stops.length)); if (floor > 0 && m.load.q <= floor + .01) { s.i++; s.on = 0; f.path = null; break; }
        const E = grain ? st.elev[o.dest] : null, q = Math.min(m.load.q - floor, o.out, dt * MACHINES[m.type].hold / 4.6, E ? D.cap - E.q : 1e9); if (o.out < .01 && m.load.q > .01) { if (o.left < .01) st.orders = st.orders.filter(x => x !== o); this.emit('paid', { x: m.x, z: m.z, v: s.paid || 0 }); f.steps[0] = { k: 'store' }; out(); break; } if (q <= .001) { f.why = 'The elevator is full until the train comes'; this.once('elfull', 2, () => this.say(D.name + ' is full. Your truck waits for the train', '', [D.x, D.z])); break; } f.why = ''; this.pour(m, grain ? 8 : 6); if (E) E.q += q; m.load.q -= q; o.out -= q; o.done += q; s.paid = (s.paid || 0) + q * o.p; this.earn(grain ? 'Grain' : CROPS[o.c].kind === 'barn' ? 'Barns' : 'Produce', q * o.p);
        if (m.load.q < .01) { m.load = null; this.emit('paid', { x: m.x, z: m.z, v: s.paid }); if (o.left > 0) f.steps = [{ k: 'load', o: o.id }, { k: 'sell', o: o.id }, { k: 'home' }]; else { if (o.out < .01) { st.orders = st.orders.filter(x => x !== o); this.say(num(o.done) + ' ' + CROPS[o.c].unit + ' of ' + CROPS[o.c].name.toLowerCase() + ' delivered: ' + money(o.done * o.p), 'good', [m.x, m.z]); } next(); } out(); } break; }
      case 'rev': { if (!f.path) f.path = this.line([[m.x, m.z], [s.x, s.z]]); m.v = 1; if (this.along(m, f.path, dt * 1.5, true)) { m.v = 0; next(); } f.x = m.x; f.z = m.z; break; }
      case 'home': { f.work = null; const i = st.mach[m.imp]; if (m.cargo) m.cargo = null; if ((i || m).load && (i || m).load.q > 1 && !s.tried) { s.tried = 1; f.steps.unshift({ k: 'store' }); f.path = null; break; }
        if (i) { const p = this.spot(i); if (!drive(p.fx, p.fz)) break; m.imp = 0; this.toSlot(i); if (MACHINES[m.type].pull) { const L = this.work(); for (const j of L) if (!j.why && (j.k === 'field' || j.k === 'fetch') && f.role !== 'haul') { const r = this.plan(j, [f], { man: f, tr: m }); if (r.man) { f.path = null; return; } } } break; }
        const p = this.spot(m); if (!s.on) { if (drive(p.fx, p.fz)) { s.on = 1; s.turn = 0; } break; } // then straight in, nose first
        if (Math.abs(angDiff(m.h, p.h)) > .05) { m.h += clamp(angDiff(m.h, p.h), -dt * 4, dt * 4); break; } if (!f.path) f.path = this.line([[m.x, m.z], [p.x, p.z]]); if (this.along(m, f.path, dt * 1.2)) { this.toSlot(m); m.v = 0; m.full = 0; f.veh = 0; f.x = p.fx; f.z = p.fz; f.task = ''; next(); f.steps = []; } break; }
    }
  }
  fieldStep(f, s, m, dt, drive, next) {
    const st = this.st, F = st.fields[s.f], w = m.imp ? st.mach[m.imp] : m, M = MACHINES[w.type], last = () => { if (!M.hold || !w.load || w.load.q <= 1 || !this.tended(w)) return false; if (!s.end) { s.end = 1; w.wait = 0; } w.full = 1; w.wait += w.pour ? 0 : dt; if (w.wait > 25) return false; w.busy = 0; m.v = 0; f.why = 'Waiting for the truck'; return true; }; const quit = () => { if (s.runs) s.runs = null; w.busy = 0; w.full = w.call = w.pour = 0; f.work = null; next(); }; if (!F) return quit();
    const op = this.ops(F).find(o => o.op === s.op); if (!op) { if (s.run && !s.dying) { /* the window closed under him */ } if (!s.fin) { s.fin = 1; this.fieldDone(F, s.op); } w.busy = 0; const j = !s.end && this.sameWork(f, s, w); if (j) { f.steps[0] = { k: 'field', f: j.f, op: s.op }; f.work = { f: j.f, op: s.op }; f.task = OPS[s.op] + ' ' + CROPS[st.fields[j.f].crop || st.fields[j.f].plan].name.toLowerCase(); f.path = null; return; } if (last()) return; return quit(); }
    if (op.stop) { f.why = op.stop; w.busy = 0; m.v = 0; f.wait = (f.wait || 0) + dt; if (f.wait > 14) quit(); return; } f.why = '';
    // tank nearly full: call a truck and carry on. Full: wait for it, or drive in when there is none to wait for
    if (M.hold && w.load) {
      const kind = this.kindOf(w.load.c), trucks = this.mlist.filter(t => MACHINES[t.type].haul === kind), other = w.load.c !== F.crop && w.load.q > 1; if (w.help && !st.men.some(q => q.id === w.help && q.steps.some(t => t.k === 'meet' && t.m === w.id))) { w.help = 0; w.pour = 0; } if (w.load.q > M.hold * .6 && trucks.length) w.call = 1; if (w.pour) { w.busy = 0; m.v = 0; f.why = ''; return; }
      if (w.load.q >= M.hold || other) { w.busy = 0; m.v = 0; if (!w.full) { w.full = 1; w.wait = 0; } w.wait += dt; if (!w.help && w.wait > (this.tended(w) ? 25 : trucks.some(t => t.at === 'slot' && !t.by) && st.men.some(q => !q.steps.length) ? 3 : .5)) { w.full = w.call = 0; s.run = s.runs = null; f.steps.unshift({ k: 'store' }); f.path = null; f.why = ''; } else f.why = w.help ? 'A truck is on its way' : 'Calling for a truck'; return; }
    }
    if (!s.run) {
      if (!s.runs || !s.runs.length) { const c = this.claim(F, op, f, M.wide, m); if (!c) { if (!s.fin) { s.fin = 1; this.fieldDone(F, s.op); } const j = (s.tries || 0) < 2 && this.sameWork(f, s, w); w.busy = 0; if (j) { f.steps[0] = { k: 'field', f: j.f, op: s.op, tries: (s.tries || 0) + 1 }; f.work = { f: j.f, op: s.op }; f.task = OPS[s.op] + ' ' + CROPS[st.fields[j.f].crop || st.fields[j.f].plan].name.toLowerCase(); f.path = null; return; } if (last()) return; return quit(); } s.fin = s.end = 0; s.rows = c.rows; s.runs = c.runs; s.tries = 0; }
      const r = s.runs.shift(), mid = (s.rows[0] + s.rows[1] + 1) / 2, D = F.dir, P = (a) => D ? [mid, a] : [a, mid], pa = P(r[0] + .1), pb = P(r[1] + .9), da = Math.hypot(pa[0] - m.x, pa[1] - m.z), db = Math.hypot(pb[0] - m.x, pb[1] - m.z), fwd = da <= db, lag = m.imp ? 1.2 : -.3; s.run = { a: r[0], b: r[1], fwd, lag, d: 0 }; const S0 = fwd ? pa : pb, E0 = fwd ? pb : pa, l = Math.hypot(E0[0] - S0[0], E0[1] - S0[1]) || 1, ux = r[1] > r[0] ? (E0[0] - S0[0]) / l : D ? 0 : fwd ? 1 : -1, uz = r[1] > r[0] ? (E0[1] - S0[1]) / l : D ? (fwd ? 1 : -1) : 0, inF = Math.min(da, db) < 5.5;
      const A = [S0[0] - ux * .5, S0[1] - uz * .5], B = [E0[0] + ux * (lag + .1), E0[1] + uz * (lag + .1)]; s.run.A = A; s.run.B = B; s.run.L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (inF) { const hx = Math.sin(m.h), hz = Math.cos(m.h), q = roundOff([[m.x, m.z], [m.x + hx * .55, m.z + hz * .55], [A[0] - ux * .55, A[1] - uz * .55], A], .6); f.path = this.line(q); } else f.path = this.way(m.x, m.z, A[0], A[1]); s.stage = 0; w.busy = 0;
    }
    const r = s.run; m.v = 1; if (s.stage === 0) { const fast = f.path && this.len(f.path) > 7; if (drive(0, 0, !fast)) { s.stage = 1; f.path = this.line([[m.x, m.z], r.B]); r.d = 0; r.n = -1; } return; }
    w.busy = 1; const v = this.speed(m, true) * dt; const done = this.along(m, f.path, v); this.tow(m); f.x = m.x; f.z = m.z; r.d += v; const k = Math.min(r.b - r.a, Math.floor(r.d - .5 - r.lag + .4)); while (r.n < k) { r.n++; const a = r.fwd ? r.a + r.n : r.b - r.n; for (let c = s.rows[0]; c <= s.rows[1]; c++) { const i = F.dir ? at(c, a) : at(a, c); if (st.fid[i] === F.id && this.wants(F, op, i)) this.doTile(F, op, i, w); } }
    if (done) { s.run = null; f.path = null; }
  }
  // the next strip nobody else is on: the nearest one to where he is
  claim(F, op, man, wide, m) {
    const st = this.st, [x0, z0, x1, z1] = F.box, D = F.dir, c0 = D ? x0 : z0, c1 = D ? x1 : z1, a0 = D ? z0 : x0, a1 = D ? z1 : x1, taken = new Set(); for (const o of st.men) if (o !== man && o.work && o.work.f === F.id && o.work.op === op.op) { const s = o.steps[0]; if (s && s.rows && (s.run || s.runs && s.runs.length)) for (let c = s.rows[0]; c <= s.rows[1]; c++) taken.add(c); }
    let best = null, bd = 1e9; const pos = D ? m.x : m.z; for (let c = c0; c <= c1; c += wide) { const e = Math.min(c1, c + wide - 1); let bad = false; for (let k = c; k <= e; k++) if (taken.has(k)) bad = true; if (bad) continue; const runs = []; let cur = null; for (let a = a0; a <= a1; a++) { let need = false, wall = false; for (let k = c; k <= e; k++) { const i = D ? at(k, a) : at(a, k); if (st.fid[i] === F.id) { if (this.wants(F, op, i)) need = true; } else if (!goCost(st, i % N, (i / N) | 0)) wall = true; } if (wall) { cur = null; continue; } if (need) { if (!cur) { cur = [a, a]; runs.push(cur); } else cur[1] = a; } } if (!runs.length) continue; const mid = (c + e + 1) / 2, d = Math.abs(mid - pos) + (c === c0 || e === c1 ? 0 : .01); if (d < bd) { bd = d; best = { rows: [c, e], runs }; } } return best;
  }
  sameWork(f, s, w) { if (MACHINES[w.type].need && this.mlist.some(m => m.at === 'dealer' && !m.by && MACHINES[m.type].need) && !this.tractor(1)) return null; const L = this.work().filter(j => j.k === 'field' && j.op === s.op && !j.why && j.f !== s.f && !(j.crew && j.left < j.crew * 14 + 8)); if (!L.length) return null; return L.sort((a, b) => { const p = this.mid(this.st.fields[a.f]), q = this.mid(this.st.fields[b.f]); return Math.hypot(p[0] - f.x, p[1] - f.z) - Math.hypot(q[0] - f.x, q[1] - f.z); })[0]; }

  // ---- the train
  train(dt, dd) {
    const st = this.st, t = st.train, spots = ELEVATORS.map(e => e.x + 16); // x of the front of the engine when the hoppers stand under the spouts
    if (t.s === 'away') { const full = Math.max(...st.elev.map((e, i) => e.q / ELEVATORS[i].cap)); if (st.t > t.t || full > .85 && st.t > t.t - 3) { t.s = 'in'; t.n = 0; t.x = -45; t.v = 6; this.emit('train', { s: 'in' }); } return; }
    if (t.s === 'in') { const left = spots[t.n || 0] - t.x; t.v = Math.min(t.v + dt * .7, clamp(Math.sqrt(Math.max(.02, left) * 1.1), .25, 6)); t.x += t.v * dt; if (left < .06) { t.x = spots[t.n || 0]; t.v = 0; t.s = 'load'; t.w = 0; } }
    else if (t.s === 'load') { t.w += dd; const e = st.elev[t.n || 0], q = Math.min(Math.max(0, e.q - 1500), 17000 * dd); e.q -= q; if (t.w > .3 && q < 1 || t.w > 1.1) { t.n = (t.n || 0) + 1; t.s = t.n < spots.length ? 'in' : 'out'; this.emit('train', { s: 'out' }); } }
    else { t.v = Math.min(6, t.v + dt * .55); t.x += t.v * dt; if (t.x > N + 75) { t.s = 'away'; t.t = st.t + 4 + rnd(st) * 2.5; } }
  }
  blocked(x) { const t = this.st.train; return t.s !== 'away' && t.x > x - 6 && t.x - 26 < x + 1; }

  // ---- time
  tick(real) { const st = this.st; if (!st.speed) return; this.acc += Math.min(real, .25) * st.speed; let n = 0; while (this.acc >= STEP && n++ < 60) { this.acc -= STEP; this.step(STEP); } }
  step(dt) {
    const st = this.st, d0 = Math.floor(st.t), dd = dt / DAY_SEC; st.t += dd; weatherStep(this, dd); if (Math.floor(st.t) !== d0) this.newDay(Math.floor(st.t)); this.grow(dd); this.train(dt, dd);
    this.disp -= dt; if (this.disp <= 0) { this.disp = .4; this.hasShop = Object.values(st.objs).some(o => o.type === 'shop'); this.dispatch(); } for (const f of st.men.slice()) this.man(f, dt);
  }
  grow(dd) {
    const st = this.st, d = this.day; for (const f of this.flist) { const C = CROPS[f.crop]; if (!C || C.perennial) continue; const warm = d > 12 && d < 44; if (!warm) continue; f.wn += dd; f.water += dd * (st.water > .85 ? .8 : st.water > .34 ? 1 : Math.max(.15, st.water / .34)); if (f.grow < 1) { if (C.ripeOn) { const y = d; f.grow = y >= 30 ? Math.min(.25, f.grow + dd * .05) : clamp(.25 + (y - 12) / (C.ripeOn - 12) * .75, f.grow, 1); } else f.grow = Math.min(1, f.grow + dd / C.grow * (st.water < .15 ? .8 : 1)); if (f.grow >= 1) { f.ripe = st.t; this.say(C.name + ': ready to harvest', 'good', this.mid(f)); } } }
  }
  newDay(D) {
    const st = this.st, d = D % DAYS; weatherDay(this); if (!d) { this.newYear(); this.say('A new year on the farm', '', null); } const wages = st.men.length * WAGE; this.pay('Wages', wages); if (st.loan) this.pay('Interest', st.loan * LOAN_RATE); if (st.cash < 0) this.pay('Interest', -st.cash * .003);
    for (const c in CROPS) this.priceStep(c, D); st.elev.forEach((e, i) => { e.off = clamp(e.off * .8 + (rnd(st) - .5) * .05, -.08, .08); if (e.q < ELEVATORS[i].cap * .8) e.q += (d > 30 && d < 42 ? 900 : 350) * (.5 + rnd(st)); });
    this.barnDay(d); const cool = this.caps().cool; for (const c in st.stock) { const sp = CROPS[c].spoil; if (sp) { st.stock[c] *= 1 - sp * (cool ? .25 : 1); if (st.stock[c] < 1) delete st.stock[c]; } } for (const o of st.orders) if (o.left > (st.stock[o.c] || 0)) o.left = st.stock[o.c] || 0; st.orders = st.orders.filter(o => o.left > .01 || o.out > .01);
    for (const m of this.mlist) { if (m.slot && !ITEMS[st.objs[m.slot[0]].type].roof) m.cond = Math.max(.15, m.cond - .003); if (this.hasShop && m.cond < .75 && st.cash > 2000) { this.pay('Repairs', this.serviceCost(m)); m.cond = 1; } else if (m.cond < .4) this.once('worn' + m.id, 40, () => this.say('The ' + MACHINES[m.type].name.toLowerCase() + ' is worn and slow. Service it', 'bad', [m.x, m.z])); }
    const w = st.days[0]; if (w.k === 'storm' && this.flist.length && rnd(st) < .16) { const f = pick(st, this.flist); if (f.crop && f.grow > .15) { const h = .08 + rnd(st) * .22; f.hurt *= 1 - h; this.emit('hail', { at: this.mid(f) }); this.say('Hail took ' + Math.round(h * 100) + '% of the ' + CROPS[f.crop].name.toLowerCase(), 'bad', this.mid(f)); } }
    if (w.lo < -1 && d > 18 && d < 41) for (const f of this.flist) { const C = CROPS[f.crop]; if (!C || C.perennial || C.ripeOn || f.grow > .97 || f.grow < .08) continue; const h = C.kind === 'grain' ? .06 : .14; f.hurt *= 1 - h; this.once('frost', 1, () => this.say('Frost last night. Crops still growing lost some yield', 'bad')); }
    const dug = Object.values(st.objs).some(o => o.type === 'dugout'); if (dug && st.water < .3 && d > 14 && d < 40) st.water += .06; if (st.water < .2 && d > 18 && d < 34) this.once('dry', 8, () => this.say('The fields are very dry. Crops grow poorly until it rains', 'bad'));
    for (const f of this.flist) {
      const C = CROPS[f.crop]; if (C && C.perennial) { if (d === 0) { f.age++; for (let i = 0; i < N * N; i++) if (st.fid[i] === f.id) st.extra[i] = 0; f.water = f.wn = 0; f.hurt = 1; } const left = this.count(f), un = left[S.SOWN] - left[4]; if (f.age >= C.perennial && d === C.season[0]) this.say(C.name + ': ready to pick', 'good', this.mid(f)); if (f.age >= C.perennial && d === C.season[1] + 2 && un > 0) { this.say(C.name + ': ' + num(un / 4) + ' acres went unpicked', 'bad', this.mid(f)); f.got = 0; } continue; }
      if (C && f.grow >= 1 && st.t - f.ripe > C.stand) { f.hurt *= .93; this.once('over' + f.id, 6, () => this.say(C.name + ': standing too long and losing yield', 'bad', this.mid(f))); }
      if (C && d === 44 && !C.ripeOn) { const c = this.count(f); if (c[S.SOWN]) { this.say(num(c[S.SOWN] / 4) + ' acres of ' + C.name.toLowerCase() + ' were lost to winter', 'bad', this.mid(f)); for (let i = 0; i < N * N; i++) if (st.fid[i] === f.id && st.soil[i] === S.SOWN) st.soil[i] = S.CUT; } this.clearCrop(f); f.got = 0; }
      const p = f.plan && CROPS[f.plan].plant; if (p && d === Math.floor(p[1]) + 1) { const c = this.count(f), miss = c[0] + c[1] + c[3]; if (miss > 3 && (!f.crop || f.crop === f.plan)) this.say('Planting time for ' + CROPS[f.plan].name.toLowerCase() + ' is over. ' + num(miss / 4) + ' acres did not get done', 'bad', this.mid(f)); }
    }
    this.goal(); this.emit('day', { d });
  }
  // how much work is coming and whether the crew can do it in time
  outlook() {
    const st = this.st, d = this.day, R = [], add = (k, op, tiles, end, from) => { if (!tiles) return; const key = op, e = R.find(r => r.op === key && Math.abs(r.end - end) < 3) || (R.push({ op, tiles: 0, end, from }), R[R.length - 1]); e.tiles += tiles; e.end = Math.min(e.end, end); e.from = Math.min(e.from, from); };
    for (const f of this.flist) { const c = this.count(f); if (f.plan && !f.crop && d < CROPS[f.plan].plant[1] + 1 && d > CROPS[f.plan].plant[0] - 8) { const w = CROPS[f.plan].plant, raw = c[0] + c[3]; if (f.till) add(f, 'till', raw, w[1] + 1, Math.max(d, 11.5)); add(f, sowOp(f.plan), c[0] + c[1] + c[3], w[1] + 1, Math.max(d, w[0])); } else if (f.plan && f.crop === f.plan && !this.ripe(f) && d < CROPS[f.plan].plant[1] + 1 && f.grow < .3) { add(f, sowOp(f.plan), c[0] + c[1] + c[3], CROPS[f.plan].plant[1] + 1, d); } if (f.crop) { const C = CROPS[f.crop]; if (C.perennial) { if (f.age >= C.perennial && d <= C.season[1] + 1 && d > C.season[0] - 5) add(f, 'pick', c[2] - c[4], C.season[1] + 1, Math.max(d, C.season[0])); } else if (f.grow > .7) { const at = f.grow >= 1 ? d : d + (1 - f.grow) * (C.grow || 18); add(f, reapOp(f.crop), c[2], Math.min(43, (f.grow >= 1 ? d - (st.t - f.ripe) : at) + C.stand), at); } } }
    for (const r of R) { const M = this.mlist.filter(m => MACHINES[m.type].job === r.op).map(m => MACHINES[m.type]), tr = this.mlist.filter(m => MACHINES[m.type].pull).length; let rate = 0, n = 0; for (const m of M.sort((a, b) => b.wide - a.wide)) { if (!m.self && n >= tr || n >= st.men.length) break; n++; rate += m.wide * (m.pace || 1.45) * .75; } r.rigs = n; r.need = rate ? r.tiles / rate / DAY_SEC : 99; r.have = Math.max(.1, r.end - Math.max(d, r.from)); r.ok = r.need < r.have * .8 ? 2 : r.need < r.have ? 1 : 0; }
    return R.sort((a, b) => a.end - b.end);
  }
  // ---- things to try next
  goals() { const st = this.st, D = st.done; return GOALS.map(g => ({ ...g, done: !!D[g.id] })); }
  goal(id) { const st = this.st, D = st.done, hit = k => { const G = GOALS.find(g => g.id === k); if (G && !D[k]) { D[k] = 1; if (G.pay && !st.quiet) { this.earn('Bonus', G.pay); this.say('Done: ' + G.name + '. Bonus ' + money(G.pay), 'good'); } } }; if (id) hit(id); if (st.land.filter(l => l && l.own).length >= 5) hit('five'); if (this.flist.some(f => f.crop && CROPS[f.crop].kind !== 'grain')) hit('produce'); if (st.cash > 250000) hit('rich'); }
}
export const GOALS = [
  { id: 'crop', name: 'Pick a crop for a field', tip: 'Tap a field, or open Fields', pay: 500 }, { id: 'land', name: 'Buy a second parcel nearby', tip: 'Open Land and tap a parcel', pay: 2000 }, { id: 'buy', name: 'Buy equipment', tip: 'Your workers fetch it from the dealer', pay: 1000 }, { id: 'harvest', name: 'Bring in a harvest', tip: 'Crops ripen from August on', pay: 2000 },
  { id: 'sell', name: 'Sell a load', tip: 'Open Sell and watch the price', pay: 1000 }, { id: 'hire', name: 'Hire a third worker', tip: 'Needs a free bed', pay: 1500 }, { id: 'produce', name: 'Grow fruit or vegetables', tip: 'Needs a row planter, and a harvester for it', pay: 2500 }, { id: 'herd', name: 'Keep some animals', tip: 'Build a barn, then buy animals for it', pay: 2000 }, { id: 'glass', name: 'Plant a greenhouse', tip: 'Berries and vegetables all year', pay: 2000 }, { id: 'five', name: 'Own five parcels', pay: 6000 }, { id: 'rich', name: 'Have $250,000 in the bank', pay: 10000 },
];
export function linePts(x, z, x2, z2) { const o = [[x, z]]; let dx = x2 - x, dz = z2 - z; const a = Math.sign(dx), b = Math.sign(dz), n = Math.min(Math.abs(dx), Math.abs(dz)); let s = Math.abs(dx) + Math.abs(dz) - 2 * n; const lead = s >> 1; const go = (u, v, k) => { for (let i = 0; i < k; i++) { const l = o[o.length - 1]; o.push([l[0] + u, l[1] + v]); } }, h = Math.abs(dx) > Math.abs(dz); if (n < 2 && s > 2 * n) { h ? (go(a, 0, s), go(a, b, n)) : (go(0, b, s), go(a, b, n)); return o; } go(a, b, n); h ? go(a, 0, s) : go(0, b, s); return o; } // on the slant first, then straight
