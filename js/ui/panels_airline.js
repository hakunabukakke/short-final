// The player's own airline: founding, fleet, market and routes.
import { AIRCRAFT, DESTS, LEVELS, SIZE_NAME, SPECIALS, SPECIAL_OPERATORS } from '../config.js';
import { h, set, cls, show, keyed, btn, askBtn, bar, tabs, slider, money, moneyS, num, dur, canvas, clear, chips, GROUPS, groupOf } from './dom.js';
import { icon } from './icons.js';
import { drawPlane, silhouette } from './plane.js';
import * as AL from '../sim/airline.js';

const COST = AL.FOUND_COST || 400000, MINLVL = 2;
const STATUS = { delivery: 'On its delivery flight', away: 'Away', inbound: 'Inbound', outbound: 'Outbound', stored: 'Parked up', turnaround: 'On stand', sold: 'Sold' };

const SWATCH = ['#b3202e', '#d9531e', '#f0a818', '#e8d44a', '#5e9e3a', '#1f7a4d', '#12666b', '#5bb8c9', '#2f6db3', '#1c2c5e', '#4c2a78', '#a03a78', '#e58aa5', '#7a4a28', '#30343b', '#f4f1e8'];
const dest = id => DESTS.find(d => d.id === id);
const pic = (type, o, w = 112, hh = 44) => { const k = drawPlane(type, w, hh, o); k.className = 'ppic'; return k; };
const model = p => AIRCRAFT[p.type] || { name: p.type };

function found(body, ui) {
  let c1 = '#12666b', c2 = '#f0a818', edited = false;
  const preview = h('div', { class: 'preview' });
  const name = h('input', { type: 'text', maxlength: 22, value: '', placeholder: 'Bluebird Regional', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Airline name' });
  const code = h('input', { type: 'text', maxlength: 3, class: 'code', value: '', placeholder: 'BLU', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Three letter code' });
  const title = h('b'), sub = h('span', { class: 'mut' });
  const paint = () => {
    clear(preview); preview.append(pic('dh8d', { c1, c2 }, 150, 50), h('div', {}, title, sub));
    set(title, name.value.trim() || name.placeholder); set(sub, `Flight ${(code.value || code.placeholder).toUpperCase()}101`);
  };
  name.addEventListener('input', () => { if (!edited) code.value = name.value.replace(/[^a-z]/gi, '').slice(0, 3).toUpperCase(); paint(); });
  code.addEventListener('input', () => { edited = true; code.value = code.value.replace(/[^a-z]/gi, '').toUpperCase(); paint(); });
  const pal = (label, get, put) => {
    const row = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': label });
    SWATCH.forEach((c, i) => row.append(h('button', { type: 'button', role: 'radio', 'aria-label': `${label} ${i + 1}`, 'aria-checked': c === get(), class: c === get() ? 'on' : '', onclick: e => { put(c); [...row.children].forEach(b => { const on = b === e.currentTarget; cls(b, 'on', on); b.setAttribute('aria-checked', on); }); paint(); } }, h('i', { style: { background: c } }))));
    return h('div', { class: 'field' }, h('span', { text: label }), row);
  };
  const early = h('p', { class: 'warnline', text: `Opens at class ${MINLVL}, ${LEVELS[MINLVL].name.toLowerCase()}. You can still pick the paint.` });
  const go = btn('Found the airline for ' + moneyS(COST), () => {
    const r = ui.act('foundAirline', { name: (name.value.trim() || name.placeholder), code: (code.value || code.placeholder).toUpperCase(), c1, c2 });
    if (r.ok) { ui.sound('fanfare'); ui.reopen('airline'); }
  }, { cls: 'primary wide' });
  body.append(h('p', { class: 'lead', text: 'Run your own aircraft beside the contract airlines. Paint one, buy one, pick somewhere to fly it.' }), preview,
    h('label', { class: 'field' }, h('span', { text: 'Name' }), name), h('label', { class: 'field' }, h('span', { text: 'Three letter code' }), code),
    pal('Tail colour', () => c1, c => { c1 = c; }), pal('Stripe colour', () => c2, c => { c2 = c; }), early, go);
  paint(); found.up = () => { const l = ui.game.state.level < MINLVL; show(early, l); go.disabled = l; }; found.up();
}

function fleet(ui) {
  return body => {
    const box = h('div', { class: 'cards' }), empty = h('div', { class: 'empty' }, h('b', { text: 'No aircraft yet' }), h('p', { text: 'The Buy tab has everything your class of airport can handle.' })); body.append(box, empty);
    const make = p => {
      const o = ui.game.state.own, stx = h('p'), cb = bar('cond'), cv = h('span', { class: 'num' }), pf = h('b', { class: 'num' }), rb = btn('', () => routeEditor(ui, p.id), { cls: 'primary' });
      const n = h('article', { class: 'card' }, h('div', { class: 'chead' }, pic(p.type, o, 84, 34), h('div', { class: 'grow' }, h('h3', { text: p.reg }), h('p', { text: model(p).name })), h('div', { class: 'fee' }, pf, h('small', { text: 'profit' }))),
        stx, h('div', { class: 'meters' }, h('span', { text: 'Condition' }), cb, cv), h('div', { class: 'row end' }, askBtn('Sell', `Sell ${p.reg}? You get back what the market thinks of it.`, 'Sell it', () => { if (ui.act('sellPlane', p.id).ok) ui.sound('cash'); ui.refresh(); }), rb));
      n.up = p => {
        const d = dest(p.dest); set(stx, (d ? `Flying to ${d.name}. ` : 'No route. ') + (p.status ? (STATUS[p.status] || String(p.status).replace(/^./, c => c.toUpperCase())) + '.' : '')); cb.set(p.cond / 100); cls(cb, 'low', p.cond < 35); set(cv, Math.round(p.cond) + '%');
        set(pf, moneyS(p.profit || 0)); cls(pf, 'neg', p.profit < 0); set(rb.lastChild, d ? 'Change route' : 'Assign route');
      };
      return n;
    };
    return () => { const L = ui.game.state.own.planes; keyed(box, L, p => p.id, make, (n, p) => n.up(p)); show(empty, !L.length); };
  };
}
function market(ui) {
  return body => {
    let f = ui.buyFilter || 'all'; const box = h('div', { class: 'cards' }), chip = chips([['all', 'All'], ['ok', 'Ready to buy'], ...GROUPS.filter(g => g[0] !== 'spec')], () => f, id => { f = ui.buyFilter = id; ui.refresh(); }, 'Show aircraft'), none = h('p', { class: 'mut', text: 'Nothing in this group you can buy today.' });
    body.append(chip, h('p', { class: 'lead', text: 'Delivered the same day. Bigger ones need the stand and the runway to match.' }), box, none);
    const all = Object.keys(AIRCRAFT).filter(t => AIRCRAFT[t].price > 0 && !AIRCRAFT[t].special).sort((a, b) => AIRCRAFT[a].lvl - AIRCRAFT[b].lvl || AIRCRAFT[a].price - AIRCRAFT[b].price);
    return () => {
      const s = ui.game.state, types = all.filter(t => f === 'all' || (f === 'ok' ? s.level >= AIRCRAFT[t].lvl && s.cash >= AIRCRAFT[t].price : groupOf(AIRCRAFT[t]) === f)); show(none, !types.length);
      keyed(box, types, t => t, t => {
        const A = AIRCRAFT[t], b = btn('', () => { if (ui.act('buyPlane', t).ok) { ui.sound('cash'); ui.toast(`${A.name} on its way`, 'good'); tabsRef.w && tabsRef.w.select('fleet'); } }, { cls: 'price' }), why = h('p', { class: 'mut' });
        const n = h('article', { class: 'card' }, h('div', { class: 'chead' }, pic(t, s.own, 84, 34), h('div', { class: 'grow' }, h('h3', { text: A.name }), h('p', { class: 'mut', text: A.cls })), b),
          h('dl', { class: 'spec' }, ...[['Seats', A.pax || 'None'], ['Freight', A.cargo + ' t'], ['Range', num(A.range) + ' km'], ['Runway', A.rwy + ' tiles'], ['Stand', SIZE_NAME[A.stand]]].map(([a, v]) => h('div', {}, h('dt', { text: a }), h('dd', { text: v })))), why);
        n.up = () => { const s = ui.game.state, lock = s.level < A.lvl; set(b.lastChild, lock ? 'Locked' : moneyS(A.price)); b.disabled = lock || s.cash < A.price; cls(b, 'primary', !b.disabled); show(why, lock || s.cash < A.price); set(why, lock ? `Available at class ${A.lvl}.` : `${moneyS(A.price - s.cash)} short.`); };
        return n;
      }, n => n.up());
    };
  };
}
// Classics and oddities: a silhouette and a list of conditions until the owners are willing to sell.
function specials(ui) {
  return body => {
    const box = h('div', { class: 'cards' }); body.append(h('p', { class: 'lead', text: 'They visit when they feel like it. Impress the owners and you can have your own. Passengers pay a premium.' }), box);
    const list = () => { try { if (typeof ui.game.specials === 'function') return ui.game.specials(); } catch (_) { /* older save */ } return Object.keys(SPECIALS).map(t => ({ type: t, name: AIRCRAFT[t].name, blurb: SPECIALS[t].blurb, price: SPECIALS[t].price, fare: SPECIALS[t].fare, unlocked: false, needs: [] })); };
    return () => keyed(box, list().sort((a, b) => b.unlocked - a.unlocked), s => s.type + (s.unlocked ? '+' : '-'), s => {
      const A = AIRCRAFT[s.type], L = SPECIAL_OPERATORS[s.type] || {}, o = ui.game.state.own; let k = drawPlane(s.type, 112, 44, s.unlocked && o ? o : L); if (!s.unlocked) k = silhouette(k); k.className = 'ppic';
      const needs = h('div', { class: 'cards tight' }), why = h('p', { class: 'mut' }), b = btn(moneyS(s.price), () => { if (ui.act('buyPlane', s.type).ok) { ui.sound('cash'); ui.toast(`${A.name} on its way`, 'good'); tabsRef.w && tabsRef.w.select('fleet'); } }, { cls: 'price' });
      const n = h('article', { class: 'card rare' + (s.unlocked ? '' : ' un') }, h('div', { class: 'chead' }, k, h('div', { class: 'grow' }, h('h3', { text: s.name || A.name }), h('p', { class: 'mut', text: s.blurb })), s.unlocked && b),
        h('p', { class: 'facts', text: `${A.pax ? A.pax + ' seats' : A.cargo + ' tonnes'}, ${num(A.range)} km, ${A.rwy} tiles of runway, ${SIZE_NAME[A.stand].toLowerCase()} stand. ${A.pax ? 'Fares' : 'Rates'} ${s.fare.toFixed(1)} times the usual.${s.unlocked ? '' : ' ' + moneyS(s.price) + ' when unlocked.'}` }), needs, why);
      n.up = s => {
        keyed(needs, s.unlocked ? [] : s.needs || [], x => x.text, x => { const b = bar('prog'), v = h('span', { class: 'num' }), ic = icon('tick'), r = h('div', { class: 'nrow' }, h('span', { class: 'grow', text: x.text }), v, b, ic); Object.assign(r, { b, v, ic }); return r; },
          (r, x) => { const t = +x.target || 1, v = Math.min(+x.value || 0, t); r.b.set(x.ok ? 1 : v / t); cls(r.b, 'done', x.ok); cls(r, 'ok', x.ok); show(r.ic, x.ok); show(r.v, !x.ok); set(r.v, `${num(Math.floor(v))} / ${num(t)}`); });
        if (!s.unlocked) { show(why, false); return; } const st = ui.game.state, own = !!st.own, poor = st.cash < s.price; b.disabled = !own || poor; cls(b, 'primary', own && !poor); show(why, !own || poor); set(why, own ? `${moneyS(s.price - st.cash)} short.` : 'Found an airline first.');
      };
      return n;
    }, (n, s) => n.up(s));
  };
}
const tabsRef = { w: null };

export function routeEditor(ui, planeId) {
  const p = () => { const o = ui.game.state.own; return o && o.planes.find(q => q.id === planeId); };
  const P = p(); if (!P) return;
  ui.wins.show('route', {
    title: 'Route for ' + P.reg, icon: 'airline', width: 440, fresh: true, build(body) {
      const A = model(P); let to = P.dest || null, fare = P.fare || 1;
      const list = h('div', { class: 'dests', role: 'radiogroup', 'aria-label': 'Destination' }), est = h('dl', { class: 'est' }), why = h('p', { class: 'warnline' });
      const go = btn('Fly this route', () => { if (!to) return; if (ui.act('assignRoute', planeId, to, fare).ok) { ui.toast(`${P.reg} now flies to ${dest(to).name}`, 'good'); ui.open('airline'); if (!ui.desk) return; ui.wins.close('route'); } }, { cls: 'primary wide' }), ft = h('b'), foot = h('div', { class: 'rfoot' }, h('div', {}, ft, h('small', { text: 'profit a day' })), go);
      const calc = () => {
        for (const b of list.children) { const on = b.__d === to; cls(b, 'on', on); b.setAttribute('aria-checked', on); }
        if (!to) { show(ft.parentNode, false); show(est, false); show(why, true); set(why, 'Pick a destination to see the numbers.'); go.disabled = true; return; }
        let r; try { r = ui.game.routeEstimate(P.type, to, fare); } catch (_) { r = null; } r = r || { ok: false, reason: 'No estimate' };
        show(est, true); const V = [['Passengers', num(r.pax || 0)], ['Revenue', money(r.revenue)], ['Fuel', money(r.fuel)], ['Other costs', money(r.other)], ['Round trip', r.hours ? (+r.hours).toFixed(1) + ' h' : '0 h'], ['Trips a day', (+r.trips || 0).toFixed(1)], ['Profit a trip', money(r.profit)]];
        keyed(est, V, v => v[0], v => { const d = h('dd'); const n = h('div', {}, h('dt', { text: v[0] }), d); n.d = d; return n; }, (n, v) => set(n.d, v[1]));
        const day = r.perDay != null ? r.perDay : r.profit; set(ft, r.ok === false ? '' : money(day)); cls(ft, 'neg', day < 0); show(ft.parentNode, r.ok !== false);
        show(why, r.ok === false); set(why, r.reason || ''); go.disabled = r.ok === false;
      };
      for (const d of DESTS) {
        const far = !!(ui.game.routeEstimate(P.type, d.id, 1) || {}).reason;
        const b = h('button', { type: 'button', role: 'radio', class: 'dest', disabled: far, onclick: () => { to = d.id; calc(); } }, h('b', { text: d.id }), h('span', { class: 'grow', text: d.name }), h('span', { class: 'num', text: far ? 'Out of range' : num(d.km) + ' km' }), h('span', { class: 'num dm', text: num(d.demand) + '/day' })); b.__d = d.id; list.append(b);
      }
      const sl = slider({ label: 'Fare', min: .6, max: 1.8, step: .05, value: fare, fmt: v => v < .85 ? Math.round(v * 100) + '%, cheap' : v > 1.15 ? Math.round(v * 100) + '%, steep' : Math.round(v * 100) + '%, going rate', input: v => { fare = v; calc(); }, change: v => { fare = v; calc(); } });
      body.append(h('p', { class: 'lead' }, `${A.name}, ${A.pax ? A.pax + ' seats' : A.cargo + ' tonnes'}, ${num(A.range)} km range. Demand is passengers a day.`), list, sl, why, est, foot);
      calc(); const on = list.querySelector('.on'); if (on) requestAnimationFrame(() => { list.scrollTop = on.offsetTop - 60; });
      let k = 0; return () => { if (++k % 8 === 0) calc(); };
    },
  });
}

export function airline(body, ui) {
  const o = ui.game.state.own;
  if (!o) { let n = 0; const t = tabs([{ id: 'found', label: 'Found one', build: el => { found(el, ui); return () => found.up(); } }, { id: 'specials', label: 'Specials', build: specials(ui) }], ui.airlineTab === 'specials' ? 'specials' : 'found'); ui.airlineTab = null; tabsRef.w = t; body.append(t); return () => { t.update(); if (ui.game.state.own && !n++) ui.reopen('airline'); }; }
  const pop = bar('hap'), pv = h('span', { class: 'num' }), tot = h('span', { class: 'mut' });
  const head = h('div', { class: 'cards' }, h('div', { class: 'preview ownhead' }, pic('b738', o, 150, 52), h('div', {}, h('b', { text: o.name }), h('span', { class: 'mut', text: 'Code ' + o.code }), tot)), h('div', { class: 'meters' }, h('span', { text: 'Popularity' }), pop, pv)); body.append(head);
  const t = tabs([{ id: 'fleet', label: 'Fleet', build: fleet(ui) }, { id: 'buy', label: 'Buy', build: market(ui) }, { id: 'specials', label: 'Specials', build: specials(ui) }], ui.airlineTab || (o.planes.length ? 'fleet' : 'buy')); ui.airlineTab = null; tabsRef.w = t; body.append(t);
  return () => { const o = ui.game.state.own; if (!o) return; show(head, t.current() === 'fleet'); pop.set(o.pop / 100); set(pv, Math.round(o.pop)); set(tot, `Lifetime profit ${moneyS(o.planes.reduce((a, p) => a + (p.profit || 0), 0))}`); t.count('fleet', o.planes.length); t.update(); };
}
