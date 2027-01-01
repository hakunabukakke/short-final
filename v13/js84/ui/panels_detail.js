// One thing at a time: an aircraft of yours, an aircraft type, an offer, a contract. Each opens from a list and goes back to it.
import { AIRCRAFT, AIRLINES, DESTS, SIZE_NAME, SPECIALS, SPECIAL_OPERATORS, rwyFt, ITEMS, MILITARY, HELIS, LEVELS } from '../config.js';
import { FAIR, AGAIN, bonusFull, bonusOf, penaltyOf } from '../sim/extras.js';
import { h, set, cls, sty, show, keyed, btn, askBtn, bar, money, moneyS, num, clock, dayOf, dur, pct, plural } from './dom.js';
import { icon, setIcon } from './icons.js';
import { drawPlane, drawFin } from './plane.js';
import { kv, activeRunways, placeName } from './panels_ops.js';

const dest = id => DESTS.find(d => d.id === id);
const STATUS = { delivery: 'On its delivery flight', away: 'Away', inbound: 'Inbound', outbound: 'Outbound', stored: 'Parked up', turnaround: 'On stand', sold: 'Sold' };
export const statusName = s => STATUS[s] || String(s || '').replace(/^./, c => c.toUpperCase());
export const fin = (c1, c2, big) => { const k = drawFin(big ? 66 : 48, big ? 55 : 40, c1, c2); k.classList.add('fin'); return k; };
export const airlineOf = c => AIRLINES[c] || { name: c, c1: '#777777', c2: '#cccccc' };
export const liveryOf = (ui, t) => HELIS[t] || MILITARY[t] || SPECIAL_OPERATORS[t] || Object.values(AIRLINES).find(a => a.types.includes(t)) || Object.values(AIRLINES)[0];
const hero = (type, o, cap) => h('div', { class: 'hero' + (o.dark ? ' un' : '') }, drawPlane(type, 270, 92, o), cap && h('small', { text: cap }));

// ---- needs, with a way to act on the ones still missing
const FIX = [[/terminal/i, 'terminal'], [/stands?\b|tie-down/i, "stands"], [/lights|instrument/i, 'upgrades'], [/runway/i, 'airfield'], [/fire|fuel|tower|warehouse|hangar|winter/i, 'services'], [/parking|road|hotel/i, 'landside']];
// the very thing that is missing, to be shown in the list it is in
const WANT = [[/large tie-down/i, 'stand_m'], [/tie-down/i, 'stand_s'], [/heavy cargo stand/i, 'cargo_l'], [/cargo stand/i, 'cargo_m'], [/light stand/i, 'stand_s'], [/standard stand/i, 'stand_m'], [/heavy stand/i, 'stand_l'], [/taxiway/i, 'taxi'], [/runway/i, 'runway'], [/warehouse/i, 'warehouse'], [/fuel/i, 'fuel'], [/fire|emergency/i, 'fire'], [/tower/i, 'tower'], [/lounge/i, 'lounge'], [/hangar/i, 'base_m'], [/winter/i, 'snow'], [/parking/i, 'parking'], [/hotel/i, 'hotel'], [/road/i, 'road'], [/international terminal/i, 'term_l'], [/national terminal/i, 'term_m'], [/terminal/i, 'term_s']];
export const wanted = t => { const w = WANT.find(x => x[0].test(t) && ITEMS[x[1]]); return w ? w[1] : null; };
export function needList(ui, act) {
  const ul = h('ul', { class: 'needs' });
  ul.up = L => keyed(ul, L || [], n => n.text, n => {
    const ic = icon('tick', 22), li = h('li', {}, ic, h('span', { class: 'grow', text: n.text })); li.ic = ic; const f = act && FIX.find(x => x[0].test(n.text));
    if (f) { const up = f[1] === 'upgrades'; li.b = btn(up ? 'Upgrades' : 'Build', () => up ? ui.open('upgrades') : ui.openTray(f[1], false, wanted(n.text)), { cls: 'small' }); li.append(li.b); } return li;
  }, (li, n) => { setIcon(li.ic, n.ok ? 'tick' : 'cross'); cls(li, 'no', !n.ok); if (li.b) show(li.b, !n.ok); li.setAttribute('aria-label', n.text + (n.ok ? ', met' : ', not met')); });
  return ul;
}
// How full the airport is, in words anybody understands.
export const fullWord = v => v > 1.02 ? 'Overbooked' : v > .85 ? 'Full' : v > .6 ? 'Nicely busy' : v > .3 ? 'Plenty of room' : 'Quiet';
const Cap = s => s[0].toUpperCase() + s.slice(1);
export function fullBar() { // the dark part is now, the light part what this offer adds, the mark is where it is full
  const a = h('i'), b = h('i', { class: 'add' }), el = h('div', { class: 'bar full' }, a, b, h('u')); const S = .75; // the mark stands at three quarters
  el.set2 = (now, then) => { const p = Math.min(1, now * S), q = Math.min(1, Math.max(now, then) * S); sty(a, 'width', p * 100 + '%'); sty(b, 'width', (q - p) * 100 + '%'); cls(el, 'low', then > 1.02); cls(el, 'near', then > .85 && then <= 1.02); }; return el;
}
export function offerFit(ui, o) { const now = ui.game.fullness(), then = ui.game.fullness(o), was = new Map(now.map(p => [p.k, p.v])), T = AIRCRAFT[o.type], mine = then.filter(p => p.v > (was.get(p.k) || 0) + .001), w = mine[0] || then[0]; return w ? { p: w, now: was.get(w.k) || 0, then: w.v, text: w.v > 1.02 ? 'Too much for your ' + w.name : w.v > .85 ? 'Fits, but then your ' + w.name + (w.name.endsWith('s') ? ' are' : ' is') + ' full' : w.v > .6 ? 'Fits, and keeps you nicely busy' : 'Fits easily' } : null; }
export function fullPanel(ui) {
  const wd = h('b'), tx = h('span'), rows = h('div', { class: 'meters fullm' }), fix = btn('', () => { if (fix.go) fix.go(); }, { cls: 'small' }), el = h('section', { class: 'fullbox' }, h('div', { class: 'fullh' }, h('span', { class: 'grow' }, wd, tx), fix), rows); const B = new Map();
  el.up = () => { const L = ui.game.fullness(); show(el, L.length); if (!L.length) return; const w = L[0], v = w.v; set(wd, v > 1.02 ? 'Your airport is overbooked' : v > .85 ? 'Your airport is full' : 'Your airport: ' + fullWord(v).toLowerCase()); cls(wd, 'neg', v > 1.02);
    set(tx, v > 1.02 ? 'More flights than your ' + w.name + ' can handle, so everybody runs late. Build more, or let an airline go: right now that costs nothing.' : v > .85 ? 'It runs smoothly like this. For more flights, add to your ' + w.name + ' first.' : 'There is room for more flights.');
    show(fix, v > .85); set(fix.lastChild, 'Build'); fix.go = () => ui.openTray(w.item === 'runway' ? 'airfield' : w.item.startsWith('term') ? 'terminal' : 'stands', false, w.item);
    keyed(rows, L.slice(0, 4), p => p.k, p => { const n = h('div', { class: 'fullr' }, h('span', { text: Cap(p.name) }), fullBar(), h('span', { class: 'num' })); return n; }, (n, p) => { n.children[1].set2(p.v, p.v); set(n.children[2], Math.round(p.v * 100) + '%'); cls(n.children[2], 'neg', p.v > 1.02); }); };
  return el;
}
export function facts(c) {
  const f = [c.perDay === 1 ? 'One turn a day' : num(c.perDay) + ' turns a day']; const sz = (SIZE_NAME[c.size] || 'light').toLowerCase(); f.push(c.cargo && c.size !== 'S' ? (c.size === 'L' ? 'heavy cargo stand' : 'cargo stand') : sz + ' stand');
  if (c.cargo) f.push('freight'); if (c.night) f.push('flies at night'); return f.join(', ');
}
export const acName = t => (AIRCRAFT[t] || { name: t }).name;
const deal = (c, a) => h('div', { class: 'dealhead' }, fin(a.c1, a.c2, true), h('div', { class: 'grow' }, h('h3', { text: a.name }), h('p', { text: `${acName(c.type)} to ${placeName(c.dest)}` })));

export function openOffer(ui, id) {
  const get = () => (ui.game.state.offers || []).find(o => o.id === id), o = get(); if (!o) return; const a = airlineOf(o.airline);
  ui.wins.show('offer', { title: 'Offer from ' + a.name, icon: 'contracts', width: 440, fresh: true, build(body) {
    const dl = h('dl', { class: 'kv' }), needs = needList(ui, true), left = h('h3', { class: 'sec' }), acc = btn('Accept', () => { if (ui.act('acceptOffer', id).ok) { ui.toast(a.name + ' starts with the next slot', 'good'); ui.wins.done('offer'); } }, { cls: 'primary' });
    const fb = fullBar(), ft = h('span'), fw = h('div', { class: 'fitbox' }, ft, fb, h('small', { class: 'mut', text: 'Dark: booked now. Light: with this one. The line is where it gets full.' }));
    body.append(deal(o, a), hero(o.type, a), dl, fw, left, needs, h('div', { class: 'rfoot' }, btn('Decline', () => { ui.act('declineOffer', id); ui.wins.done('offer'); }), acc));
    return () => {
      const o = get(); if (!o) return ui.wins.done('offer'); const miss = (o.needs || []).filter(n => !n.ok).length;
      kv(dl, [['Fee', money(o.fee) + ' a turn'], ['Worth', money(o.fee * o.perDay) + ' a day'], ['Flying', facts(o)], ['Arrives', (o.slots || []).map(clock).join(', ')], ['Runs for', plural(o.daysLeft || 0, 'day')], ['Bonus when completed', money(bonusFull(o))], ['Penalty if it ends early', 'Up to ' + money(penaltyOf(o))], ['Offer ends in', dur(o.expires - ui.game.state.time)]].filter(r => r[1]));
      { const F = offerFit(ui, o); show(fw, F); if (F) { set(ft, F.text); cls(ft, 'neg', F.then > 1.02); fb.set2(F.now, F.then); } }
      set(left, miss ? `Still needs ${plural(miss, 'thing')}` : 'Everything it needs is here'); needs.up(o.needs); cls(acc, 'primary', !miss);
    };
  } });
}
// Contracts that are complete: do they get another term? Comes up by itself, one card for each airline that asks.
export const asking = ui => (ui.game.state.contracts || []).filter(c => c.ask);
export function openRenew(ui) {
  if (!asking(ui).length) return; ui.wins.show('renew', { title: 'Renew the contract?', icon: 'contracts', width: 440, fresh: true, build(body) {
    const list = h('div', { class: 'cards' }), all = btn('Renew them all', () => { for (const c of asking(ui)) ui.game.answerContract(c.id, true); ui.toast('All of them stay', 'good'); ui.wins.done('renew'); }, { cls: 'primary' }), foot = h('div', { class: 'row wrap end' }, all);
    const say = (id, yes) => { const c = asking(ui).find(c => c.id === id), a = c && airlineOf(c.airline); if (c && ui.act('answerContract', id, yes).ok) ui.toast(yes ? a.name + ' stays for ' + AGAIN + ' more days' : a.name + ' says goodbye', yes ? 'good' : 'warn'); up(); };
    body.append(list, foot, h('p', { class: 'mut', text: 'They keep flying until you answer. If you say nothing by midnight, they stay.' }));
    function up() {
      const L = asking(ui); if (!L.length) return ui.wins.done('renew'); show(foot, L.length > 1);
      keyed(list, L, c => c.id, c => { const a = airlineOf(c.airline), dl = h('dl', { class: 'kv' }); kv(dl, [['Bonus paid', money(c.ask.bonus)], ['New term', plural(AGAIN, 'day')], ['New fee', money(c.fee) + ' a turn' + (c.fee === c.ask.fee ? '' : ', was ' + money(c.ask.fee))], ['Worth', money(c.fee * c.perDay) + ' a day'], ['Flying', facts(c)], ['Happiness', Math.round(c.happy) + '%']]); return h('article', { class: 'card' }, deal(c, a), dl, h('div', { class: 'row wrap end' }, btn('Let them go', () => say(c.id, false)), btn('Renew', () => say(c.id, true), { cls: 'primary' }))); }, () => {});
    }
    return up;
  } });
}
export function openContract(ui, id) {
  const get = () => (ui.game.state.contracts || []).find(o => o.id === id), c = get(); if (!c) return; const a = airlineOf(c.airline);
  ui.wins.show('contract', { title: a.name, icon: 'contracts', width: 440, fresh: true, build(body) {
    const hb = bar('hap'), ob = bar('ont'), hv = h('span', { class: 'num' }), ov = h('span', { class: 'num' }), dl = h('dl', { class: 'kv' }), mh = h('h3', { class: 'sec', text: 'What they think, today and yesterday' }), mo = h('div', { class: 'why' }), rn = btn('', () => { const c = get() || {}; if (c.ask) ui.act('answerContract', id, false); else ui.act('letRunOut', id, !c.last); ui.refresh(); }, { cls: 'wide' });
    body.append(deal(c, a), hero(c.type, a), h('div', { class: 'meters' }, h('span', { text: 'Happiness' }), hb, hv, h('span', { text: 'On time' }), ob, ov), mh, mo, dl, rn,
      h('div', { class: 'row wrap end' }, askBtn('End it now', () => `End the ${a.name} contract early? The penalty is ${money(ui.game.breakFee(id))} and you lose the bonus. Letting it run out costs nothing.`, 'End contract', () => { if (ui.act('cancelContract', id).ok) ui.wins.done('contract'); }, { cls: 'quiet' })));
    return () => {
      const c = get(); if (!c) return ui.wins.done('contract'); hb.set(c.happy / 100); ob.set(c.onTime); set(hv, Math.round(c.happy)); set(ov, pct(c.onTime)); cls(hb, 'low', c.happy < 40); cls(ob, 'low', c.onTime < .6);
      kv(dl, [['Fee', money(c.fee) + ' a turn'], ['Flying', facts(c)], ['Arrives', (c.slots || []).map(clock).join(', ')], ['Turns flown', num(c.flown || 0)], ['Earned with them', c.earned ? money(c.earned) : null], ['Here since', c.began ? 'Day ' + dayOf(c.began) + (c.renewed ? ', renewed ' + (c.renewed === 1 ? 'once' : c.renewed + ' times') : '') : null], ['Cancelled', c.cancelled ? num(c.cancelled) : null], ['Days left', c.daysLeft != null ? num(Math.max(0, Math.ceil(c.daysLeft))) : null], ['Bonus when completed', money(bonusOf(c)) + (c.happy < FAIR ? `, full ${money(bonusFull(c))} from ${FAIR} happiness` : '')], ['Penalty if it ends early', money(penaltyOf(c))], ['After that', c.last ? 'They leave' : c.happy >= 45 ? `They ask for ${AGAIN} more days` : 'Too unhappy to renew']].filter(r => r[1]));
      const M = ui.game.mood(c); show(mh, M.length); show(mo, M.length); keyed(mo, M, m => m.k, m => { const v = h('span', { class: 'num' }), t = h('small', { class: 'mut' }), n = h('div', {}, h('div', { class: 'moodl' }, h('span', { class: 'grow', text: m.name }), v), t); n.v = v; n.t = t; return n; }, (n, m) => { set(n.v, (m.v > 0 ? '+' : '\u2212') + Math.abs(m.v).toFixed(1)); cls(n.v, 'neg', m.v < 0); set(n.t, m.hint || ''); show(n.t, m.hint); });
      set(rn.lastChild, c.ask ? 'Do not renew' : c.last ? 'Ask me when it ends' : 'Let it run out');
    };
  } });
}

// ---- one of your own aircraft
export const homeName = (ui, p) => { const h = ui.game.homeOf(p); return h ? 'Hangar ' + h.code : 'No hangar, a stand overnight'; };
export function openPlane(ui, id, route) {
  const own = () => ui.game.state.own, get = () => own() && own().planes.find(p => p.id === id), P = get(); if (!P) return; const A = AIRCRAFT[P.type];
  ui.wins.show('plane', { title: P.reg, icon: 'airline', width: 440, fresh: true, build(body) {
    const cb = bar('cond'), cv = h('span', { class: 'num' }), dl = h('dl', { class: 'kv' }), fol = btn('Follow', () => { const p = get(); if (p) ui.follow(p.acId); }, { icon: 'follow' }), hb = btn('', () => { const p = get(), h = p && ui.game.homeOf(p); if (h) ui.inspectObject(h.id); else { ui.wins.closeAll(); ui.openTray('services', false, A.stand === 'L' ? 'base_l' : 'base_m'); } }), rb = btn('', () => route(ui, id), { cls: 'primary' });
    body.append(hero(P.type, own(), A.name), h('div', { class: 'meters' }, h('span', { text: 'Condition' }), cb, cv), dl, h('div', { class: 'row wrap end' }, askBtn('Sell', `Sell ${P.reg}? You get back what the market thinks of it.`, 'Sell it', () => { if (ui.act('sellPlane', id).ok) { ui.sound('cash'); ui.wins.done('plane'); } }), hb, btn('About the type', () => openType(ui, P.type)), fol), h('div', { class: 'rfoot' }, h('div', {}, h('b', { class: 'pf' }), h('small', { text: 'profit so far' })), rb));
    const pf = body.querySelector('.pf');
    return () => {
      const p = get(); if (!p) return ui.wins.done('plane'); const d = dest(p.dest), a = p.acId && (ui.game.state.aircraft || []).find(a => a.id === p.acId);
      cb.set(p.cond / 100); cls(cb, 'low', p.cond < 35); set(cv, Math.round(p.cond) + '%'); set(pf, moneyS(p.profit || 0)); cls(pf, 'neg', p.profit < 0); show(fol, a && a.visible !== false); set(rb.lastChild, d ? 'Change route' : 'Assign route'); set(hb.lastChild, ui.game.homeOf(p) ? 'Its hangar' : 'Build a hangar');
      kv(dl, [['Now', statusName(p.status)], ['Route', d ? `${d.name}, ${num(d.km)} km` : 'None yet'], ['Fare', d ? Math.round((p.fare || 1) * 100) + '% of the going rate' : null], ['Trips flown', num(p.flown || 0)], ['Home', homeName(ui, p)]].filter(r => r[1]));
    };
  } });
}

// ---- an aircraft type: from the market, the log, the specials
export function specialInfo(ui, t) { const S = SPECIALS[t]; if (!S) return null; let L = []; try { if (typeof ui.game.specials === 'function') L = ui.game.specials(); } catch (_) { L = []; } return L.find(s => s.type === t) || { type: t, name: AIRCRAFT[t].name, blurb: S.blurb, price: S.price, fare: S.fare, unlocked: false, needs: [] }; }
export function progressNeeds() {
  const el = h('div', { class: 'cards tight' });
  el.up = L => keyed(el, L || [], x => x.text, x => { const b = bar('prog'), v = h('span', { class: 'num' }), ic = icon('tick', 20), r = h('div', { class: 'nrow' }, h('span', { class: 'grow', text: x.text }), v, b, ic); Object.assign(r, { b, v, ic }); return r; },
    (r, x) => { const t = +x.target || 1, v = Math.min(+x.value || 0, t); r.b.set(x.ok ? 1 : v / t); cls(r.b, 'done', x.ok); cls(r, 'ok', x.ok); show(r.ic, x.ok); show(r.v, !x.ok); set(r.v, `${num(Math.floor(v))} / ${num(t)}`); });
  return el;
}
const RANK = { S: 0, M: 1, L: 2 };
export function openType(ui, t) {
  const A = AIRCRAFT[t], S = SPECIALS[t]; if (!A) return;
  ui.wins.show('type', { title: A.name, icon: S ? 'specials' : 'airline', width: 440, fresh: true, build(body) {
    const s0 = S && specialInfo(ui, t), own = ui.game.state.own, seen0 = (ui.game.state.spotted || {})[t], dark = S && !s0.unlocked && !seen0, o = own && (!S || s0.unlocked) ? own : liveryOf(ui, t);
    const dl = h('dl', { class: 'kv' }), fit = h('ul', { class: 'needs' }), pn = progressNeeds(), ph = h('h3', { class: 'sec', text: 'Before the owners will sell' }), log = h('p', { class: 'mut' }), why = h('p', { class: 'mut' }), price = h('b'), cap = h('small', { text: 'to buy' });
    const buy = btn('Buy it', () => { if (ui.act('buyPlane', t).ok) { ui.sound('cash'); ui.toast(`${A.name} on its way`, 'good'); const w = ui.wins.get('type'), at = w ? w.trail.findIndex(q => q.id === 'airline') : -1; ui.airlineTab = 'fleet'; if (at >= 0) { ui.wins.back('type', at); ui.wins.rebuild('airline'); } else ui.wins.done('type'); } }, { cls: 'primary' });
    const foot = h('div', { class: 'rfoot' }, h('div', {}, price, cap), buy);
    body.append(hero(t, { c1: o.c1, c2: o.c2, dark }, S ? S.blurb : A.cls), ph, pn, dl, h('h3', { class: 'sec', text: 'At your airport' }), fit, log, why, foot);
    return () => {
      const st = ui.game.state, s = S && specialInfo(ui, t), R = activeRunways(st), longest = Math.max(0, ...R.map(r => r.len || Math.max(r.w, r.h))), stands = Object.values(st.objects || {}).filter(q => q.code && RANK[q.size] >= RANK[A.stand] && (q.kind === 'cargo') === !!A.freighter).length;
      kv(dl, [['Class', A.cls], [A.pax ? 'Seats' : 'Freight', A.pax ? num(A.pax) : num(A.cargo) + ' t'], ['Range', num(A.range) + ' km'], ['Length and span', `${A.len} m, ${A.span} m`], ['Turnaround', dur(A.turn)], ['Fuel a turn', A.fuel + ' t'], S ? [A.pax ? 'Fares' : 'Rates', S.fare.toFixed(1) + ' times the usual'] : null].filter(Boolean));
      const F = A.heli ? [{ text: t === 's92' ? 'A heliport' : 'A helipad or a heliport', ok: Object.values(st.objects || {}).some(q => q.type === 'heliport' || q.type === 'pad' && t !== 's92') }] : [{ text: `Runway of ${A.rwy} tiles, ${rwyFt(A.rwy)}`, ok: longest >= A.rwy }, { text: `${SIZE_NAME[A.stand]} ${A.freighter ? 'cargo ' : ''}stand`, ok: stands > 0 }]; if (!S && A.lvl > 1) F.push({ text: `Airport class ${A.lvl}`, ok: st.level >= A.lvl });
      keyed(fit, F, n => n.text, n => { const ic = icon('tick', 22), li = h('li', {}, ic, h('span', { text: n.text })); li.ic = ic; return li; }, (li, n) => { setIcon(li.ic, n.ok ? 'tick' : 'cross'); cls(li, 'no', !n.ok); });
      const locked = S && !s.unlocked; show(ph, locked && (s.needs || []).length); show(pn, locked); if (locked) pn.up(s.needs);
      const L = (st.spotted || {})[t]; set(log, L ? `In your log: ${plural(L.count, 'visit')}, first on day ${dayOf(L.first)}.` : 'Not in your log yet.');
      const cost = S ? S.price : A.price; show(foot, cost > 0); set(price, moneyS(cost)); set(cap, locked ? 'once unlocked' : 'to buy'); const no = !cost ? '' : !st.own ? 'Start your own airline first, then you can buy it.' : locked ? '' : !S && st.level < A.lvl ? `Available once you are ${A.lvl === 3 ? "an" : "a"} ${LEVELS[A.lvl].name.toLowerCase()}.` : st.cash < cost ? `${moneyS(cost - st.cash)} short.` : ''; show(why, no); set(why, no); buy.disabled = !!no || locked; cls(buy, 'primary', !buy.disabled);
    };
  } });
}
