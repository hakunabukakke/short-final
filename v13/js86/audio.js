// All sound is synthesised here. Quiet by design, and silent rather than broken when WebAudio is unavailable.
import { Music, impulse } from './audio_music.js';
import { crowdBuffer, announcement } from './audio_people.js';
const TAU = Math.PI * 2;
let noiseOf = new WeakMap();
function noise(c, sec = 2, pink) { // cached per context
  let m = noiseOf.get(c); if (!m) noiseOf.set(c, m = {}); const k = sec + (pink ? 'p' : 'w'); if (m[k]) return m[k];
  const n = Math.floor(c.sampleRate * sec), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let s = 1234567, a = 0, q = 0, e = 0;
  for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; const w = s / 1073741823.5 - 1; if (pink) { a = .997 * a + w * .03; q = .963 * q + w * .08; e = .57 * e + w * .3; d[i] = (a + q + e + w * .05) * .9; } else d[i] = w; }
  if (pink) { const f = Math.floor(c.sampleRate * .05); for (let i = 0; i < f; i++) { const u = i / f; d[n - f + i] = d[n - f + i] * (1 - u) + d[i] * u; } } // soften the loop seam
  return m[k] = b;
}
// ---- building blocks: every voice schedules itself on (c, out, t)
function env(c, out, t, pts) { const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); for (const [dt, v, lin] of pts) (lin ? g.gain.linearRampToValueAtTime(Math.max(.0001, v), t + dt) : g.gain.exponentialRampToValueAtTime(Math.max(.0001, v), t + dt)); g.connect(out); return g; }
function tone(c, out, t, { f, f2, type = 'sine', a = .005, d = .2, v = .2, hold = 0, at }) {
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + (at || a + hold + d));
  o.connect(env(c, out, t, [[a, v, 1], [a + hold, v, 1], [a + hold + d, .0001]])); o.start(t); o.stop(t + a + hold + d + .02); return o;
}
function hiss(c, out, t, { type = 'bandpass', f = 1000, f2, q = 1, pts, len, pink, rate = 1, off = 0 }) {
  const s = c.createBufferSource(); s.buffer = noise(c, 2, pink); s.loop = true; s.playbackRate.value = rate; const b = c.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + len);
  s.connect(b); b.connect(env(c, out, t, pts)); s.start(t, off); s.stop(t + len + .05);
}
export const SOUNDS = {
  click: { len: .06, fn: (c, o, t) => { hiss(c, o, t, { f: 2400, q: 1.2, len: .03, pts: [[.001, .5, 1], [.025, .0001]] }); tone(c, o, t, { f: 320, f2: 180, d: .03, a: .001, v: .22, type: 'triangle' }); } },
  flap: { len: .09, fn: (c, o, t) => { for (let i = 0; i < 4; i++) hiss(c, o, t + i * .018 + (i * 7 % 3) * .003, { f: 2100 + i * 330, q: 2.5, len: .012, off: i * .3, pts: [[.001, .28, 1], [.011, .0001]] }); } },
  build: { len: .5, fn: (c, o, t) => { tone(c, o, t, { f: 130, f2: 48, d: .2, a: .002, v: .6 }); hiss(c, o, t, { type: 'lowpass', f: 900, f2: 200, len: .16, pts: [[.002, .5, 1], [.15, .0001]] }); hiss(c, o, t + .13, { f: 2600, q: 3, len: .05, pts: [[.001, .16, 1], [.04, .0001]] }); tone(c, o, t + .13, { f: 210, f2: 120, d: .08, a: .001, v: .2, type: 'triangle' }); } },
  demolish: { len: 1.1, fn: (c, o, t) => { tone(c, o, t, { f: 90, f2: 34, d: .5, a: .003, v: .55 }); hiss(c, o, t, { type: 'lowpass', f: 2200, f2: 180, len: .9, pink: true, pts: [[.004, .8, 1], [.12, .4], [.9, .0001]] }); for (let i = 0; i < 9; i++) hiss(c, o, t + .06 + i * .07 + (i * 5 % 4) * .012, { f: 700 + (i * 531) % 1900, q: 4, len: .05, off: i * .17, pts: [[.001, .34 - i * .03, 1], [.045, .0001]] }); } },
  cash: { len: .5, fn: (c, o, t) => { hiss(c, o, t, { f: 3400, q: 2, len: .03, pts: [[.001, .2, 1], [.025, .0001]] }); tone(c, o, t + .03, { f: 1568, d: .16, v: .13, type: 'triangle' }); tone(c, o, t + .1, { f: 2093, d: .32, v: .14, type: 'triangle' }); tone(c, o, t + .1, { f: 4186, d: .14, v: .03 }); } },
  error: { len: .34, fn: (c, o, t) => { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.connect(o); for (const d of [0, .13]) { tone(c, f, t + d, { f: 155, d: .03, hold: .06, v: .22, type: 'square' }); tone(c, f, t + d, { f: 164, d: .03, hold: .06, v: .14, type: 'square' }); } } },
  touchdown: { len: .9, fn: (c, o, t) => { for (const [d, v] of [[0, .4], [.09, .28]]) { hiss(c, o, t + d, { f: 2700, f2: 1500, q: 7, len: .16, pts: [[.008, v, 1], [.05, v * .7], [.15, .0001]] }); tone(c, o, t + d, { f: 1180, f2: 760, d: .12, a: .006, v: v * .16, type: 'sawtooth' }); } hiss(c, o, t + .05, { type: 'lowpass', f: 320, len: .8, pink: true, pts: [[.05, .5, 1], [.8, .0001]] }); } },
  takeoff: { len: 5.6, fn: (c, o, t) => {
    hiss(c, o, t, { type: 'lowpass', f: 180, f2: 1500, len: 5.4, pink: true, pts: [[.3, .1, 1], [1.7, .75, 1], [2.7, .8, 1], [5.4, .0001]] }); hiss(c, o, t, { type: 'lowpass', f: 90, f2: 140, q: 1.4, len: 5.4, pink: true, off: .7, pts: [[1.6, .9, 1], [3, .8, 1], [5.4, .0001]] });
    tone(c, o, t, { f: 640, f2: 2300, at: 1.9, a: 1.2, hold: .9, d: 2.6, v: .035, type: 'triangle' }); tone(c, o, t, { f: 655, f2: 2360, at: 1.9, a: 1.2, hold: .9, d: 2.6, v: .025, type: 'sine' });
  } },
  proptakeoff: { len: 4.4, fn: (c, o, t) => {
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(950, t + 1.4); f.connect(o);
    for (const [k, v] of [[1, .2], [1.012, .18], [2.01, .07]]) { const s = c.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(62 * k, t); s.frequency.linearRampToValueAtTime(92 * k, t + 1.3); s.frequency.linearRampToValueAtTime(84 * k, t + 4.2); s.connect(env(c, f, t, [[.8, v, 1], [2.3, v, 1], [4.2, .0001]])); s.start(t); s.stop(t + 4.3); }
    hiss(c, o, t, { type: 'lowpass', f: 500, len: 4.2, pink: true, pts: [[1.2, .32, 1], [2.3, .3, 1], [4.2, .0001]] });
  } },
  chime: { len: 1.7, fn: (c, o, t) => { for (const [d, f] of [[0, 587.3], [.42, 466.2]]) { tone(c, o, t + d, { f, d: 1.1, a: .006, v: .2 }); tone(c, o, t + d, { f: f * 2, d: .7, a: .004, v: .05 }); tone(c, o, t + d, { f: f * 3.01, d: .3, a: .002, v: .025 }); } } },
  radio: { len: .62, fn: (c, o, t) => { const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = .9; f.connect(o); hiss(c, f, t, { type: 'highpass', f: 700, len: .05, pts: [[.002, .5, 1], [.045, .0001]] }); hiss(c, f, t + .06, { type: 'highpass', f: 900, len: .3, pts: [[.01, .07, 1], [.28, .06, 1], [.3, .0001]] }); for (let i = 0; i < 3; i++) tone(c, f, t + .09 + i * .085, { f: 230 + (i * 47) % 90, f2: 190 + i * 22, d: .05, hold: .025, v: .16, type: 'sawtooth' }); hiss(c, f, t + .4, { type: 'highpass', f: 1200, len: .16, off: .5, pts: [[.004, .4, 1], [.15, .0001]] }); } },
  fanfare: { len: 2.1, fn: (c, o, t) => { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(1200, t); f.frequency.linearRampToValueAtTime(3200, t + .6); f.connect(o); const N = [[0, 392, .12], [.15, 392, .06], [.24, 523.3, .14], [.42, 659.3, .14], [.6, 784, .9]]; for (const [d, q, l] of N) for (const [k, v] of [[1, .1], [1.004, .07], [.5, .06]]) tone(c, f, t + d, { f: q * k, a: .015, hold: l, d: l > .5 ? .5 : .08, v, type: 'sawtooth' }); for (const q of [523.3, 659.3]) tone(c, f, t + .6, { f: q, a: .02, hold: .9, d: .5, v: .06, type: 'sawtooth' }); } },
  paper: { len: .5, fn: (c, o, t) => { for (const [d, f, v, l] of [[0, 3200, .22, .09], [.08, 4600, .3, .06], [.15, 2700, .26, .14], [.3, 5200, .16, .1]]) hiss(c, o, t + d, { f, f2: f * 1.4, q: .8, len: l, off: d * 3, pts: [[l * .3, v, 1], [l, .0001]] }); } },
  plough: { len: 2.6, fn: (c, o, t) => { hiss(c, o, t, { f: 900, f2: 1500, q: 2.4, len: 2.4, pts: [[.12, .34, 1], [.9, .22, 1], [1.5, .32, 1], [2.4, .0001]] }); hiss(c, o, t, { f: 3100, f2: 2300, q: 5, len: 2.3, off: .4, pts: [[.1, .12, 1], [.7, .05, 1], [1.4, .13, 1], [2.3, .0001]] }); hiss(c, o, t, { type: 'lowpass', f: 240, len: 2.5, pink: true, off: .9, pts: [[.2, .7, 1], [1.9, .6, 1], [2.5, .0001]] }); tone(c, o, t, { f: 180, f2: 90, d: .1, a: .002, v: .25, type: 'triangle' }); for (let i = 0; i < 3; i++) tone(c, o, t + .5 + i * .62, { f: 1040, d: .04, hold: .12, v: .035, type: 'square' }); } },
  pistontakeoff: { len: 5, fn: (c, o, t) => { // big radials: firing pulses under the propeller
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(780, t + 1.6); f.connect(o); const am = c.createGain(); am.gain.value = .6; am.connect(f);
    const lf = c.createOscillator(), lg = c.createGain(); lf.type = 'sawtooth'; lf.frequency.setValueAtTime(17, t); lf.frequency.linearRampToValueAtTime(29, t + 1.6); lg.gain.value = .4; lf.connect(lg); lg.connect(am.gain); lf.start(t); lf.stop(t + 4.9);
    for (const [k, v] of [[1, .26], [1.017, .22], [.5, .2], [2.02, .07]]) { const s = c.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(48 * k, t); s.frequency.linearRampToValueAtTime(74 * k, t + 1.6); s.frequency.linearRampToValueAtTime(68 * k, t + 4.8); s.connect(env(c, am, t, [[.8, v, 1], [2.7, v, 1], [4.8, .0001]])); s.start(t); s.stop(t + 4.9); }
    hiss(c, o, t, { type: 'lowpass', f: 420, len: 4.8, pink: true, pts: [[1.2, .3, 1], [2.6, .28, 1], [4.8, .0001]] });
  } },
  siren: { len: 2.7, fn: (c, o, t) => { for (let i = 0; i < 2; i++) { tone(c, o, t + i * 1.3, { f: 560, f2: 980, d: .3, hold: .5, v: .05, type: 'triangle' }); tone(c, o, t + i * 1.3 + .65, { f: 980, f2: 560, d: .3, hold: .5, v: .05, type: 'triangle' }); } } },
  alarm: { len: 1.5, fn: (c, o, t) => { for (let i = 0; i < 3; i++) { tone(c, o, t + i * .45, { f: 740, d: .05, hold: .13, v: .13, type: 'triangle' }); tone(c, o, t + i * .45 + .2, { f: 988, d: .05, hold: .13, v: .13, type: 'triangle' }); } } },
  thunder: { len: 4.5, fn: (c, o, t) => { hiss(c, o, t, { type: 'lowpass', f: 1400, f2: 120, len: .7, pts: [[.01, .3, 1], [.12, .1], [.7, .0001]] }); hiss(c, o, t + .06, { type: 'lowpass', f: 190, f2: 60, q: .9, len: 4.3, pink: true, pts: [[.08, .95, 1], [.5, .45, 1], [.9, .75, 1], [1.6, .35, 1], [2.1, .45, 1], [4.2, .0001]] }); } },
};
const GAIN = { click: .6, flap: .55, build: .5, demolish: .36, cash: .85, error: .5, touchdown: .6, takeoff: .42, proptakeoff: .5, pistontakeoff: .55, plough: .5, chime: .55, radio: .8, fanfare: .7, paper: .8, alarm: .95, siren: .6, thunder: .5 };
const GAP = { click: .03, error: .2, flap: .05, takeoff: .8, proptakeoff: .8, pistontakeoff: .8, plough: 2.2, touchdown: .15, chime: 6, radio: 3, thunder: 3, paper: .5, alarm: 2, siren: 2.4 };
const SPATIAL = { touchdown: 1, takeoff: 1, proptakeoff: 1, pistontakeoff: 1, plough: .6, chime: .6, radio: .5, build: .3, demolish: .3, cash: .5 };
// How hard the engines work in each phase: the voices spool towards these, as real ones do.
const EFF = { approach: .4, flare: .22, rollout: .66, taxi_in: .16, parking: .12, pushback: .07, taxi_out: .18, lineup: .26, takeoff: 1, climb: .86, goaround: .95, h_in: .62, h_down: .72, turnaround: .3, h_up: .86, h_out: .74 };
const VOICES = 6, SOUND_SPEED = 38; // tiles a second, matched to the pace of the runway so a flypast bends like a real one
export const doppler = (vr) => { const m = Math.max(-.34, Math.min(.34, vr / SOUND_SPEED)); return 1 / (1 + m); }; // vr: speed away from the listener

export class AudioEngine {
  constructor() { this.c = null; this.vol = .6; this.mvol = .5; this.lx = 48; this.ly = 48; this.lz = 1; this.lvx = 0; this.lvy = 0; this.last = {}; this.voices = []; this.amb = null; this.dead = typeof window === 'undefined' || !(window.AudioContext || window.webkitAudioContext); this.engT = -1; this.live = 0; this.crowdV = 0; this.paAt = 0; }
  unlock() {
    if (this.dead) return;
    try {
      if (!this.c) this.start(); if (!this.silent() && this.c.state !== 'running' && this.c.resume) { const p = this.c.resume(); if (p && p.catch) p.catch(() => {}); }
    } catch (e) { console.warn('sound is off', e); this.dead = true; this.c = null; }
  }
  start() {
    const A = window.AudioContext || window.webkitAudioContext, c = this.c = new A({ latencyHint: 'balanced' }); this.build(c);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { try { if (document.hidden || this.silent()) c.suspend(); else c.resume(); } catch (_) { /* leave it */ } });
    this.timer = setInterval(() => { try { if (this.ok && this.music && this.mvol > 0) this.music.tick(); } catch (_) { /* a quiet spell */ } }, 500);
  }
  build(c) { // everything between the voices and the speaker; also used by the offline checks
    this.c = c; const lim = c.createDynamicsCompressor(); lim.threshold.value = -12; lim.ratio.value = 12; lim.knee.value = 8; lim.attack.value = .004; lim.release.value = .18; lim.connect(c.destination);
    this.master = c.createGain(); this.master.gain.value = this.vol * this.vol * 1.6; this.master.connect(lim);
    this.bed = c.createGain(); this.hush = c.createBiquadFilter(); this.hush.type = 'lowpass'; this.hush.frequency.value = 18000; this.hush.Q.value = .2; this.bed.connect(this.hush); this.hush.connect(this.master); // snow and fog swallow the top end
    const rv = c.createConvolver(), rg = c.createGain(); rv.buffer = impulse(c, 2.4, 1500); this.air = c.createGain(); this.air.gain.value = 1; rg.gain.value = .5; this.air.connect(rv); rv.connect(rg); rg.connect(this.bed); // open field, distant hangars
    this.amb = makeAmbience(c, this.bed); this.voices = []; for (let i = 0; i < VOICES; i++) this.voices.push(makeEngine(c, this.bed, this.air));
    this.hall = c.createGain(); this.hall.gain.value = 0; const hl = c.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = 2300; this.hall.connect(hl); hl.connect(this.master); const hr = c.createConvolver(), hg = c.createGain(); hr.buffer = impulse(c, 1.7, 2600); hg.gain.value = .8; this.hall.connect(hr); hr.connect(hg); hg.connect(hl);
    this.music = new Music(c, lim); this.music.volume(this.mvol);
  }
  get ok() { return !!(this.c && this.c.state === 'running'); }
  setVolume(v) { this.vol = Math.max(0, Math.min(1, +v || 0)); try { if (this.c) this.master.gain.setTargetAtTime(this.vol * this.vol * 1.6, this.c.currentTime, .03); } catch (_) { /* no sound */ } this.power(); }
  // with everything turned down the sound engine sleeps instead of mixing silence
  silent() { return this.vol < .01 && this.mvol < .01; }
  power() { clearTimeout(this.pw); this.pw = setTimeout(() => { try { if (this.c) this.silent() ? this.c.suspend() : document.hidden || this.c.resume(); } catch (_) { /* leave it */ } }, 300); }
  setMusic(v) { this.mvol = Math.max(0, Math.min(1, +v || 0)); try { if (this.music) this.music.volume(this.mvol); } catch (_) { /* no sound */ } this.power(); }
  setListener(x, y, zoom, dt) { if (dt > 0) { const k = Math.min(1, dt * 8), vx = (x - this.lx) / dt, vy = (y - this.ly) / dt, q = Math.hypot(vx, vy) > 30 ? 0 : 1; this.lvx += (vx * q - this.lvx) * k; this.lvy += (vy * q - this.lvy) * k; } this.lx = x; this.ly = y; this.lz = Math.max(.15, zoom || 1); }
  // 0..1 loudness at a map position. Zooming out moves you away from everything.
  near(x, y) { const d = Math.hypot(x - this.lx, y - this.ly), h = 5 / this.lz, r = Math.sqrt(d * d + h * h) / 9; return 1 / (1 + r * r); }
  side(x, y) { const s = ((x - this.lx) - (y - this.ly)) * this.lz / 22; return s < -.85 ? -.85 : s > .85 ? .85 : s; }
  play(name, at) {
    if (!this.ok || this.vol === 0) return; const S = SOUNDS[name]; if (!S || /takeoff$/.test(name)) return; // the engine voices do take-offs
    try {
      const c = this.c, t = c.currentTime + .005; if (t - (this.last[name] == null ? -99 : this.last[name]) < (GAP[name] || .02) || this.live > 24) return; this.last[name] = t;
      const g = c.createGain(); let v = GAIN[name], tail = g;
      if (at && at.x != null && SPATIAL[name]) { const n = this.near(at.x, at.y), k = SPATIAL[name]; v *= (1 - k) + k * n; if (v < .012) return; if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = this.side(at.x, at.y) * k; g.connect(p); tail = p; } }
      if (name === 'thunder') { v *= .55 + Math.random() * .6; g.connect(this.air); } g.gain.value = v; tail.connect(this.master); this.live++; S.fn(c, g, t);
      setTimeout(() => { this.live--; try { tail.disconnect(); g.disconnect(); } catch (_) { /* gone */ } }, (S.len + .3) * 1000);
    } catch (_) { /* a missing sound is not worth an error */ }
  }
  // Call every frame with the aircraft and how many game seconds pass in a real one.
  engineUpdate(list, rate = 1) {
    if (!this.ok || !list) return; const now = this.c.currentTime, dt = now - this.engT; if (dt < .03) return; this.engT = now; try { this.engines(list, rate, now, Math.min(.2, dt)); } catch (_) { /* keep the frame alive */ }
  }
  engines(list, rate, now, dt) {
    const V = this.voices, best = []; if (!this.paused) for (let i = 0; i < list.length; i++) {
      const a = list[i], e = EFF[a.phase]; if (!e || a.visible === false || a.x === undefined || (a.phase === 'pushback' && (a.props ?? 1) < .1) || a.phase === 'turnaround' && !(a.kind === 'heli' && a.props > .15)) continue; const h = (a.z || 0) * .8, d = this.near(a.x, a.y) / (1 + h * h * .004), g = d * (.10 + .90 * Math.pow(e, 1.35)) * (HUGE[a.type] || 1); if (g < .012) continue;
      if (best.length < V.length) best.push({ a, e, g, d }); else { let lo = 0; for (let k = 1; k < best.length; k++) if (best[k].g < best[lo].g) lo = k; if (g > best[lo].g) best[lo] = { a, e, g, d }; }
    }
    for (const v of V) { v.hit = null; if (v.id) v.hit = best.find(b => b.a.id === v.id) || null; if (v.hit) v.hit.used = true; else if (v.id) v.stop(now); }
    for (const b of best) if (!b.used) { const v = V.find(v => !v.id && now > v.freeAt); if (v) { v.begin(b.a, now, HELI[b.a.type] ? 3 : PISTON[b.a.type] ? 2 : PROP[b.a.type] ? 1 : 0, BIG[b.a.type] || 1, b.e); v.hit = b; } }
    for (const v of V) if (v.hit) {
      const { a, e, d } = v.hit, H = 4 / this.lz + (a.z || 0), dx = a.x - this.lx, dy = a.y - this.ly, r = Math.sqrt(dx * dx + dy * dy + H * H), s = (a.speed || 0) * rate, ch = Math.cos(a.hdg), sh = Math.sin(a.hdg), vr = ((ch * s - this.lvx) * dx + (sh * s - this.lvy) * dy) / r, front = -(ch * dx + sh * dy) / r;
      v.set(now, dt * Math.max(1, rate), { e, d, dop: doppler(vr), front, side: this.side(a.x, a.y), big: HUGE[a.type] || 1 });
    }
  }
  setAmbience({ weather, time, paused, season }) {
    this.paused = paused; if (!this.ok || !this.amb) return;
    try {
      const w = weather || {}, t = this.c.currentTime, m = (time || 0) % 1440, night = m < 330 || m > 1290 ? 1 : m < 390 ? (390 - m) / 60 : m > 1200 ? (m - 1200) / 90 : 0, wet = w.kind === 'rain' ? .62 : w.kind === 'storm' ? 1 : 0, storm = w.kind === 'storm', white = Math.max(w.snowDepth || 0, w.kind === 'snow' ? .6 : w.kind === 'fog' ? .55 : 0, season === 'winter' ? .3 : 0);
      this.hush.frequency.setTargetAtTime(18000 * Math.pow(.11, Math.min(1, white)), t, 2); const wind = Math.min(1, Math.max(w.windKt || 0, (w.gust || 0) * .8) / 30), dry = !wet && w.kind !== 'snow' && w.kind !== 'fog', near = Math.min(1, this.lz * 1.1);
      this.amb.set(t, { wind: wind * (storm ? 1.5 : .8) * (white > .5 && !storm ? .7 : 1) + .12, whistle: (w.temp < 2 || storm ? 1 : .15) * Math.max(0, wind - .3) * 1.4, rain: wet, crickets: night * (w.temp > 7 && dry && season !== 'winter' ? 1 : 0) * near, birds: (1 - night) * (dry && w.temp > 3 && (season === 'spring' || season === 'summer') ? (m < 600 ? 1 : .55) : 0) * near, k: paused ? .4 : 1 });
      this.music && this.music.mood({ time, season, storm, paused });
    } catch (_) { /* quiet */ }
  }
  // People inside a terminal. level: 0 outside, 1 leaning on the check-in desk
  setCrowd(level) {
    if (!this.ok) return; try {
      const t = this.c.currentTime; level = this.paused ? level * .5 : level; if (level > .02 && !this.crowd) { this.crowd = { ready: false }; crowdBuffer(this.c, { fn: b => { const s = this.c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(this.hall); s.start(); this.crowd.ready = true; } }); }
      if (Math.abs(level - this.crowdV) > .01 || !level && this.crowdV) { this.crowdV = level; this.hall.gain.setTargetAtTime(level * .24, t, .7); }
      if (level > .3 && this.crowd.ready) { if (!this.paAt) this.paAt = t + 5 + Math.random() * 8; else if (t > this.paAt) { this.paAt = t + 24 + Math.random() * 30; this.announce(t + .05); } } else if (level < .05) this.paAt = 0;
    } catch (_) { /* an empty hall */ }
  }
  announce(t) { const c = this.c, g = c.createGain(); g.gain.value = .5; g.connect(this.hall); SOUNDS.chime.fn(c, g, t); const s = c.createBufferSource(), b = c.createBiquadFilter(), h = c.createBiquadFilter(), v = c.createGain(); s.buffer = announcement(c); b.type = 'lowpass'; b.frequency.value = 2100; h.type = 'highpass'; h.frequency.value = 380; v.gain.value = 1.15; s.connect(b); b.connect(h); h.connect(v); v.connect(this.hall); s.start(t + 1.5); }
}
const HELI = { r44: 1, as50: 1, ec35: 1, a139: 1, s92: 1 }; // the size below sets how fast the blades beat
const PISTON = { jn4: 1, dh60: 1, c3b: 1, fksu: 1, ford: 1, dhc2: 1, be58: 1, lanc: 1, c172: 1, sr22: 1, pa28: 1, pa46: 1, pa31: 1, dc3: 1, b377: 1, l1049: 1, cv44: 1 }, PROP = { sf34: 1, cl41: 1, c208: 1, p180: 1, b190: 1, at72: 1, at42: 1, at7f: 1, tbm9: 1, l188: 1, cv58: 1, be20: 1, b350: 1, dh8d: 1, dh8f: 1, dh7f: 1, c295: 1, c130: 1, pc12: 1, dhc6: 1, sgt: 1, ...PISTON }, BIG = { jn4: 1.14, dh60: 1.24, c3b: .98, fksu: .92, ford: .84, dhc2: 1.05, be58: 1.4, pc24: 1.26, gl7t: 1.06, sf34: 1.06, e145: 1.16, e295: .98, a319: .97, dc93: 1.04, b767: .84, a346: .8, b77f: .72, b703: .92, lanc: .8, cl41: .94, sr71: .8, r44: .82, as50: 1.1, ec35: 1.3, a139: 1.22, s92: .92, pa28: 1.52, pa46: 1.36, tbm9: 1.2, cl60: 1.14, g280: 1.2, glf4: 1.02, glf5: 1.12, ga7c: 1.1, at42: 1, at7f: .95, c172: 1.5, sr22: 1.42, p180: 1.3, b190: 1.1, at72: .95, l188: .86, c750: 1.24, cl35: 1.22, lj45: 1.34, b732: 1.02, md83: 1, b350: 1.12, pc12: 1.06, dhc6: 1.15, c501: 1.35, l1049: .8, sgt: .84, b77w: .72, a388: .7, a225: .68, c208: 1.1, be20: 1.18, c25b: 1.3, glf6: 1.12, b763: .84, b789: .8, b744: .76, conc: .9, comet: .96, dc3: .86, b377: .78, dh8d: .92, dh8f: .92, cf18: .92, f16: .95, f35a: .86, ct14: 1.4, c295: 1, c130: .84, c17: .78, sf50: 1.42, hdjt: 1.36, rj85: 1.16, rj1h: 1.14, b73f: .95, b75f: .9, e50p: 1.38, e55p: 1.28, fa50: 1.2, f900: 1.16, fa7x: 1.12, b722: .94, a20n: .96, b38m: .95, b752: .9, dc10: .8, l101: .82, md11: .79, a339: .79, a359: .76, b748: .74 };
const HUGE = { jn4: .62, dh60: .55, c3b: .72, fksu: .76, ford: .98, dhc2: .72, be58: .66, pc24: .78, gl7t: .92, sf34: .8, e145: .85, e295: .88, a319: .95, dc93: 1.35, b767: 1.1, a346: 1.2, b77f: 1.25, b703: 1.55, lanc: 1.25, cl41: .95, sr71: 1.9, r44: .75, as50: .9, ec35: .85, a139: 1.05, s92: 1.3, pa28: .54, pa46: .6, tbm9: .64, cl60: .85, g280: .82, glf4: 1.02, glf5: .92, ga7c: .94, at42: .84, at7f: .88, c172: .55, sr22: .56, p180: .8, b190: .75, at72: .88, l188: 1.15, cv88: 1.5, cv99: 1.5, cv44: .95, cv58: 1.05, c750: .92, cl35: .82, lj45: .8, b732: 1.35, md83: 1.25, pa31: .62, c208: .65, be20: .7, b350: .72, pc12: .65, dhc6: .75, c501: .75, c25b: .72, b744: 1.25, a388: 1.2, a225: 1.45, conc: 1.7, b77w: 1.2, sgt: 1.1, comet: 1.2, l1049: 1.05, b377: 1.1, cf18: 1.75, f16: 1.6, f35a: 1.85, ct14: .75, c130: 1.2, dh7f: .85, c17: 1.3, sf50: .6, hdjt: .7, rj85: .85, rj1h: .87, e50p: .7, e55p: .72, fa50: .85, f900: .88, b722: 1.4, a20n: .92, b38m: .92, dc10: 1.3, l101: 1.25, md11: 1.35, b748: 1.2 };

// One aircraft's engines. Jets: fan whine ahead, roar behind. Turboprops: blade harmonics beating between two propellers, with a turbine whistle.
// Radials and small pistons: a rough, uneven firing note.
export function makeEngine(c, out, air) {
  const G = v => { const g = c.createGain(); g.gain.value = v; return g; }, F = (type, f, q = .5) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }, S = (g, v, t, k) => g.setTargetAtTime(v, t, k);
  const mix = G(1), dist = F('lowpass', 6000, .3), g = G(0); mix.connect(dist); dist.connect(g); let tail = g, pan = null; if (c.createStereoPanner) { pan = c.createStereoPanner(); g.connect(pan); tail = pan; } tail.connect(out); const wet = G(.35); g.connect(wet); wet.connect(air);
  const src = (pink, off) => { const n = c.createBufferSource(); n.buffer = noise(c, 2, pink); n.loop = true; n.start(0, off); return n; }, n1 = src(true, Math.random() * 1.5), n2 = src(false, Math.random() * 1.5);
  const rl = F('lowpass', 300, .6), rg = G(0); n1.connect(rl); rl.connect(rg); rg.connect(mix); const cb = F('bandpass', 1700, .5), cg = G(0); n2.connect(cb); cb.connect(cg); cg.connect(mix);
  const wave = l => { const re = new Float32Array(l.length + 1), im = new Float32Array(l.length + 1); l.forEach((v, i) => { const p = i * 2.4; re[i + 1] = v * Math.sin(p); im[i + 1] = v * Math.cos(p); }); return c.createPeriodicWave(re, im); }, WP = wave([1, .8, .56, .42, .3, .21, .15, .1, .07, .05]), WR = wave([.5, 1, .34, .72, .26, .46, .2, .3, .15, .18, .1, .1]);
  const o1 = c.createOscillator(), o2 = c.createOscillator(), of = F('lowpass', 700, .4), og = G(0); o1.setPeriodicWave(WP); o2.setPeriodicWave(WP); o1.connect(of); o2.connect(of); of.connect(og); og.connect(mix); o1.start(); o2.start();
  const w1 = c.createOscillator(), w2 = c.createOscillator(), wg = G(0), wg2 = G(.45); w1.type = 'triangle'; w1.connect(wg); w2.connect(wg2); wg2.connect(wg); wg.connect(mix); w1.start(); w2.start();
  const lump = c.createOscillator(), ld = G(0); lump.type = 'sawtooth'; lump.connect(ld); ld.connect(og.gain); lump.start();
  const V = {
    id: 0, p: 0, kind: 0, size: 1, freeAt: 0, hit: null, cur: {},
    begin(a, t, kind, size, e) { V.id = a.id; V.kind = kind; V.size = size; V.p = a.phase === 'takeoff' ? .26 : e; V.first = true; const q = kind === 2 ? WR : WP; o1.setPeriodicWave(q); o2.setPeriodicWave(q); },
    stop(t) { V.id = 0; V.freeAt = t + .7; g.gain.cancelScheduledValues(t); S(g.gain, 0, t, .15); },
    set(t, dt, { e, d, dop, front, side, big }) {
      V.p += (e - V.p) * (1 - Math.exp(-dt / (e > V.p ? 1.1 : .8))); const p = V.p, k = V.kind, z = V.size, T = V.first ? .001 : .06, aft = .5 - .5 * front, fwd = 1 - aft; V.first = false; V.dop = dop;
      S(g.gain, d * (.10 + .90 * Math.pow(p, 1.35)) * big * .62, t, .09); if (pan) S(pan.pan, side, t, .1); S(dist.frequency, 700 + 11000 * Math.pow(d, .75), t, .15); S(n1.playbackRate, dop, t, T); S(n2.playbackRate, dop, t, T);
      if (k === 3) { // a helicopter: the slap of the blades, which chops up everything else, a hiss from the disc and a thin turbine on top
        const f = 19 * z * dop * (.72 + .28 * Math.min(1, p / .6)); S(lump.frequency, f, t, T); S(ld.gain, .55, t, .1); S(o1.frequency, f * 2, t, T); S(o2.frequency, f * 4.02, t, T); S(of.frequency, (300 + 520 * p) * dop, t, T); S(og.gain, .55 * (.7 + .5 * p), t, .12);
        S(rl.frequency, (210 + 420 * p) * dop, t, T); S(rg.gain, .20 + .22 * p, t, .12); S(cb.frequency, 1250 * dop, t, T); S(cg.gain, .07 + .06 * p, t, .12); const wf = (z < .9 ? 300 : 3100 + 900 * p) * dop; S(w1.frequency, wf, t, T); S(w2.frequency, wf * 1.5, t, T); S(wg.gain, z < .9 ? 0 : .010, t, .12);
      } else if (k === 0) {
        S(rl.frequency, (170 + 820 * Math.pow(p, 1.4)) * dop * (.7 + .3 * z), t, T); S(rg.gain, (.34 + .56 * p) * (.55 + .75 * aft), t, .12); S(cb.frequency, (560 + 900 * p) * (.6 + .4 * z) * dop, t, T); S(cg.gain, .34 * Math.pow(p, 1.7) * (.4 + aft), t, .12);
        const f = (620 + 2050 * Math.pow(p, .8)) * z * dop; S(w1.frequency, f, t, T); S(w2.frequency, f * 1.507, t, T); S(wg.gain, (.042 + .02 * (1 - p)) * (.3 + 1.2 * fwd), t, .12); S(o1.frequency, 104 * z * dop * (.5 + .5 * p), t, T); S(o2.frequency, 105.3 * z * dop * (.5 + .5 * p), t, T); S(of.frequency, 1500 * dop, t, T); S(og.gain, .07 * Math.pow(p, 4) * fwd, t, .12); S(ld.gain, 0, t, .05);
      } else {
        const rad = k === 2, f = (rad ? 46 + 40 * p : 64 + 46 * p) * z * dop; S(o1.frequency, f, t, T); S(o2.frequency, f * (rad ? 1.021 : 1.0085), t, T); S(of.frequency, (520 + (rad ? 1100 : 1500) * p) * dop, t, T); S(og.gain, (rad ? .46 : .50) * (.75 + .4 * p), t, .12); S(ld.gain, rad ? .26 : 0, t, .1); S(lump.frequency, f * .5, t, T);
        S(rl.frequency, (150 + 420 * p) * dop, t, T); S(rg.gain, .10 + .15 * p, t, .12); S(cb.frequency, 1100 * dop, t, T); S(cg.gain, .05 * p, t, .12); const wf = (2300 + 1500 * p) * dop; S(w1.frequency, rad ? 300 : wf, t, T); S(w2.frequency, rad ? 300 : wf * 1.26, t, T); S(wg.gain, rad ? 0 : .012 * (.4 + fwd), t, .12);
      }
    },
  };
  return V;
}
export function makeAmbience(c, out) {
  const loop = (buf, type, f, q, off) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(b); b.connect(g); g.connect(out); s.start(0, off || 0); return { g, b }; };
  const wind = loop(noise(c, 7, true), 'bandpass', 380, .7), rain = loop(noise(c, 2), 'highpass', 2600, .4), drip = loop(noise(c, 7, true), 'lowpass', 900, .3, 2.6), howl = loop(noise(c, 7, true), 'bandpass', 640, 14, 1.1);
  for (const [f, d, p] of [[.11, 130, wind.b.frequency], [.07, 170, howl.b.frequency], [.19, 90, howl.b.frequency]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = d; o.connect(g); g.connect(p); o.start(); }
  const sr = 22050, make = (sec, fn) => { const L = sr * sec, b = c.createBuffer(2, L, sr); fn(b.getChannelData(0), b.getChannelData(1), L); const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(out); s.start(); return g; };
  const chirp = (d, e, L, s, len, v, pan, f) => { const i0 = Math.floor(s * sr), n = Math.floor(len * sr); let ph = 0; for (let i = 0; i < n; i++) { const u = i / n; ph += TAU * f(u) / sr; const x = Math.sin(ph) * Math.sin(Math.PI * u) ** 1.4 * v, j = (i0 + i) % L; d[j] += x * (1 - pan); e[j] += x * pan; } };
  const crick = make(4, (d, e, L) => { for (const [f, gap, ph, v, p] of [[4300, .62, .05, .5, .3], [4720, .81, .3, .32, .75], [3950, 1.0, .55, .22, .5]]) for (let s = ph; s < 3.75; s += gap) for (let k = 0; k < 4; k++) chirp(d, e, L, s + k * .042, .03, v, p, () => f); });
  // meadowlark-ish phrases and sparrows, far apart
  const bird = make(19, (d, e, L) => { let s = .8; while (s < 17) { const p = .15 + Math.random() * .7, v = .10 + Math.random() * .22, b = 2300 + Math.random() * 1500, n = 3 + Math.floor(Math.random() * 5), kind = Math.random(); for (let k = 0; k < n; k++) { const q = b * (1 + (Math.random() - .5) * .5), up = Math.random() < .5 ? 1.25 : .8, l = kind < .5 ? .09 + Math.random() * .13 : .035; chirp(d, e, L, s, l, v, p, u => q * (1 + (up - 1) * u) * (1 + .03 * Math.sin(u * 40))); s += l + (kind < .5 ? .05 : .045); } s += .9 + Math.random() * 2.6; } });
  // single drops landing close by, over the wash of the rest
  const drops = make(7, (d, e, L) => { for (let i = 0; i < 900; i++) { const s = Math.random() * 7, f = 900 + Math.random() * 3200, v = Math.random() ** 3 * .5 + .02; chirp(d, e, L, s, .006 + Math.random() * .012, v, Math.random(), u => f * (1 - u * .3)); } });
  return { set(t, { wind: w, whistle, rain: r, crickets, birds, k }) { const S = (g, v, q) => g.setTargetAtTime(v * k, t, q); S(wind.g.gain, w * .16, 1.2); wind.b.frequency.setTargetAtTime(260 + w * 420, t, 2); S(howl.g.gain, whistle * .24, 1.6); S(rain.g.gain, r * .035, 1.2); S(drip.g.gain, r * .08, 1.2); S(drops.gain, r * .12, 1.2); S(crick.gain, crickets * .07, 2); S(bird.gain, birds * .17, 2.5); } };
}
// Offline render for the test harness.
export async function renderSound(name, rate = 44100) {
  const S = SOUNDS[name], c = new OfflineAudioContext(1, Math.ceil((S.len + .4) * rate), rate), g = c.createGain(); g.gain.value = GAIN[name]; g.connect(c.destination); S.fn(c, g, .005); return (await c.startRendering()).getChannelData(0);
}
