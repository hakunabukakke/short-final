// Settings, how to play, the panel menu and the inspect window.
import { everybody } from '../sim/util.js';
import { offline, keepCopy, version } from '../offline.js';
import { REGIONS, REGION_KEYS, CITY } from '../regions.js';
import { era, ERAS } from '../eras.js';
import { moneyS } from './dom.js';
import { h, canvas, set, cls, show, keyed, btn, askBtn, slider, toggle, bar, chips } from './dom.js';
import { icon, base } from './icons.js';
import { view } from '../view.js';
import { kv } from './panels_ops.js';
import { PAINTS, ITEMS } from '../config.js';
import { FIELDS, fieldLink, linkable, STORY } from '../fields.js';

export function menu(body, ui) {
  const grid = h('div', { class: 'mgrid' }); body.append(grid); const B = {};
  for (const id of ui.panelIds) { if (era.off.includes(id)) continue; const s = ui.panels[id], c = h('span', { class: 'cnt', hidden: true }); B[id] = c; grid.append(h('button', { type: 'button', class: 'mbtn', onclick: () => ui.open(id) }, icon(s.icon, 48), h('span', { text: s.short || s.title }), c)); }
  return () => { const n = (ui.game.state.offers || []).length; show(B.contracts, n); set(B.contracts, n); const a = (ui.game.state.advice || []).length; show(B.goals, a); set(B.goals, a); const j = (ui.game.x.orders || []).length; show(B.works, j); set(B.works, j); };
}
// The player's own airport and the ready-made ones. Each keeps its own save.
export function airports(body, ui) {
  const at = ui.ctx.slot ? ui.ctx.slot() : '', say = h('p', { class: 'mut', 'aria-live': 'polite' }), B = [];
  const go = async (id, over) => { B.forEach(b => { b.disabled = true; }); set(say, 'On the way…'); const r = await ui.ctx.fly(id, over); if (!r.ok) { B.forEach(b => { b.disabled = false; }); return set(say, r.reason); } ui.wins.closeAll(); ui.numbers(); if (r.fresh) return ui.showWelcome(); ui.toast(`Welcome to ${ui.game.state.name}`, 'good'); ui.sound('chime'); };
  const row = (id, name, text) => { const b = h('button', { type: 'button', class: id === at ? 'on' : '', 'aria-current': id === at ? 'true' : null, onclick: () => id === at ? ui.wins.closeAll() : go(id) }, h('b', { text: name }), h('span', { text: id === at ? 'You are here. ' + text : text })); B.push(b); return b; }, E = Object.values(ERAS)[0];
  body.append(h('p', { class: 'mut', text: 'Each of these has a save of its own. Your airport stays exactly as you left it.' }), h('div', { class: 'slist' }, row('', 'My airport', at ? 'Back to the one you built.' : ui.game.state.name)), h('h3', { class: 'sec', text: 'The story' }), h('div', { class: 'slist' }, row(STORY, 'Through the years', `Start in ${E.name} with a dirt strip and the air mail. More years are on the way.`)), h('h3', { class: 'sec', text: 'Real airports' }), h('div', { class: 'slist' }, Object.keys(FIELDS).map(id => row(id, `${FIELDS[id].name}, ${FIELDS[id].icao}`, FIELDS[id].text))), say);
  if (at) body.append(h('div', { class: 'row wrap' }, at === STORY ? askBtn('Start the story again', 'Your field goes back to a dirt strip in the hay. Your own airport is not touched.', `Back to ${E.name}`, () => go(at, true), {}) : askBtn('Put it back', `This undoes everything you changed at ${FIELDS[at].name}. Your own airport is not touched.`, `Start ${FIELDS[at].name} again`, () => go(at, true), {}), linkable() && navigator.clipboard ? btn('Copy link', async () => { try { await navigator.clipboard.writeText(fieldLink(at)); set(say, 'Link copied. It opens this airport for anybody.'); } catch (_) { set(say, fieldLink(at)); } }, { icon: 'copy' }) : ''));
}
// What the crews still have to do, and closing the airport for it.
export function works(body, ui) {
  const st = h('h3', {}), sub = h('p', {}), sw = btn('', () => { const r = ui.act('setClosed', !ui.game.x.closed); if (r.ok) ui.toast(r.closed ? 'Closed. Everybody is on the way out' : 'Open again', 'good'); up(); }, { cls: 'primary' });
  const head = h('h3', { class: 'sec' }), list = h('div', { class: 'alist' }), none = h('p', { class: 'mut', text: 'Nothing is waiting. When something you build, move or demolish is in use, choose Add to queue. The crews do each part as soon as it is clear, and what goes in its place can be queued as well.' }), all = btn('Call everything off', () => { if (ui.act('cancelOrders').ok) ui.toast('All jobs called off', 'good'); up(); }, { cls: 'quiet' });
  const ch = h('h3', { class: 'sec', text: 'Closed by you' }), cl = h('div', { class: 'alist' }), tip = h('p', { class: 'mut', text: 'To close only one runway, stand or stretch of taxiway, tap it on the map.' });
  body.append(h('article', { class: 'card' }, h('div', { class: 'chead' }, h('div', { class: 'grow' }, st), sw), sub), tip, ch, cl, head, none, list, h('div', { class: 'row end' }, all));
  const up = () => {
    const g = ui.game, C = g.x.closed, J = g.jobs(), n = g.state.aircraft.filter(a => a.visible && !a.inH).length, cost = J.reduce((s, j) => s + j.cost, 0); set(st, C ? 'Closed' : 'Open for traffic'); set(sw.lastChild, C ? 'Open airport' : 'Close airport');
    set(sub, !C ? 'Close it for a big renovation: nobody new comes in, whoever is here leaves, and then everything can go at once. Airlines take it well for a day.' : C.clear ? 'Everybody is gone. Build whatever you like, then open again.' : n + (n === 1 ? ' aircraft still has' : ' aircraft still have') + ' to leave.');
    set(head, J.length ? J.length + (J.length === 1 ? ' job' : ' jobs') + ' waiting' + (cost ? ', ' + moneyS(cost) : '') : 'Jobs'); show(none, !J.length); show(all, J.length > 1);
    const Z = g.closedList(); show(ch, Z.length); show(cl, Z.length); show(tip, !Z.length && !C); keyed(cl, Z, z => z.id ? 'o' + z.id : 't' + z.t, z => { const t = h('b'), go = h('button', { type: 'button', class: 'adv grow', onclick: () => ui.jump({ id: 'shut', text: el.z.name + ' is closed', x: el.z.x, y: el.z.y }) }, icon('airfield', 26), h('span', { class: 'grow jobt' }, t)), el = h('div', { class: 'row job' }, go, btn('Open', () => { const q = el.z; ui.act(q.id ? 'setShut' : 'shutTaxi', q.id || q.t, false); ui.toast('Open again', 'good'); up(); })); el.t = t; return el; }, (el, z) => { el.z = z; set(el.t, z.name); });
    keyed(list, J, j => j.n, j => { const t = h('b'), w = h('small', { class: 'mut' }), go = h('button', { type: 'button', class: 'adv grow', onclick: () => ui.jump({ id: 'job', text: el.j.name + (el.j.why ? '. ' + el.j.why : ''), x: el.j.x, y: el.j.y }) }, icon(j.item === 'demolish' ? 'demolish' : 'confirm', 26), h('span', { class: 'grow jobt' }, t, w)), el = h('div', { class: 'row job' }, go, h('button', { type: 'button', class: 'btn', 'aria-label': 'Call it off', onclick: () => { ui.act('cancelOrder', el.j.n); up(); } }, icon('clear', 20))); el.t = t; el.w = w; return el; }, (el, j) => { el.j = j; set(el.t, j.name + (j.cost ? ', ' + moneyS(j.cost) : '')); set(el.w, j.why || 'Next'); });
  };
  up(); return up;
}
const HOW = [
  ['Move around', 'Drag to pan, pinch or scroll to zoom. Tap anything to inspect it. Tap an aircraft, then Follow, to ride along.'],
  ['Build', 'Pick a category, pick an item, then tap or drag on the map. By touch, nothing is paid for until you press Build. With a mouse, a click or a finished drag builds at once. Undo takes back the last thing you did for one minute, demolishing and land included.'],
  ['Move things', 'Tap a building or a stand and choose Move. It costs less than building it again. Taxiways and runways can run straight or on the diagonal.'],
  ['Renovate', 'Something in use? Choose Add to queue. The crews start on each part as soon as it is clear, and you can queue what goes there next. For a big job, close the airport under Offices, Construction.'],
  ['Make it work', 'A stand needs a taxiway to a runway. A terminal needs a road to the highway. Put a stand nose-in against a terminal and it becomes a gate.'],
  ['Get paid', 'Accept contracts. They run three to seven days, pay a bonus when completed, and cost a penalty when they end early or the airline pulls out. Airlines pay for each turn, passengers spend money in the terminal, and you can sell fuel at a markup.'],
  ['Weather', 'Aircraft land into wind. Low cloud and fog need an instrument landing system. Night flights need runway lights.'],
  ['Seasons and snow', 'Each season lasts six days. Summer brings thunderstorms, autumn brings fog, winter brings snow. Snow builds up on the runways and braking gets worse until the runway closes. Send the plows from the Weather panel or the warning on the map: they do the runway, the taxiways and the ramps. Taxiways and stands close at half cover as well: nobody taxies or lands through deep snow. The city plows the roads by itself, and that costs you nothing. Winter operations gives you your own crews, free, and can do it for you. Without it a contractor comes, for a fee.'],
  ['Rare aircraft', 'Classics and oddities visit now and then. Meet the conditions under Specials in your airline and the owners will sell. Passengers pay extra to ride in them.'],
  ['Closing one thing', 'Tap a runway, a stand or a taxiway and choose Close. Nobody new is sent there, the rest of the airport carries on, and everything that is closed is listed under Offices, Construction.'],
  ['Why am I waiting', 'Tap a waiting airplane. Its way is drawn on the ground, green as far as it may go, and whoever it waits for has a red ring.'],
  ['A home for your airline', 'Each of your own aircraft can have a hangar, under Services. It is painted in your colours. The airplane taxies in when its day is over, comes out to a gate in the morning, wears less and leaves the gate free overnight. Tap the hangar to give it to another one.'],
  ['Private visitors', 'Light aircraft stop by if there is a light stand free. A private terminal turns every light and standard stand within eight tiles into a private ramp. Private aircraft head there first, pay a handling fee and two and a half times the parking, and big jets come more often.'],
  ['Private hangars', 'Owners rent them to keep an airplane here for good. The one-tile hangar takes small ones like a Skyhawk or a Vision Jet, the large one anything from a King Air to a G650. They pay every night, whether they are home or not, and go flying every few days. Tap a hangar to see who lives there.'],
  ['Keyboard', '1 to 6 categories, X demolish, R rotate, Z undo, Esc cancel, Space pause, F flights, C contracts, M finance.'],
];
export function help(body) { for (const [t, d] of HOW) if (view.mode === 'desk' || t !== 'Keyboard') body.append(h('h3', { class: 'sec', text: t }), h('p', { text: d })); }

export const cleanIcao = i => { i.value = i.value.replace(/[^a-z]/gi, '').toUpperCase().slice(0, 4); };
export function nameFields(st, a = {}) {
  const name = h('input', { type: 'text', maxlength: 32, value: a.name || '', placeholder: st.name || 'Foothills Municipal', autocomplete: 'off', spellcheck: 'false' });
  const icao = h('input', { type: 'text', maxlength: 4, class: 'code', value: a.icao || '', placeholder: st.icao || 'CZFM', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', oninput: e => cleanIcao(e.target) });
  return { name, icao, el: [h('label', { class: 'field' }, h('span', { text: 'Airport name' }), name, h('small', { text: 'Up to 32 letters.' })), h('label', { class: 'field' }, h('span', { text: 'ICAO code' }), icao, h('small', { text: 'Four letters. Canadian ones start with C, American ones with K.' }))],
    get: () => ({ name: name.value.trim() || name.placeholder, icao: icao.value.length === 4 ? icao.value : icao.placeholder }), ok: () => !icao.value || icao.value.length === 4 };
}
// Nine small maps to choose from. f: the name fields, whose suggestions follow the choice.
export function regionPicker(cur, f) {
  let key = cur || 'wcan'; const B = {}, near = h('p', { class: 'mut', 'aria-live': 'polite' }), show_ = () => { const q = REGIONS[key], c = Object.keys(q.to).slice().sort((a, b) => q.to[b] - q.to[a]).slice(0, 5).map(k => CITY[k][0]); set(near, `${q.look} ${q.air} Flights to ${c.slice(0, -1).join(', ')}, ${c[c.length - 1]} and more.`); for (const k in B) { cls(B[k], 'on', k === key); B[k].setAttribute('aria-checked', String(k === key)); } };
  const el = h('div', { class: 'regions' }, h('h3', { class: 'sec', text: 'Where in the world' }), h('div', { class: 'rgrid', role: 'radiogroup', 'aria-label': 'Region' }, REGION_KEYS.map(k => { const c = canvas(336, 208); B[k] = h('button', { type: 'button', role: 'radio', onclick: () => { const q = REGIONS[k]; if (f && (!f.icao.value || f.icao.value === REGIONS[key].icao || f.icao.value === 'CYSF')) f.icao.value = q.icao; if (f && f.name.placeholder === REGIONS[key].title) f.name.placeholder = q.title; key = k; show_(); } }, c, h('span', { text: REGIONS[k].name })); B[k].cv = c; return B[k]; })), near); show_();
  const im = new Image(); im.onload = () => REGION_KEYS.forEach((k, i) => B[k].cv.getContext('2d').drawImage(im, i % 3 * 336, Math.floor(i / 3) * 208, 336, 208, 0, 0, 336, 208)); im.src = base + 'regions2.webp';
  return { el, get: () => key };
}
// How to begin: from nothing, with a going concern, or on an empty plot with everything open.
export const STARTS = { field: ['Private airfield', 'One short runway and $420,000. Earn your way up to a major hub.'], regional: ['Regional airport', 'A small airport that is ready for its first airline, and $1.5 million.'], free: ['Free build', 'An empty plot, all the land, every building and airplane open from the start.'] };
export function startPicker() {
  let key = 'field', purse = 250e6; const B = {}, money = chips([[50e6, '$50M'], [250e6, '$250M'], [-1, 'Endless']], () => purse, v => { purse = v; }, 'Money to start with'), more = h('div', { class: 'purse', hidden: true }, h('span', { text: 'Money' }), money), show_ = () => { for (const k in B) { cls(B[k], 'on', k === key); B[k].setAttribute('aria-checked', String(k === key)); } more.hidden = key !== 'free'; };
  const el = h('div', { class: 'starts' }, h('h3', { class: 'sec', text: 'How to start' }), h('div', { class: 'slist', role: 'radiogroup', 'aria-label': 'How to start' }, Object.keys(STARTS).map(k => (B[k] = h('button', { type: 'button', role: 'radio', onclick: () => { key = k; show_(); } }, h('b', { text: STARTS[k][0] }), h('span', { text: STARTS[k][1] }))))), more); show_();
  return { el, get: () => ({ start: key, purse }) };
}
export function settings(body, ui) {
  const S = ui.settings, st = ui.game.state;
  const vol = slider({ label: 'Sound', min: 0, max: 1, step: .05, value: S.volume, fmt: v => v ? Math.round(v * 100) + '%' : 'Off', input: v => ui.audio && ui.audio.setVolume(v), change: v => { ui.setSetting('volume', v); ui.sound('cash'); } });
  const music = slider({ label: 'Music', min: 0, max: 1, step: .05, value: S.music == null ? .5 : S.music, fmt: v => v ? Math.round(v * 100) + '%' : 'Off', input: v => ui.audio && ui.audio.setMusic && ui.audio.setMusic(v), change: v => ui.setSetting('music', v) });
  const tg = (k, l, n) => toggle(l, S[k], v => ui.setSetting(k, v), n);
  const saved = h('p', { class: 'mut', 'aria-live': 'polite' });
  const f = nameFields(st, { name: st.name, icao: st.icao });
  const ren = btn('Rename airport', () => { if (!f.ok()) return ui.toast('ICAO codes have four letters', 'bad'); const v = f.get(); if (ui.act('renameAirport', v.name, v.icao).ok) ui.toast('Signs repainted', 'good'); });
  const n = nameFields({ name: REGIONS[st.region || 'wcan'].title, icao: REGIONS[st.region || 'wcan'].icao });
  const rp = regionPicker(st.region, n); const sp = startPicker();
  const box = h('div', { class: 'newgame', hidden: true }, h('p', { class: 'warnline', text: 'This replaces your current airport and its save. It cannot be undone.' }), sp.el, rp.el, h('div', { class: 'pair' }, n.el),
    h('div', { class: 'row' }, btn('Start over', () => { if (!n.ok()) return ui.toast('ICAO codes have four letters', 'bad'); ui.wins.closeAll(); ui.ctx.newGame({ ...n.get(), ...sp.get(), region: rp.get() }); }, { cls: 'danger' }), btn('Keep playing', () => { box.hidden = true; ng.hidden = false; })));
  const ng = btn('New game', () => { ng.hidden = true; box.hidden = false; box.scrollIntoView({ block: 'nearest' }); });
  const NOTE = { auto: 'Starts at High and steps down by itself if your phone cannot keep up.', high: 'As sharp as your screen. Uses the most battery.', medium: 'A little softer, easier on the phone.', low: 'For older phones, or a hot or nearly empty one. Softer picture, no glow at night, less memory.' };
  const gn = h('small', { class: 'mut' }), gfx = () => S.gfx in NOTE ? S.gfx : 'auto', gc = chips([['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], gfx, v => { ui.setSetting('gfx', v); set(gn, NOTE[v]); }, 'Graphics'); set(gn, NOTE[gfx()]);
  // Only on the website: the phone keeps its own copy of the game.
  let off = null; if (offline.on) {
    const t = h('small', { class: 'mut', 'aria-live': 'polite' }), go = btn('Save now for offline', () => keepCopy()); off = h('div', { class: 'gfx' }, h('b', { text: 'Offline play' }), t, go);
    const paint = () => { if (!off.isConnected && off.seen) { offline.watch.delete(paint); return; } if (off.isConnected) off.seen = 1; const o = offline; go.hidden = o.busy || o.ready;
      set(t, o.next ? 'A new version is on your phone. Close the game completely and open it again to play it.' : o.busy && !o.ready ? `Saving the game to your phone: ${o.pct}%. Keep it open.` : o.busy && o.pct ? `Ready. Saving the newest version too: ${o.pct}%.` : o.ready ? 'Ready. The game opens without internet, and your airport is on this phone.' : o.why === 'late' ? 'A new version just came out. Close the game and open it again.' : o.why ? 'Not saved yet: the connection dropped. It carries on where it stopped.' : 'Not saved yet. It starts by itself when the game opens.'); };
    offline.watch.add(paint); paint();
  }
  body.append(vol, music, h('div', { class: 'gfx' }, h('b', { text: 'Graphics' }), gc, gn), off || '', tg('pauseAlerts', 'Pause when something goes wrong'), tg('labels', 'Names on the map', 'Stand codes and flight numbers.'), tg('news', 'The Windsock, every midnight', 'Off keeps the news to one line.'), tg('tips', 'Coaching tips'), tg('sideways', 'Always landscape', 'Off: the game turns with your phone. On: it stays on its side, even with rotation locked.'),
    h('div', { class: 'row' }, btn('Save now', async () => { try { const r = await ui.ctx.saveNow(); set(saved, r === false ? 'Could not save. Storage may be full or blocked.' : 'Saved.'); } catch (_) { set(saved, 'Could not save. Storage may be full or blocked.'); } }), btn('How to play', () => ui.open('help')), h('claude-share')), saved,
    h('h3', { class: 'sec', text: 'Airport' }), h('div', { class: 'pair' }, f.el), h('div', { class: 'row' }, ren), ...(ui.ctx.slot && ui.ctx.slot() ? [h('p', { class: 'mut', text: (era.id ? 'This is the story.' : 'This is a ready-made airport.') + ' Your own, its save code and a new game are back at My airport.' }), h('div', { class: 'row' }, btn('Airports', () => ui.open('airports')))] : [...moveAirport(ui), h('h3', { class: 'sec', text: 'Start again' }), ng, box]), devLine(ui));
}

// Seven taps on the version number turn the dev menu on.
function devLine(ui) {
  let n = 0, t0 = 0; const el = h('div', { class: 'devline' }), paint = () => el.replaceChildren(h('button', { type: 'button', class: 'ver mut', text: 'Short Final' + (version ? ', version ' + version : ''), onclick: () => { const t = Date.now(); n = t - t0 < 3000 ? n + 1 : 1; t0 = t; if (ui.settings.dev || n < 7) { if (n >= 4 && !ui.settings.dev) ui.toast(7 - n + (n === 6 ? ' more tap' : ' more taps') + ' for dev mode', 'info'); return; } ui.setDev(true); paint(); } }), ui.settings.dev ? btn('Dev menu', () => ui.open('dev')) : ''); paint(); return el;
}

// Carry the whole airport to another phone or browser as a piece of text.
function moveAirport(ui) {
  const app = () => ({ ...(window.__app && window.__app.exportSave ? { exportSave: () => window.__app.exportSave(), importSave: t => window.__app.importSave(t) } : {}), ...(ui.ctx.exportSave ? ui.ctx : {}) });
  const say = h('p', { class: 'mut', 'aria-live': 'polite' }), out = h('textarea', { class: 'codebox', readonly: true, rows: 3, hidden: true, 'aria-label': 'Save code', onfocus: () => out.select() });
  const area = h('textarea', { class: 'codebox', rows: 3, placeholder: 'Paste a code here', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Save code to load' });
  const copy = btn('Copy save code', async () => {
    const a = app(); if (!a.exportSave) return set(say, 'This version cannot make a code yet.'); copy.disabled = true; let text = ''; const made = Promise.resolve().then(() => a.exportSave()); made.catch(() => {}); let ok = false;
    try { // Safari only allows the copy inside the tap itself, so hand it a promise
      if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': made.then(t => new Blob([t], { type: 'text/plain' })) })]); ok = true; }
    } catch (_) { ok = false; }
    try { text = await made; if (!ok && navigator.clipboard) { await navigator.clipboard.writeText(text); ok = true; } } catch (_) { /* shown below instead */ }
    copy.disabled = false; if (!text) return set(say, 'The code could not be made. Try again in a moment.'); out.value = text; show(out, !ok); set(say, ok ? `Copied, ${Math.ceil(text.length / 1024)} KB. Paste it into Settings on the other phone.` : 'Copying is blocked here. Select the text and copy it by hand.'); if (!ok) out.select();
  }, { icon: 'copy' });
  const paste = navigator.clipboard && navigator.clipboard.readText && btn('Paste', async () => { try { area.value = (await navigator.clipboard.readText()).trim(); up(); } catch (_) { set(say, 'Pasting is blocked here. Hold a finger in the box and choose Paste.'); } });
  const load = askBtn('Load it', 'This replaces the airport you have now. Copy its code first if you want it back.', 'Replace my airport', async () => {
    const a = app(); if (!a.importSave) return set(say, 'This version cannot load a code yet.'); load.first.disabled = true; let r; try { r = await a.importSave(area.value.trim()); } catch (_) { r = { ok: false }; } load.first.disabled = false;
    if (r && r.ok) { ui.wins.closeAll(); ui.numbers(); ui.toast(`Welcome to ${ui.game.state.name}`, 'good'); ui.sound('chime'); } else set(say, (r && r.reason) || 'That is not a complete save code. Copy it again, all of it.');
  }, { cls: 'primary', check: () => { const no = !/SF[01]\.[A-Za-z0-9+\/=\s]{200,}/.test(area.value); set(say, no ? 'That is not a save code. It is long, and starts with SF1.' : ''); return no; } });
  const up = () => { load.first.disabled = area.value.trim().length < 20; }; area.addEventListener('input', up); up();
  return [h('h3', { class: 'sec', text: 'Move your airport' }), h('p', { class: 'mut', text: 'A code holds everything: the field, the fleet, the money. Copy it here, load it on another phone or in another browser.' }), h('div', { class: 'row' }, copy), out, area, h('div', { class: 'row wrap' }, paste, load), say];
}

// ---- the paint shop: two rows of tins, straight onto the building
const PARTS = { heliport: ['Hangar roof', 'Trim'], term_s: ['Roof', 'Walls'], term_m: ['Roof', 'Trim'], term_l: ['Roof', 'Trusses and trim'], term_lc: ['Roof', 'Trusses and trim'], term_c: ['Roof', 'Trim'], concourse_sc: ['Roof', 'Walls'], concourse_c: ['Vault', 'Trim'], deice: ['Masts', 'Tanks'], concourse_l: ['Roof', 'Trusses and trim'], concourse_lc: ['Roof', 'Trusses and trim'], apm: ['Entrances and band', 'Trim'], concourse_s: ['Roof', 'Walls'], concourse: ['Vault', 'Trim'], tower: ['Shaft', 'Cab trim'], tower_l: ['Shaft', 'Cab trim'], hangar: ['Roof', 'Doors'], base_m: ['Broad bands', 'Thin bands'], base_l: ['Broad bands', 'Thin bands'], lounge: ['Tail and band', 'Thin band'], warehouse: ['Roof', 'Stripe'], fuel: ['Canopy', 'Tank band'], fire: ['Walls', 'Tower roof'], snow: ['Shed', 'Salt dome'], fbo: ['Roof', 'Walls'], hotel: ['Walls', 'Window frames'], corp: ['Tall fin', 'Trim'], letters: ['Letters'], prop: ['Blade tips'], hill: ['Shade roof', 'Edge'], globe: ['Seas', 'Land'], heli: ['Helicopter', 'Tail'], wtower: ['Checks', 'And'], radar: ['Tower', 'Platform'], beacon: ['Bands', 'And'], flags: ['Main', 'Second'] };
function paintBox(ui, id) {
  const obj = () => ui.game.state.objects[id], o0 = obj(), parts = PARTS[o0.type] || ['Main', 'Trim'], C = (o0.c || ['', '']).slice(), rows = [], say = h('p', { class: 'mut', role: 'status', hidden: true });
  const put = all => { const r = ui.act('paint', id, C[0], C[1], all); if (r.ok) { ui.sound('click'); show(say, all); if (all) set(say, all === 'all' ? 'Done. Whatever you build next comes in these colours too.' : r.count === 1 ? 'You have only this one.' : `All ${r.count} painted.`); } mark(); };
  const mark = () => rows.forEach((R, i) => R.forEach(b => { const on = b.__c === (C[i] || ''); cls(b, 'on', on); b.setAttribute('aria-pressed', on); }));
  const box = h('div', { class: 'paint', hidden: true }); parts.forEach((p, i) => {
    const R = [['As built', ''], ...PAINTS].map(([n, c]) => { const b = h('button', { type: 'button', class: 'tin' + (c ? '' : ' no'), title: n, 'aria-label': `${p}: ${n}`, onclick: () => { C[i] = c; put(''); } }); if (c) b.style.background = c; b.__c = c; return b; }); rows.push(R); box.append(h('b', { text: p }), h('div', { class: 'tins' }, ...R));
  });
  const deco = ITEMS[o0.type].green; box.append(h('div', { class: 'row wrap' }, btn('All of this kind', () => put('type')), deco ? null : btn('Whole airport', () => put('all'))), say); mark(); return box;
}

// ---- inspect
const PH = { inbound: 'Inbound', hold: 'Holding', approach: 'On approach', flare: 'Landing', rollout: 'Rolling out', taxi_in: 'Taxiing to stand', parking: 'Parking', turnaround: 'On stand', pushback: 'Pushing back', taxi_out: 'Taxiing for departure', lineup: 'Lined up', takeoff: 'Taking off', climb: 'Climbing out', goaround: 'Going around', stored: 'Stored' };
export const phaseName = p => PH[p] || p;
export function inspect(ui, info) {
  return (body, win) => {
    const air = info.kind === 'aircraft', dl = h('dl', { class: 'kv' }), hold = h('p', { class: 'warnline', hidden: true }), svc = h('div', { class: 'meters svc', hidden: true }), acts = h('div', { class: 'row wrap' });
    const about = h('p', { class: 'about', hidden: true }); body.append(about, hold); if (!air) body.append(svc, dl, acts);
    // an aircraft: the strip says what it is doing, the rest is underneath
    const g1 = h('b'), g2 = h('small'), fol = btn('Follow', () => { if (ui.followed(info.id)) { ui.ctx.unfollow(); ui.refresh(); } else ui.follow(info.id); }, { cls: 'primary', icon: 'follow' }), more = h('button', { type: 'button', class: 'btn foldb', onclick: () => ui.wins.fold(win) }, icon('back', 22));
    if (air) { body.append(h('div', { class: 'glance' }, h('div', { class: 'gtext' }, g1, g2), fol, more), svc, dl, acts); win.onFold = on => { more.setAttribute('aria-label', on ? 'Show everything' : 'Show less'); more.setAttribute('aria-expanded', !on); }; win.onFold(!!win.folded); }
    const B = {}; for (const [k, n] of [['deboard', 'Deboard'], ['unload', 'Bags off'], ['fuel', 'Fuel'], ['clean', 'Cleaning'], ['load', 'Bags on'], ['board', 'Boarding']]) { const b = bar('svcb'), v = h('span', { class: 'num' }); const t = h('span', { text: n }); B[k] = [b, v, t, n]; svc.append(t, b, v); }
    const extra = h('div', { class: 'row wrap' }); acts.append(extra); let tins = null;
    const paint = () => { if (!tins) { tins = paintBox(ui, info.id); body.append(tins); } show(tins, tins.hidden); cls(body, 'painting', !tins.hidden); if (!tins.hidden) requestAnimationFrame(() => tins.scrollIntoView({ block: 'nearest' })); };
    return () => {
      const cur = ui.reinspect(info); if (!cur) return ui.wins.done('inspect');
      info = cur; if (cur.kind === 'aircraft') { const q = ui.skyLine(cur.id); if (q && cur.lines) cur.lines.splice(4, 0, q); } const w = ui.wins.get('inspect'); if (w) ui.wins.title(w, cur.title || 'Inspect');
      kv(dl, (cur.lines || []).filter(l => l && l[1] !== '' && l[1] != null && !(info.kind === 'aircraft' && /^(Note|Passengers off|Bags off|Fuel|Cleaning|Boarding|Bags on|Cargo off|Checks|Cargo on)$/.test(l[0]))));
      show(about, cur.about); if (cur.about) set(about, cur.about);
      const a = cur.kind === 'aircraft' && everybody(ui.game.state).find(a => a.id === cur.id);
      if (air) {
        const V = Object.fromEntries((cur.lines || []).filter(l => l && l[1] != null)), go = ui.followed(info.id); set(g1, V.Status || ''); cls(g2, 'warn', a && a.hold); set(g2, a && a.hold ? a.hold : [V.Aircraft, V.Where || (V.To && V.From ? /^(Taxiing out|Lining|Taking|Climbing|Pushing)/.test(V.Status || '') ? 'to ' + V.To : 'from ' + V.From : V['Going to'] ? 'to ' + V['Going to'] : V.Operator), V.Pad ? 'pad ' + V.Pad : V.Stand && 'stand ' + String(V.Stand).replace(/ \(.*/, '')].filter(Boolean).join(', ')); set(fol.lastChild, go ? 'Following' : 'Follow'); cls(fol, 'on', go); fol.setAttribute('aria-pressed', go);
      } else { show(hold, a && a.hold); if (a && a.hold) set(hold, a.hold); }
      const on = !!(a && a.phase === 'turnaround' && a.svc); show(svc, on);
      if (on) for (const k in B) { const F = a.mil ? { fuel: 'Fuel' } : a.freight ? { unload: 'Cargo off', fuel: 'Fuel', clean: 'Checks', load: 'Cargo on' } : null, off = F && !F[k]; for (const q of B[k].slice(0, 3)) q.hidden = !!off; if (off) continue; set(B[k][2], F ? F[k] : B[k][3]); const v = a.svc[k] || 0; B[k][0].set(v); cls(B[k][0], 'done', v >= 1); set(B[k][1], v >= 1 ? 'Done' : v > 0 ? Math.round(v * 100) + '%' : ''); }
      keyed(extra, (cur.actions || []).filter(x => x.id !== 'follow' || info.kind !== 'aircraft'), x => x.id + x.label, x => x.id === 'demolish' && info.kind === 'object' ? askBtn(x.label, () => ui.demolishQuestion(info), 'Demolish it', () => ui.inspectAction(info, x), { cls: 'danger' }) : btn(x.label, () => { if (x.id === 'paint') return paint(); ui.inspectAction(info, x); }, { icon: x.id === 'move' ? 'move' : null, cls: /demol|sell|cancel/.test(x.id) ? 'danger' : '' }));
    };
  };
}
