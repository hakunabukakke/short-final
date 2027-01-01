// The Windsock (newspaper), the welcome card and coaching tips.
import { REGIONS } from '../regions.js';
import { AIRCRAFT, LEVELS } from '../config.js';
import { STORY } from '../fields.js';
import { era, eraYear } from '../eras.js';
import { view } from '../view.js';
import { h, set, btn, canvas, money, moneyS, num, plural, dayOf, pct, clear, seasonOf } from './dom.js';
import { icon } from './icons.js';
import { drawPlane } from './plane.js';
import { totals, lineName } from './panels_money.js';
import { nameFields, regionPicker, startPicker } from './panels_misc.js';

const pick = (a, n) => a[Math.abs(Math.floor(n)) % a.length];

// Turn a small grey picture into printed dots.
function halftone(src, w, hh, cell) {
  const s = canvas(Math.ceil(w / cell), Math.ceil(hh / cell)), sg = s.getContext('2d', { willReadFrequently: true });
  sg.drawImage(src, 0, 0, s.width, s.height); const d = sg.getImageData(0, 0, s.width, s.height).data;
  const dpr = 2, out = canvas(w * dpr, hh * dpr, 'half'), g = out.getContext('2d'); g.scale(dpr, dpr); g.fillStyle = '#e4ddc9'; g.fillRect(0, 0, w, hh); g.fillStyle = '#24211c';
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) {
    const i = (y * s.width + x) * 4, v = 1 - (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 255; if (v < .04) continue;
    g.beginPath(); g.arc((x + .5 + (y & 1 ? .5 : 0)) * cell, (y + .5) * cell, Math.sqrt(v) * cell * .68, 0, 7); g.fill();
  }
  return out;
}
function photo(ui, o, w, hh) {
  const k = canvas(w * 2, hh * 2), g = k.getContext('2d'); g.scale(2, 2); g.imageSmoothingEnabled = false;
  const sky = g.createLinearGradient(0, 0, 0, hh); sky.addColorStop(0, o.dark ? '#5a5a5a' : '#a9a9a9'); sky.addColorStop(1, '#fafafa'); g.fillStyle = sky; g.fillRect(0, 0, w, hh);
  g.fillStyle = '#8f8f8f'; g.beginPath(); g.moveTo(0, hh * .72); [.1, .62, .22, .7, .34, .55, .48, .69, .6, .6, .74, .71, .88, .63, 1, .7].forEach((v, i, a) => { if (i % 2 === 0) g.lineTo(v * w, a[i + 1] * hh); }); g.lineTo(w, hh); g.lineTo(0, hh); g.fill();
  g.fillStyle = '#4a4a4a'; g.fillRect(0, hh * .78, w, hh); g.fillStyle = '#d8d8d8'; for (let x = 0; x < w; x += 26) g.fillRect(x, hh * .9, 14, 2);
  const p = drawPlane(o.type, 200, 80, { c1: '#444444', c2: '#dddddd', ground: !o.air });
  const pw = Math.min(w * .86, 300, hh * .82 * p.width / p.height), ph = pw * p.height / p.width; g.save(); g.translate(w / 2, o.air ? hh * .4 : hh * .86 - ph / 2);  g.drawImage(p, -pw / 2, -ph / 2, pw, ph); g.restore();
  if (o.weather === 'snow') { g.fillStyle = '#fff'; for (let i = 0; i < 160; i++) g.fillRect((i * 97) % w, (i * 61) % hh, 2.5, 2.5); }
  if (o.weather === 'rain' || o.weather === 'storm') { g.strokeStyle = '#eee'; for (let i = 0; i < 90; i++) { const x = (i * 89) % w, y = (i * 53) % hh; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 5, y + 14); g.stroke(); } }
  return halftone(k, w, hh, 3);
}

// Compose an edition. e = {headline, body, report, type}
export function edition(ui, e) {
  const s = ui.game.state, st = s.stats || {}, H = st.history || [], r = e.report && typeof e.report === 'object' ? e.report : null;
  const day = r && r.day || (e.report ? Math.max(1, dayOf(s.time) - 1) : dayOf(s.time)), n = day * 7 + (s.seed || 0) % 97;
  const d = r || H[H.length - 1] || st.yesterday || {}, t = totals(d), net = t.income - t.expense, pax = d.pax || 0, fl = d.flights || 0, prev = H[H.length - 2] || {};
  const town = s.name.replace(/\b(municipal|regional|international|airport|field)\b/gi, '').trim() || s.name;
  let head = e.headline, lead = e.body; const items = [];
  if (!head) {
    if (!fl) { head = 'Quiet day at airport'; lead = `Not a single aircraft called at ${s.name} yesterday. The windsock was reported to be in good health.`; }
    else if (H.length > 2 && pax > Math.max(0, ...H.slice(0, -1).map(x => x.pax || 0))) { head = `Record ${num(pax)} pass through`; lead = `${s.name} handled ${num(pax)} passengers yesterday, its busiest day to date. The coffee stand ran out of lids at noon.`; }
    else if (net < 0) { head = 'Airport spends more than it earns'; lead = `The books closed ${money(-net)} in the red. Management described the day as "an investment", then declined to say in what.`; }
    else { head = pick([`${plural(fl, 'flight')}, no surprises`, `Airport clears ${moneyS(net)}`, `Steady day on the ${pick(['apron', 'ramp', 'flight line'], n)}`], n); lead = pick([`${plural(fl, 'flight')} and ${plural(pax, 'passenger')} moved through ${s.name} yesterday, and most of the luggage went with them.`, `${s.name} finished the day ${money(net)} ahead after ${plural(fl, 'flight')}. A spokesperson called the result "satisfactory" twice.`], n + 1); }
  }
  const best = Object.entries(t.inc).sort((a, b) => b[1] - a[1])[0];
  if (e.report || !e.body) {
    if (best && best[1] > 0) items.push(['Where the money came from', `${lineName(best[0])} led the ledger at ${moneyS(best[1])}. Total income was ${moneyS(t.income)} against ${moneyS(t.expense)} going out.`]);
    if (d.onTime != null && fl) items.push(d.onTime >= .85 ? ['Clock found to be accurate', `${pct(d.onTime)} of flights kept to time. Passengers had nothing to say about it.`] : ['Departures board earns its keep', `Only ${pct(d.onTime)} ran to time. The word "shortly" was used on the public address ${plural(20 + n % 30, 'time')}.`]);
    else if (prev.pax && fl) items.push([pax >= prev.pax ? 'More bags than the day before' : 'Shorter queues, for now', `Traffic went from ${num(prev.pax)} to ${num(pax)} passengers in a day.`]);
  }
  if (e.clips && e.clips.length) items.unshift(...e.clips.slice(-2).reverse());
  const w = s.weather || {};
  const wx = { clear: ['Skies clear over ' + town, 'Forecasters expect visibility to continue as far as you can see.'], cloud: ['Clouds noted', 'They were scattered, and stayed that way.'], overcast: ['Grey, with more grey', 'The ceiling is holding. Pilots have asked it to hold a little higher.'], rain: ['Rain settles the dust', 'Ground crews are issued with yellow jackets and a sense of perspective.'], snow: ['Snow on the field', 'Plows are out. Motorists are reminded that aircraft have right of way.'], fog: ['Fog. Airport believed to be still there', 'Arrivals without an instrument landing system are advised to bring a book.'], storm: ['Thunder over ' + town, 'Fuelling stops when lightning is close. So does golf.'] }[w.kind];
  const minor = era.minor || [['Letters to the editor', 'A reader on Range Road 12 writes that the new aircraft are "quieter than the old ones, but there are more of them".'], ['Spotters gather at fence', 'Four people and a dog were seen with binoculars. The dog lost interest.'], ['Lost and found', 'One tuba, eleven neck pillows and a left boot await their owners at the information desk.'], ['Notice to readers', 'The windsock pictured in our last edition was, on reflection, a traffic cone.'], ['Cafeteria trials second soup', 'Officials say it is too early to rule out a third.']];
  const deep = Object.values(s.objects || {}).some(o => o.snow > .5); if (deep) items.push(['Runway located under snow', 'It was where they left it. The plow crew has asked for a raise and a thermos.']); else if (wx && !era.id) items.push(wx); items.push(pick(minor, n)); if (items.length < 3) items.push(pick(minor, n + 2));
  const figs = [['Passengers', num(pax)], ['Flights', num(fl)], ['Net', moneyS(net)], ['Rating', Math.round(d.rating == null ? s.rating : d.rating)]];
  return { day, head, lead, items: items.slice(0, 3), figs: e.report ? figs : null, pic: { type: e.type && AIRCRAFT[e.type] ? e.type : era.id ? pick(era.planes, n) : pick(['dh8d', 'c208', s.level > 1 ? 'b738' : 'be20', s.level > 2 ? 'a321' : 'dh8d'], n), air: n % 2 === 0, weather: w.kind, dark: w.kind === 'storm' } };
}

export function paper(ui, e) {
  const d = edition(ui, e), s = ui.game.state, land = view.mode === 'land', I = ui.insets();
  const el = h('div', { class: 'scrim', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Newspaper' });
  const W = land ? Math.min(view.W - 20 - I.l - I.r, 760) : Math.min(view.W - 24, 620), inner = W - 36, wide = W > 520, q = seasonOf(s);
  const cap = e.type && AIRCRAFT[e.type] ? AIRCRAFT[e.type].name + (e.unlock ? '. New owner pending.' : ' at ' + s.name + '.') : pick(['An aircraft, yesterday.', 'Archive photograph. The sky has since been replaced.', 'Seen from the perimeter fence.'], d.day);
  const qd = d.day === dayOf(s.time) ? q : seasonOf({ ...s, time: (d.day - 1) * 1440 + 720 }), date = `${qd.name} ${qd.day}, ${era.id ? eraYear(qd) : 'year ' + qd.year}`;
  const figs = d.figs && h('dl', { class: 'figs' }, d.figs.map(([a, b]) => h('div', {}, h('dt', { text: a }), h('dd', { text: b }))));
  const secs = d.items.map(([t, x]) => h('section', {}, h('h3', { text: t }), h('p', { text: x }))), close = h('button', { type: 'button', class: 'pclose' }, 'Tap to fold it away');
  const mast = h('header', { class: 'mast' }, h('div', { class: 'mname', text: 'The Windsock' }), h('div', { class: 'mline' }, h('span', { text: s.name + ' and district' }), h('span', { text: date }), h('span', { text: era.id ? 'Two cents' : '75 cents' })));
  const fig = (w, hh) => h('figure', {}, photo(ui, d.pic, Math.round(w), Math.round(hh)), h('figcaption', { text: cap }));
  if (land) { // picture on the left, words on the right, all of it on one screen
    const room = view.H - I.t - I.b - 16 - 58 - (figs ? 46 : 0) - 58, pw = inner * (e.unlock ? .5 : .42), lines = h('div', { class: 'pcols' }, secs);
    const text = h('div', { class: 'ptext' }, h('h2', { text: d.head }), h('p', { class: 'plead', text: d.lead || '' }), lines);
    const pg = h('article', { class: 'paper across' }, mast, h('div', { class: 'spread', style: { gridTemplateColumns: `${Math.round(pw)}px 1fr` } }, h('div', { class: 'pside' }, fig(pw, Math.max(90, Math.min(pw * .74, room))), figs), text), close);
    pg.style.width = W + 'px'; el.append(pg);
    el.fit = () => { const over = () => pg.offsetHeight > view.H - 12 - I.t - I.b; while (over() && secs.length) secs.pop().remove(); if (over()) text.querySelector('h2').classList.add('small'); };
    return el;
  }
  const pg = h('article', { class: 'paper' }, mast, h('h2', { text: d.head }), h('div', { class: 'pbody' + (wide ? ' wide' : '') }, fig(wide ? inner * .56 : inner, wide ? 170 : 128), h('p', { class: 'plead', text: d.lead || '' }), secs), figs, close);
  el.append(pg); return el;
}

export function welcome(ui, done) {
  const st = ui.game.state, f = nameFields({ name: st.name, icao: st.icao }), rp = regionPicker(st.region, f); f.icao.value = REGIONS[rp.get()].icao; const sp = startPicker();
  const go = () => { if (!f.ok()) return ui.toast('ICAO codes have four letters', 'bad'); done({ ...f.get(), ...sp.get(), region: rp.get() }); };
  const form = h('form', { class: 'win modalwin', onsubmit: e => { e.preventDefault(); go(); }, onkeydown: e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); go(); } } },
    h('header', { class: 'wbar' }, icon('tower'), h('h2', { text: 'Short Final' })),
    h('div', { class: 'wbody' }, h('p', { text: 'Build an airport. Land the traffic, turn it around, spend what it earns on more concrete.' }), sp.el, rp.el, h('div', { class: 'pair' }, f.el), btn('Open the airport', go, { cls: 'primary wide' }), ui.ctx.fly ? h('div', { class: 'row end' }, btn('Start in 1928 instead', () => { ui.closeWelcome(); ui.ctx.fly(STORY); }, { cls: 'quiet' }), btn('Visit a real one', () => { ui.closeWelcome(); ui.open('airports'); }, { cls: 'quiet' })) : ''));
  return h('div', { class: 'scrim', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Welcome' }, form);
}

// Contextual tips. when() decides, each shows once.
export const TIPS = [
  { id: 'look', text: 'Drag to look around, pinch to zoom, tap an aircraft for details.', desk: 'Drag to look around, scroll to zoom, click an aircraft for details.', when: (s, ui, t) => t > 1 },
  { id: 'offer', text: 'An airline has an offer for you.', go: ['Read it', ui => ui.open('contracts')], when: s => (s.offers || []).length > 0 },
  { id: 'build', text: 'More stands mean more flights.', go: ['Stands', ui => ui.openTray('stands')], when: s => (s.contracts || []).length > 0 && s.cash > 250000 && s.time > 420 },
  { id: 'advice', text: 'A warning sign marks a problem. Tap it to go there.', when: s => (s.advice || []).length > 0 },
];
