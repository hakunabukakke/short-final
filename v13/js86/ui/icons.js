import { era } from '../eras.js';
// Icons. Things (a hangar, a tail fin, a snowflake) are small renders from one sheet, assets/icons.webp.
// Interface marks (close, back, play, tick) are drawn here as SVG so they stay sharp and take the colour of the text around them.
const S = (d, x = '') => `<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>${x}`;
const F = (d, c = 'currentColor') => `<path fill="${c}" d="${d}"/>`;
const SIGN = (d, c, e, m) => `<path fill="${c}" stroke="${e}" stroke-width="1.2" stroke-linejoin="round" d="${d}"/>${m}`;
const GLYPH = {
  back: S('M14.8 4.8 7.6 12l7.2 7.2'), next: S('M9.2 4.8 16.4 12l-7.2 7.2'), close: S('M6 6l12 12M18 6 6 18'), more: S('M4 7h16M4 12h16M4 17h16'),
  undo: S('M8.6 4.6 3.8 9.4l4.8 4.8M4.4 9.4h9.8a5.4 5.4 0 0 1 0 10.8H8.4'), rotate: S('M19.6 12a7.6 7.6 0 1 1-2.5-5.6M19.8 3.4v4.4h-4.4'),
  confirm: S('M4.6 12.8l4.9 4.9L19.6 6.8'), cancel: S('M6 6l12 12M18 6 6 18'), clear: S('M5 8h14M9.4 8V5h5.2v3M7 8l.9 11.4h8.2L17 8'),
  pause: F('M6.4 5h3.8v14H6.4zM13.8 5h3.8v14h-3.8z'), play1: F('M8 4.6 19 12 8 19.4z'), play2: F('M4 5.4 12.4 12 4 18.6zM12.4 5.4 20.8 12l-8.4 6.6z'), play4: F('M1.6 6.4 8.6 12l-7 5.6zM8.6 6.4l7 5.6-7 5.6zM15.6 6.4l7 5.6-7 5.6z'),
  expand: S('M4.5 9.2V4.5h4.7M14.8 4.5h4.7v4.7M19.5 14.8v4.7h-4.7M9.2 19.5H4.5v-4.7'), shrink: S('M9.2 4.5v4.7H4.5M19.5 9.2h-4.7V4.5M14.8 19.5v-4.7h4.7M4.5 14.8h4.7v4.7'),
  follow: `<circle cx="12" cy="12" r="6.4" fill="none" stroke="currentColor" stroke-width="2.2"/>` + S('M12 2.6v4M12 17.4v4M2.6 12h4M17.4 12h4') + '<circle cx="12" cy="12" r="1.7" fill="currentColor"/>',
  corner: S('M4 18.5h9.5a5 5 0 0 0 5-5V4'), slant: S('M4.5 19.5 19.5 4.5'), move: S('M12 3v18M3 12h18M9.4 5.6 12 3l2.6 2.6M9.4 18.4 12 21l2.6-2.6M5.6 9.4 3 12l2.6 2.6M18.4 9.4 21 12l-2.6 2.6'),
  copy: `<rect x="8.6" y="8.6" width="11" height="11.4" rx="1.6" fill="none" stroke="currentColor" stroke-width="2.2"/>` + S('M15.4 5.2V4.6a1.4 1.4 0 0 0-1.4-1.4H5.4A1.4 1.4 0 0 0 4 4.6v9a1.4 1.4 0 0 0 1.4 1.4h.4'),
  tick: `<path fill="none" stroke="#2f7431" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M4.8 12.8l4.7 4.7L19.4 7"/>`,
  cross: `<path fill="none" stroke="#b02a22" stroke-width="3" stroke-linecap="round" d="M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6"/>`,
  lock: `<path fill="none" stroke="#57534a" stroke-width="2.6" d="M7.8 11V8a4.2 4.2 0 0 1 8.4 0v3"/><rect x="4.8" y="10.6" width="14.4" height="10.2" rx="1.8" fill="#e8b52f" stroke="#7b5a0d" stroke-width="1.2"/><path fill="#4a3708" d="M12 13.6a1.7 1.7 0 0 1 .9 3.1v1.7h-1.8v-1.7a1.7 1.7 0 0 1 .9-3.1z"/>`,
  warn: SIGN('M12 2.8 22 20.6H2z', '#f2bd2c', '#6d4f08', F('M10.8 8.6h2.4l-.4 6.2h-1.6zM10.8 16.2h2.4v2.3h-2.4z', '#2b2005')),
  bad: SIGN('M7.9 2.4h8.2l5.5 5.5v8.2l-5.5 5.5H7.9l-5.5-5.5V7.9z', '#c4342b', '#5d120d', F('M10.7 6.2h2.6l-.4 7.4h-1.8zM10.7 15.2h2.6v2.6h-2.6z', '#fff')),
  good: SIGN('M4.4 2.8h15.2a1.6 1.6 0 0 1 1.6 1.6v15.2a1.6 1.6 0 0 1-1.6 1.6H4.4a1.6 1.6 0 0 1-1.6-1.6V4.4a1.6 1.6 0 0 1 1.6-1.6z', '#3d8a40', '#1b4a1e', '<path fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" d="M7 12.6l3.5 3.5L17 8.6"/>'),
  info: SIGN('M12 2.4a9.6 9.6 0 1 1 0 19.2 9.6 9.6 0 0 1 0-19.2z', '#2f6db3', '#143258', F('M10.7 6.2h2.6v2.6h-2.6zM10.7 10.4h2.6v7.4h-2.6z', '#fff')),
};
// Older names, and names the sheet may use for the same thing. The first one found wins.
const ALIAS = {
  base_m: ['hangar', 'item_hangar'], base_l: ['hangar', 'item_hangar'], lounge: ['item_fbo', 'fbo'],
  decor: ['landscape', 'scenery', 'item_trees', 'trees'], menu: ['offices'], log: ['spotting', 'spotter'], demolish: ['bulldozer'], land: ['buyland', 'buy_land'], help: ['info'], snow: ['item_snow'],
  airfield: ['item_runway', 'runway'], stands: ['item_stand_m', 'stand_m'], terminal: ['item_term_m', 'term_m'], services: ['item_tower', 'tower'], landside: ['item_parking', 'parking'], arrival: ['flights'], departure: ['flights'],
};
let sheet = null, sides = null, tops = null, failed = false; const live = []; export const base = new URL('../../assets/', import.meta.url).href;
const find = n => { const I = sheet && sheet.icons; if (!I) return null; for (const k of [era.icons ? era.icons + n : '', n, n.startsWith('pk_') || n.startsWith('item_pk_') ? 'parked' : '', 'item_' + n, ...(ALIAS[n] || [])]) if (I[k]) return I[k]; return null; };

const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
async function fetchSheet() {
  try {
    const r = await fetch(base + 'icons18.json'); if (!r.ok) throw 0; const j = await r.json();
    const pic = async n => { for (const f of [n === 'regions' ? '' : n + (n === 'icons' ? '18.webp' : '14.webp'), n + '.webp', n + '.png']) if (f) try { return await img(base + f); } catch (_) { /* try the next kind */ } throw 0; };
    const i = await pic('icons'); sheet = { url: i.src, size: j.size || [i.naturalWidth, i.naturalHeight], icons: j.icons }; paintAll();
    if (j.tops) pic('tops').then(i => { tops = { img: i, map: j.tops }; }, () => {});
    if (j.sides) { sides = { img: await pic('sides'), map: j.sides }; for (const f of live.splice(0)) f(); }
  } catch (_) {
    failed = true; if (!sheet) try { const m = await import('./icons_px.js'); sheet = { ...m.pixelSheet(), px: true }; paintAll(); } catch (e) { /* labels carry the meaning */ }
  }
}
const started = typeof document !== 'undefined' ? fetchSheet() : Promise.resolve();
export const iconsReady = () => started;
export const buildIcons = () => started;
export const sidesSheet = () => sides, topsSheet = () => tops;
export function whenSides(f) { if (sides) f(); else if (!failed) live.push(f); }
export const hasIcon = n => !!find(n);

const made = new Set(); // icons waiting for the sheet
function paintAll() { for (const el of made) paint(el); made.clear(); }
function paint(el) {
  const n = el.__i, st = el.style, px = el.__px; if (GLYPH[n]) { el.innerHTML = `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">${GLYPH[n]}</svg>`; st.backgroundImage = 'none'; st.width = st.height = px + 'px'; return; }
  if (el.firstChild) el.textContent = ''; const r = find(n); if (!r) { st.width = st.height = px + 'px'; st.backgroundImage = 'none'; if (!sheet) made.add(el); return; }
  const k = px / r[2], hh = Math.round(px * r[3] / r[2]);
  st.width = px + 'px'; st.height = hh + 'px'; st.backgroundImage = `url("${sheet.url}")`; st.backgroundSize = `${sheet.size[0] * k}px ${sheet.size[1] * k}px`; st.backgroundPosition = `${-r[0] * k}px ${-r[1] * k}px`; st.imageRendering = sheet.px ? 'pixelated' : 'auto';
}
// another era, other things on the icons
export function repaint(root) { for (const el of root.querySelectorAll('.ic')) if (el.__i) paint(el); }
// name, and the width in stage pixels
export function icon(name, px = 24) {
  const el = document.createElement('span'); el.className = 'ic'; el.setAttribute('aria-hidden', 'true'); el.__px = px; el.__i = name; paint(el); return el;
}
export function setIcon(el, name) { if (el.__i === name) return; el.__i = name; paint(el); }
