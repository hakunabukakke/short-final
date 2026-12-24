// Quiet generative music: slow pads, a short motif that comes and goes, long rests. Nothing is recorded, so no two hours are alike.
const mtof = m => 440 * Math.pow(2, (m - 69) / 12), R = Math.random, pickOf = l => l[Math.floor(R() * l.length)];
// [bass, voicing] in semitones above the key
const MODES = {
  dawn:  { bpm: 58, bright: 1500, notes: .75, prog: [[[0, [4, 7, 11, 14]], [0, [2, 6, 9, 14]], [4, [7, 11, 14, 19]], [0, [4, 7, 14, 18]]], [[5, [9, 12, 16, 19]], [0, [4, 7, 11, 14]], [2, [6, 9, 12, 16]], [7, [11, 14, 16, 21]]]] },
  day:   { bpm: 68, bright: 1900, notes: 1, pulse: 1, prog: [[[0, [4, 7, 11, 14]], [9, [12, 16, 19, 23]], [5, [9, 12, 16, 19]], [7, [12, 14, 19, 21]]], [[5, [9, 12, 16, 19]], [7, [11, 14, 19, 21]], [4, [7, 11, 14, 19]], [9, [12, 16, 19, 23]]], [[2, [5, 9, 12, 16]], [7, [11, 14, 17, 21]], [0, [4, 7, 11, 14]], [0, [4, 9, 11, 14]]]] },
  dusk:  { bpm: 62, bright: 1300, notes: .8, prog: [[[5, [9, 12, 16, 19]], [4, [7, 11, 14, 19]], [2, [5, 9, 12, 16]], [0, [4, 7, 11, 14]]], [[9, [12, 16, 19, 23]], [5, [9, 12, 16, 21]], [0, [4, 7, 11, 16]], [7, [11, 14, 16, 21]]]] },
  night: { bpm: 52, bright: 850, notes: .5, prog: [[[9, [12, 16, 19, 23]], [5, [9, 12, 16, 21]], [2, [5, 9, 12, 16]], [4, [7, 11, 14, 19]]], [[9, [12, 16, 19, 23]], [2, [6, 9, 12, 16]], [9, [12, 14, 19, 23]], [5, [9, 12, 16, 19]]]] },
};
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
export function impulse(c, sec, bright = 5000) { // a soft room made of fading noise
  const n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const u = i / n, k = Math.min(1, bright * (1 - u * .8) * 6.28 / c.sampleRate); y += ((R() * 2 - 1) - y) * k; d[i] = y * Math.pow(1 - u, 2.6) * Math.min(1, i / 300); } } return b;
}
export class Music {
  constructor(c, out) {
    this.c = c; this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(out); this.next = 0; this.piece = null; this.mode = 'day'; this.season = 'spring'; this.dark = 0;
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 6000; this.lp.connect(this.out);
    this.dry = c.createGain(); this.dry.gain.value = .62; this.dry.connect(this.lp); this.send = c.createGain(); this.send.gain.value = 1; const rv = c.createConvolver(); rv.buffer = impulse(c, 4.2, 3200); const rg = c.createGain(); rg.gain.value = .85; this.send.connect(rv); rv.connect(rg); rg.connect(this.lp);
    this.echo = c.createDelay(2); const fb = c.createGain(), ef = c.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 1900; fb.gain.value = .42; this.echo.connect(ef); ef.connect(fb); fb.connect(this.echo); ef.connect(this.send); const ed = c.createGain(); ed.gain.value = .3; ef.connect(ed); ed.connect(this.dry);
  }
  volume(v) { this.out.gain.setTargetAtTime(v * v * 1.15, this.c.currentTime, .15); }
  mood({ time, season, storm, paused }) {
    const m = (time || 0) % 1440; this.mode = m < 300 || m >= 1290 ? 'night' : m < 540 ? 'dawn' : m < 1050 ? 'day' : 'dusk'; this.season = season || 'spring'; this.lp.frequency.setTargetAtTime(paused ? 900 : storm ? 1700 : season === 'winter' ? 3800 : 6500, this.c.currentTime, 1.2);
  }
  // called about twice a second; writes everything that starts in the next three seconds
  tick() {
    const t = this.c.currentTime; if (!this.next || this.next < t - 1) this.next = t + .4; let guard = 0;
    while (this.next < t + 3 && guard++ < 4) { if (!this.piece) this.begin(); this.bar(); }
  }
  begin() {
    const M = MODES[this.mode], len = 4 + Math.floor(R() * 3); this.piece = { M, key: 48 + pickOf([0, -2, 3, 5, -4]), prog: pickOf(M.prog), bar: 0, bars: len * 4, beat: 60 / (M.bpm * (this.season === 'winter' ? .93 : 1)), motif: this.write(), bell: this.season === 'winter' ? 1 : this.season === 'summer' ? 2 : R() < .5 ? 0 : 1, night: this.mode === 'night' };
    this.echo.delayTime.setValueAtTime(this.piece.beat * .75, this.c.currentTime);
  }
  write() { // six or so notes that wander up and settle
    const out = []; let i = 3 + Math.floor(R() * 3), at = pickOf([0, 1, 1.5]); const n = 4 + Math.floor(R() * 4); for (let k = 0; k < n && at < 7.5; k++) { out.push([at, i, .6 + R() * .4]); i = Math.max(0, Math.min(9, i + pickOf([-2, -1, -1, 1, 1, 2, 3]))); at += pickOf([.5, .5, 1, 1, 1.5, 2]); } return out;
  }
  bar() {
    const P = this.piece, M = P.M, t = this.next, B = P.beat, L = B * 8, [bass, v] = P.prog[P.bar % 4], q = P.bar / P.bars, body = q > .12 && q < .9; this.pad(t, L, P.key, v, M.bright); this.low(t, L, P.key + bass - 12);
    if (body && R() < M.notes * (P.bar % 2 ? .55 : .9)) { const last = P.bar % 4 === 3; for (const [at, i, vel] of P.motif) { if (R() < .16) continue; const j = last ? Math.max(0, i - 1) : i; this.note(t + at * B + (R() - .5) * .03, P.key + 12 + PENTA[j] + (R() < .1 ? 12 : 0), vel * .8, P.bell); } if (R() < .25) P.motif = this.write(); }
    if (M.pulse && q > .3 && q < .8) for (const b of [0, 3, 4.5]) this.note(t + b * B, P.key + bass + (b ? 7 : 0), .34, 2);
    if (body && R() < .22) this.note(t + 6 * B, P.key + 36 + pickOf(PENTA), .16, 1);
    this.next += L; P.bar++; if (P.bar >= P.bars) { this.next += 14 + R() * 26; this.piece = null; }
  }
  pad(t, L, key, notes, bright) {
    const c = this.c, f = c.createBiquadFilter(), g = c.createGain(), end = t + L + 3.4; f.type = 'lowpass'; f.Q.value = .4; f.frequency.setValueAtTime(bright * .45, t); f.frequency.linearRampToValueAtTime(bright, t + L * .55); f.frequency.linearRampToValueAtTime(bright * .4, end); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 2.6); g.gain.setValueAtTime(1, t + L - .6); g.gain.linearRampToValueAtTime(0, end); f.connect(g); g.connect(this.dry); g.connect(this.send);
    notes.forEach((n, i) => { const m = key + n + (i === 0 ? 0 : 0); for (const [d, ty, a] of [[-5, 'triangle', .030], [4, 'triangle', .026], [0, 'sine', .022]]) { const o = c.createOscillator(), a1 = c.createGain(); o.type = ty; o.frequency.value = mtof(m); o.detune.value = d + (R() - .5) * 3; a1.gain.value = a * (i === 3 ? .75 : 1); o.connect(a1); a1.connect(f); o.start(t + i * .12); o.stop(end + .1); } });
  }
  low(t, L, m) { const c = this.c, o = c.createOscillator(), g = c.createGain(); while (m < 33) m += 12; while (m > 46) m -= 12; o.frequency.value = mtof(m); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.085, t + 1.2); g.gain.setValueAtTime(.085, t + L - 1); g.gain.linearRampToValueAtTime(0, t + L + 1.2); o.connect(g); g.connect(this.dry); o.start(t); o.stop(t + L + 1.3); }
  note(t, m, vel, kind) { // 0 electric piano, 1 glass bell, 2 soft mallet
    if (t < this.c.currentTime) return; const c = this.c, f = mtof(m), o = c.createOscillator(), g = c.createGain(), mo = c.createOscillator(), mg = c.createGain(), d = [2.6, 3.6, .9][kind], [ratio, depth] = [[1, .9], [3.01, .55], [4, .35]][kind]; o.frequency.value = f; mo.frequency.value = f * ratio; mg.gain.setValueAtTime(f * depth * vel, t); mg.gain.exponentialRampToValueAtTime(.5, t + d * .45); mo.connect(mg); mg.connect(o.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.1 * vel * [1, .62, 1.05][kind], t + .008); g.gain.exponentialRampToValueAtTime(.0002, t + d); o.connect(g); g.connect(this.dry); g.connect(this.echo); const s = c.createGain(); s.gain.value = .55; g.connect(s); s.connect(this.send); for (const x of [o, mo]) { x.start(t); x.stop(t + d + .05); }
  }
}
