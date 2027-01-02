// The main menu: the games that are running, three at most, and a new one. What a new one can be: Career, Tycoon, Sandbox or a ready-made airport (fields.js).
// It lies over the airport that is open, which stands still meanwhile, and keeps its own look whatever year that airport is in.
import { h, set, cls, show, btn, clear } from './dom.js';
import { base } from './icons.js';
import { FIELDS, STORY, SANDBOX, MAX, fieldLink, linkable } from '../fields.js';
import { REGIONS } from '../regions.js';
import { nameFields, regionPicker, startPicker, pursePicker, moveAirport } from './panels_misc.js';

const pic = id => `${base}menu${/tycoon|sandbox/.test(id) ? 1 : 2}_${id}.webp`; // a changed picture needs a new number: the phone keeps the old one

export const MODES = {
  [STORY]: { name: 'Career', pic: 'career', tall: '78%', text: 'Start with a dirt strip in 1928 and take one airport through the years.', fresh: 'Chapter one: 1928' },
  '': { name: 'Tycoon', pic: 'tycoon', tall: '97%', text: 'One short runway and a little money. Earn your way up to a major hub.', fresh: 'Private airfield or regional airport' },
  [SANDBOX]: { name: 'Sandbox', pic: 'sandbox', tall: '62%', text: 'All the land, every building and airplane, and as much money as you like.', fresh: 'Free build' },
};
const line = s => [s.name, s.when, s.money].filter(Boolean).join(' · '), kind = m => MODES[m] ? MODES[m].name : 'Ready-made';
export class Title {
  constructor(ui) { this.ui = ui; this.on = false; this.el = h('section', { class: 'title', hidden: true, 'aria-label': 'Main menu' }); }
  open(view, id, x) {
    const ui = this.ui; if (!this.on) { this.on = true; ui.wins.closeAll(); for (const t of ui.toasts.splice(0)) t.el.remove(); ui.bay.wipe(); if (!ui.desk) ui.openTray(null); ui.tool.select(null); const a = ui.ctx.area && ui.ctx.area(); if (a && a.on) a.close(); const s = ui.game.state.speed; this.sp = s || ui.held || 1; this.ran = s > 0; if (s) { ui.held = s; ui.act('setSpeed', 0); } }
    show(this.el, true); cls(ui.root, 'titled', true); cls(document.body, 'inmenu', true); this.view(view || 'main', id, x);
  }
  close(ran = this.ran) { if (!this.on) return; const ui = this.ui; this.on = false; show(this.el, false); clear(this.el); cls(ui.root, 'titled', false); cls(document.body, 'inmenu', false); ui.wins.closeAll(); ui.held = 0; if (ran && !ui.game.state.speed) ui.act('setSpeed', this.sp || 1); ui.numbers(); if (ui.ctx.shown) ui.ctx.shown(); }
  view(v, id, x) { clear(this.el); this.say = h('p', { class: 'tsay', role: 'status' }); this.now = v; this.el.append(h('div', { class: 'tbox t-' + v }, ...this[v](id, x))); this.el.scrollTop = 0; }
  // leaves this airport, opens another
  async go(f) { if (this.busy) return; this.busy = true; cls(this.el, 'busy', true); set(this.say, 'On the way…'); let r; try { r = await f(); } catch (e) { console.error(e); r = { ok: false, reason: 'That did not work' }; } this.busy = false; cls(this.el, 'busy', false); if (!r.ok) return set(this.say, r.reason || ''); const s = this.ui.game.state.speed; this.sp = s || 1; this.close(true); this.ui.sound('chime'); }
  play(id) { const c = this.ui.ctx; if (id === c.slot() && !c.fresh()) { this.close(); return this.ui.sound('chime'); } return this.go(() => c.fly(id)); }
  head(t, back = 'main') { return h('header', { class: 'thead' }, h('button', { type: 'button', class: 'tback', 'aria-label': 'Back', onclick: () => this.view(back) }, h('span', { text: '‹' })), h('h2', { text: t })); }
  small(t, f) { return h('button', { type: 'button', class: 'tsm', text: t, onclick: f }); }
  card(img, tall, name, text, note, f) { return h('div', { class: 'mcard' }, h('button', { type: 'button', class: 'mgo', style: { backgroundImage: `url("${pic(img)}")`, '--tall': tall }, onclick: f }, h('span', { class: 'mtx' }, h('b', { text: name }), text ? h('span', { text }) : '', note ? h('small', { text: note }) : ''))); }
  modes() { return [STORY, '', SANDBOX].map(id => { const M = MODES[id]; return this.card(M.pic, M.tall, M.name, M.text, M.fresh, () => this.view('setup', id)); }); }
  game(r, f) { const M = MODES[r.mode]; return this.card(M ? M.pic : r.mode, M ? M.tall : '50%', r.name, '', [kind(r.mode), r.when, r.money].filter(Boolean).join(' · '), f); }
  // over: the game that makes room for the next one, chosen when there are three already
  need(then, id) { return this.ui.ctx.runs().length >= MAX ? this.view('full', then, id) : this.view(then, id); }
  main() {
    const c = this.ui.ctx, R = c.runs(), cur = R[0]; this.over = undefined;
    const bin = r => h('button', { type: 'button', class: 'mnew', text: 'Delete', 'aria-label': 'Delete ' + r.name, onclick: e => { const b = e.currentTarget; if (!b.sure) { b.sure = true; cls(b, 'sure', true); set(b, 'Delete for good?'); setTimeout(() => { b.sure = false; cls(b, 'sure', false); set(b, 'Delete'); }, 4000); return; } c.drop(r.id); this.view('main'); } });
    const games = R.map(r => { const k = this.game(r, () => this.play(r.id)); k.append(bin(r)); return k; }); if (R.length && R.length < MAX) games.push(h('button', { type: 'button', class: 'mplus', onclick: () => this.view('fresh') }, h('b', { text: 'New game' }), h('span', { text: R.length === MAX - 1 ? 'Room for one more' : 'Room for two more' })));
    return [
      h('div', { class: 'tleft' }, h('div', { class: 'tname' }, h('span', { class: 'papi', 'aria-hidden': 'true' }, h('i'), h('i'), h('i', { class: 'r' }), h('i', { class: 'r' })), h('h1', { text: 'Short Final' })),
        cur ? h('button', { type: 'button', class: 'tcont', onclick: () => this.play(cur.id) }, h('b', { text: 'Continue' }), h('span', { text: line(cur) })) : h('p', { class: 'tlead', text: 'Build an airport. What would you like to play?' }), this.say,
        h('nav', { class: 'tmore' }, cur ? this.small('New game', () => this.need('fresh')) : this.small('Ready-made airports', () => this.view('fields')), this.small('Load a save', () => this.need('load')), this.small('Settings', () => this.ui.open('settings')), this.small('How to play', () => this.ui.open('help')))),
      h('div', { class: 'mcards' + (games.length ? ' runs' : '') }, games.length ? games : this.modes())];
  }
  full(then, id) {
    const R = this.ui.ctx.runs(); this.over = undefined;
    return [this.head(R.length === MAX ? 'You have three games' : `You have ${R.length} games`), h('p', { class: 'tlead', text: 'Three can run at a time. Which one makes room? It stays until the new one starts.' }), h('div', { class: 'mcards runs' }, R.map(r => this.game(r, () => { this.over = r.id; this.view(then || 'fresh', id); })))];
  }
  fresh() { return [this.head('New game'), h('div', { class: 'mcards' }, this.modes(), this.card('mesa', '50%', 'Ready-made airports', 'Five airports that are built already, from a small airfield to a desert hub.', 'They start on their first morning', () => this.view('fields')))]; }
  gone() { return this.over === undefined ? null : this.ui.ctx.runs().find(r => r.id === this.over); }
  loads() { const s = this.gone(); return s ? `This replaces ${s.name}. It cannot be undone.` : 'It opens as a game of its own, next to the others.'; }
  setup(id) {
    const c = this.ui.ctx, M = MODES[id], F = FIELDS[id], s = this.gone(), back = F ? 'fields' : c.runs().length ? 'fresh' : 'main', warn = s ? h('p', { class: 'warnline', text: this.loads() }) : '', cta = { cls: (s ? 'danger' : 'primary') + ' wide' }, go = (t, o) => btn(s ? t + `, replace ${s.name}` : t, () => { const v = o ? o() : {}; if (v) this.go(() => c.begin(id, v, this.over)); }, cta);
    if (id === STORY) return [this.head(M.name, back), h('div', { class: 'tform' }, h('img', { class: 'tpic', src: pic('career'), alt: '' }), h('p', { text: 'The year is 1928. The council has bought a hay field, and the Post Office says it will send an airplane. You keep the same airport all the way: when a chapter is done, the next years begin, with new airplanes and new things to build.' }), h('p', { class: 'mut', text: 'The first chapter is ready. The next one, 1936, is being built.' }), warn, go('Start in 1928'), this.say)];
    if (F) { const copy = linkable() && navigator.clipboard ? btn('Copy a link to it', async () => { try { await navigator.clipboard.writeText(fieldLink(id)); set(this.say, 'Link copied. It opens this airport for anybody.'); } catch (_) { set(this.say, fieldLink(id)); } }, { cls: 'wide' }) : ''; return [this.head(F.name, back), h('div', { class: 'tform' }, h('img', { class: 'tpic', src: pic(id), alt: '' }), h('p', { text: F.text }), h('p', { class: 'mut', text: 'Everything is built and the airlines have signed. The first airplanes come in this morning.' }), warn, go('Open the airport'), copy, this.say)]; }
    const f = nameFields({ name: REGIONS.wcan.title, icao: REGIONS.wcan.icao }), rp = regionPicker('wcan', f), sp = id === SANDBOX ? pursePicker() : startPicker();
    return [this.head('New ' + M.name.toLowerCase() + ' airport', back), h('form', { class: 'tform', onsubmit: e => e.preventDefault() }, sp.el, rp.el, h('div', { class: 'pair' }, f.el), warn, go('Open the airport', () => f.ok() ? { ...f.get(), ...sp.get(), region: rp.get() } : set(this.say, 'ICAO codes have four letters')), this.say)];
  }
  fields() { return [this.head('Ready-made airports', this.ui.ctx.runs().length ? 'fresh' : 'main'), h('div', { class: 'fcards' }, Object.keys(FIELDS).map(id => { const F = FIELDS[id]; return this.card(id, '50%', F.name, F.text, F.size, () => this.view('setup', id)); }))]; }
  load() { return [this.head('Load a save'), h('div', { class: 'tform' }, h('p', { text: 'Made a save code on another phone or in another browser? Paste it here. You find the code of an airport in its Settings.' }), ...moveAirport(this.ui, true))]; }
}
