// The player's own airline: founding, fleet, market and routes.
import { AIRCRAFT, DESTS, LEVELS, SIZE_NAME, SPECIALS, SPECIAL_OPERATORS } from '../config.js';
import { h, set, cls, show, keyed, btn, bar, tabs, slider, money, moneyS, num, clear, chips, GROUPS, groupOf } from './dom.js';
import { icon } from './icons.js';
import { drawPlane } from './plane.js';
import { openPlane, openType, progressNeeds, statusName } from './panels_detail.js';
import * as AL from '../sim/airline.js';

const COST = AL.FOUND_COST || 400000, MINLVL = 2;

const SWATCH = ['#b3202e', '#d9531e', '#f0a818', '#e8d44a', '#5e9e3a', '#1f7a4d', '#12666b', '#5bb8c9', '#2f6db3', '#1c2c5e', '#4c2a78', '#a03a78', '#e58aa5', '#7a4a28', '#30343b', '#f4f1e8'];
const dest = id => DESTS.find(d => d.id === id);
const pic = (type, o, w = 112, hh = 44) => { const k = drawPlane(type, w, hh, o || {}); k.classList.add('ppic'); return k; };
const go = (k, a, b, right, open) => h('button', { type: 'button', class: 'chead go', onclick: open }, k, h('span', { class: 'grow' }, h('b', { text: a }), b), right, icon('next', 18));
const model = p => AIRCRAFT[p.type] || { name: p.type };

function found(body, ui) {
  const D = ui.game.x.draft || {}; let c1 = D.c1 || '#12666b', c2 = D.c2 || '#f0a818', edited = !!D.code;
  const preview = h('div', { class: 'preview' });
  const name = h('input', { type: 'text', maxlength: 22, value: D.name || '', placeholder: 'Bluebird Regional', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Airline name' });
  const code = h('input', { type: 'text', maxlength: 3, class: 'code', value: D.code || '', placeholder: 'BLU', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Three letter code' });
  const title = h('b'), sub = h('span', { class: 'mut' });
  const paint = () => { ui.game.x.draft = { name: name.value, code: code.value, c1, c2 }; // kept until it is founded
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
    if (r.ok) { delete ui.game.x.draft; ui.sound('fanfare'); ui.reopen('airline'); }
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
      const o = ui.game.state.own, stx = h('span'), cb = bar('cond'), cv = h('span', { class: 'num' }), pf = h('b', { class: 'num' }), rb = btn('', () => routeEditor(ui, p.id));
      const n = h('article', { class: 'card' }, go(pic(p.type, o, 116, 44), p.reg, h('span', { text: model(p).name }), h('span', { class: 'fee' }, pf, h('small', { text: 'profit' })), () => openPlane(ui, p.id, routeEditor)), h('div', { class: 'cfoot' }, h('div', { class: 'grow' }, stx, h('div', { class: 'mini2' }, h('small', { text: 'Condition' }), cb, cv)), rb));
      n.up = p => {
        const d = dest(p.dest); { const h = ui.game.homeOf(p), a = p.acId && ui.game.state.aircraft.find(a => a.id === p.acId); set(stx, (d ? `${d.name}. ${a && a.inH ? 'In its hangar' : a && a.shift ? (a.shift === 'in' ? 'Going to its hangar' : 'Coming out of its hangar') : statusName(p.status)}` : 'No route yet') + (h ? '. Home ' + h.code : '')); } cls(stx, 'neg', !d); cb.set(p.cond / 100); cls(cb, 'low', p.cond < 35); set(cv, Math.round(p.cond) + '%');
        set(pf, moneyS(p.profit || 0)); cls(pf, 'neg', p.profit < 0); set(rb.lastChild, d ? 'Route' : 'Assign route'); cls(rb, 'primary', !d);
      };
      return n;
    };
    return () => { const L = ui.game.state.own.planes.filter(p => p.status !== 'sold'); keyed(box, L, p => p.id, make, (n, p) => n.up(p)); show(empty, !L.length); };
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
        const A = AIRCRAFT[t], b = btn('', () => { if (ui.act('buyPlane', t).ok) { ui.sound('cash'); ui.toast(`${A.name} on its way`, 'good'); tabsRef.w && tabsRef.w.select('fleet'); } }, { cls: 'price' }), why = h('small');
        const n = h('article', { class: 'card' }, go(pic(t, s.own, 116, 44), A.name, h('span', { text: `${A.pax ? A.pax + ' seats' : A.cargo + ' t'}, ${num(A.range)} km` }), null, () => openType(ui, t)), h('div', { class: 'cfoot' }, h('div', { class: 'grow' }, h('span', { text: `${A.rwy} tiles, ${SIZE_NAME[A.stand].toLowerCase()} stand` }), why), b)); 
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
      const A = AIRCRAFT[s.type], L = SPECIAL_OPERATORS[s.type] || {}, o = ui.game.state.own, seen = (ui.game.state.spotted || {})[s.type], q = s.unlocked && o ? o : L, needs = progressNeeds();
      const n = h('article', { class: 'card rare' + (s.unlocked ? '' : ' un') }, go(pic(s.type, { c1: q.c1, c2: q.c2, dark: !s.unlocked && !seen }, 112, 46), s.name || A.name, h('span', { text: s.blurb }), s.unlocked ? h('span', { class: 'fee' }, h('b', { text: moneyS(s.price) }), h('small', { text: 'yours to buy' })) : null, () => openType(ui, s.type)), needs);
      n.up = s => { show(needs, !s.unlocked); if (!s.unlocked) needs.up(s.needs); };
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
      const go = btn('Fly this route', () => { if (!to) return; if (ui.act('assignRoute', planeId, to, fare).ok) { ui.toast(`${P.reg} now flies to ${dest(to).name}`, 'good'); ui.wins.done('route'); ui.refresh(); } }, { cls: 'primary wide' }), ft = h('b'), foot = h('div', { class: 'rfoot' }, h('div', {}, ft, h('small', { text: 'profit a day' })), go);
      const calc = () => {
        for (const b of list.children) { const on = b.__d === to; cls(b, 'on', on); b.setAttribute('aria-checked', on); }
        if (!to) { show(ft.parentNode, false); show(est, false); show(why, true); set(why, 'Pick a destination to see the numbers.'); go.disabled = true; return; }
        let r; try { r = ui.game.routeEstimate(P.type, to, fare); } catch (_) { r = null; } r = r || { ok: false, reason: 'No estimate' };
        show(est, true); const V = [A.pax ? ['Passengers', num(r.pax || 0)] : ['Freight', num(r.cargo || 0) + ' t'], ['Revenue', money(r.revenue)], ['Fuel', money(r.fuel)], ['Other costs', money(r.other)], ['Round trip', r.hours ? (+r.hours).toFixed(1) + ' h' : '0 h'], ['Trips a day', (+r.trips || 0).toFixed(1)], ['Profit a trip', money(r.profit)]];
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
  const pop = bar('hap'), pv = h('span', { class: 'num' }), tot = h('span', { class: 'mut' }), hm = h('span', { class: 'mut' });
  const head = h('div', { class: 'cards' }, h('div', { class: 'preview ownhead' }, pic((o.planes.filter(p => p.status !== 'sold').sort((a, b) => AIRCRAFT[b.type].len - AIRCRAFT[a.type].len)[0] || { type: 'dh8d' }).type, o, 150, 52), h('div', {}, h('b', { text: o.name }), h('span', { class: 'mut', text: 'Code ' + o.code }), tot, hm)), h('div', { class: 'meters' }, h('span', { text: 'Popularity' }), pop, pv)); body.append(head);
  const t = tabs([{ id: 'fleet', label: 'Fleet', build: fleet(ui) }, { id: 'buy', label: 'Buy', build: market(ui) }, { id: 'specials', label: 'Specials', build: specials(ui) }], ui.airlineTab || (o.planes.length ? 'fleet' : 'buy')); ui.airlineTab = null; tabsRef.w = t; body.append(t);
  return () => { const o = ui.game.state.own; if (!o) return; show(head, t.current() === 'fleet'); pop.set(o.pop / 100); set(pv, Math.round(o.pop)); set(tot, `Lifetime profit ${moneyS((o.past || 0) + o.planes.reduce((a, p) => a + (p.profit || 0), 0))}`); { const H = ui.game.hangars().length, P = o.planes.filter(p => p.status !== 'sold'), n = P.filter(p => ui.game.homeOf(p)).length; set(hm, 'Home base ' + ui.game.state.name + '. ' + (H ? `${n} of ${P.length} ${P.length === 1 ? 'aircraft has' : 'aircraft have'} a hangar` : 'No hangar yet, see Services')); } t.count('fleet', o.planes.filter(p => p.status !== 'sold').length); t.update(); };
}
