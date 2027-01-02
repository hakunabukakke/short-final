// The strip bay: what the player sees and presses while he has the tower (sim/local.js). Whoever is in the air gets a strip by itself. On the ground nobody does:
// the airplane asks on its name plate (app.labels), and its strip comes up when it is tapped.
// A strip keeps its place for as long as it lives, so that a button never slides away from under a finger.
import { h, set, cls, show, btn, clear, keyed } from './dom.js';
import { icon } from './icons.js';
import { AIRCRAFT } from '../config.js';
import { rwPoint } from '../sim/geom.js';
import { rankOf, nextRank } from '../sim/local.js';

const POS = [['g', 'Ground'], ['t', 'Tower'], ['a', 'Approach']], GROUND = new Set(['push', 'give', 'dep', 'cross']), ASK = { push: 'Push back?', give: 'Go first?', dep: 'Take off?', cross: 'Cross?' }, RANK = { push: 0, give: 1, cross: 2, dep: 2 }, WANT = { push: 'ready to push back', give: 'asks to go first', dep: 'ready for takeoff', cross: 'wants to cross' }, DONE = { push: 'Approved', give: 'Going first', dep: 'Cleared', cross: 'Cleared' }, GO = { arr: 'Land', dep: 'Take off', cross: 'Cross', push: 'Push back', app: 'Clear in', give: 'Go first' }, MAX = { phone: 4, land: 4, desk: 7 };
const SAY = { taxi_in: 'taxiing in', taxi_out: 'taxiing out', pushback: 'pushing back', takeoff: 'taking off', lineup: 'lining up', rollout: 'just landed', flare: 'landing', turnaround: 'at its stand', climb: 'climbing away', goaround: 'going around' };
export class Bay {
  constructor(ui) {
    this.ui = ui; this.slots = []; this.acc = 0; this.sel = 0; this.asks = new Map(); this.heard = new Map(); this.calls = h('div', { class: 'calls', 'aria-label': 'Radio calls' });
    this.list = h('div', { class: 'strips' }); this.eR = h('button', { type: 'button', class: 'bayr', 'aria-label': 'Which runway', onclick: () => this.turn() }); this.eN = h('span', { class: 'bayn' }); this.fin = h('div', { class: 'finals', 'aria-label': 'Cleared to land' }); this.eG = h('button', { type: 'button', class: 'bayg', hidden: true, onclick: () => this.next() }, icon('tower', 24), h('span')); this.own = null;
    this.posB = POS.map(([k, n]) => h('button', { type: 'button', class: 'bpos', text: n, onclick: () => this.pos(k) }));
    this.el = h('aside', { class: 'bay', hidden: true, 'aria-label': 'Tower' }, this.list, h('div', { class: 'bayh' }, this.posB, this.eR, this.eN, h('button', { type: 'button', class: 'wclose', 'aria-label': 'Hand the tower back', onclick: () => this.stop() }, icon('close', 16)))); this.list.append(this.eG, this.fin);
  }
  get man() { const m = this.ui.game.state.man; return m && m.on ? m : null; }
  start(rw, pos) { const r = this.ui.game.tower(true, rw, pos || (this.ui.game.state.man && this.ui.game.state.man.pos) || 't'); if (!r.ok) return r; this.wipe(); this.ui.wins.closeAll(); if (this.ui.game.state.speed !== 1) this.ui.speed(1); this.ui.sound('radio'); this.frame(1); return r; }
  stop() { const m = this.man, n = m ? m.best : 0; this.ui.game.tower(false); this.wipe(); this.frame(1); this.ui.toast('The tower is back on automatic' + (n ? '. Best run: ' + n : ''), 'info'); }
  wipe() { clear(this.list); this.list.append(this.eG, this.fin); this.slots = []; this.own = null; this.asks.clear(); this.heard.clear(); clear(this.calls); this.drop(); }
  // an airplane that was tapped: its strip comes up at the bottom, with what it asks for, if it asks for anything
  pick(id) { this.sel = id; this.selT = 0; this.ui.ctx.overlay().selId = id; this.ui.sound('click'); this.frame(1); }
  drop() { const O = this.ui.ctx.overlay && this.ui.ctx.overlay(); if (O && this.sel && O.selId === this.sel) { O.selId = null; O.sel = null; } this.sel = 0; }
  // somebody on the ground calls: who and what, up for a few seconds, and once more when it has waited long. A tap goes there. The amber number keeps the count
  radio(now) {
    const g = this.ui.game; for (const [id, q] of [...this.asks].sort((a, b) => RANK[a[1].kind] - RANK[b[1].kind])) { const k = q.kind + (q.urgent ? '!' : ''), o = this.heard.get(id); if (q.said || id === this.sel) { if (o) { o.till = 0; o.k = o.k || k; } else this.heard.set(id, { k, till: 0 }); continue; } if (o && (o.k === k || o.k === q.kind + '!')) continue; if (o && o.el) o.el.remove(); const a = g.state.aircraft.find(a => a.id === id); if (!a) continue;
      const s = g.state.objects[a.stand], at = q.kind === 'push' && s && s.code ? 'Stand ' + s.code : q.rw ? 'Runway ' + q.rw : ''; const el = h('button', { type: 'button', class: 'rcall' + (q.urgent ? ' now' : ''), onclick: () => this.go(id) }, icon('tower', 22), h('span', {}, h('b', { text: q.flight }), h('small', { text: (q.urgent ? 'Still waiting: ' : '') + WANT[q.kind] + (at ? ' · ' + at : '') }))); this.calls.prepend(el); this.heard.set(id, { k, el, till: now + 8 }); this.ui.sound('radio'); }
    for (const [id, o] of this.heard) { if (o.el && (now > o.till || !this.asks.has(id))) { o.el.remove(); o.el = null; } if (!this.asks.has(id)) this.heard.delete(id); } while (this.calls.children.length > (this.ui.mode === 'desk' ? 3 : 2)) { const e = this.calls.lastChild; e.remove(); for (const o of this.heard.values()) if (o.el === e) o.el = null; }
  }
  go(id) { this.look(id, 1); this.pick(id); }
  next() { const L = [...this.asks].filter(([, q]) => !q.said).sort(([, a], [, b]) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || RANK[b.kind] - RANK[a.kind]).map(([id]) => id); if (!L.length) return; this.go(L[(L.indexOf(this.sel) + 1) % L.length]); }
  // what it is doing, when there is nothing to clear
  plain(a) { const i = this.ui.game.inspectAircraft(a.id), q = i && i.lines || [], f = (q.find(l => l[0] === 'Status') || [])[1]; return { id: a.id, kind: 'info', flight: a.phase === 'turnaround' ? a.outF || a.flight : a.flight, type: a.type, rw: '', s: 0, left: 0, said: 1, text: String(a.hold || f || SAY[a.phase] || '').replace(/^./, c => c.toLowerCase()) || 'nothing to ask' }; }
  pos(k) { const m = this.man; if (!m) return; const p = m.pos.includes(k) ? m.pos.replace(k, '') : m.pos + k; if (!p) return this.ui.toast('Keep at least one position, or close the strips', 'info'); this.ui.game.tower(true, m.rw, p); this.frame(1); }
  turn() { const g = this.ui.game, L = [0, ...g._rws.map(r => r.id)], m = this.man; if (!m) return; const i = L.indexOf(m.rw); g.tower(true, L[(i + 1) % L.length]); this.frame(1); }
  say(id, what, slot) { if (slot.at && this.ui.real - slot.at < .25) return;   // it has only just moved there: that tap was for somebody else
    const r = this.ui.game.command(id, what); if (!r.ok) { this.ui.toast(r.reason, 'bad'); return; } this.ui.sound('radio'); slot.said = r.text; slot.saidT = 2.6; const q = this.asks.get(id); if (q) { q.back = what === 'hold' ? 'Holding' : DONE[slot.kind] || r.text; q.backT = this.ui.real + 2.6; } if (id === this.sel) this.selT = this.ui.real + (what === 'hold' ? 1.6 : 2.2); this.frame(1); }
  look(id, still) { const g = this.ui.game, a = g.state.aircraft.find(a => a.id === id); if (!a) return; if (a.visible !== false) return this.ui.ctx.focus(a.x, a.y, still ? 0 : a.id); const rw = g.state.objects[a.runway]; if (rw) this.ui.ctx.focus(...rwPoint(rw, a.act ? rw.len : 0)); } // still far out: the end of the runway it is coming to
  make(s) {
    const S = { id: s.id, kind: s.kind, said: '', saidT: 0 }, go = s.tg ? 'Touch and go' : GO[s.kind], no = s.kind === 'arr' ? 'Go around' : s.kind === 'give' || s.kind === 'fin' || s.kind === 'info' ? '' : 'Hold', say = (c, t, w) => h('button', { type: 'button', class: c, text: t, 'aria-label': `${s.flight}: ${t}`, onclick: () => this.say(s.id, w, S) }), tempo = (t, w, d) => h('button', { type: 'button', class: 'spd', 'aria-label': `${s.flight}: ${w}`, title: w, onclick: () => this.say(s.id, t, S) }, h('b', { text: d }), h('small', { text: w }));
    S.f = h('b', { text: s.flight }); S.t = h('small'); S.d = h('small', { class: 'st' }); S.go = go ? say('sgo', go, s.kind === 'give' ? 'first' : 'clear') : null; S.no = no ? say('sno', no, s.kind === 'arr' ? 'round' : 'hold') : null; S.sl = tempo('slow', 'Slower', '\u2212'); S.fa = tempo('fast', 'Faster', '+');
    S.bar = h('i'); S.el = h('div', { class: 'strip ' + s.kind }, h('button', { type: 'button', class: 'swho', 'aria-label': 'Show ' + s.flight, onclick: () => this.look(s.id) }, h('span', {}, S.f, S.t), S.d), S.sl, S.fa, s.id === this.sel ? h('button', { type: 'button', class: 'sno more', text: 'Details', onclick: () => { const i = this.ui.game.inspectAircraft(s.id); if (i) this.ui.showInspect(i); } }) : '', S.no, S.go, S.bar); return S;
  }
  paint(S, bottom, now) {
    const s = S.s, e = S.el, y = bottom + 'px'; if (e.style.bottom !== y) e.style.bottom = y; cls(e, 'mine', S === this.own);
    set(S.t, AIRCRAFT[s.type].name + (s.rw ? ' · ' + s.rw : '')); cls(e, 'said', s.said); cls(e, 'urgent', s.urgent); cls(e, 'emerg', s.emerg); cls(e, 'held', s.held);
    let t = s.text, c = ''; if (S.saidT > 0) t = S.said; else if (s.emerg) t = 'Emergency, ' + t; else if ((s.kind === 'dep' || s.kind === 'cross') && !s.said) { if (s.gap < 60) { t = `${s.nextF} lands in ${Math.ceil(s.gap)} s`; c = s.gap > s.need ? 'ok' : s.gap > s.need - 2.5 ? 'near' : 'bad'; } else c = 'ok'; }
    set(S.d, t); S.d.className = 'st ' + c; if (S.go) show(S.go, !s.said); if (S.no) show(S.no, s.kind === 'arr' ? !s.pace || s.said : !s.held); show(S.sl, s.pace); show(S.fa, s.pace); S.bar.style.transform = `scaleX(${s.said || s.held ? 0 : s.kind === 'arr' ? Math.min(1, s.s / 16) : s.left})`;
  }
  frame(dt) {
    this.acc += dt; for (const s of [...this.slots, this.own]) if (s && s.saidT > 0) s.saidT -= dt; if (this.acc < .12) return; this.acc = 0;
    const m = this.man, g = this.ui.game; if (m && !(g._towers > 0)) { this.stop(); return; } show(this.el, m); cls(this.ui.root, 'manned', !!m); if (!m) return; if (this.of !== g) { this.of = g; if (g.state.speed > 1) this.ui.speed(1); }   // a saved airport with the tower in hand opens at 1x
    const L = g.strips(), by = new Map(), max = MAX[this.ui.mode] || 5, now = this.ui.real, was = this.asks; this.asks = new Map();
    for (const s of L) { if (!GROUND.has(s.kind)) { if (s.kind !== 'app' || !s.said || s.id === this.sel || this.slots.some(S => S.id === s.id && S.saidT > 0)) by.set(s.id, s); continue; }   // cleared in: out of the way until it is on the approach
      const o = was.get(s.id); this.asks.set(s.id, { kind: s.kind, flight: s.flight, rw: s.rw, text: s.held ? 'Holding' : s.said ? DONE[s.kind] : ASK[s.kind], said: s.said || s.held ? 1 : 0, urgent: s.urgent, back: o && o.backT > now ? o.back : '', backT: o ? o.backT : 0 }); }
    for (const [id, o] of was) if (o.backT > now && !this.asks.has(id)) this.asks.set(id, { ...o, said: 1, urgent: 0 });   // gone already, and still reading back
    this.radio(now);
    if (this.sel) { const a = g.state.aircraft.find(a => a.id === this.sel); if (!a || a.visible === false && !L.some(s => s.id === a.id) || this.selT && now > this.selT || this.ui.ctx.overlay().selId !== this.sel) this.drop(); else if (!by.has(a.id)) by.set(a.id, L.find(s => s.id === a.id) || this.plain(a)); }
    // the one that was tapped has a place of its own at the bottom, and the others keep theirs above it: a button must not slide away from under a finger
    const ground = /[gt]/.test(m.pos), lift = ground || this.sel ? 57 : 0; { const s = this.sel && by.get(this.sel); by.delete(this.sel); if (this.own && (!s || this.own.id !== s.id || this.own.kind !== s.kind)) { this.own.el.remove(); this.own = null; } if (s) { if (!this.own) { this.own = this.make(s); this.list.append(this.own.el); } this.own.s = s; this.paint(this.own, 0, now); } }
    for (let i = 0; i < this.slots.length; i++) { const S = this.slots[i], s = by.get(S.id); if (S.gap) continue; if (!s || s.kind !== S.kind || s.kind === 'arr' && s.said && !(S.saidT > 0)) { S.el.remove(); this.slots[i] = { gap: now }; } else { S.s = s; by.delete(S.id); } }
    const final = []; for (const s of [...by.values()].sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || a.said - b.said || a.s - b.s)) { if (s.kind === 'arr' && s.said) { final.push(s); continue; } let i = this.slots.findIndex(q => q.gap); if (i < 0) { if (this.slots.length >= max) continue; i = this.slots.length; } const S = this.make(s); S.s = s; S.at = now; this.slots[i] = S; this.list.append(S.el); }
    while (this.slots.length && this.slots[this.slots.length - 1].gap) this.slots.pop(); { const k = this.slots.findIndex(q => q.gap && now - q.gap > 1.5); if (k >= 0) { this.slots.splice(k, 1); for (const q of this.slots.slice(k)) q.at = now; } }   // a place nobody took: what is above comes down
    this.slots.forEach((S, i) => { if (!S.gap) this.paint(S, lift + i * 49, now); });
    const top = lift + this.slots.length * 49; this.list.style.height = top + (final.length ? 36 : 0) + 'px'; this.fin.style.bottom = top + 'px'; keyed(this.fin, final.sort((a, b) => a.s - b.s).slice(0, 4), s => s.id, s => h('button', { type: 'button', onclick: () => this.go(s.id) }, h('b', { text: s.flight }), h('span')), (el, s) => { set(el.lastChild, Math.ceil(s.s) + ' s'); el.style.borderLeftColor = s.emerg ? '#ff4433' : '#d9a520'; });
    const n = [...this.asks.values()].filter(q => !q.said).length; show(this.eG, ground && !this.sel && n); set(this.eG.lastChild, n === 1 ? '1 waiting on the ground' : n + ' waiting on the ground');
    const rw = m.rw && g.state.objects[m.rw]; this.posB.forEach((b, i) => { const on = m.pos.includes(POS[i][0]); cls(b, 'on', on); b.setAttribute('aria-pressed', on); }); set(this.eR, rw ? rw.names.join('/') : 'All'); show(this.eR, g._rws.length > 1); set(this.eN, m.run > 2 ? 'Run ' + m.run : '');
  }
}
export function towerPanel(body, ui) {
  const m0 = ui.game.state.man, want = new Set((m0 && m0.pos || 't').split('')), say = h('p', { class: 'mut' }), rank = h('b'), line = h('p', { class: 'mut' });
  const TXT = { g: 'Push back, and who goes first on the taxiways.', t: 'Landings, takeoffs and crossings.', a: 'Clear them in, slow them down, speed them up, or hold them.' };
  const rows = POS.map(([k, n]) => { const b = h('button', { type: 'button', onclick: () => { if (want.has(k)) { if (want.size > 1) want.delete(k); } else want.add(k); if (ui.bay.man) ui.game.tower(true, m0 ? m0.rw : 0, [...want].join('')); f(); } }, h('b', { text: n }), h('span', { text: TXT[k] })); b.k = k; return b; });
  const go = btn('Take the tower', () => { const r = ui.bay.man ? (ui.bay.stop(), ui.wins.closeAll(), { ok: true }) : ui.bay.start(0, [...want].join('')); if (!r.ok) set(say, r.reason); }, { cls: 'primary wide' });
  body.append(h('p', { text: 'You do the talking. On the ground, tap an airplane whose name plate asks for something. Everybody in the air gets a strip at the bottom of the screen.' }), h('div', { class: 'slist picks' }, rows), say, go,
    h('ul', { class: 'howto' }, h('li', { text: 'A departure at the runway shows when the next one lands. Green fits. Amber is tight. Clear it on red and the one on final goes around.' }), h('li', { text: 'The amber button at the bottom takes you to the next one waiting on the ground, and so does a radio call at the top. Leave somebody alone and the others clear it after a while, so nothing gets stuck.' }), h('li', { text: 'Busy field? Tap All next to the positions to work one runway.' }), h('li', { text: 'A long run without help or go-arounds lifts your rating a little.' })), h('h3', { class: 'sec' }, rank), line);
  const f = () => { const g = ui.game, m = g.state.man || { n: 0, best: 0, ga: 0 }, q = nextRank(m.n), no = !(g._towers > 0) && !ui.bay.man; rows.forEach(b => { cls(b, 'on', want.has(b.k)); b.setAttribute('aria-pressed', want.has(b.k)); }); set(rank, rankOf(m.n)[1]); set(line, `${m.n.toLocaleString('en-CA')} cleared. Best run ${m.best}. ${m.ga === 1 ? '1 go-around' : m.ga + ' go-arounds'} because it was too tight.` + (q ? ` ${q[1]} at ${q[0].toLocaleString('en-CA')}.` : '')); set(go.lastChild, ui.bay.man ? 'Hand it back' : 'Take the tower'); go.disabled = no; if (no) set(say, 'You need a control tower first. It is under Services.'); };
  f(); return f;
}
