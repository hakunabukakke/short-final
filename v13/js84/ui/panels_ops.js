// Flights, contracts, weather and the spotter's log.
import { era, withOld } from '../eras.js';
import { AIRCRAFT, DESTS, SEASONS } from '../config.js';
import { REGIONS } from '../regions.js';
import { h, set, cls, show, sty, keyed, btn, bar, tabs, toggle, money, moneyS, num, clock, dayOf, dur, pct, plural, p3, wind10, canvas, chips, seasonOf, GROUPS, groupOf } from './dom.js';
import { icing } from '../sim/deice.js';
import { view } from '../view.js';
import { icon, setIcon } from './icons.js';
import { FlapBoard } from './flap.js';
import { drawPlane } from './plane.js';
import { fin, airlineOf, acName, openOffer, openContract, openType, liveryOf, fullBar, offerFit, fullPanel } from './panels_detail.js';

const dest = id => DESTS.find(d => d.id === id);
export const placeName = id => { const d = dest(id); return d ? d.name : id || ''; };
const durS = m => m < 60 ? Math.round(m) + ' min' : Math.floor(m / 60) + ' h' + (Math.round(m % 60) ? ' ' + Math.round(m % 60) + ' min' : '');
const statusHot = r => r.late > 14 || /delay|hold|diver|cancel|go.?around/i.test(r.status || '') ? 2 : 1;

export function flights(body, ui) {
  let mode = ui.flightTab || 'arrivals', rows = [], off = 0;
  const N = 12;
  const hot = r => (r.late > 5 ? 1 : 0);
  const cols = [{ key: 't', n: 5, label: 'Time', hot }, { key: 'flight', n: 6, label: 'Flight' }, { key: 'place', n: 11, label: 'From' }, { key: 'stand', n: 3, label: 'Stand' }, { key: 'status', n: 10, label: 'Status', hot: statusHot }];
  const board = new FlapBoard(cols, N, { chalk: !!era.look });
  const hits = h('div', { class: 'fhits' });
  const wrap = h('div', { class: 'fboard' }, board.el, hits);
  const tb = id => h('button', { type: 'button', role: 'tab', class: 'tab', onclick: () => { mode = ui.flightTab = id; off = 0; load(); } }, icon(id === 'arrivals' ? 'arrival' : 'departure'), h('span', { text: id === 'arrivals' ? 'Arrivals' : 'Departures' }));
  const T = { arrivals: tb('arrivals'), departures: tb('departures') };
  const note = h('p', { class: 'hintline' }), lateL = h('ul', { class: 'lates' });
  const turn = d => { off += d * N; load(); }, back = btn('Earlier', () => turn(-1), { icon: 'back' }), more = btn('Later', () => turn(1)), span = h('span', { class: 'num' }), pager = h('div', { class: 'fpage' }, back, span, more);
  const bars = Array.from({ length: 24 }, () => h('i')), dayT = h('b'), day = h('div', { class: 'fday' }, dayT, h('div', { class: 'fbars', role: 'img' }, ...bars), h('div', { class: 'fhrs' }, ...['00', '06', '12', '18', '24'].map(t => h('span', { text: t }))), h('small', { class: 'mut' }));
  body.append(h('div', { class: 'tabs', role: 'tablist' }, T.arrivals, T.departures), wrap, pager, note, lateL, day);
  const btns = [];
  for (let i = 0; i < N; i++) { const b = h('button', { type: 'button', class: 'fhit', onclick: () => rows[i] && ui.followFlight(rows[i]) }); btns.push(b); hits.append(b); }
  const load = () => {
    for (const k in T) { cls(T[k], 'on', k === mode); T[k].setAttribute('aria-selected', k === mode); }
    const w = wrap.clientWidth; if (w) { board.resize(w, ui.desk ? 36 : ui.land ? 40 : 44); sty(hits, 'top', board.head + 'px'); btns.forEach(b => sty(b, 'height', board.pitch + 'px')); }
    const lbl = mode === 'arrivals' ? 'From' : 'To'; if (cols[2].label !== lbl) { cols[2].label = lbl; board.dirty = true; }
    let b; try { b = ui.game.board(); } catch (_) { b = null; }
    const all = (b && b[mode]) || []; if (off >= all.length) off = Math.max(0, Math.floor((all.length - 1) / N) * N); rows = all.slice(off, off + N); show(pager, all.length > N); back.disabled = !off; more.disabled = off + N >= all.length; if (rows.length) set(span, clock(rows[0].time) + ' to ' + clock(rows[rows.length - 1].time));
    const P = ui.game.dayPlan(), top = Math.max(3, ...P.hours), now = Math.floor(ui.game.state.time % 1440 / 60), n = P.hours.reduce((a, b) => a + b, 0); show(day, n > 0); P.hours.forEach((v, i) => { sty(bars[i], 'height', v ? Math.round(v / top * 100) + '%' : '2px'); cls(bars[i], 'now', i === now); });
    set(dayT, 'Airline flights through the day'); set(day.lastChild, P.cap ? `Runways: booked for ${P.used} of ${P.cap} flights a day.` + (P.used >= P.cap ? ' Full: another runway, or a second exit, makes room.' : '') : 'No runway has a taxiway yet.'); day.children[1].setAttribute('aria-label', P.hours.map((v, i) => v ? v + ' at ' + i : '').filter(Boolean).join(', '));
    for (let i = 0; i < N; i++) {
      const r = rows[i];
      board.setRow(i, r ? { t: typeof r.time === 'number' ? clock(r.time) : r.time, flight: r.flight, place: placeName(r.place), stand: r.stand || '-', status: r.status, late: r.late } : null);
      btns[i].disabled = !r; if (r) { const a = `${r.flight} ${placeName(r.place)} ${r.status || ''}`; if (btns[i].__a !== a) { btns[i].__a = a; btns[i].setAttribute('aria-label', a); } }
    }
    const L = rows.filter(r => r.why && r.late > 10).slice(0, 5); show(lateL, L.length); keyed(lateL, L, r => mode + r.flight, r => h('li', {}, h('b', { text: r.flight }), h('span', { class: 'num' }), h('span', { class: 'grow' })), (n, r) => { set(n.children[1], durS(r.late) + ' late'); set(n.children[2], r.why[0].toUpperCase() + r.why.slice(1)); });
    set(note, rows.length ? 'Tap a flight to see the aircraft.' : 'Nothing on the board. Airlines come with contracts.');
  };
  ui.board = board;
  return load;
}

// List rows. The whole head opens the detail; what needs a decision stays on the row.
const head = (c, a, open) => h('button', { type: 'button', class: 'chead go', onclick: open }, fin(a.c1, a.c2), h('span', { class: 'grow' }, h('b', { text: a.name }), h('span', { text: `${acName(c.type)} to ${placeName(c.dest)}` })), h('span', { class: 'fee' }, h('b', { text: money(c.fee) }), h('small', { text: 'a turn' })), icon('next', 18));
function offerCard(o, ui) {
  const a = airlineOf(o.airline), st = h('span', { class: 'grow' }), exp = h('small'), more = btn('See what', () => openOffer(ui, o.id));
  const acc = btn('Accept', () => { if (ui.act('acceptOffer', o.id).ok) ui.toast(a.name + ' starts with the next slot', 'good'); ui.refresh(); }, { cls: 'primary' });
  const fb = fullBar(), el = h('article', { class: 'card offer' }, head(o, a, () => openOffer(ui, o.id)), fb, h('div', { class: 'cfoot' }, h('div', { class: 'grow' }, st, exp), more, acc));
  el.up = o => {
    const n = (o.needs || []).filter(n => !n.ok).length, F = offerFit(ui, o); if (F) fb.set2(F.now, F.then); show(fb, F); set(st, F && F.then > 1.02 ? F.text : n ? `Needs ${plural(n, 'more thing')}` : F ? F.text : 'Ready to sign'); cls(st, 'neg', n); cls(st, 'pos', !n && !(F && F.then > .85));
    set(exp, `${plural(o.perDay, 'turn')} a day, ends in ${dur(o.expires - ui.game.state.time)}`); show(acc, !n); show(more, n);
  };
  return el;
}
function contractCard(c, ui) {
  const a = airlineOf(c.airline), hb = bar('hap'), ob = bar('ont'), hv = h('span', { class: 'num' }), ov = h('span', { class: 'num' });
  const el = h('article', { class: 'card' }, head(c, a, () => openContract(ui, c.id)), h('div', { class: 'meters' }, h('span', { text: 'Happiness' }), hb, hv, h('span', { text: 'On time' }), ob, ov));
  el.up = c => { hb.set(c.happy / 100); ob.set(c.onTime); set(hv, Math.round(c.happy)); set(ov, pct(c.onTime)); cls(hb, 'low', c.happy < 40); cls(ob, 'low', c.onTime < .6); };
  return el;
}
const pastList = ui => el => {
  const box = h('div', { class: 'cards' }), empty = h('div', { class: 'empty' }, h('b', { text: 'Nobody has left yet' }), h('p', { text: 'Contracts that ended are kept here, with what they brought in.' })); el.append(box, empty);
  return () => { const L = ui.game.state.past || []; show(empty, !L.length); keyed(box, L, p => p.airline + p.type + p.to, p => { const a = airlineOf(p.airline); return h('article', { class: 'card' }, h('div', { class: 'chead' }, fin(a.c1, a.c2), h('span', { class: 'grow' }, h('b', { text: a.name }), h('span', { text: `${acName(p.type)} to ${placeName(p.dest)}` })), h('span', { class: 'fee' }, h('b', { text: moneyS(p.earned) }), h('small', { text: 'in all' }))), h('p', { class: 'mut', text: `${p.why} on day ${dayOf(p.to)}. ${plural(p.flown, 'turn')} flown, happiness ${p.happy}.` })); }, () => {}); };
};
export function contracts(body, ui) {
  const list = (key, make, emptyTitle, emptyText) => el => {
    const box = h('div', { class: 'cards' }), empty = h('div', { class: 'empty' }, h('b', { text: emptyTitle }), h('p', { text: emptyText })); el.append(box, empty);
    return () => { const L = ui.game.state[key] || []; keyed(box, L, c => c.id, c => make(c, ui), (n, c) => n.up(c)); show(empty, !L.length); };
  };
  const t = tabs([
    { id: 'offers', label: 'Offers', build: list('offers', offerCard, 'No offers right now', 'Free stands and a good rating bring them in.') },
    { id: 'active', label: 'Active', build: list('contracts', contractCard, 'No airlines yet', 'Accept an offer and they will start flying here.') },
    { id: 'past', label: 'Past', build: pastList(ui) },
  ], (ui.game.state.offers || []).length ? 'offers' : 'active');
  const full = fullPanel(ui); body.append(full, t);
  return () => { full.up(); t.count('offers', (ui.game.state.offers || []).length); t.count('active', (ui.game.state.contracts || []).length); t.update(); };
}

// ---- weather
const KIND = { clear: 'Clear', cloud: 'Scattered cloud', overcast: 'Overcast', rain: 'Rain', snow: 'Snow', fog: 'Fog', storm: 'Thunderstorm' };
export const kindName = k => KIND[k] || k;
export function activeRunways(st) { return Object.values(st.objects || {}).filter(o => o.type === 'runway'); }
export function rwyHeading(r, end = r.active) { // four ways a runway can lie; on the map: an airport from the real world can lie turned (weather.rot)
  if (!(r.axis > 1)) return ((r.axis ? 180 : 90) + (end ? 180 : 0)) % 360 || 360;
  return (r.axis === 2 ? 135 : 45) + (end ? 180 : 0);
}
export function windOn(w, hdg) { const a = (w.windDir - hdg) * Math.PI / 180; return { head: Math.round(w.windKt * Math.cos(a)), cross: Math.round(w.windKt * Math.sin(a)) }; }
function drawRose(k, w, r) {
  const S = view.mode === 'land' ? 150 : 180, d = Math.min(3, devicePixelRatio || 1); if (k.width !== S * d) { k.width = k.height = S * d; k.style.width = k.style.height = S + 'px'; }
  const g = k.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, S, S); g.save(); g.translate(S / 2, S / 2); g.scale(S / 180, S / 180);
  g.strokeStyle = '#6d6a62'; g.fillStyle = '#1c1b1a'; g.lineWidth = 1; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = era.look ? "16px 'Limelight', serif" : "15px 'B612 Mono', monospace";
  for (let a = 0; a < 360; a += 10) { const q = a * Math.PI / 180, l = a % 30 ? 4 : 8; g.beginPath(); g.moveTo(Math.sin(q) * 76, -Math.cos(q) * 76); g.lineTo(Math.sin(q) * (76 - l), -Math.cos(q) * (76 - l)); g.stroke(); }
  for (const [a, t] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']]) { const q = a * Math.PI / 180; g.fillText(t, Math.sin(q) * 60, -Math.cos(q) * 60); }
  if (r) {
    const hdg = (rwyHeading(r) + (w.rot || 0)) * Math.PI / 180; g.save(); g.rotate(hdg);
    if (era.dirt) { g.fillStyle = '#b08d5d'; g.beginPath(); g.roundRect(-10, -48, 20, 96, 7); g.fill(); g.restore(); } else {
    g.fillStyle = '#4b5058'; g.fillRect(-9, -46, 18, 92); g.fillStyle = '#fbf9f2'; for (let y = -24; y < 24; y += 12) g.fillRect(-1, y, 2, 7);
    for (const x of [-6, -3, 1, 4]) { g.fillRect(x, 38, 2, 6); g.fillRect(x, -44, 2, 6); }
    g.font = "bold 14px 'B612 Mono', monospace"; const nm = r.names || ['', '']; g.fillText(nm[r.active || 0], 0, 31); g.rotate(Math.PI); g.fillText(nm[r.active ? 0 : 1], 0, 31); g.restore(); }
  }
  if (w.windKt > 0) { // arrow flies with the wind, from the rim inwards
    g.rotate((w.windDir + (w.rot || 0)) * Math.PI / 180); g.fillStyle = '#c22f26'; g.strokeStyle = '#fbf9f2'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-3, -84); g.lineTo(3, -84); g.lineTo(3, -64); g.lineTo(9, -64); g.lineTo(0, -49); g.lineTo(-9, -64); g.lineTo(-3, -64); g.closePath(); g.stroke(); g.fill();
  }
  g.restore();
}
const snowy = s => (REGIONS[s.region || 'wcan'].clim || {}).snow > .15;
export const braking = c => c >= .5 ? 'Good' : c >= .4 ? 'Good to medium' : c >= .3 ? 'Medium' : c >= .2 ? 'Medium to poor' : 'Poor'; // rough reading of the CRFI
function seasonStrip(ui) {
  const seg = h('div', { class: 'sstrip' }), note = h('p', {}), B = {};
  for (const S of SEASONS) { const pips = h('span', { class: 'spips' }), el = h('div', { class: 'sseg' }, icon(S.key), h('span', { text: S.name }), pips); B[S.key] = [el, pips]; seg.append(el); }
  const el = h('div', {}, seg, note);
  el.up = () => { const q = seasonOf(ui.game.state); for (const k in B) { const [e, p] = B[k], on = k === q.key; cls(e, 'on', on); if (p.children.length !== q.days) { p.replaceChildren(...Array.from({ length: q.days }, () => h('i'))); } [...p.children].forEach((c, i) => cls(c, 'on', on && i < q.day)); } set(note, `${q.name} ${q.day} of ${q.days}, year ${q.year}. ${REGIONS[ui.game.state.region || 'wcan'].year[q.key]}`); };
  return el;
}
function runwayTable(ui) {
  const box = h('div', { class: 'rcond' }), auto = toggle('Plow automatically', false, v => { ui.act('setAutoPlough', v); }, 'Your crews go out as soon as a runway needs it.'), inp = auto.querySelector('input');
  const tn = bar('snowb'), ts = h('span', { class: 'rst' }), tb = btn('Plow', () => ui.sweep()), taxi = h('div', { class: 'rrow' }, h('div', { class: 'rhead' }, h('span', { class: 'rnm' }, h('b', { text: 'Taxiways and ramps' })), ts), h('div', { class: 'meters' }, h('span', { text: 'Snow' }), tn, h('span', { class: 'num' })), tb);
  const el = h('div', { class: 'rwrap' }, box, taxi, auto);
  el.up = () => {
    const st = ui.game.state, R = activeRunways(st), own = Object.values(st.objects || {}).some(o => o.type === 'snow');
    keyed(box, R, r => r.id, r => {
      const nm = h('b'), stt = h('span', { class: 'rst' }), sn = bar('snowb'), cr = h('span', { class: 'num' }), b = btn('Plow', () => ui.plough(r.id));
      const n = h('div', { class: 'rrow' }, h('button', { type: 'button', class: 'rhead', onclick: () => ui.inspectObject(r.id) }, h('span', { class: 'rnm' }, nm, icon('next', 16)), stt), h('div', { class: 'meters' }, h('span', { text: 'Snow' }), sn, cr), b); Object.assign(n, { nm, stt, sn, cr, b }); return n;
    }, (n, r) => {
      const s = r.snow || 0, c = r.crfi == null ? .8 : r.crfi, p = r.plough || 'none', cost = ui.ploughCost(r.id);
      set(n.nm, (r.names || []).join('/')); n.sn.set(s); set(n.cr, era.look ? '' : `CRFI ${c.toFixed(2)}`); n.cr.title = 'Canadian Runway Friction Index'; cls(n.sn, 'low', s > .5);
      set(n.stt, p === 'working' ? 'Plow on the runway' : p === 'coming' ? 'Plow on its way' : r.snowed ? 'Closed, snowed in' : r.closed ? 'Closed' : `Open, braking ${braking(c).toLowerCase()}`); cls(n.stt, 'neg', r.snowed && p === 'none');
      set(n.b.lastChild, p === 'working' ? 'Working' : p === 'coming' ? 'Coming' : cost && s >= .08 ? 'Plow ' + moneyS(cost) : 'Plow'); n.b.disabled = p !== 'none' || s < .08; cls(n.b, 'primary', !n.b.disabled && (r.snowed || s > .3));
    });
    { const s = ui.game.taxiSnow(), W = !!ui.game.x.tw, c = ui.game.sweepCost(); tn.set(s); cls(tn, 'low', s > .5); set(ts, W ? 'Plows at work' : ui.game.taxiShut() ? 'Closed, snowed in' : s > .2 ? 'Open, everybody taxies slowly' : 'Clear'); set(tb.lastChild, W ? 'Working' : c && s >= .13 ? 'Plow ' + moneyS(c) : 'Plow'); tb.disabled = W || s < .13; cls(tb, 'primary', !W && s > .4); show(taxi, s > .02 || W || snowy(st)); }
    const cold = snowy(st) || R.some(r => r.snow > .02); show(auto, cold); cls(el, 'warm', !cold); auto.set(own && st.autoPlough !== false); inp.disabled = !own; cls(auto, 'off', !own); set(auto.querySelector('small'), own ? 'Your crews go out as soon as a runway needs it.' : 'Needs Winter operations, under Services.');
  };
  return el;
}
// 1928: the weather comes by wire from the man at the railway station
function wire(ui, w) {
  const P = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'], k = Math.round(w.windKt * 1.151), d = P[Math.round(((w.windDir % 360) + 360) % 360 / 45) % 8];
  return `To the man at ${ui.game.state.name} stop ${{ clear: 'sky clear', cloud: 'clouds about', fair: 'sky fair', rain: 'raining here', snow: 'snowing here', fog: 'cannot see the barn', storm: 'thunder, tie everything down' }[w.kind] || 'sky as usual'} stop ${k < 2 ? 'no wind at all' : `wind from the ${d}, ${k} miles an hour`}${w.gust > w.windKt + 2 ? ', gusty' : ''} stop you can see ${w.visSM >= 15 ? 'for ever' : w.visSM < 1 ? 'hardly anything' : Math.round(w.visSM) + (Math.round(w.visSM) === 1 ? ' mile' : ' miles')} stop ${w.ceiling ? 'clouds at ' + num(Math.round(w.ceiling / 100) * 100) + ' feet stop ' : ''}${Math.round(w.temp * 1.8 + 32)} degrees on the porch stop`;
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
    set(metar, era.look ? wire(ui, w) : w.metar); set(fc, era.look ? 'Outlook: ' + (w.forecast || 'no change').replace(/[.]?$/, ' stop') : w.forecast || 'No significant change.');
    const s = [w.windDir, w.windKt, r && r.active, r && r.id, r && r.names].join(); if (s !== sig) { sig = s; drawRose(rose, w, r); }
    const T = wt.children;
    if (r) {
      const q = windOn(w, rwyHeading(r));
      set(T[0], 'Runway ' + (r.names || [])[r.active || 0]); set(T[1], q.head >= 0 ? `Headwind ${q.head} kt` : `Tailwind ${-q.head} kt`);
      set(T[2], q.cross ? `Crosswind ${Math.abs(q.cross)} kt from the ${q.cross > 0 ? 'right' : 'left'}` : 'No crosswind');
      set(T[3], [r.ils && 'ILS', era.look ? '' : r.lights ? 'lit' : 'unlit', r.closed && 'closed'].filter(Boolean).join(', ').replace(/^./, c => c.toUpperCase()));
    } else { set(T[0], 'No runway'); set(T[1], 'Wind has nothing to blow across.'); set(T[2], ''); set(T[3], ''); }
    show(rl, R.length > 1);
    if (R.length > 1) keyed(rl, R, q => q.id, q => h('button', { type: 'button', class: 'btn', onclick: () => { pick = q.id; ui.refresh(); } }), (n, q) => { set(n, (q.names || []).join('/')); cls(n, 'on', q === r); });
    const rows = [
      ['Sky', kindName(w.kind)], ['Wind', w.windKt ? `${p3(wind10(w.windDir + (w.rot || 0)))}\u00b0 at ${Math.round(w.windKt)} kt${w.gust > w.windKt ? ', gusting ' + Math.round(w.gust) : ''}` : 'Calm'],
      ['Visibility', w.visSM >= 15 ? '15 statute miles or more' : `${+(+w.visSM).toFixed(2)} statute miles`], ['Ceiling', w.ceiling ? num(w.ceiling) + ' ft above ground' : 'None'],
      ['Temperature', `${Math.round(w.temp)}\u00b0C, dew point ${Math.round(w.dew)}\u00b0C`], ['Altimeter', (+w.altim).toFixed(2) + ' inHg']];
    if (!era.off.includes('deice')) { const i = icing(ui.game); rows.push(['De-icing', i === 'frost' ? 'Needed, there is frost' : i ? 'Needed, it is snowing' : 'Not needed']); }
    if (w.snowDepth > .02) rows.push(['Snow on the ground', w.snowDepth > .5 ? 'Deep' : 'Patchy']);
    kv(dl, rows); cond.up(); strip.up();
  };
}
export function kv(dl, rows) {
  keyed(dl, rows, r => r[0], r => { const v = h('dd'); const n = h('div', {}, h('dt', { text: r[0] }), v); n.v = v; return n; }, (n, r) => set(n.v, r[1] == null ? '' : r[1]));
}

// ---- spotter's log
export function log(body, ui) {
  const types = withOld(Object.keys(AIRCRAFT)), head = h('p', { class: 'lead' }), grid = h('div', { class: 'spots' }); 
  let f = ui.logFilter || 'all'; const chip = chips([['all', 'All'], ['seen', 'Seen'], ...GROUPS, ['heli', 'Helicopters']], () => f, id => { f = ui.logFilter = id; ui.refresh(); }, 'Show'); body.append(head, era.id ? '' : chip, grid); if (era.id) f = 'all';
  const none = h('p', { class: 'mut', text: 'Nothing here yet. Keep the binoculars handy.' }); body.append(none);
  return () => {
    const S = ui.game.state.spotted || {}; const got = types.filter(t => S[t]).length;
    set(head, `${got} of ${types.length} types logged.${got === types.length ? ' Time to get a longer lens.' : ''}`);
    const list = types.filter(t => f === 'all' || (f === 'seen' ? S[t] : groupOf(AIRCRAFT[t]) === f)); show(none, !list.length);
    keyed(grid, list, t => t + (S[t] ? '+' : '-'), t => {
      const A = AIRCRAFT[t], seen = !!S[t], c = h('span', { class: 'mut' }), o = liveryOf(ui, t), k = drawPlane(t, 140, 52, { c1: o.c1, c2: o.c2, dark: !seen }); k.classList.add('spic');
      const n = h('button', { type: 'button', class: 'spot' + (seen ? '' : ' un'), disabled: !seen && !A.special, onclick: () => openType(ui, t) }, k, h('b', { text: seen ? A.name : A.special ? 'Rare visitor' : A.cls }), c); n.c = c; return n;
    }, (n, t) => { const s = S[t]; set(n.c, s ? `${plural(s.count, 'visit')}, first on day ${dayOf(s.first)}` : 'Not seen yet'); });
  };
}
