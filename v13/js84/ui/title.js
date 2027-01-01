// The main menu: what to play. Career, Tycoon and Sandbox each keep a save of their own, and so does every ready-made airport (fields.js).
// It lies over the airport that is open, which stands still meanwhile, and keeps its own look whatever year that airport is in.
import { h, set, cls, show, btn, clear } from './dom.js';
import { base } from './icons.js';
import { FIELDS, STORY, SANDBOX, fieldLink, linkable } from '../fields.js';
import { REGIONS } from '../regions.js';
import { nameFields, regionPicker, startPicker, pursePicker, moveAirport } from './panels_misc.js';

const pic = id => `${base}menu${/tycoon|sandbox/.test(id) ? 1 : 2}_${id}.webp`; // a changed picture needs a new number: the phone keeps the old one

export const MODES = {
  [STORY]: { name: 'Career', pic: 'career', tall: '78%', text: 'Start with a dirt strip in 1928 and take one airport through the years.', fresh: 'Chapter one: 1928' },
  '': { name: 'Tycoon', pic: 'tycoon', tall: '97%', text: 'One short runway and a little money. Earn your way up to a major hub.', fresh: 'Private airfield or regional airport' },
  [SANDBOX]: { name: 'Sandbox', pic: 'sandbox', tall: '62%', text: 'All the land, every building and airplane, and as much money as you like.', fresh: 'Free build' },
};
export const modeName = slot => MODES[slot] ? MODES[slot].name : FIELDS[slot] ? FIELDS[slot].name : '';
export class Title {
  constructor(ui) { this.ui = ui; this.on = false; this.el = h('section', { class: 'title', hidden: true, 'aria-label': 'Main menu' }); }
  open(view, id) {
    const ui = this.ui; if (!this.on) { this.on = true; ui.wins.closeAll(); for (const t of ui.toasts.splice(0)) t.el.remove(); ui.bay.wipe(); if (!ui.desk) ui.openTray(null); ui.tool.select(null); const a = ui.ctx.area && ui.ctx.area(); if (a && a.on) a.close(); const s = ui.game.state.speed; this.sp = s || ui.held || 1; this.ran = s > 0; if (s) { ui.held = s; ui.act('setSpeed', 0); } }
    show(this.el, true); cls(ui.root, 'titled', true); cls(document.body, 'inmenu', true); this.view(view || 'main', id);
  }
  close(ran = this.ran) { if (!this.on) return; const ui = this.ui; this.on = false; show(this.el, false); clear(this.el); cls(ui.root, 'titled', false); cls(document.body, 'inmenu', false); ui.wins.closeAll(); ui.held = 0; if (ran && !ui.game.state.speed) ui.act('setSpeed', this.sp || 1); ui.numbers(); if (ui.ctx.shown) ui.ctx.shown(); }
  view(v, id) { clear(this.el); this.say = h('p', { class: 'tsay', role: 'status' }); this.now = v; this.el.append(h('div', { class: 'tbox t-' + v }, ...this[v](id))); this.el.scrollTop = 0; }
  // leaves this airport, opens another
  async go(f) { if (this.busy) return; this.busy = true; cls(this.el, 'busy', true); set(this.say, 'On the way…'); let r; try { r = await f(); } catch (e) { console.error(e); r = { ok: false, reason: 'That did not work' }; } this.busy = false; cls(this.el, 'busy', false); if (!r.ok) return set(this.say, r.reason || ''); if (r.fresh) return this.view('setup', this.ui.ctx.slot()); const s = this.ui.game.state.speed; this.sp = s || 1; this.close(true); this.ui.sound('chime'); }
  play(id) { const c = this.ui.ctx; if (id === c.slot() && !c.fresh()) { this.close(); return this.ui.sound('chime'); } return this.go(() => c.fly(id)); }
  head(t) { return h('header', { class: 'thead' }, h('button', { type: 'button', class: 'tback', 'aria-label': 'Back', onclick: () => this.view('main') }, h('span', { text: '‹' })), h('h2', { text: t })); }
  main() {
    const c = this.ui.ctx, at = c.slot(), fresh = c.fresh(), S = c.sums(), line = s => [s.name, s.when, s.money].filter(Boolean).join(' · ');
    const card = id => { const M = MODES[id], s = id === at && fresh ? null : S[id]; return h('div', { class: 'mcard' + (s ? ' has' : '') }, h('button', { type: 'button', class: 'mgo', style: { backgroundImage: `url("${pic(M.pic)}")`, '--tall': M.tall }, onclick: () => s ? this.play(id) : this.view('setup', id) }, h('span', { class: 'mtx' }, h('b', { text: M.name }), h('span', { text: M.text }), h('small', { text: s ? line(s) : M.fresh }))), s ? h('button', { type: 'button', class: 'mnew', text: 'New game', 'aria-label': 'New game: ' + M.name, onclick: () => this.view('setup', id) }) : ''); };
    const small = (t, f) => h('button', { type: 'button', class: 'tsm', text: t, onclick: f }), cur = S[at];
    return [
      h('div', { class: 'tleft' }, h('div', { class: 'tname' }, h('span', { class: 'papi', 'aria-hidden': 'true' }, h('i'), h('i'), h('i', { class: 'r' }), h('i', { class: 'r' })), h('h1', { text: 'Short Final' })),
        !fresh && cur ? h('button', { type: 'button', class: 'tcont', onclick: () => this.play(at) }, h('b', { text: 'Continue' }), h('span', { text: (MODES[at] ? modeName(at) + ' · ' : '') + line(cur) })) : h('p', { class: 'tlead', text: 'Build an airport. What would you like to play?' }), this.say,
        h('nav', { class: 'tmore' }, small('Ready-made airports', () => this.view('fields')), small('Load a save', () => this.view('load')), small('Settings', () => this.ui.open('settings')), small('How to play', () => this.ui.open('help')))),
      h('div', { class: 'mcards' }, [STORY, '', SANDBOX].map(card))];
  }
  setup(id) {
    const c = this.ui.ctx, M = MODES[id], s = id === c.slot() && c.fresh() ? null : c.sums()[id], warn = s ? h('p', { class: 'warnline', text: `This replaces ${s.name}, your ${M.name.toLowerCase()} airport. It cannot be undone.` }) : '', cta = { cls: (s ? 'danger' : 'primary') + ' wide' };
    if (id === STORY) return [this.head(M.name), h('div', { class: 'tform' }, h('img', { class: 'tpic', src: pic('career'), alt: '' }), h('p', { text: 'The year is 1928. The council has bought a hay field, and the Post Office says it will send an airplane. You keep the same airport all the way: when a chapter is done, the next years begin, with new airplanes and new things to build.' }), h('p', { class: 'mut', text: 'The first chapter is ready. The next one, 1936, is being built.' }), warn, btn(s ? 'Start over in 1928' : 'Start in 1928', () => this.go(() => c.begin(id, {})), cta), this.say)];
    const f = nameFields({ name: REGIONS.wcan.title, icao: REGIONS.wcan.icao }), rp = regionPicker('wcan', f), sp = id === SANDBOX ? pursePicker() : startPicker();
    return [this.head('New ' + M.name.toLowerCase() + ' airport'), h('form', { class: 'tform', onsubmit: e => e.preventDefault() }, sp.el, rp.el, h('div', { class: 'pair' }, f.el), warn, btn(s ? 'Start over' : 'Open the airport', () => { if (!f.ok()) return set(this.say, 'ICAO codes have four letters'); this.go(() => c.begin(id, { ...f.get(), ...sp.get(), region: rp.get() })); }, cta), this.say)];
  }
  fields() {
    const c = this.ui.ctx, S = c.sums();
    return [this.head('Ready-made airports'), this.say, h('p', { class: 'tlead', text: 'Run one, or just watch. Your own airports are not touched.' }), h('div', { class: 'fcards' }, Object.keys(FIELDS).map(id => { const F = FIELDS[id], s = S[id]; return h('div', { class: 'mcard' }, h('button', { type: 'button', class: 'mgo', style: { backgroundImage: `url("${pic(id)}")`, '--tall': '50%' }, onclick: () => this.play(id) }, h('span', { class: 'mtx' }, h('b', { text: F.name }), h('span', { text: F.text }), h('small', { text: F.size + (s ? ' · ' + [s.when, s.money].filter(Boolean).join(' · ') : '') }))),
      h('span', { class: 'mtop' }, linkable() && navigator.clipboard ? h('button', { type: 'button', text: 'Copy link', onclick: async () => { try { await navigator.clipboard.writeText(fieldLink(id)); set(this.say, `Link copied. It opens ${F.name} for anybody.`); } catch (_) { set(this.say, fieldLink(id)); } this.el.scrollTop = 0; } }) : '',
        s ? h('button', { type: 'button', class: 'fre', text: 'Put it back', 'aria-label': 'Undo everything you changed at ' + F.name, onclick: e => { const b = e.currentTarget; if (!b.sure) { b.sure = true; b.textContent = 'Undo all changes?'; return; } this.go(() => c.fly(id, true)); } }) : '')); }))];
  }
  load() { return [this.head('Load a save'), h('div', { class: 'tform' }, h('p', { text: 'Made a save code on another phone or in another browser? Paste it here. You find the code of an airport in its Settings.' }), ...moveAirport(this.ui, true))]; }
}
