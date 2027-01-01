// The strip bay: what the player sees and presses while he has the tower (sim/local.js). One strip for everybody at a hold line or on the way in.
// A strip keeps its place for as long as it lives, so that a button never slides away from under a finger.
import { h, set, cls, show, btn, clear } from './dom.js';
import { icon } from './icons.js';
import { AIRCRAFT } from '../config.js';
import { rwPoint } from '../sim/geom.js';
import { rankOf, nextRank } from '../sim/local.js';

const POS = [['g', 'Ground'], ['t', 'Tower'], ['a', 'Approach']], GO = { arr: 'Land', dep: 'Take off', cross: 'Cross', push: 'Push back', app: 'Clear in', give: 'Go first' }, MAX = { phone: 5, land: 4, desk: 7 };
export class Bay {
  constructor(ui) {
    this.ui = ui; this.slots = []; this.acc = 0;
    this.list = h('div', { class: 'strips' }); this.eR = h('button', { type: 'button', class: 'bayr', 'aria-label': 'Which runway', onclick: () => this.turn() }); this.eN = h('span', { class: 'bayn' });
    this.posB = POS.map(([k, n]) => h('button', { type: 'button', class: 'pos', text: n, onclick: () => this.pos(k) }));
    this.el = h('aside', { class: 'bay', hidden: true, 'aria-label': 'Tower' }, this.list, h('div', { class: 'bayh' }, this.posB, this.eR, this.eN, h('button', { type: 'button', class: 'wclose', 'aria-label': 'Hand the tower back', onclick: () => this.stop() }, icon('close', 16))));
  }
  get man() { const m = this.ui.game.state.man; return m && m.on ? m : null; }
  start(rw, pos) { const r = this.ui.game.tower(true, rw, pos || (this.ui.game.state.man && this.ui.game.state.man.pos) || 't'); if (!r.ok) return r; this.wipe(); this.ui.wins.closeAll(); if (this.ui.game.state.speed !== 1) this.ui.speed(1); this.ui.sound('radio'); this.frame(1); return r; }
  stop() { const m = this.man, n = m ? m.best : 0; this.ui.game.tower(false); this.wipe(); this.frame(1); this.ui.toast('The tower is back on automatic' + (n ? '. Best run: ' + n : ''), 'info'); }
  wipe() { clear(this.list); this.slots = []; }
  pos(k) { const m = this.man; if (!m) return; const p = m.pos.includes(k) ? m.pos.replace(k, '') : m.pos + k; if (!p) return this.ui.toast('Keep at least one position, or close the strips', 'info'); this.ui.game.tower(true, m.rw, p); this.frame(1); }
  turn() { const g = this.ui.game, L = [0, ...g._rws.map(r => r.id)], m = this.man; if (!m) return; const i = L.indexOf(m.rw); g.tower(true, L[(i + 1) % L.length]); this.frame(1); }
  say(id, what, slot) { const r = this.ui.game.command(id, what); if (!r.ok) { this.ui.toast(r.reason, 'bad'); return; } this.ui.sound('radio'); slot.said = r.text; slot.saidT = 2.6; this.frame(1); }
  look(id) { const g = this.ui.game, a = g.state.aircraft.find(a => a.id === id); if (!a) return; if (a.visible !== false) return this.ui.ctx.focus(a.x, a.y, a.id); const rw = g.state.objects[a.runway]; if (rw) this.ui.ctx.focus(...rwPoint(rw, a.act ? rw.len : 0)); } // still far out: the end of the runway it is coming to
  make(s) {
    const S = { id: s.id, kind: s.kind, said: '', saidT: 0 }, go = s.tg ? 'Touch and go' : GO[s.kind], no = s.kind === 'arr' ? 'Go around' : s.kind === 'give' || s.kind === 'fin' ? '' : 'Hold', say = (c, t, w) => h('button', { type: 'button', class: c, text: t, 'aria-label': `${s.flight}: ${t}`, onclick: () => this.say(s.id, w, S) }), tempo = (t, w, d) => h('button', { type: 'button', class: 'spd', 'aria-label': `${s.flight}: ${w}`, title: w, onclick: () => this.say(s.id, t, S) }, h('b', { text: d }), h('small', { text: w }));
    S.f = h('b', { text: s.flight }); S.t = h('small'); S.d = h('small', { class: 'st' }); S.go = go ? say('sgo', go, s.kind === 'give' ? 'first' : 'clear') : null; S.no = no ? say('sno', no, s.kind === 'arr' ? 'round' : 'hold') : null; S.sl = tempo('slow', 'Slower', '\u2212'); S.fa = tempo('fast', 'Faster', '+');
    S.bar = h('i'); S.el = h('div', { class: 'strip ' + s.kind }, h('button', { type: 'button', class: 'swho', 'aria-label': 'Show ' + s.flight, onclick: () => this.look(s.id) }, h('span', {}, S.f, S.t), S.d), S.sl, S.fa, S.go, S.no, S.bar); return S;
  }
  frame(dt) {
    this.acc += dt; for (const s of this.slots) if (s && s.saidT > 0) s.saidT -= dt; if (this.acc < .12) return; this.acc = 0;
    const m = this.man, g = this.ui.game; if (m && !(g._towers > 0)) { this.stop(); return; } show(this.el, m); cls(this.ui.root, 'manned', !!m); if (!m) return;
    const L = g.strips(), by = new Map(L.map(s => [s.id, s])), max = MAX[this.ui.mode] || 5;
    for (let i = 0; i < this.slots.length; i++) { const S = this.slots[i], s = S && by.get(S.id); if (S && (!s || s.kind !== S.kind)) { S.el.remove(); this.slots[i] = null; } else if (S) { S.s = s; by.delete(S.id); } }
    const wait = [...by.values()].sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || (a.said - b.said) || a.s - b.s); let left = 0;
    for (const s of wait) { let i = this.slots.findIndex(q => !q); if (i < 0 && this.slots.length < max) i = this.slots.length; if (i < 0) { const j = this.slots.findIndex(q => q.s && q.s.said && q.kind === 'arr'); if (!s.said && j >= 0) { this.slots[j].el.remove(); i = j; } else { left++; continue; } } const S = this.make(s); S.s = s; this.slots[i] = S; this.list.append(S.el); }
    while (this.slots.length && !this.slots[this.slots.length - 1]) this.slots.pop();
    this.slots.forEach((S, i) => { if (!S) return; const s = S.s, e = S.el; if (e.style.order !== String(20 - i)) { e.style.order = String(20 - i); e.style.gridRow = String(i + 1); }
      set(S.t, AIRCRAFT[s.type].name + (s.rw ? ' · ' + s.rw : '')); cls(e, 'said', s.said); cls(e, 'urgent', s.urgent); cls(e, 'emerg', s.emerg); cls(e, 'held', s.held);
      let t = s.text, c = ''; if (S.saidT > 0) t = S.said; else if (s.emerg) t = 'Emergency, ' + t; else if (s.kind === 'dep' || s.kind === 'cross') { if (s.gap < 60) { t = `${s.nextF} lands in ${Math.ceil(s.gap)} s`; c = s.gap > s.need ? 'ok' : s.gap > s.need - 2.5 ? 'near' : 'bad'; } else c = 'ok'; if (s.said) t = s.text; }
      set(S.d, t); S.d.className = 'st ' + c; if (S.go) show(S.go, !s.said); if (S.no) show(S.no, s.kind === 'arr' ? !s.pace || s.said : !s.held); show(S.sl, s.pace); show(S.fa, s.pace); S.bar.style.transform = `scaleX(${s.said || s.held ? 0 : s.kind === 'arr' ? Math.min(1, s.s / 16) : s.left})`; });
    const rw = m.rw && g.state.objects[m.rw]; this.posB.forEach((b, i) => { const on = m.pos.includes(POS[i][0]); cls(b, 'on', on); b.setAttribute('aria-pressed', on); }); set(this.eR, rw ? rw.names.join('/') : 'All'); show(this.eR, g._rws.length > 1); set(this.eN, left ? `+${left}` : m.run > 2 ? 'Run ' + m.run : '');
  }
}
export function towerPanel(body, ui) {
  const m0 = ui.game.state.man, want = new Set((m0 && m0.pos || 't').split('')), say = h('p', { class: 'mut' }), rank = h('b'), line = h('p', { class: 'mut' });
  const TXT = { g: 'Push back, and who goes first on the taxiways.', t: 'Landings, takeoffs and crossings.', a: 'Clear them in, slow them down, speed them up, or hold them.' };
  const rows = POS.map(([k, n]) => { const b = h('button', { type: 'button', onclick: () => { if (want.has(k)) { if (want.size > 1) want.delete(k); } else want.add(k); if (ui.bay.man) ui.game.tower(true, m0 ? m0.rw : 0, [...want].join('')); f(); } }, h('b', { text: n }), h('span', { text: TXT[k] })); b.k = k; return b; });
  const go = btn('Take the tower', () => { const r = ui.bay.man ? (ui.bay.stop(), ui.wins.closeAll(), { ok: true }) : ui.bay.start(0, [...want].join('')); if (!r.ok) set(say, r.reason); }, { cls: 'primary wide' });
  body.append(h('p', { text: 'You do the talking. Every airplane that needs you gets a strip at the bottom of the screen.' }), h('div', { class: 'slist picks' }, rows), say, go,
    h('ul', { class: 'howto' }, h('li', { text: 'A departure shows when the next one lands. Green fits. Amber is tight. Red, and the one on final may have to go around.' }), h('li', { text: 'Leave a strip alone and somebody else clears it after a while. Nothing gets stuck.' }), h('li', { text: 'Busy field? Tap All next to the positions to work one runway.' }), h('li', { text: 'A long run without help or go-arounds lifts your rating a little.' })), h('h3', { class: 'sec' }, rank), line);
  const f = () => { const g = ui.game, m = g.state.man || { n: 0, best: 0, ga: 0 }, q = nextRank(m.n), no = !(g._towers > 0) && !ui.bay.man; rows.forEach(b => { cls(b, 'on', want.has(b.k)); b.setAttribute('aria-pressed', want.has(b.k)); }); set(rank, rankOf(m.n)[1]); set(line, `${m.n.toLocaleString('en-CA')} cleared. Best run ${m.best}. ${m.ga === 1 ? '1 go-around' : m.ga + ' go-arounds'} because it was too tight.` + (q ? ` ${q[1]} at ${q[0].toLocaleString('en-CA')}.` : '')); set(go.lastChild, ui.bay.man ? 'Hand it back' : 'Take the tower'); go.disabled = no; if (no) set(say, 'You need a control tower first. It is under Services.'); };
  f(); return f;
}
