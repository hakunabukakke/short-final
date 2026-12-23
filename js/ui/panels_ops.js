// Flights, contracts, weather and the spotter's log.
import { AIRCRAFT, AIRLINES, DESTS, SPECIAL_OPERATORS, SIZE_NAME, SEASONS } from '../config.js';
import { h, set, cls, show, sty, keyed, btn, askBtn, bar, tabs, toggle, money, moneyS, num, clock, dayOf, dur, pct, plural, p3, wind10, canvas, chips, seasonOf, GROUPS, groupOf } from './dom.js';
import { view } from '../view.js';
import { icon, setIcon } from './icons.js';
import { FlapBoard } from './flap.js';
import { drawFin, drawPlane, silhouette } from './plane.js';

const dest = id => DESTS.find(d => d.id === id);
export const placeName = id => { const d = dest(id); return d ? d.name : id || ''; };
const fin = (c1, c2) => { const k = drawFin(24, 20, c1, c2); k.className = 'fin'; return k; };
const statusHot = r => r.late > 14 || /delay|hold|diver|cancel|go.?around/i.test(r.status || '') ? 2 : 1;

export function flights(body, ui) {
  let mode = ui.flightTab || 'arrivals', rows = [];
  const N = 12;
  const hot = r => (r.late > 5 ? 1 : 0);
  const cols = [{ key: 't', n: 5, label: 'Time', hot }, { key: 'flight', n: 6, label: 'Flight' }, { key: 'place', n: 11, label: 'From' }, { key: 'stand', n: 3, label: 'Std' }, { key: 'status', n: 10, label: 'Status', hot: statusHot }];
  const board = new FlapBoard(cols, N);
  const hits = h('div', { class: 'fhits' });
  const wrap = h('div', { class: 'fboard' }, board.el, hits);
  const tb = id => h('button', { type: 'button', role: 'tab', class: 'tab', onclick: () => { mode = ui.flightTab = id; load(); } }, icon(id === 'arrivals' ? 'arrival' : 'departure'), h('span', { text: id === 'arrivals' ? 'Arrivals' : 'Departures' }));
  const T = { arrivals: tb('arrivals'), departures: tb('departures') };
  const note = h('p', { class: 'hintline' });
  body.append(h('div', { class: 'tabs', role: 'tablist' }, T.arrivals, T.departures), wrap, note);
  const btns = [];
  for (let i = 0; i < N; i++) { const b = h('button', { type: 'button', class: 'fhit', onclick: () => rows[i] && ui.followFlight(rows[i]) }); btns.push(b); hits.append(b); }
  const load = () => {
    for (const k in T) { cls(T[k], 'on', k === mode); T[k].setAttribute('aria-selected', k === mode); }
    const w = wrap.clientWidth; if (w) { board.resize(w, ui.desk ? 36 : ui.land ? 40 : 44); sty(hits, 'top', board.head + 'px'); btns.forEach(b => sty(b, 'height', board.pitch + 'px')); }
    const lbl = mode === 'arrivals' ? 'From' : 'To'; if (cols[2].label !== lbl) { cols[2].label = lbl; board.dirty = true; }
    let b; try { b = ui.game.board(); } catch (_) { b = null; }
    rows = ((b && b[mode]) || []).slice(0, N);
    for (let i = 0; i < N; i++) {
      const r = rows[i];
      board.setRow(i, r ? { t: typeof r.time === 'number' ? clock(r.time) : r.time, flight: r.flight, place: placeName(r.place), stand: r.stand || '-', status: r.status, late: r.late } : null);
      btns[i].disabled = !r; if (r) { const a = `${r.flight} ${placeName(r.place)} ${r.status || ''}, follow`; if (btns[i].__a !== a) { btns[i].__a = a; btns[i].setAttribute('aria-label', a); } }
    }
    set(note, rows.length ? 'Tap a flight to follow the aircraft.' : 'Nothing on the board. Airlines come with contracts.');
  };
  ui.board = board;
  return load;
}

const slotText = c => (c.slots || []).map(clock).join(', ');
const ac = t => AIRCRAFT[t] || { name: t };
function route(c) { return `${ac(c.type).name} to ${placeName(c.dest)}`; }
function facts(c) {
  const f = [c.perDay === 1 ? 'One turn a day' : num(c.perDay) + ' turns a day']; f.push((SIZE_NAME[c.size] || c.size).toLowerCase() + ' stand');
  if (c.cargo) f.push('freight'); if (c.night) f.push('flies at night'); return f.join(', ');
}
function offerCard(o, ui) {
  const a = AIRLINES[o.airline] || { name: o.airline, c1: '#777', c2: '#ccc' };
  const needs = h('ul', { class: 'needs' }), exp = h('span', { class: 'mut' });
  const acc = btn('Accept', () => { if (ui.act('acceptOffer', o.id).ok) ui.toast(a.name + ' starts with the next slot', 'good'); ui.refresh(); }, { cls: 'primary', icon: 'tick' });
  const el = h('article', { class: 'card offer' },
    h('div', { class: 'chead' }, fin(a.c1, a.c2), h('div', { class: 'grow' }, h('h3', { text: a.name }), h('p', { text: route(o) })), h('div', { class: 'fee' }, h('b', { text: money(o.fee) }), h('small', { text: 'a turn' }))),
    h('p', { class: 'mut', text: facts(o) }), needs,
    h('div', { class: 'row end' }, exp, btn('Decline', () => { ui.act('declineOffer', o.id); ui.refresh(); }), acc));
  el.up = o => {
    keyed(needs, o.needs || [], n => n.text, n => { const ic = icon('tick'); const li = h('li', {}, ic, h('span', { text: n.text })); li.ic = ic; return li; },
      (li, n) => { setIcon(li.ic, n.ok ? 'tick' : 'cross'); cls(li, 'no', !n.ok); li.setAttribute('aria-label', n.text + (n.ok ? ', met' : ', not met')); });
    set(exp, 'Expires in ' + dur(o.expires - ui.game.state.time));
    cls(acc, 'primary', (o.needs || []).every(n => n.ok));
  };
  return el;
}
function contractCard(c, ui) {
  const a = AIRLINES[c.airline] || { name: c.airline, c1: '#777', c2: '#ccc' };
  const hb = bar('hap'), ob = bar('ont'), hv = h('span', { class: 'num' }), ov = h('span', { class: 'num' }), foot = h('p', { class: 'mut' });
  const el = h('article', { class: 'card' },
    h('div', { class: 'chead' }, fin(a.c1, a.c2), h('div', { class: 'grow' }, h('h3', { text: a.name }), h('p', { text: route(c) })), h('div', { class: 'fee' }, h('b', { text: money(c.fee) }), h('small', { text: 'a turn' }))),
    h('p', { class: 'mut', text: facts(c) + (c.slots && c.slots.length ? ', arriving ' + slotText(c) : '') }),
    h('div', { class: 'meters' }, h('span', { text: 'Happiness' }), hb, hv, h('span', { text: 'On time' }), ob, ov), foot,
    askBtn('Cancel contract', `End the ${a.name} contract? The break fee is ${money(c.fee * 2)}, and they remember.`, 'End contract', () => { ui.act('cancelContract', c.id); ui.refresh(); }, { cls: 'quiet' }));
  el.up = c => {
    hb.set(c.happy / 100); ob.set(c.onTime); set(hv, Math.round(c.happy)); set(ov, pct(c.onTime));
    cls(hb, 'low', c.happy < 40); cls(ob, 'low', c.onTime < .6);
    set(foot, `${plural(c.flown || 0, 'turn')} flown${c.cancelled ? ', ' + num(c.cancelled) + ' cancelled' : ''}${c.daysLeft != null ? ', ' + plural(Math.max(0, c.daysLeft), 'day') + ' left' : ''}`);
  };
  return el;
}
export function contracts(body, ui) {
  const list = (key, make, emptyTitle, emptyText) => el => {
    const box = h('div', { class: 'cards' }), empty = h('div', { class: 'empty' }, h('b', { text: emptyTitle }), h('p', { text: emptyText })); el.append(box, empty);
    return () => { const L = ui.game.state[key] || []; keyed(box, L, c => c.id, c => make(c, ui), (n, c) => n.up(c)); show(empty, !L.length); };
  };
  const t = tabs([
    { id: 'offers', label: 'Offers', build: list('offers', offerCard, 'No offers right now', 'Free stands and a good rating bring them in.') },
    { id: 'active', label: 'Active', build: list('contracts', contractCard, 'No airlines yet', 'Accept an offer and they will start flying here.') },
  ], (ui.game.state.offers || []).length ? 'offers' : 'active');
  body.append(t);
  return () => { t.count('offers', (ui.game.state.offers || []).length); t.count('active', (ui.game.state.contracts || []).length); t.update(); };
}

// ---- weather
const KIND = { clear: 'Clear', cloud: 'Scattered cloud', overcast: 'Overcast', rain: 'Rain', snow: 'Snow', fog: 'Fog', storm: 'Thunderstorm' };
export const kindName = k => KIND[k] || k;
export function activeRunways(st) { return Object.values(st.objects || {}).filter(o => o.type === 'runway'); }
export function rwyHeading(r, end = r.active) { return ((r.axis ? 180 : 90) + (end ? 180 : 0)) % 360 || 360; }
export function windOn(w, hdg) { const a = (w.windDir - hdg) * Math.PI / 180; return { head: Math.round(w.windKt * Math.cos(a)), cross: Math.round(w.windKt * Math.sin(a)) }; }
function drawRose(k, w, r) {
  const S = view.mode === 'land' ? 150 : 180, d = Math.min(3, devicePixelRatio || 1); if (k.width !== S * d) { k.width = k.height = S * d; k.style.width = k.style.height = S + 'px'; }
  const g = k.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, S, S); g.save(); g.translate(S / 2, S / 2); g.scale(S / 180, S / 180);
  g.strokeStyle = '#6d6a62'; g.fillStyle = '#1c1b1a'; g.lineWidth = 1; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = "15px 'B612 Mono', monospace";
  for (let a = 0; a < 360; a += 10) { const q = a * Math.PI / 180, l = a % 30 ? 4 : 8; g.beginPath(); g.moveTo(Math.sin(q) * 76, -Math.cos(q) * 76); g.lineTo(Math.sin(q) * (76 - l), -Math.cos(q) * (76 - l)); g.stroke(); }
  for (const [a, t] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']]) { const q = a * Math.PI / 180; g.fillText(t, Math.sin(q) * 60, -Math.cos(q) * 60); }
  if (r) {
    const hdg = rwyHeading(r) * Math.PI / 180; g.save(); g.rotate(hdg);
    g.fillStyle = '#4b5058'; g.fillRect(-9, -46, 18, 92); g.fillStyle = '#fbf9f2'; for (let y = -24; y < 24; y += 12) g.fillRect(-1, y, 2, 7);
    for (const x of [-6, -3, 1, 4]) { g.fillRect(x, 38, 2, 6); g.fillRect(x, -44, 2, 6); }
    g.font = "bold 14px 'B612 Mono', monospace"; const nm = r.names || ['', '']; g.fillText(nm[r.active || 0], 0, 31); g.rotate(Math.PI); g.fillText(nm[r.active ? 0 : 1], 0, 31); g.restore();
  }
  if (w.windKt > 0) { // arrow flies with the wind, from the rim inwards
    g.rotate(w.windDir * Math.PI / 180); g.fillStyle = '#c22f26'; g.strokeStyle = '#fbf9f2'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-3, -84); g.lineTo(3, -84); g.lineTo(3, -34); g.lineTo(10, -34); g.lineTo(0, -16); g.lineTo(-10, -34); g.lineTo(-3, -34); g.closePath(); g.stroke(); g.fill();
  }
  g.restore();
}
const EXPECT = { spring: 'Showers and a thaw. Snow is still possible in the first days.', summer: 'Warm and mostly clear. Thunderstorms build in the afternoon and stop departures.', autumn: 'Fog in the mornings and more low cloud. First snow late in the season.', winter: 'Snow, short days and slow braking. Keep the runways ploughed.' };
export const braking = c => c >= .5 ? 'Good' : c >= .4 ? 'Good to medium' : c >= .3 ? 'Medium' : c >= .2 ? 'Medium to poor' : 'Poor'; // rough reading of the CRFI
function seasonStrip(ui) {
  const seg = h('div', { class: 'sstrip' }), note = h('p', {}), B = {};
  for (const S of SEASONS) { const pips = h('span', { class: 'spips' }), el = h('div', { class: 'sseg' }, icon(S.key), h('span', { text: S.name }), pips); B[S.key] = [el, pips]; seg.append(el); }
  const el = h('div', {}, seg, note);
  el.up = () => { const q = seasonOf(ui.game.state); for (const k in B) { const [e, p] = B[k], on = k === q.key; cls(e, 'on', on); if (p.children.length !== q.days) { p.replaceChildren(...Array.from({ length: q.days }, () => h('i'))); } [...p.children].forEach((c, i) => cls(c, 'on', on && i < q.day)); } set(note, `${q.name} ${q.day} of ${q.days}, year ${q.year}. ${EXPECT[q.key] || ''}`); };
  return el;
}
function runwayTable(ui) {
  const box = h('div', { class: 'rcond' }), auto = toggle('Plough automatically', false, v => { ui.act('setAutoPlough', v); }, 'Your crews go out as soon as a runway needs it.'), inp = auto.querySelector('input');
  const el = h('div', { class: 'rwrap' }, box, auto);
  el.up = () => {
    const st = ui.game.state, R = activeRunways(st), own = Object.values(st.objects || {}).some(o => o.type === 'snow');
    keyed(box, R, r => r.id, r => {
      const nm = h('b'), stt = h('span', { class: 'rst' }), sn = bar('snowb'), cr = h('span', { class: 'num' }), b = btn('Plough', () => ui.plough(r.id));
      const n = h('div', { class: 'rrow' }, h('div', { class: 'rhead' }, nm, stt), h('div', { class: 'meters' }, h('span', { text: 'Snow' }), sn, cr), b); Object.assign(n, { nm, stt, sn, cr, b }); return n;
    }, (n, r) => {
      const s = r.snow || 0, c = r.crfi == null ? .8 : r.crfi, p = r.plough || 'none', cost = ui.ploughCost(r.id);
      set(n.nm, (r.names || []).join('/')); n.sn.set(s); set(n.cr, `CRFI ${c.toFixed(2)}`); n.cr.title = 'Canadian Runway Friction Index'; cls(n.sn, 'low', s > .5);
      set(n.stt, p === 'working' ? 'Plough on the runway' : p === 'coming' ? 'Plough on its way' : r.snowed ? 'Closed, snowed in' : r.closed ? 'Closed' : `Open, braking ${braking(c).toLowerCase()}`); cls(n.stt, 'neg', r.snowed && p === 'none');
      set(n.b.lastChild, p === 'working' ? 'Working' : p === 'coming' ? 'Coming' : cost && s >= .08 ? 'Plough ' + moneyS(cost) : 'Plough'); n.b.disabled = p !== 'none' || s < .08; cls(n.b, 'primary', !n.b.disabled && (r.snowed || s > .3));
    });
    auto.set(own && st.autoPlough !== false); inp.disabled = !own; cls(auto, 'off', !own); set(auto.querySelector('small'), own ? 'Your crews go out as soon as a runway needs it.' : 'Needs Winter operations, under Services.');
  };
  return el;
}
export function weather(body, ui) {
  const strip = seasonStrip(ui), cond = runwayTable(ui);
  const metar = h('p', { class: 'metar' }), dl = h('dl', { class: 'kv' }), rose = canvas(1, 1, 'rose'), rl = h('div', { class: 'rwys' }), fc = h('p', { class: 'metar fc' });
  const wt = h('div', { class: 'windtx' }, h('h3', {}), h('p', {}), h('p', {}), h('p', { class: 'mut' }));
  const wind = [h('div', { class: 'windbox' }, rose, wt), rl], rwy = [h('h3', { class: 'sec', text: 'Runway condition' }), cond], white = seasonOf(ui.game.state).key === 'winter' || activeRunways(ui.game.state).some(r => r.snow > .02);
  body.append(metar, ...(white ? [...rwy, ...wind] : [...wind, ...rwy]), h('h3', { class: 'sec', text: 'Season' }), strip, h('h3', { class: 'sec', text: 'Decoded' }), dl, h('h3', { class: 'sec', text: 'Forecast' }), fc);
  let sig = '', pick = null;
  return () => {
    const st = ui.game.state, w = st.weather, R = activeRunways(st); let r = R.find(r => r.id === pick) || R[0];
    set(metar, w.metar); set(fc, w.forecast || 'No significant change.');
    const s = [w.windDir, w.windKt, r && r.active, r && r.id, r && r.names].join(); if (s !== sig) { sig = s; drawRose(rose, w, r); }
    const T = wt.children;
    if (r) {
      const q = windOn(w, rwyHeading(r));
      set(T[0], 'Runway ' + (r.names || [])[r.active || 0]); set(T[1], q.head >= 0 ? `Headwind ${q.head} kt` : `Tailwind ${-q.head} kt`);
      set(T[2], q.cross ? `Crosswind ${Math.abs(q.cross)} kt from the ${q.cross > 0 ? 'right' : 'left'}` : 'No crosswind');
      set(T[3], [r.ils && 'ILS', r.lights ? 'lit' : 'unlit', r.closed && 'closed'].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()));
    } else { set(T[0], 'No runway'); set(T[1], 'Wind has nothing to blow across.'); set(T[2], ''); set(T[3], ''); }
    show(rl, R.length > 1);
    if (R.length > 1) keyed(rl, R, q => q.id, q => h('button', { type: 'button', class: 'btn', onclick: () => { pick = q.id; ui.refresh(); } }), (n, q) => { set(n, (q.names || []).join('/')); cls(n, 'on', q === r); });
    const rows = [
      ['Sky', kindName(w.kind)], ['Wind', w.windKt ? `${p3(wind10(w.windDir))}\u00b0 at ${Math.round(w.windKt)} kt${w.gust > w.windKt ? ', gusting ' + Math.round(w.gust) : ''}` : 'Calm'],
      ['Visibility', w.visSM >= 15 ? '15 statute miles or more' : `${+(+w.visSM).toFixed(2)} statute miles`], ['Ceiling', w.ceiling ? num(w.ceiling) + ' ft above ground' : 'None'],
      ['Temperature', `${Math.round(w.temp)}\u00b0C, dew point ${Math.round(w.dew)}\u00b0C`], ['Altimeter', (+w.altim).toFixed(2) + ' inHg']];
    if (w.snowDepth > .02) rows.push(['Snow on the ground', w.snowDepth > .5 ? 'Deep' : 'Patchy']);
    kv(dl, rows); cond.up(); strip.up();
  };
}
export function kv(dl, rows) {
  keyed(dl, rows, r => r[0], r => { const v = h('dd'); const n = h('div', {}, h('dt', { text: r[0] }), v); n.v = v; return n; }, (n, r) => set(n.v, r[1] == null ? '' : r[1]));
}

// ---- spotter's log
export function log(body, ui) {
  const types = Object.keys(AIRCRAFT), head = h('p', { class: 'lead' }), grid = h('div', { class: 'spots' }); 
  let f = ui.logFilter || 'all'; const chip = chips([['all', 'All'], ['seen', 'Seen'], ...GROUPS], () => f, id => { f = ui.logFilter = id; ui.refresh(); }, 'Show'); body.append(head, chip, grid);
  const none = h('p', { class: 'mut', text: 'Nothing here yet. Keep the binoculars handy.' }); body.append(none);
  const livery = t => { const s = SPECIAL_OPERATORS[t]; if (s) return s; return Object.values(AIRLINES).find(a => a.types.includes(t)) || AIRLINES.PRL; };
  return () => {
    const S = ui.game.state.spotted || {}; const got = types.filter(t => S[t]).length;
    set(head, `${got} of ${types.length} types logged.${got === types.length ? ' Time to get a longer lens.' : ''}`);
    const list = types.filter(t => f === 'all' || (f === 'seen' ? S[t] : groupOf(AIRCRAFT[t]) === f)); show(none, !list.length);
    keyed(grid, list, t => t + (S[t] ? '+' : '-'), t => {
      const A = AIRCRAFT[t], seen = !!S[t]; let k = null;
      try { k = ui.ctx.aircraftIcon && ui.ctx.aircraftIcon(t, 112, 60); } catch (_) { k = null; }
      if (!k) k = drawPlane(t, 112, 44, livery(t)); if (!seen) k = silhouette(k);
      const pic = canvas(k.width, k.height, 'spic'); pic.getContext('2d').drawImage(k, 0, 0);
      const c = h('span', { class: 'mut' });
      const n = h('figure', { class: 'spot' + (seen ? '' : ' un') }, pic, h('figcaption', {}, h('b', { text: seen ? A.name : A.special ? 'Rare visitor' : A.cls }), c, A.special && h('button', { type: 'button', class: 'link', text: 'How to own one', onclick: () => ui.openAirline('specials') }))); n.c = c; return n;
    }, (n, t) => { const s = S[t]; set(n.c, s ? `${plural(s.count, 'visit')}, first on day ${dayOf(s.first)}` : 'Not seen yet'); });
  };
}
