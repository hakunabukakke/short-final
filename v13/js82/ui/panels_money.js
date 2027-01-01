// Finance, goals and upgrades.
import { LEVELS, UPGRADES, RWY_UPGRADES } from '../config.js';
import { era, ERAS } from '../eras.js';
import { h, set, cls, show, sty, keyed, btn, askBtn, slider, toggle, bar, tabs, money, moneyS, num, plural, clamp, clock } from './dom.js';
import { icon, setIcon } from './icons.js';
import { lineChart } from './charts.js';
import { activeRunways, kv } from './panels_ops.js';
import { offerSlow, visitSlow, PAXOFF, fuelShare, fuelMood, fuelOffers, fuelVisits } from '../sim/flights.js';
import * as ECO from '../sim/economy.js';

const IN = '#2867b0', OUT = '#c8601a';
const LABEL = { bonus: 'Contract bonuses', heli: 'Helicopters', landing: 'Landing and turn fees', tickets: 'Tickets, own airline', pax: 'Passenger fees', passengers: 'Passenger fees', contract: 'Contract fees', contracts: 'Contract fees', turn: 'Contract fees', turns: 'Contract fees', fuel: 'Fuel', fuelSales: 'Fuel sales', fuelBuy: 'Fuel bought', retail: 'Shops and food', parking: 'Aircraft parking', carpark: 'Car park', stand: 'Stand fees', cargo: 'Freight handling', hotel: 'Hotel', offices: 'Office rent', handling: 'Private terminal', deicing: 'De-icing', snow: 'Snow clearing', hangar: 'Maintenance work', maint: 'Maintenance', maintenance: 'Maintenance', own: 'Own airline', airline: 'Own airline, running costs', upkeep: 'Upkeep', staff: 'Staff', build: 'Construction', construction: 'Construction', interest: 'Loan interest', land: 'Land', grant: 'Grants', grants: 'Grants', other: 'Other', upgrades: 'Upgrades', planes: 'Aircraft', plane: 'Aircraft', penalty: 'Penalties', penalties: 'Penalties', refund: 'Refunds', demolish: 'Demolition', emergency: 'Emergencies', visitors: 'Rare visitors', based: 'Rent, private hangars', school: 'Flight school', overnight: 'Overnight on the ramp', special: 'Rare visitors', away: 'While you were away' };
export const lineName = k => LABEL[k] || k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase());
const sum = o => { if (typeof o === 'number') return o; let s = 0; for (const k in o || {}) s += +o[k] || 0; return s; };
export function totals(d) {
  d = d || {}; const inc = d.incomeBy || d.incomeByKey || (typeof d.income === 'object' ? d.income : null), exp = d.expenseBy || d.expenseByKey || (typeof d.expense === 'object' ? d.expense : null);
  const gr = (inc && inc.grants) || d.grants || 0; return { inc: inc || {}, exp: exp || {}, grants: gr, income: -gr + (d.incomeTotal != null ? d.incomeTotal : typeof d.income === 'number' ? d.income : sum(inc)), expense: Math.abs(d.expenseTotal != null ? d.expenseTotal : typeof d.expense === 'number' ? d.expense : sum(exp)), built: d.construction || 0 };
}

function summary(ui) {
  return body => {
    const net = h('div', { class: 'big' }), nl = h('small', { text: 'made so far today' });
    const row = (n, c) => { const i = h('i', { style: { background: c } }), v = h('span', { class: 'num' }); const el = h('div', { class: 'hb' }, h('span', { text: n }), h('div', { class: 'track' }, i), v); el.set = (x, m) => { sty(i, 'width', (m ? x / m * 100 : 0).toFixed(1) + '%'); set(v, moneyS(x)); }; return el; };
    const ti = row('Income', IN), te = row('Expense', OUT), yi = row('Income', IN), ye = row('Expense', OUT);
    const chart = lineChart({ label: 'Daily income and expense', height: 140, series: [{ name: 'Income', color: IN }, { name: 'Expense', color: OUT }], fmt: moneyS, xLabel: (i, r) => 'Day ' + r.day });
    const none = h('p', { class: 'mut', text: 'The chart starts after your first full day.' });
    const cb = h('tbody'), ph = h('h3', { class: 'sec', text: 'Penalties today' }), pl = h('ul', { class: 'pens' }); const tb = h('tbody'), foot = h('p', { class: 'mut' });
    body.append(h('div', { class: 'nethead' }, net, nl),
      h('div', { class: 'cmp' }, h('h3', { text: 'Today' }), ti, te, h('h3', { text: 'Yesterday' }), yi, ye),
      h('h3', { class: 'sec', text: 'Last 14 days' }), chart, none,
      h('h3', { class: 'sec', text: 'Line by line' }), h('table', { class: 'ledger' }, h('thead', {}, h('tr', {}, h('th', { text: '' }), h('th', { text: 'Today' }), h('th', { text: 'Yesterday' }))), tb), ph, pl,
      h('h3', { class: 'sec', text: 'Where the cash went' }), h('table', { class: 'ledger' }, h('thead', {}, h('tr', {}, h('th', { text: '' }), h('th', { text: 'Today' }), h('th', { text: 'Yesterday' }))), cb), foot);
    return () => {
      const s = ui.game.state.stats, a = totals(s.today), b = totals(s.yesterday), m = Math.max(a.income, a.expense, b.income, b.expense, 1);
      set(net, money(a.income - a.expense)); cls(net, 'neg', a.income < a.expense); set(nl, a.income < a.expense ? 'lost so far today' : 'made so far today');
      ti.set(a.income, m); te.set(a.expense, m); yi.set(b.income, m); ye.set(b.expense, m);
      const H = (s.history || []).slice(-14); show(chart, H.length > 1); show(none, H.length <= 1);
      if (H.length > 1) chart.setData(H.map(d => { const t = totals(d); return { day: d.day, v: [t.income, t.expense] }; }));
      const rows = []; const add = (x, y, sign) => { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) { const p = Math.abs(x[k] || 0), q = Math.abs(y[k] || 0); if (k !== 'grants' && (p >= 1 || q >= 1)) rows.push({ k: sign + k, n: k === 'fuel' ? (sign > 0 ? 'Fuel sold' : 'Fuel used') : lineName(k), a: p * sign, b: q * sign }); } };
      add(a.inc, b.inc, 1); add(a.exp, b.exp, -1);
      const paint = (el, l) => keyed(el, l, r => r.k, r => { const c = [h('td'), h('td')], tr = h('tr', { class: r.sum ? 'sum' : '' }, h('th', { text: r.n }), c); tr.c = c; return tr; }, (tr, r) => { set(tr.c[0], r.a || r.sum ? moneyS(r.a) : ''); set(tr.c[1], r.b || r.sum ? moneyS(r.b) : ''); cls(tr, 'out', r.a < 0 || r.b < 0); });
      paint(tb, rows); const P = (s.today.pen || []).slice().reverse(); show(ph, P.length); show(pl, P.length); keyed(pl, P, p => p.t + p.why + p.v, p => h('li', {}, h('span', { class: 'num', text: clock(p.t) }), h('span', { class: 'grow', text: p.why }), h('span', { class: 'num', text: moneyS(p.v) })), () => {});
      const F = s.today.flow || {}, Y = (s.yesterday || {}).flow || {}, line = (k, n, f) => ({ k, n, a: Math.round(f(F, a)), b: Math.round(f(Y, b)) }), C = [line('ops', 'Running the airport', (f, t) => t.income - t.expense), line('grants', 'Grants', (f, t) => t.grants), line('fuel', 'Fuel put in the tanks, less fuel used', f => (f.stock || 0) + (f.used || 0)), line('build', 'Building', f => f.build || 0), line('refund', 'Taken down and sold', f => f.refund || 0), line('land', 'Land', f => f.land || 0), line('fleet', 'Aircraft and airline', f => f.fleet || 0), line('loan', 'Loans', f => f.loan || 0)].filter(r => r.a || r.b || r.k === 'ops');
      C.push({ k: 'all', n: 'Change in cash', sum: 1, a: C.reduce((v, r) => v + r.a, 0), b: C.reduce((v, r) => v + r.b, 0) }); paint(cb, C);
      const T = s.total || {}; set(foot, `Since opening: ${plural(T.pax || 0, 'passenger')}, ${plural(T.flights || 0, 'flight')}.` + staffNote(ui));
    };
  };
}
function staffNote(ui) { let c = null; try { c = ui.game.dailyCosts(); } catch (_) { /* older sim */ } return c ? ` Staff cost ${money(c.staff)} a day` + (c.crowd > 500 ? `, ${money(c.crowd)} of it because the terminal is so busy.` : '.') : ''; }
function fuelDesk(ui) {
  return body => {
    const pr = h('div', { class: 'big' }), sub = h('small'), tank = bar('tank'), tk = h('span', { class: 'num' });
    const chart = lineChart({ label: 'Fuel price per tonne', height: 120, series: [{ name: 'Price', color: IN }], fmt: v => money(v), xLabel: (i, r) => r.ago ? r.ago + ' h ago' : 'Now', zero: false });
    const buy = (n, l) => btn(l, () => { const F = ui.game.state.fuel, q = n || Math.max(0, Math.floor(F.cap - F.tonnes)); if (q <= 0) return ui.toast('The tanks are full', 'info'); if (ui.act('buyFuel', q).ok) ui.sound('cash'); ui.refresh(); });
    const b10 = buy(10, 'Buy 10 t'), b50 = buy(50, 'Buy 50 t'), bf = buy(0, 'Fill');
    const F = ui.game.state.fuel;
    const mk = slider({ label: 'Markup to airlines', min: 0, max: 1, step: .05, value: F.markup || 0, fmt: v => Math.round(v * 100) + '%', change: v => ui.act('setFuelMarkup', v) });
    const auto = toggle('Keep the tanks topped up', F.auto, v => ui.act('setAutoFuel', v), 'Buys at market price when stock runs low.');
    const sell = h('p', { class: 'mut' });
    body.append(h('div', { class: 'nethead' }, pr, sub), chart, h('div', { class: 'meters' }, h('span', { text: 'In the tanks' }), tank, tk), h('div', { class: 'row three' }, b10, b50, bf), auto, mk, sell);
    return () => {
      const F = ui.game.state.fuel; set(pr, money(F.price)); set(sub, `a tonne on the market. You paid ${money(F.avgCost)} on average`);
      const H = F.history || []; if (H.length) chart.setData(H.map((v, i) => ({ ago: H.length - 1 - i, v: [Math.round(v)] })));
      tank.set(F.cap ? F.tonnes / F.cap : 0); cls(tank, 'low', F.cap && F.tonnes / F.cap < .15); set(tk, F.cap ? `${num(F.tonnes)} / ${num(F.cap)} t` : 'No farm');
      const room = F.cap - F.tonnes; b10.disabled = room < 1; b50.disabled = room < 11; bf.disabled = room < 1;
      set(bf.lastChild, room >= 1 ? 'Fill, ' + moneyS(room * F.price) : 'Full');
      mk.set(F.markup || 0); auto.set(F.auto); set(sell, `Airlines pay ${money(F.price * (1 + (F.markup || 0)))} a tonne. ` + (fuelMood(F) < .01 ? 'Up to 20% over the market nobody minds.' : `At this price they buy ${Math.round((1 - fuelShare(F)) * 100)}% less, each flight costs ${fuelMood(F).toFixed(1)} goodwill, and ${Math.round((1 - 1 / fuelVisits(F)) * 100)}% fewer private aircraft drop in.`));
    };
  };
}
function fees(ui) {
  return body => {
    const D = [['landing', 'Landing fees', 'Charged on every arrival. Contract fees move with it.'], ['pax', 'Passenger fees', 'Charged on every passenger, coming and going.'], ['parking', 'Aircraft parking', 'Charged by the minute on stand. Gates cost a third more.']], S = {};
    body.append(h('p', { class: 'lead', text: 'One is the going rate. Airlines and passengers notice anything above it.' }));
    for (const [k, n, d] of D) { S[k] = slider({ label: n, min: .5, max: 2, step: .05, value: (ui.game.state.fees || {})[k] || 1, fmt: v => v.toFixed(2) + ' x', change: v => ui.act('setFee', k, v) }); body.append(S[k], h('p', { class: 'mut under', text: d })); }
    const fx = h('dl', { class: 'kv' }); body.append(h('h3', { class: 'sec', text: 'What it does' }), fx);
    return () => { const f = ui.game.state.fees || {}; for (const k in S) S[k].set(f[k] == null ? 1 : f[k]); const F = ui.game.state.fuel, o = 1 / (offerSlow(f) * fuelOffers(F)) - 1, v = 1 / (visitSlow(f) * fuelVisits(F)) - 1, q = -(f.pax - 1) * PAXOFF, g = -(f.landing + f.pax + f.parking - 3) * 1.4 - fuelMood(F), pc = x => Math.abs(x) < .005 ? 'As usual' : Math.round(Math.abs(x) * 100) + '% ' + (x < 0 ? 'fewer' : 'more'); kv(fx, [['Airline offers', pc(o)], ['Private visitors', pc(v)], ['Seats filled', Math.abs(q) < .003 ? 'As usual' : Math.abs(q * 100).toFixed(0) + ' points ' + (q < 0 ? 'fewer' : 'more')], ['Goodwill, each flight', Math.abs(g) < .05 ? 'No change' : (g > 0 ? '+' : '\u2212') + Math.abs(g).toFixed(1)]]); };
  };
}
function bank(ui) {
  return body => {
    const owe = h('div', { class: 'big' }), sub = h('small', { text: 'owed to the bank' });
    const go = (a, v) => { const r = ui.act(a, v); if (r.ok) ui.sound('cash'); ui.refresh(); };
    const b = [250e3, 1e6, 5e6].map(v => btn(moneyS(v), () => go('borrow', v))), r = [250e3, 1e6].map(v => btn(moneyS(v), () => go('repay', v))), all = btn('All of it', () => go('repay', Math.min(ui.game.state.loan, ui.game.state.cash)));
    const note = h('p', { class: 'mut', text: 'Interest is a quarter of a percent a day, whether or not anything lands.' });
    body.append(h('div', { class: 'nethead' }, owe, sub), h('h3', { class: 'sec', text: 'Borrow' }), h('div', { class: 'row three' }, b), h('h3', { class: 'sec', text: 'Repay' }), h('div', { class: 'row three' }, r, all), note);
    return () => { const s = ui.game.state; set(owe, money(s.loan)); r.forEach((x, i) => { x.disabled = s.loan < [250e3, 1e6][i] || s.cash < [250e3, 1e6][i]; }); all.disabled = !(s.loan > 0 && s.cash > 0);
      const lim = (ECO.LOAN_LIMIT || [])[s.level]; b.forEach((x, i) => { x.disabled = !!lim && s.loan + [250e3, 1e6, 5e6][i] > lim; }); if (lim) set(sub, `owed to the bank, limit ${moneyS(lim)}`); };
  };
}
export function finance(body, ui) {
  const t = tabs([{ id: 'sum', label: 'Books', build: summary(ui) }, { id: 'fuel', label: 'Fuel', build: fuelDesk(ui) }, { id: 'fees', label: 'Fees', build: fees(ui) }, { id: 'bank', label: 'Bank', build: bank(ui) }]);
  if (ui.finTab) { t.select(ui.finTab); ui.finTab = null; } t.classList.add('steady'); body.append(t); return () => t.update();
}

// the most each part of the rating can give, and what brings it up
const WHY = { 'On-time performance': [24, 'Late flights cost the most. More runway exits, free stands and ground crews.'], 'Airline relations': [8, 'Happy airlines. Open a contract to see what bothers them.'], 'Terminal space': [4, 'The terminal is crowded, or there is none that works.'], 'Gates with bridges': [4, 'Put more stands with the nose against a terminal or concourse.'], 'Shops and lounge': [9, 'Upgrades: shops, lounge and security lanes.'], Parking: [4, 'More car parks, joined to the highway.'], Grounds: [13, 'Trees, flowers, parks and statues, under Scenery.'], Services: [8, 'Fire station, winter crew, hotel, train station, lights and an ILS each add a little.'], 'Recent events': [5, 'Diversions, accidents and good landings. It fades in a day or two.'] };
export function goals(body, ui) {
  const steps = LEVELS.slice(1).map(l => h('li', { text: l.short })), ladder = h('ol', { class: 'ladder', 'aria-label': 'The four classes of airport' }, steps), lv = h('h3', { class: 'lvl' }), bl = h('p', { class: 'mut' }), pr = h('div', { class: 'cards' }), gl = h('ul', { class: 'goals' }), al = h('div', { class: 'alist' });
  const ah = h('h3', { class: 'sec', text: 'Needs attention' }), gh = h('h3', { class: 'sec', text: 'To do' });
  const rh = h('h3', { class: 'sec' }), rl = h('div', { class: 'why' }); body.append(h('div', { class: 'lvlhead' }, icon('star', 52), h('div', {}, lv, bl)), ladder, pr, ah, al, gh, gl, rh, rl);
  return () => {
    const s = ui.game.state, L = LEVELS[s.level], N = LEVELS[s.level + 1], T = (s.stats && s.stats.total) || {};
    show(ladder, !era.id); if (era.id) { const n = (s.goals || []).filter(g => g.done).length; set(lv, era.name + ', ' + era.title.toLowerCase()); set(bl, ui.game.x.chap === era.id ? era.next : era.blurb + ` ${n} of ${s.goals.length} done.`); } else { set(lv, L ? L.name : ''); set(bl, N ? `Next: ${N.name.toLowerCase()}. ${N.blurb}` + (ui.game.x.inspect ? ' The inspector comes at 10:00.' : '') : 'Top of the ladder. The view is mostly concrete.'); } steps.forEach((e, i) => { cls(e, 'on', i < s.level); cls(e, 'now', i + 1 === s.level); });
    const rows = ui.game.classNeeds().map(n => [n.text, n.value, n.target]);
    keyed(pr, rows, r => r[0], r => { const b = bar('prog'), v = h('span', { class: 'num' }); const n = h('div', { class: 'meters one' }, h('span', { text: r[0] }), b, v); n.b = b; n.v = v; return n; }, (n, r) => { n.b.set(r[1] / r[2]); cls(n.b, 'done', r[1] >= r[2]); set(n.v, num(r[1]) + ' / ' + num(r[2])); });
    const A = s.advice || []; show(ah, A.length); ui.fillAdvice(al, A);
    const G = (s.goals || []).filter(g => !g.need); show(gh, G.length);
    keyed(gl, G, g => g.id, g => { const ic = icon('tick'), b = bar('prog'), v = h('span', { class: 'num' }), tx = h('span', { class: 'grow' }); const n = h('li', { onclick: () => { if (!n.g.done) ui.goGoal(n.g); } }, h('span', { class: 'cb' }, ic), tx, v, b); Object.assign(n, { ic, b, v, tx }); return n; },
      (n, g) => { n.g = g; set(n.tx, g.text); cls(n, 'done', g.done); const m = !g.done && g.target > 1; show(n.b, m); if (m) n.b.set(g.value / g.target); set(n.v, m ? num(Math.min(g.value, g.target)) + ' / ' + num(g.target) : g.done ? '' : 'Go'); });
    { const R = ui.game.ratingParts(), to = Math.max(0, Math.min(100, R.reduce((a, p) => a + p[1], 0))), d = to - s.rating; set(rh, ui.game.x.closed ? 'Rating ' + Math.round(s.rating) + ', closed airports do not gain' : `Rating ${Math.round(s.rating)}, ` + (Math.abs(d) < 1 ? 'steady' : 'heading for ' + Math.round(to)));
      keyed(rl, R.filter(p => p[0] !== 'Base').map(p => { const [m, t] = WHY[p[0]] || [5, '']; return { n: p[0], v: p[1], m, t: p[1] < m * .75 ? t : '' }; }).sort((a, b) => (b.m - b.v) - (a.m - a.v)), p => p.n, p => { const b = bar('prog'), v = h('span', { class: 'num' }), t = h('small', { class: 'mut' }), n = h('div', {}, h('div', { class: 'meters one' }, h('span', { text: p.n }), b, v), t); Object.assign(n, { b, v, t }); return n; }, (n, p) => { n.b.set(Math.max(0, p.v / p.m)); cls(n.b, 'low', p.v < p.m * .4); set(n.v, (p.v < 0 ? '\u2212' : '') + Math.abs(p.v).toFixed(p.m > 9 ? 0 : 1) + ' / ' + p.m); set(n.t, p.t); show(n.t, p.t); }); }
  };
}

export function upgrades(body, ui) {
  const box = h('div', { class: 'cards' }), rw = h('div', { class: 'cards' }), rh = h('h3', { class: 'sec', text: 'Runway equipment' }); body.append(box, rh, rw);
  const card = (name, desc, max, buy) => {
    const pips = h('span', { class: 'pips' }), b = btn('', buy, { cls: 'price' }), why = h('p', { class: 'mut' });
    for (let i = 0; i < max; i++) pips.append(h('i')); const el = h('article', { class: 'card up' }, h('div', { class: 'chead' }, h('div', { class: 'grow' }, h('h3', { text: name }), max > 1 && pips), b), h('p', { text: desc }), why);
    el.up = (lvl, cost, need) => {
      [...pips.children].forEach((p, i) => cls(p, 'on', i < lvl)); const done = lvl >= max, locked = ui.game.state.level < need;
      set(b.lastChild, done ? 'Installed' : locked ? 'Locked' : moneyS(cost)); b.disabled = done || locked; cls(b, 'primary', !done && !locked && ui.game.state.cash >= cost);
      show(why, !done && locked); set(why, 'Available once you are ' + (need === 3 ? 'an ' : 'a ') + LEVELS[need].name.toLowerCase() + '.');
    };
    return el;
  };
  return () => {
    const s = ui.game.state;
    keyed(box, Object.entries(UPGRADES), e => e[0], ([k, U]) => card(U.name, U.desc, U.max, () => { if (ui.act('buyUpgrade', k).ok) ui.sound('build'); ui.refresh(); }), (n, [k, U]) => { const l = (s.upgrades || {})[k] || 0; n.up(l, U.cost[l], U.lvl); });
    const R = activeRunways(s).flatMap(r => Object.keys(RWY_UPGRADES).map(k => [r, k])); show(rh, R.length);
    keyed(rw, R, ([r, k]) => r.id + k, ([r, k]) => card(`${RWY_UPGRADES[k].name}, ${(r.names || []).join('/')}`, RWY_UPGRADES[k].desc, 1, () => { if (ui.act('upgradeRunway', r.id, k).ok) ui.sound('build'); ui.refresh(); }), (n, [r, k]) => n.up(r[k] ? 1 : 0, RWY_UPGRADES[k].cost, RWY_UPGRADES[k].lvl));
  };
}
