import { era } from '../eras.js';
import { N, BORDER, PARCEL, G, ITEMS, AIRCRAFT, AIRLINES, DIR, SEASON_DAYS, isHangar, showColours, TAIL } from '../config.js';
import { Peaks } from './peaks.js'; import { tooSteep } from '../sim/vale.js';
import { Atlas, hexU8 } from './atlas.js';
import * as SH from './shaders.js';
import { view } from '../view.js';
import { Paver } from './pave.js';
import { SPRAY } from '../sim/deice.js';
import { withJets as everybody, angDiff } from '../sim/util.js';
import { calLook } from '../sim/calendar.js';
import { spotsOf } from '../sim/heli.js';
import { graphOf, standEntry } from '../sim/graph.js';
import { CURB } from './pave.js';
import { isArc, arcPoint, arcQuarters, onCurb, ARC } from '../sim/arc.js';
import { isSlant, isEven, tailTiles, rwPoint, rwOrg, rwAlong, rwLat, AXIS, isDiag, centreOf, frameOf, quartersD, face8, D8, onPlan, isGaRamp, schoolHouse, wingEnds } from '../sim/geom.js';

const STR = 44, GSTR = 32, D3 = 0.61237, TAU = Math.PI * 2;
const LANDS = { wcan: [1, 1, 1, 0], ccan: [.90, 1.05, .88, 0], ecan: [.84, .97, .92, 0], usnw: [.74, .96, .82, 0], ussw: [1.50, 1.14, .78, .82], ussc: [1.16, 1.04, .80, .25], usmw: [.94, 1.08, .84, 0], usse: [.86, 1.07, .80, 0], usne: [.88, 1.02, .90, 0] };
export const SUN = [-0.42, 0.62, 0.86];
const SUNX = SUN[0] / SUN[2], SUNY = SUN[1] / SUN[2];
const STEP = 0.35;                                   // terrain step height in tiles
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return (h ^ (h >>> 16)) >>> 0; };
const ROTOR = { r44: [5.03, 2, .75, 2], as50: [5.35, 3, .93, 2], ec35: [5.1, 4, 0, 0], a139: [6.9, 5, 1.35, 4], s92: [8.58, 4, 1.68, 4] }; // radius in metres and blades: main, tail
const PROPS = { jn4: 'S', dh60: 'T', c3b: 'Q', fksu: 'Q', ford: 'Q', dhc2: 'S', be58: 'T', sf34: 'D', cl41: 'G', lanc: 'D', l188: 'G', cv58: 'G', cv44: 'D', at72: 'M', at42: 'M', at7f: 'M', pa28: 'T', pa46: 'T', tbm9: 'Q', b190: 'Q', sr22: 'T', p180: 'V', c208: 'S', be20: 'S', pa31: 'S', b350: 'Q', pc12: 'Q', dhc6: 'S', c172: 'T', l1049: 'C', sgt: 'G', dc3: 'D', dh8d: 'M', dh8f: 'M', dh7f: 'H', c295: 'M', c130: 'M', b377: 'L' };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mod = (a, n) => ((a % n) + n) % n;
const CELL = 64, RIM = 6;                              // the kept picture is painted in squares of this many pixels; blurred light needs a rim around them

class Batch {                                         // growable instance buffer
  constructor(gl, stride, cap, usage) { this.gl = gl; this.st = stride; this.usage = usage; this.cap = cap; this.n = 0; this.alloc(); this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); this.dirty = true; this.size = 0; }
  alloc() { const b = new ArrayBuffer(this.cap * this.st); if (this.ab) new Uint8Array(b).set(new Uint8Array(this.ab)); this.ab = b; this.f = new Float32Array(b); this.u16 = new Uint16Array(b); this.i16 = new Int16Array(b); this.u32 = new Uint32Array(b); this.u8 = new Uint8Array(b); }
  reset() { this.n = 0; this.dirty = true; }
  slot() { if (this.n >= this.cap) { this.cap *= 2; this.alloc(); } this.dirty = true; return this.n++; }
  upload() {
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); if (!this.dirty) return; this.dirty = false;
    const bytes = this.n * this.st; if (bytes > this.size) { this.size = this.cap * this.st; gl.bufferData(gl.ARRAY_BUFFER, this.size, this.usage); }
    if (bytes) gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.u8, 0, bytes);
  }
}

// a hangar is a stand with a roof: the airplane goes in nose first, so the door is behind its tail
const facing = (o, r = o.rot || 0) => o.type + '_r' + (isHangar(ITEMS[o.type]) ? r & 4 | (r + 2) & 3 : r);
const spot = o => (o.type === 'ramp_m' && o.w === 2 && !isDiag(o) ? 'g_ramp2_r' : 'g_' + (o.type === 'ramp_l' ? 'ramp_m' : o.type) + '_r') + o.rot; // the smaller private ramp has a picture of its own
// vehicles that share another one's looks
const LOOK = { recov: 'pushback' };
// where the burning engine is, in metres from the middle: forward, right, up
const REAR = new Set(['pc24', 'gl7t', 'e145', 'dc93', 'sr71', 'c750', 'cl60', 'g280', 'glf4', 'glf5', 'ga7c', 'cl35', 'lj45', 'md83', 'c25b', 'crj9', 'glf6', 'c501', 'e50p', 'e55p', 'fa50', 'f900', 'fa7x', 'b722', 'sf50', 'hdjt', 'cf18', 'f16', 'f35a', 'ct14']);
function engineOf(type, A) { const L = AIRCRAFT[type].len; if (A.prop1 || A.prop0) { const p = [A.prop0, A.prop1, A.prop2, A.prop3].filter(Boolean).sort((a, b) => b[1] - a[1])[0]; return [p[0] - L * .04, p[1], p[2]]; } if (REAR.has(type)) return [-L * .3, L * .07, L * .1]; const n = A.nav_r || [0, L * .45, L * .08], r = Math.abs(n[1]) * .34; return [L * .04, r, Math.max(1.4, n[2] * .5)]; }
const UNIT = [0, 1, 2, 3, 6, 11, 12, 13, 10, 15]; // where the picture pages sit; number four is the paver's
export const housed = o => o.type === 'school' ? schoolHouse(o) : o;
const picOf = o => isArc(o) ? o.type + '_r' + o.rot : facing(o);
export class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.atlas = new Atlas();
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available');
    this.cam = { x: 0, y: 48 * 24 * 2, s: 1 };           // art px centre and device px per art px
    this.view = { w: 1, h: 1, dpr: 1 }; this.dprCap = 3; this.q = 1; this.lean = 0; this.used = []; this.touch = matchMedia('(pointer: coarse)').matches; this.fbo = null; this.fw = this.fh = 0;
    this.rev = -1; this.overlay = { tiles: [], grid: false, ghost: null, sel: null, lines: [] }; this.parts = []; this.time = 0; this.shake = 0; this.flash = 0; this.wx = [];
    this.peaks = new Peaks(this); this.minS = 0.3; this.maxS = 6; this.ok = false;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ok = false; });
    canvas.addEventListener('webglcontextrestored', () => this.revive()); this.atlas.fromCard = (...a) => this.fromCard(...a);
  }
  async load(base, cb) { await this.atlas.load(base, cb); this.paver = new Paver(this.atlas); this.tex = []; for (let i = 0; i < this.atlas.pages.length; i++) if (this.atlas.images[i] && !(this.hand(i) && this.right(i))) await this.renew(i); this.setup(); this.rest = this.atlas.rest(i => { this.used[i] = performance.now(); if (!(this.hand(i) && this.right(i)) && !this.gl.isContextLost()) this.renew(i); }); }
  // One picture page to the graphics card; the unpacked copy goes, it is sixty megabytes. False when nothing arrived there.
  hand(i) {
    const im = this.atlas.images[i], gl = this.gl; if (!im) return false; if (gl.isContextLost()) { this.atlas.drop(i); return false; }
    const old = this.tex[i]; this.tex[i] = this.upload(im); if (old) gl.deleteTexture(old); if (this.filled(i)) { this.atlas.drop(i); return true; } return false;
  }
  fromCard(page, x, y, w, h) {
    const gl = this.gl, t = this.tex && this.tex[page]; if (!t || gl.isContextLost()) return null; const f = gl.createFramebuffer(), d = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.pixelStorei(gl.PACK_ALIGNMENT, 1); gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); return d;
  }
  right(i) { const c = this.atlas.pages[i][5]; return !c || this.atlas.right(i, this.fromCard(i, c[0], c[1], 32, 1)); }
  // Is there really a picture in this page? Looks at the middle of a few of its largest sprites.
  filled(i) {
    this.probes = this.probes || []; if (!this.probes[i]) { const L = []; for (const k in this.atlas.sprites) { const s = this.atlas.sprites[k]; if (s.page === i && s.w > 12 && s.h > 12 && !k.endsWith('~s')) L.push(s); } this.probes[i] = L.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 5); }
    for (const s of this.probes[i]) { const d = this.fromCard(i, s.x + (s.w >> 1) - 4, s.y + (s.h >> 1) - 4, 8, 8); if (d) for (let k = 0; k < d.length; k += 4) if (d[k] > 1) return true; } return !this.probes[i].length;
  }
  async renew(i) { // from the file in memory, a few tries: right after waking up a phone can be short of room
    for (let k = 0; k < 4; k++) { if (k) await new Promise(r => setTimeout(r, 250 * k)); if (this.gl.isContextLost()) return false; try { const im = await this.atlas.decode(this.atlas.blobs[i]); this.atlas.drop(i); this.atlas.images[i] = im; if (this.hand(i)) { if (this.right(i) || !await this.atlas.second(i)) return true; } } catch (e) { console.warn('picture page', i, e); } } return false;
  }
  // The phone took the graphics card away while the game slept: everything on it is made again, the ground and the small aircraft first.
  async revive() {
    const me = this.turn = (this.turn || 0) + 1, B = this.atlas.blobs, first = i => !this.atlas.pages[i][4], gone = () => me !== this.turn || this.gl.isContextLost(), had = this.tex.map(t => !!t); this.ok = false; this.tex = []; let good = true;
    for (const i of B.keys()) if (B[i] && first(i)) { good = await this.renew(i) && good; if (gone()) return; }
    this.setup(); this.rev = -1; for (const i of B.keys()) if (B[i] && !first(i) && had[i] && !this.tex[i]) { good = await this.renew(i) && good; if (gone()) return; }
    this.rev = -1; if (!good && this.onBlank) this.onBlank();
  }
  // Back on screen: the card may have kept its place and still lost what was in it
  async check() {
    if (!this.ok || this.checking || this.gl.isContextLost()) return; this.checking = true; let good = true; const me = this.turn;
    try { for (let i = 0; i < this.tex.length; i++) if (this.tex[i] && this.atlas.blobs[i] && !this.filled(i)) { good = await this.renew(i) && good; if (me !== this.turn || !this.ok) return; this.paver.stale = true; this.keep = null; this.rev = -1; } } finally { this.checking = false; }
    if (!good && this.onBlank) this.onBlank();
  }
  // asks for the page if it is one that waits to be asked, or puts it back on the card if it has been taken off
  ready(type) { const s = this.atlas.sprites[type + '@0'] || this.atlas.sprites[/_r\d$/.test(type) ? type : type + '_r0']; if (!s) return true; const i = s.page; this.used[i] = performance.now(); if (this.tex[i]) return true; if (!this.atlas.blobs[i]) this.atlas.want(i); else if (this.ok && !(this.back || (this.back = new Set())).has(i)) { this.back.add(i); this.renew(i).finally(() => this.back.delete(i)); } return false; }
  // Airplanes nobody has seen for a while leave the card; the file stays, so they are back in a moment.
  rid() { for (let i = 0; i < this.tex.length; i++) if (this.tex[i] && this.atlas.pages[i][4] === 2 && this.atlas.blobs[i] && performance.now() - (this.used[i] || 0) > (this.lean > 1 ? 2e4 : 9e4)) { this.gl.deleteTexture(this.tex[i]); this.tex[i] = null; } }
  // How much the drawing may cost. 0: everything, as sharp as the screen. 1: softer. 2: as little as it can and still look right.
  setQuality(n) { this.lean = n; this.dprCap = [3, 2, 1.5][n]; this.q = [1, .6, .36][n]; }
  upload(im) {
    const gl = this.gl, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t;
  }

  prog(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o) + '\n' + s.split('\n').slice(0, 4).join('\n')); gl.attachShader(p, o); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }
  setup() {
    const gl = this.gl; this.fbo = null; this.fw = 0;
    this.P = { g0: this.prog(SH.SPRITE_VS, SH.spriteFS(false, true)), g1: this.prog(SH.SPRITE_VS, SH.spriteFS(true, true)), s0: this.prog(SH.SPRITE_VS, SH.spriteFS(false, false)), s1: this.prog(SH.SPRITE_VS, SH.spriteFS(true, false)), sh: this.prog(SH.SPRITE_VS, SH.SHADOWSPR_FS), shm: this.prog(SH.SHMESH_VS, SH.SHMESH_FS), poly: this.prog(SH.POLY_VS, SH.POLY_FS), glow: this.prog(SH.GLOW_VS, SH.GLOW_FS), sky: this.prog(SH.FULL_VS, SH.SKY_FS), blit: this.prog(SH.FULL_VS, SH.BLIT_FS), ao: this.prog(SH.AO_VS, SH.AO_FS), soft: this.prog(SH.FULL_VS, SH.SOFT_FS), bright: this.prog(SH.FULL_VS, SH.BRIGHT_FS), blur: this.prog(SH.FULL_VS, SH.BLUR_FS), over: this.prog(SH.FULL_VS, SH.OVER_FS), softq: this.prog(SH.PATCH_VS, SH.SOFT_FS) };
    this.gen = (this.gen || 0) + 1; this.paver.sync(this); const err = gl.getError(); if (err) console.warn('texture upload', err);
    const rows = this.atlas.palettes, pal = new Uint8Array(256 * 4 * rows.length).fill(255); rows.forEach((P, r) => { for (let i = 0; i < P.length / 3; i++) for (let k = 0; k < 3; k++) pal[(r * 256 + i + 2) * 4 + k] = P[i * 3 + k]; });
    this.palTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.palTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, rows.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, pal); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    // tiling value noise: R low (clouds), G mid, B fine
    const M = 128, nz = new Uint8Array(M * M * 4), oct = (cells, seed) => { const g = []; for (let i = 0; i < cells * cells; i++) g.push((hash(i + seed * 977, seed) % 1000) / 1000); return (x, y) => { const fx = x / M * cells, fy = y / M * cells, ix = Math.floor(fx), iy = Math.floor(fy); let a = fx - ix, b = fy - iy; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const q = (i, j) => g[((iy + j) % cells) * cells + (ix + i) % cells]; return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b; }; };
    const A = oct(6, 1), B = oct(13, 2), C = oct(29, 3), E = oct(64, 4);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const i = (y * M + x) * 4; nz[i] = 255 * (A(x, y) * 0.6 + B(x, y) * 0.28 + C(x, y) * 0.12); nz[i + 1] = 255 * (B(x, y) * 0.55 + C(x, y) * 0.45); nz[i + 2] = 255 * (C(x, y) * 0.4 + E(x, y) * 0.6); nz[i + 3] = 255; }
    this.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.noise); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, M, M, 0, gl.RGBA, gl.UNSIGNED_BYTE, nz); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.cutS = this.spriteBatch(1024, gl.DYNAMIC_DRAW); this.cutG = this.glowBatch(512, gl.DYNAMIC_DRAW); this.glowV = this.glowBatch(512, gl.DYNAMIC_DRAW); this.keep = null; this.pr = new Float32Array(96 * 4);
    this.ground = this.spriteBatch(16384, gl.STATIC_DRAW); this.gshadow = this.spriteBatch(4096, gl.STATIC_DRAW); this.stat = this.spriteBatch(8192, gl.STATIC_DRAW); this.dyn = this.spriteBatch(512, gl.DYNAMIC_DRAW); this.dshadow = this.spriteBatch(256, gl.DYNAMIC_DRAW); this.ghostB = this.spriteBatch(64, gl.DYNAMIC_DRAW); this.ghostG = this.spriteBatch(64, gl.DYNAMIC_DRAW);
    this.glowS = this.glowBatch(4096, gl.STATIC_DRAW); this.glowD = this.glowBatch(1024, gl.DYNAMIC_DRAW); this.partB = this.glowBatch(1024, gl.DYNAMIC_DRAW); this.poolS = this.glowBatch(1024, gl.STATIC_DRAW); this.poolD = this.glowBatch(512, gl.DYNAMIC_DRAW); this.ao = this.aoBuf();
    this.poly = this.polyBuf(); this.rotB = this.polyBuf(); this.gridB = this.polyBuf();
    this.shm = {}; for (const t in AIRCRAFT) { const m = this.atlas.meta[t]; if (!m || !m.proxy) continue; const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.proxy), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); this.shm[t] = { v, n: m.proxy.length / 3 }; }
    gl.bindVertexArray(null); this.emptyVAO = gl.createVertexArray(); this.ok = true; this.rev = -1;
  }
  spriteBatch(cap, usage) {
    const gl = this.gl, b = new Batch(gl, STR, cap, usage); gl.bindVertexArray(b.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    const at = (i, n, t, norm, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, norm, STR, off); gl.vertexAttribDivisor(i, 1); };
    at(0, 3, gl.FLOAT, false, 0); at(1, 2, gl.FLOAT, false, 12); at(2, 4, gl.UNSIGNED_SHORT, false, 20); at(3, 2, gl.SHORT, false, 28); at(4, 4, gl.UNSIGNED_BYTE, true, 32); at(5, 4, gl.UNSIGNED_BYTE, true, 36); at(6, 4, gl.UNSIGNED_BYTE, false, 40); gl.bindVertexArray(null); return b;
  }
  glowBatch(cap, usage) {
    const gl = this.gl, b = new Batch(gl, GSTR, cap, usage); gl.bindVertexArray(b.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
    const at = (i, n, t, norm, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, norm, GSTR, off); gl.vertexAttribDivisor(i, 1); };
    at(0, 3, gl.FLOAT, false, 0); at(1, 4, gl.FLOAT, false, 12); at(2, 4, gl.UNSIGNED_BYTE, true, 28); gl.bindVertexArray(null); return b;
  }
  polyBuf() { const gl = this.gl, o = { vao: gl.createVertexArray(), buf: gl.createBuffer(), a: new Float32Array(7 * 6 * 256), n: 0 }; gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ARRAY_BUFFER, o.buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12); gl.bindVertexArray(null); return o; }
  aoBuf() { const gl = this.gl, o = { vao: gl.createVertexArray(), buf: gl.createBuffer(), a: [], n: 0 }; gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ARRAY_BUFFER, o.buf); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 24, i * 8); } gl.bindVertexArray(null); return o; }
  // a dim band around a footprint: middle, half sizes, and which way its long side runs
  aoBox(cx, cy, hx, hy, c = 1, s = 0) { const e = .64, X = hx + e, Y = hy + e, o = this.ao; for (const [u, v] of [[-X, -Y], [X, -Y], [X, Y], [-X, -Y], [X, Y], [-X, Y]]) o.a.push(cx + u * c - v * s, cy + u * s + v * c, u, v, hx, hy); }
  pv(o, x, y, z, c) { if ((o.n + 1) * 7 > o.a.length) { const a = new Float32Array(o.a.length * 2); a.set(o.a); o.a = a; } const i = o.n++ * 7; o.a[i] = x; o.a[i + 1] = y; o.a[i + 2] = z; o.a[i + 3] = c[0]; o.a[i + 4] = c[1]; o.a[i + 5] = c[2]; o.a[i + 6] = c[3]; }
  quad(o, x0, y0, x1, y1, c) { this.pv(o, x0, y0, 0, c); this.pv(o, x1, y0, 0, c); this.pv(o, x1, y1, 0, c); this.pv(o, x0, y0, 0, c); this.pv(o, x1, y1, 0, c); this.pv(o, x0, y1, 0, c); }

  // ---- sprite instances. mode: ground 1=paved 2=no snow; object 3=plant. tint: ground 1=not owned; object 1 ok ghost, 2 bad ghost, 3 highlighted
  put(b, name, x, y, z, c1, c2, mode = 0, tint = 0, dz = 0, turn = 0, up = 0) { // turn: radians between the picture and the real heading
    const s = this.atlas.sprites[name]; if (!s) { if (name && !this.miss) this.miss = {}; if (name && !this.miss[name]) { this.miss[name] = 1; } return false; }
    if (!this.tex[s.page]) return false; const i = b.slot(), o = i * 11, h = i * 22, c = i * 44, f = b.f, u = b.u16;
    f[o] = (x - y) * 48; f[o + 1] = (x + y) * 24 - z * 58.79; f[o + 2] = (x + y) * D3 + z * 0.5 + dz; f[o + 3] = s.d0; f[o + 4] = s.d1;
    u[h + 10] = s.x; u[h + 11] = s.y; u[h + 12] = s.w; u[h + 13] = s.h; b.i16[h + 14] = s.ox; b.i16[h + 15] = s.oy;
    const v = b.u8; if (c1) { v[c + 32] = c1[0]; v[c + 33] = c1[1]; v[c + 34] = c1[2]; } else v[c + 32] = v[c + 33] = v[c + 34] = 200; v[c + 35] = 128 + Math.round(clamp(turn / .2, -1, 1) * 127);
    if (c2) { v[c + 36] = c2[0]; v[c + 37] = c2[1]; v[c + 38] = c2[2]; } else v[c + 36] = v[c + 37] = v[c + 38] = 120; v[c + 39] = up;
    v[c + 40] = s.page; v[c + 41] = mode; v[c + 42] = tint; v[c + 43] = s.pal || 0; return true;
  }
  // a light set in the ground: whatever stands or rolls over it hides it
  lamp(b, x, y, z, r, col, a) { this.glow(b, x, y, z, r, col, a, 4, 0, -.02); }
  glow(b, x, y, z, r, col, a, kind = 0, ry = 0, bias = 0.25) {
    const i = b.slot(), o = i * 8, f = b.f, v = b.u8, c = i * 32 + 28; f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = r; f[o + 4] = ry || r; f[o + 5] = bias; f[o + 6] = kind; v[c] = col[0]; v[c + 1] = col[1]; v[c + 2] = col[2]; v[c + 3] = clamp(a, 0, 1) * 255;
  }
  col(h) { this._cc = this._cc || {}; return this._cc[h] || (this._cc[h] = hexU8(h || '#888888')); }

  // ---- static world, rebuilt only when the map changes
  toStand(st, x, y, d) { // does this taxiway tile lead onto a stand that way?
    const nx = x + DIR[d][0], ny = y + DIR[d][1]; if (nx < 0 || ny < 0 || nx >= N || ny >= N) return false; const o = st.objects[st.occ[ny * N + nx]]; if (!o || !ITEMS[o.type] || !ITEMS[o.type].size) return false; return o.rot === d && (standEntry(o) === y * N + x || isEven(o) && tailTiles(o, N).includes(y * N + x));
  }
  // Grass squeezed in between concrete and a road or taxiway that runs past at 45 degrees: nobody would leave a triangle of lawn there
  nooks(st, gr) {
    const K = this.nook = new Uint8Array(N * N); for (const [list, links] of [[gr.roadList, gr.roads], [gr.taxis, gr.links]]) for (const t of list) if (links[t] & 0xaa && !gr.bow.has(t)) for (const [dx, dy] of DIR) {
      const x = t % N + dx, y = (t / N | 0) + dy, i = y * N + x; if (x < 1 || y < 1 || x > N - 2 || y > N - 2 || K[i] || st.ground[i] !== G.GRASS || st.scen[i]) continue; let paved = 0, open = 0;
      for (const [ex, ey] of DIR) { const g = st.ground[(y + ey) * N + x + ex]; if (g === G.APRON || g === G.STAND || g === G.BUILDING) paved++; else if (g !== G.ROAD && g !== G.TAXI) open++; } if (paved && !open) K[i] = 1;
    }
  }
  // Where two pieces of apron meet in a step, the corner between them is cut off at 45 degrees: half a tile of the same paving. [kind, eighths] or null
  chamfer(st, x, y, turned) {
    const at = k => { const a = x + DIR[k][0], b = y + DIR[k][1]; if (a < 0 || b < 0 || a >= N || b >= N) return 0; const t = b * N + a, v = st.ground[t]; return v === G.APRON || st.under[t] ? ' atk'[st.under[t] || 1] : v === G.STAND && !turned(t) ? 's' : 0; }, S = [0, 1, 2, 3].map(at);
    if (S.filter(Boolean).length !== 2) return null; for (let k = 0; k < 4; k++) { const p = S[k], q = S[(k + 1) & 3]; if (!p || !q) continue; const n = p === 's' ? q === 's' ? 'a' : q : q === 's' || p === q ? p : 'a', j = (k + 1) & 3; return [n, [(2 * k + 7) & 7, 2 * k, (2 * j + 7) & 7, 2 * j]]; } return null;
  }
  // For each eighth of a road or taxiway tile, what lies beside it: 'a' apron, 'b' the slabs around a building, '' grass
  verge(st, x, y, kind, turned) {
    const at = (nx, ny, k) => { // null: the road or taxiway itself goes on there
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) return ''; const t = ny * N + nx, g = st.ground[t]; if (this.nook[t]) return 'a'; if (g === G.APRON) return st.look[t] === 2 ? 't' : st.look[t] === 3 ? 'k' : 'a'; if (g === kind || kind === G.ROAD && g === G.HIGHWAY) return null; if (st.under[t]) return ' atk'[st.under[t]]; if (g !== G.STAND && g !== G.BUILDING) return '';
      if (turned(t)) { for (const [dx, dy] of DIR) if (st.ground[(ny + dy) * N + nx + dx] === G.APRON) return 'a'; return ''; }
      if (g === G.STAND) return kind === G.TAXI && k >= 0 && this.toStand(st, x, y, k) ? null : 'a'; const o = st.objects[st.occ[t]]; return o && ITEMS[o.type].green ? '' : 'b';
    };
    const S = DIR.map(([dx, dy], k) => at(x + dx, y + dy, k)), C = [[1, 1], [-1, 1], [-1, -1], [1, -1]], out = []; let any = false;
    for (let o = 0; o < 8; o++) { const k = (o + 1 >> 1) & 3, c = o >> 1; let v = S[k]; if (v === null) v = S[k === c ? (c + 1) & 3 : c]; if (v === null) v = at(x + C[c][0], y + C[c][1], -1) || ''; if (v) any = true; out.push(v); } return any ? out : null;
  }
  // Stands at an angle that share their corners with a straight one. They get no slab and no lines round them: the concrete runs on from the
  // neighbours', into every bit of grass that is shut in between them, and only the way in is painted on it.
  opens(st, gr) {
    const O = this.open = new Set(); for (const id in st.objects) {
      const o = st.objects[id]; if (!isDiag(o) || !o.size || o.size === 'S' || o.kind === 'ga') continue; const Q = quartersD(o).filter(([x, y]) => x > 0 && y > 0 && x < N - 1 && y < N - 1), own = (x, y) => st.objects[st.occ[y * N + x]]; if (!Q.some(([x, y]) => { const p = own(x, y); return p && p.size && !isDiag(p); })) continue; O.add(o.id);
      const en = standEntry(o), bk = (face8(o.rot) + 4) & 7; if (en >= 0 && (gr.links[en] === 1 << bk || gr.nips.has(en))) this.nook[en] = 1; // the last bit of the way in belongs to the ramp
      const soft = (x, y) => { const g = st.ground[y * N + x]; return (g === G.GRASS || g === G.FIELD) && !st.occ[y * N + x]; }, put = (x, y) => { const t = y * N + x; if (soft(x, y) ? !st.scen[t] : st.occ[t] === o.id) this.nook[t] = 1; }; for (const [x, y] of Q) put(x, y);
      const shut = (x, y) => DIR.every(([dx, dy]) => { for (let k = 1; k < 5; k++) { const i = x + dx * k, j = y + dy * k; if (i < 0 || j < 0 || i >= N || j >= N) return false; if (!soft(i, j)) return true; } return false; });
      const x0 = Math.min(...Q.map(q => q[0])), x1 = Math.max(...Q.map(q => q[0])), y0 = Math.min(...Q.map(q => q[1])), y1 = Math.max(...Q.map(q => q[1])); for (let y = Math.max(1, y0 - 1); y <= Math.min(N - 2, y1 + 1); y++) for (let x = Math.max(1, x0 - 1); x <= Math.min(N - 2, x1 + 1); x++) if (soft(x, y) && shut(x, y)) put(x, y);
    }
  }
  // Squares that a runway or building at an angle covers only in part: with paving next to them, the paving carries on up to the edge. +1, so that plain concrete counts too
  unders(st) {
    const K = this.fill = new Uint8Array(N * N); let F = []; const slant = t => { const o = st.objects[st.occ[t]]; return !!o && (o.type === 'runway' ? o.axis > 1 : isSlant(o)) && !(ITEMS[o.type] && ITEMS[o.type].green); };
    for (let step = 0; step < 2; step++) { const G_ = []; const from = step ? F : null; const at = (t, x, y) => { for (const [dx, dy] of DIR) { const a = x + dx, b = y + dy, i = b * N + a; if (a < 0 || b < 0 || a >= N || b >= N || K[i] || !st.occ[i] || st.ground[i] === G.APRON || !slant(i)) continue; K[i] = step ? K[t] : st.under[t] > 1 ? st.under[t] + 1 : 1; G_.push(i); } };
      if (from) for (const t of from) at(t, t % N, t / N | 0); else for (let t = 0; t < N * N; t++) if (st.ground[t] === G.APRON || st.under[t]) at(t, t % N, t / N | 0); F = G_; }
  }
  // Around a curved building the slabs follow the wall. For each tile: true when it is paved all over, else the pieces to put on the grass
  curbs(st) {
    const K = this.curb = new Map(); for (const id in st.objects) { const o = st.objects[id]; if (!isArc(o)) continue; const seen = new Set(); for (const [x, y] of arcQuarters(o)) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const a = x + i, b = y + j, t = b * N + a; if (a < 0 || b < 0 || a >= N || b >= N || seen.has(t)) continue; seen.add(t); if (K.get(t) === true) continue; let n = 0; for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1], [.5, 0], [0, .5], [1, .5], [.5, 1]]) if (onCurb(o, a + u, b + v, CURB)) n++; if (n === 8) K.set(t, true); else { const l = K.get(t) || []; l.push(o); K.set(t, l); } } }
  }
  // And along the straight ones: which walls each square of grass beside them has near it
  skirts(st) {
    const K = this.skirt = new Map(), add = (x, y, w) => { if (x < 0 || y < 0 || x >= N || y >= N) return; const t = y * N + x, l = K.get(t); if (l) l.push(w); else K.set(t, [w]); };
    for (const id in st.objects) { const o = st.objects[id], I = ITEMS[o.type]; if (!I || !(I.terminal || I.concourse) || isArc(o)) continue; const dg = isDiag(o), R = dg ? [o.da, o.da + o.dA, o.db, o.db + o.dB] : [o.x, o.x + o.w, o.y, o.y + o.h], k = CURB * (dg ? Math.SQRT2 : 1);
      const seen = new Set(), at = (x, y) => { const t = y * N + x; if (seen.has(t)) return; seen.add(t); const e = 1e-6, c = dg ? [x + y, x + y + 2, y - x - 1, y - x + 1] : [x, x + 1, y, y + 1]; if (c[1] <= R[0] - k + e || c[0] >= R[1] + k - e || c[3] <= R[2] - k + e || c[2] >= R[3] + k - e) return; const p = dg ? x + y : x, q = dg ? y - x : y; add(x, y, [dg ? 1 : 0, Math.max(-2, R[0] - p), Math.min(4, R[1] - p), Math.max(-3, R[2] - q), Math.min(3, R[3] - q)]); };
      if (dg) { for (const [x, y] of quartersD(o)) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) at(x + i, y + j); } else for (let y = o.y - 1; y <= o.y + o.h; y++) for (let x = o.x - 1; x <= o.x + o.w; x++) at(x, y); }
  }
  isRwy(st, x, y) { const o = st.objects[st.occ[y * N + x]]; return !!o && o.type === 'runway'; }
  rebuild(st, game) { const w = this.paver.wipes; this.lay(st, game); if (this.paver.full || this.paver.wipes !== w) { if (this.paver.full) this.paver.reset(); this.paver.full = false; this.lay(st, game); this.paver.full = false; } }   // the paint box ran out half way: once more from the start
  lay(st, game) {
    const gr = this.gr = graphOf(game), pr = this.paver.roads(st, gr); this.nooks(st, gr); this.opens(st, gr); this.curbs(st); this.skirts(st); this.unders(st); const turned = t => { const o = st.objects[st.occ[t]]; return !!o && isSlant(o); };
    const g = this.ground, S = this.stat, sh = this.gshadow, L = this.glowS; g.reset(); S.reset(); sh.reset(); L.reset(); this.poolS.reset(); this.ao.a = []; this.ao.dirty = true;
    const vale = this.peaks.sync(st), high = (x, y) => vale && tooSteep(st, x, y); if (vale) this.peaks.trees(st, (n, x, y, z) => this.put(S, n, x, y, z, null, null, 3, 0));
    const H = (x, y) => st.height[y * (N + 1) + x], own = (x, y) => { const px = Math.floor((x - BORDER) / PARCEL), py = Math.floor((y - BORDER) / PARCEL); return px >= 0 && py >= 0 && px < 5 && py < 5 && st.owned[py * 5 + px]; };
    const road = (x, y) => { if (x < 0 || y < 0 || x >= N || y >= N) return false; const t = st.ground[y * N + x]; return t === G.ROAD || t === G.HIGHWAY; };
    const roadTo = (x, y, d) => { const nx = x + DIR[d][0], ny = y + DIR[d][1]; if (road(nx, ny)) return true; return false; };
    const over = [], plain = (i, x, y, un) => { let m = 0; for (let k = 0; k < 4; k++) if (gr.roads[i] >> k * 2 & 1 || roadTo(x, y, k) && st.ground[(y + DIR[k][1]) * N + x + DIR[k][0]] === G.HIGHWAY) m |= 1 << k; over.push(['g_road_' + m, x, y, un, 1]); };
    for (let q = 0; q < N * 2 - 1; q++) for (let x = Math.max(0, q - N + 1); x <= Math.min(q, N - 1); x++) {
      const y = q - x, i = y * N + x, t = st.ground[i], a = H(x, y), b = H(x + 1, y), c = H(x + 1, y + 1), d = H(x, y + 1), lo = Math.min(a, b, c, d), z = lo * STEP, h = hash(x, y), un = own(x, y) ? 0 : 1;
      if (high(x, y)) { if (t === G.HIGHWAY) this.put(g, 'g_hwy_0', x, y, 0, null, null, 1, 0); continue; } // the net of peaks.js lies here
      if (a !== lo || b !== lo || c !== lo || d !== lo) { this.put(g, 'slope_' + (a > lo ? 1 : 0) + (b > lo ? 1 : 0) + (c > lo ? 1 : 0) + (d > lo ? 1 : 0), x, y, z, null, null, 0, un); }
      else if (t === G.WATER) { let m = 0; for (let k = 0; k < 4; k++) { const nx = x + DIR[k][0], ny = y + DIR[k][1]; if (nx >= 0 && ny >= 0 && nx < N && ny < N && st.ground[ny * N + nx] !== G.WATER) m |= 1 << k; } this.put(g, 'g_water_' + h % 4, x, y, z, null, null, 5, un); if (m) over.push(['g_shore_' + m, x, y, un, 0]); }
      else if (t === G.FIELD) this.put(g, 'g_field_' + hash(Math.floor(x / 6), Math.floor(y / 5)) % 6, x, y, z, null, null, 6, un);
      else if (t === G.HIGHWAY) this.put(g, y > 0 && st.ground[i - N] === G.ROAD ? 'g_hwy_j' : 'g_hwy_0', x, y, z, null, null, 1, 0);
      else if (st.under[i] && t !== G.APRON) { const u = st.under[i]; this.put(g, u > 1 ? this.paver.finish(u, x, y, 15) : 'g_apron_' + h % 4, x, y, z, null, null, 1, un); if (t === G.ROAD && !pr.only.has(i)) plain(i, x, y, un); } // laid underneath
      else if (st.look[i] > 1) { const lk = st.look[i]; let m = 15; if (lk === 4) { m = 0; for (let k = 0; k < 4; k++) if (st.look[(y + DIR[k][1]) * N + x + DIR[k][0]] === 4) m |= 1 << k; this.put(g, 'g_grass_' + h % 8, x, y, z, null, null, 0, un); } this.put(g, this.paver.finish(lk, x, y, m), x, y, z, null, null, lk < 4 ? 1 : 0, un); }
      else if (this.fill[i] > 1) this.put(g, this.paver.finish(this.fill[i] - 1, x, y, 15), x, y, z, null, null, 1, un);
      else if (t === G.APRON || this.nook[i] || this.fill[i]) this.put(g, 'g_apron_' + h % 4, x, y, 0, null, null, 1, 0);
      else if (gr.bow.has(i) && DIR.some(([dx, dy]) => st.ground[(y + dy) * N + x + dx] === G.APRON)) { this.put(g, 'g_grass_' + h % 8, x, y, z, null, null, 0, un); const n = this.paver.curb(gr.bow.get(i), x, y, true); if (n) this.put(g, n, x, y, z, null, null, 1, un); }
      else if (this.curb.has(i) && t !== G.STAND && (t !== G.ROAD || gr.bow.has(i)) && t !== G.TAXI) { const m = this.curb.get(i); if (m === true) this.put(g, 'g_base', x, y, 0, null, null, 1, 0); else { this.put(g, t === G.APRON ? 'g_apron_' + h % 4 : 'g_grass_' + h % 8, x, y, z, null, null, t === G.APRON ? 1 : 0, un); for (const o of m) { const n = this.paver.curb(o, x, y); if (n) this.put(g, n, x, y, z, null, null, 1, un); } const v = gr.bow.has(i) ? this.verge(st, x, y, t, turned) : null; if (v) for (let o = 0; o < 8; o++) if (v[o]) this.put(g, 'g_wedge_' + v[o] + o, x, y, z, null, null, 1, un); /* where it runs on along a straight front */ } }
      else if ((t === G.BUILDING || t === G.STAND) && turned(i)) { let ap = 0; for (let k = 0; k < 4; k++) if (st.ground[(y + DIR[k][1]) * N + x + DIR[k][0]] === G.APRON) ap++; if (ap) this.put(g, 'g_apron_' + h % 4, x, y, 0, null, null, 1, 0); else this.put(g, 'g_grass_' + h % 8, x, y, 0, null, null, 0, 0); }
      else if (t === G.BUILDING) { const o = st.objects[st.occ[i]], gn = o && (ITEMS[o.type].green || isGaRamp(o)); if (o && ITEMS[o.type].still) this.put(g, 'g_apron_' + h % 4, x, y, 0, null, null, 1, 0); else this.put(g, gn ? 'g_grass_' + h % 8 : 'g_base', x, y, 0, null, null, gn ? 0 : 1, 0); }
      else if (t !== G.STAND) {
        const m = t === G.ROAD && !gr.bow.has(i) || t === G.TAXI ? this.verge(st, x, y, t, turned) : null, k0 = m && m[0], full = k0 && m.every(k => k === k0) && k0 !== 't' && k0 !== 'k'; // concrete right up to the kerb wherever there is concrete next door
        if (full) this.put(g, k0 === 'b' ? 'g_base' : 'g_apron_' + h % 4, x, y, z, null, null, 1, un);
        else { this.put(g, 'g_grass_' + h % 8, x, y, z, null, null, 0, un); if (t === G.GRASS && !st.scen[i] && !st.occ[i]) { const f = this.chamfer(st, x, y, turned); if (f) for (const o of f[1]) this.put(g, 'g_wedge_' + f[0] + o, x, y, z, null, null, 1, un); } if (m) for (let o = 0; o < 8; o++) if (m[o]) this.put(g, 'g_wedge_' + m[o] + o, x, y, z, null, null, 1, un); }
        if (t === G.ROAD && !pr.only.has(i)) plain(i, x, y, un);
      }
      if (this.skirt.has(i) && z === 0 && (t === G.GRASS || t === G.FIELD || t === G.BUILDING && turned(i))) { const n = this.paver.skirt(this.skirt.get(i)); if (n) this.put(g, n, x, y, z, null, null, 1, un); }
      const s = st.scen[i]; if (s) { const zz = (a + b + c + d) / 4 * STEP, pl = s <= 12 || s >= 43; this.put(S, 's_' + s, x, y, zz, null, null, pl ? 3 : 4, 0); if (zz === 0) this.put(sh, 's_' + s + '~s', x, y, 0); }
    }
    for (const id in st.objects) if (isDiag(st.objects[id]) && !this.open.has(+id)) this.turnedGround(st.objects[id], g, true);
    for (const [n, x, y] of pr.tiles) this.put(g, n, x, y, 0, null, null, 1, 0);
    for (const [n, x, y, un, m] of over) this.put(g, n, x, y, 0, null, null, m, un);
    this.rwL = []; for (const id in st.objects) if (st.objects[id].type === 'runway' && this.rwL.length < 12) this.rwL.push(+id);
    const pv = this.paver.build(st, gr, this.open); for (const [n, x, y, rw] of pv.tiles) this.put(g, n, x, y, 0, null, null, rw ? this.rwMode(rw) : 1, 0);
    const all = (x, y, f) => f(x, y) && f(x - 1, y) && f(x, y - 1) && f(x - 1, y - 1), isR = (x, y) => st.ground[y * N + x] === G.ROAD;
    for (let y = 1; y < N; y++) for (let x = 1; x < N; x++) { if (all(x, y, isR)) this.put(g, 'g_road_fill', x - .5, y - .5, 0, null, null, 1, 0); }
    if (!vale) for (let x = 0; x < N; x++) { this.put(g, 'edge_y_' + hash(x, 7) % 3, x, N - 1, 0, null, null, 2, 0); this.put(g, 'edge_x_' + hash(x, 9) % 3, N - 1, x, 0, null, null, 2, 0); }
    const rws = Object.values(st.objects).filter(o => o.type === 'runway').sort((a, b) => a.len - b.len || b.id - a.id); this.rws = rws; for (const o of rws) this.addRunway(o, g, this.under(o)); // where two cross, the longest one keeps its paint
    for (let i = 0; i < rws.length; i++) for (let j = 0; j < i; j++) if (rws[i].axis !== rws[j].axis && this.under(rws[j], rws[i]).length) for (const [n, x, y] of this.paver.crossing(rws[i], rws[j])) this.put(g, n, x, y, 0, null, null, this.rwMode(rws[i]), 0);
    for (const id in st.objects) if (st.objects[id].type !== 'runway') this.addObject(st, st.objects[id]);
    for (const L of game._links || []) this.addLink(st, L, this.stat, this.gshadow);
    this.tied = new Set(); for (const id in st.objects) if (/^term_[sm]$/.test(st.objects[id].type)) this.knots(st, st.objects[id]);
    this.grS = gr; this.pools(st, road);
    if (!era.dirt) { for (const [x, y] of pv.lights) this.lamp(L, x, y, 0.03, 5, [70, 120, 255], .85);
    for (const [x, y, q] of pv.mid) this.lamp(L, x, y, .03, 5, q ? [255, 190, 50] : [50, 255, 130], .85);
    for (const [x, y, u, v] of pv.holds) for (const k of [-.45, .45]) this.lamp(L, x + u * .22 - v * k, y + v * .22 + u * k, .05, 6, [255, 190, 60], .9);
    for (const q of game._signs || []) { const n = this.paver.sign(q.seg, q.d & 1 ? 2 : q.d & 2 ? 1 : 0); if (n) this.put(S, n, q.x, q.y, 0, null, null, 0, 0); } }
    for (const id in st.objects) { const o = st.objects[id]; if (o.type === 'runway') this.rwyLights(o, L, st); }
    this.apms = Object.values(st.objects).filter(o => o.type === 'apm'); this.stills = []; for (const id in st.objects) { const o = st.objects[id], I = ITEMS[o.type]; if (I && I.still) this.stills.push(o); } this.shown = [...this.tied, ...new Set(this.stills.map(o => ITEMS[o.type].still)), ...new Set(Object.values(st.objects).map(housed).filter(o => this.late(o)).map(picOf))];
    this.paver.sync(this); this.laid = (this.laid || 0) + 1; this.rev = st.mapRev; this.owned = null; this.gridRev = -1;
  }
  // what lamps throw on the ground at night, and the contact shade around buildings
  pools(st, road) {
    const P = this.poolS, WARM = [255, 180, 98], at = (x, y) => st.ground[y * N + x];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const t = at(x, y); if (t === G.ROAD || t === G.HIGHWAY) this.street(st, x, y, t, P, WARM); else if (t === G.APRON && x % 3 === 1 && y % 3 === 1) this.glow(P, x + .5, y + .5, 0, 170, WARM, .5, 2, 85); }
    for (const id in st.objects) { const o = st.objects[id], I = ITEMS[o.type]; if (!I || o.type === 'runway') continue; const [x, y] = centreOf(o), dg = isDiag(o), F = dg ? frameOf(o) : null, w = dg ? o.dA * .7071 : o.w, h = dg ? o.dB * .7071 : o.h, stand = I.cat === 'stands';
      if (stand) { const k = Math.max(w, h), r = k * 62; if (k > 1.5) this.glow(P, x, y, 0, r * 1.05, WARM, .24, 2, r * .52); continue; }
      if (o.type === 'letters' || I.lane) continue; if (isArc(o)) { const n = 6, W = ARC[o.type][1] - ARC[o.type][0]; for (let i = 0; i < n; i++) { const a = (o.rot + (i + .5) / n) * Math.PI / 4, p = arcPoint(o, (i + .5) / n, .5), l = Math.hypot(p[0] - o.ax, p[1] - o.ay) * Math.PI / 8 / n; this.aoBox(p[0], p[1], W / 2 - .06, l * 1.1, Math.cos(a), Math.sin(a)); } for (const q of [.2, .8]) { const p = arcPoint(o, q, .5); this.glow(P, p[0], p[1], 0, (W + 4) * 30 + 40, WARM, .4, 2, (W + 4) * 15); } continue; } const green = I.green; if (I.still) { if (w > 1) this.glow(P, x, y, 0, w * 62, WARM, .24, 2, w * 31); continue; } if (!green) { const c = dg ? Math.SQRT1_2 : 1, s = dg ? Math.SQRT1_2 : 0; this.aoBox(x, y, w / 2 - .06, h / 2 - .06, c, s); }
      const r = (w + h) * 48 * .62 + 40; this.glow(P, x, y, 0, r, WARM, green ? .22 : .46, 2, r * .5); }
  }
  // A street lamp every other tile of straight road (every third along the highway), now on this side and now on that, and the light it throws.
  street(st, x, y, t, P, col) {
    if (era.dirt) return;
    const at = (a, b) => a >= 0 && b >= 0 && a < N && b < N ? st.ground[b * N + a] : -1, gr = this.grS, i = y * N + x; let d = -1, n = 0; if (t === G.HIGHWAY) { const al = at(x - 1, y) === t && at(x + 1, y) === t; if (!al && !(at(x, y - 1) === t && at(x, y + 1) === t)) return; if ((al ? [at(x, y - 1), at(x, y + 1)] : [at(x - 1, y), at(x + 1, y)]).includes(G.ROAD)) return; d = al ? 0 : 1; n = al ? x : y; } else { const l = gr.roads[i]; if (gr.bow && gr.bow.has(i)) return; if (l === 17) { d = 0; n = x; } else if (l === 68) { d = 1; n = y; } else if (l === 34) { d = 2; n = x; } else if (l === 136) { d = 3; n = x; } else return; if (d < 2 && (d ? [at(x - 1, y), at(x + 1, y)] : [at(x, y - 1), at(x, y + 1)]).includes(G.HIGHWAY)) return; }
    const hw = t === G.HIGHWAY, e = hw ? 3 : 2; if (n % e !== 1) return; const o = hw ? .5 : .4, k = n % (2 * e) === 1 ? 1 : -1, v = [[0, 1], [1, 0], [-.707, .707], [.707, .707]][d], px = x + .5 + v[0] * o * k, py = y + .5 + v[1] * o * k, r = d === 0 ? k > 0 ? 3 : 1 : d === 1 ? k > 0 ? 2 : 0 : d === 2 ? k > 0 ? 0 : 2 : k > 0 ? 2 : 0;
    this.put(this.stat, 'street_r' + r, px - .5, py - .5, 0, null, null, 0, 0); this.put(this.gshadow, 'street_r' + r + '~s', px - .5, py - .5, 0); this.glow(P, px - v[0] * k * .3, py - v[1] * k * .3, 0, hw ? 124 : 92, col, .62, 2, hw ? 62 : 46); this.glow(P, px - v[0] * k * .145, py - v[1] * k * .145, .49, 15, [255, 196, 120], 1, 2, 12); // and the lamp itself
  }
  // the two colours of a building: what the player chose, else what it came in
  tins(o) { const m = this.atlas.meta[o.type], T = m && m.paint, own = this.own, c = o.c || (own && ITEMS[o.type] && (ITEMS[o.type].kind === 'base' || o.type === 'lounge') ? [own.c1, own.c2] : ['', '']); return T ? [this.col(c[0] || T[0]), this.col(c[1] || T[1])] : [null, null]; }
  // the piece of building in the corner between a straight wing and one at an angle, in the colours of the wing it goes with
  addLink(st, L, S, sh, tint = 0) { const o = [L.a, L.b].map(i => st.objects[i]).find(o => o && (L.m === 'link' ? /^concourse(_l)?$/.test(o.type) : /_s$/.test(o.type))), n = L.m + '_r' + L.k; if (L.j) { if (L.s) { const p = st.objects[L.w], k = L.s.m + '_r' + L.s.r, [a, b] = this.tins({ type: L.s.m, c: p && p.type !== 'apm' && p.c }); for (const [x, y] of L.s.more ? [[L.s.x, L.s.y], L.s.more] : [[L.s.x, L.s.y]]) { this.put(S, k, x, y, 0, a, b, tint ? 0 : 4, tint); if (sh) this.put(sh, k + '~s', x, y, 0); } } return; } const [t1, t2] = this.tins({ type: L.m, c: o && o.c }); this.put(S, n, L.x, L.y, 0, t1, t2, tint ? 0 : 4, tint); if (sh) this.put(sh, n + '~s', L.x, L.y, 0); if (L.s) { const k = L.s.m + '_r' + L.s.r, [a, b] = this.tins({ type: L.s.m, c: o && o.c }); this.put(S, k, L.s.x, L.s.y, 0, a, b, tint ? 0 : 4, tint); if (sh) this.put(sh, k + '~s', L.s.x, L.s.y, 0); } }
  // the pavilion where a wing joins the end of a terminal
  knots(st, o) {
    for (const e of wingEnds(st.objects, o)) { const k = 'knot_' + o.type[5] + e, n = k + '_r' + (o.rot || 0); this.tied.add(n); if (!this.ready(n)) continue; const [t1, t2] = this.tins({ type: k, c: o.c }), [x, y] = isDiag(o) ? centreOf(o) : [o.x, o.y]; this.put(this.stat, n, x, y, 0, t1, t2, 4, 0); this.put(this.gshadow, n + '~s', x, y, 0); }
  }
  // buildings whose pictures come along when the first one is built
  late(o) { const s = this.atlas.sprites[picOf(o)]; return !!s && this.atlas.pages[s.page][4] === 2; }
  // The train of the concourses: out of the tunnel at one end of the station, a while at the platform, and down the other side.
  trains(st, D) {
    const L = this.apms; if (!L || L.length < 2 || !this.ready('apm')) return; for (const o of L) { const [cx, cy] = centreOf(o); if (!o.ok || !this.seen(cx, cy, 0)) continue; const dg = isDiag(o), long = dg ? o.dA > o.dB : o.w > o.h, a = (long ? 0 : Math.PI / 2) + (dg ? Math.PI / 4 : 0);
      const T_ = st.time / 60 + o.id * .37, n = Math.floor(T_), p = T_ - n, w = n & 1 ? -1 : 1, off = p < .25 ? -19.5 * (1 - p / .25) ** 2 : p < .6 ? 0 : p < .85 ? 19.5 * ((p - .6) / .25) ** 2 : 99; if (off > 19) continue; const d = off * w * (dg ? .943 : 1) / 18, [c1, c2] = this.tins({ type: 'apmcar', c: o.c });
      this.put(D, 'apmcar_r' + ((long ? 0 : 2) + (dg ? 1 : 0)), cx + Math.cos(a) * d, cy + Math.sin(a) * d, (7.55 - .22 * Math.max(0, Math.abs(off) - 5)) / 18, c1, c2); }
  }
  addObject(st, o, g = this.ground, S = this.stat, sh = this.gshadow, tint = 0) {
    if (this.late(o) && !this.ready(picOf(o))) return; if (o.type === 'runway') return this.addRunway(o, g); if (o.wk) { const F = frameOf(o), f = (face8(o.rot) + [0, 0, 1, 7][o.wk]) & 7, n = 'walk_' + o.size.toLowerCase() + '_r' + f, k = o.size === 'L' ? 1.25 : .806, D = D8[f], l = Math.hypot(...D), u = D[0] / l, v = D[1] / l; for (let i = 0; i < (o.wl || 1); i++) { const x = F.cx + F.ux * F.n / 2 + (F.uy - v) * k + u * i * .85, y = F.cy + F.uy * F.n / 2 - (F.ux - u) * k + v * i * .85; this.put(S, n, x, y, 0, null, null, tint ? 0 : 4, tint); if (sh) this.put(sh, n + '~s', x, y, 0); } }
    if (isArc(o)) { const n = o.type + '_r' + o.rot, [t1, t2] = this.tins(o); this.put(S, n, o.ax, o.ay, 0, t1, t2, tint ? 0 : 4, tint); if (sh) this.put(sh, n + '~s', o.ax, o.ay, 0); return; }
    if (o.par) return; if (o.type === 'letters') { const C = o.c && o.c[0] || '#f3f0e6'; for (const [n, x, y] of this.paver.letters(o, st.icao, C)) this.put(g || this.ghostG, n, x, y, 0, null, null, 1, 0); if (!g && this.paver.dirty.length) this.paver.sync(this); return; }
    if (isGaRamp(o)) { for (const [n, x, y] of this.paver.ramp(o)) this.put(g || this.ghostG, n, x, y, 0, null, null, 1, 0); if (!g && this.paver.dirty.length) this.paver.sync(this); if (o.type !== 'school') return; o = schoolHouse(o); if (g && !this.ready(picOf(o))) return; }
    if (isDiag(o)) { const I = ITEMS[o.type]; if (!I) return; if (I.cat === 'stands') { if (g) this.turnedGround(o, g); return; } const [x, y] = centreOf(o), n = facing(o), [t1, t2] = this.tins(o); this.put(S, n, x, y, 0, t1, t2, tint ? 0 : 4, tint); if (sh) this.put(sh, n + '~s', x, y, 0); return; }
    if (ITEMS[o.type] && ITEMS[o.type].still) return this.standing(o, S, tint);
    const it = ITEMS[o.type]; if (!it) return; const r = it.rots === 1 ? 0 : it.rots === 2 ? o.rot % 2 : o.rot;
    if (it.cat === 'stands') { this.put(g, spot(o), o.x, o.y, 0, null, null, 1, 0); return; }
    if (g) for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) if (!it.lane || (o.rot & 1 ? i : j) !== 1) this.put(g, it.green ? 'g_grass_' + (i + j) % 8 : 'g_base', o.x + i, o.y + j, 0, null, null, it.green ? 0 : 1, 0); const [t1, t2] = this.tins(o);
    this.put(S, facing(o, r), o.x, o.y, 0, t1, t2, tint ? 0 : 4, tint); if (sh) this.put(sh, facing(o, r) + '~s', o.x, o.y, 0);
  }
  // An airplane that is there for show. Its picture page may still be on the way: then the map is laid again as soon as it is here.
  standing(o, S, tint) {
    const t = ITEMS[o.type].still, x = o.x + o.w / 2, y = o.y + o.h / 2, k = o.hd & 7, c = o.c || showColours(t, o.id || 0); if (!this.ready(t)) return; this.put(S, t + '@' + k * 4, x, y, 0, this.col(c[0]), this.col(c[1]), 0, tint);
    const pr = PROPS[t], A = this.atlas.meta[t].anchors, a = k * Math.PI / 4, ch = Math.cos(a), sh = Math.sin(a); if (pr) for (let i = 0; i < 4; i++) { const q = A['prop' + i]; if (!q) break; this.put(S, `prop${pr}@${k * 4}f3`, x + (q[0] * ch - q[1] * sh) / 18, y + (q[0] * sh + q[1] * ch) / 18, q[2] / 18, null, null, 0, tint, .02); }
  }
  // the ground under something turned 45 degrees: a stand's own paint, or paving that reaches out to the road in front of a terminal
  turnedGround(o, g, under) {
    const I = ITEMS[o.type], stand = I.cat === 'stands'; if (o.par || !(stand && !isGaRamp(o) || I.terminal || I.concourse)) return; /* the others bring their own ground */ if (stand && !under) { const F = frameOf(o); this.put(g, this.open && this.open.has(o.id) ? 'g_open_' + (o.size === 'L' ? 'l' : 'm') + '_r' + o.rot : (o.type === 'ramp_m' && o.dA === 3 ? 'g_ramp3_r' : 'g_' + (o.type === 'ramp_l' ? 'ramp_m' : o.type) + '_r') + o.rot, F.cx - F.ux * F.n / 2, F.cy - F.uy * F.n / 2, 0, null, null, 1, 0); return; }
    // the concrete behind the tails is there where a taxiway runs along them, each half by itself; a single way in stands on its own
    const k = (o.rot + (stand ? 2 : 0)) & 3, en = stand ? standEntry(o) : -1, L = en >= 0 && this.gr && this.gr.links[en] || 0, f8 = face8(o.rot), side = stand ? [2, 6].filter(d => L >> ((f8 + d) & 7) & 1).map(d => { const D = D8[(f8 + d) & 7]; return Math.sign(k & 1 ? D[0] + D[1] : D[1] - D[0]); }) : [-1, 1], m0 = k & 1 ? o.da + o.dA / 2 : o.db + o.dB / 2;
    const past = (a, b) => { if (stand || !this.gr || !this.gr.sweeps) return false; const f = k & 1 ? (k === 1 ? b >= o.db + o.dB : b < o.db) : k === 0 ? a >= o.da + o.dA : a < o.da; if (!f) return false; const x = (a - b) / 2, y = (a + b + 1) / 2, D = D8[f8]; let p = null, d = .8; for (const w of this.gr.sweeps.ramps) for (const q of w.pts) { const l = Math.hypot(q[0] - x, q[1] - y); if (l < d) { d = l; p = q; } } return !!p && (p[0] - x) * D[0] + (p[1] - y) * D[1] < .05; }; // over the road from the building
    const e = I.terminal || side.length ? 1 : 0; // one step further out: the pavement before the doors, or the concrete behind the tails
    for (let a = o.da - (k === 2 ? e : 0); a < o.da + o.dA + (k === 0 ? e : 0); a++) for (let b = o.db - (k === 3 ? e : 0); b < o.db + o.dB + (k === 1 ? e : 0); b++) if (!stand || a >= o.da && a < o.da + o.dA && b >= o.db && b < o.db + o.dB || side.includes((k & 1 ? a : b) < m0 ? -1 : 1)) if (!past(a, b)) this.put(g, 'g_turn_' + hash(a, b) % 3, (a - b - .5) / 2, (a + b + .5) / 2, 0, null, null, 1, 0);
  }
  rwMode(o) { const i = this.rwL ? this.rwL.indexOf(o.id) : -1; return i < 0 ? 1 : 8 + i; }
  // the stretches of a runway that lie under a longer one: [from, to] along it
  under(o, only) {
    const out = [], A = AXIS[o.axis].u, a = rwOrg(o); for (const r of this.rws) { if (r === o || only && r !== only || r.axis === o.axis || r.len < o.len || r.len === o.len && r.id > o.id) continue; const B = AXIS[r.axis].u, b = rwOrg(r), sin = A[0] * B[1] - A[1] * B[0], cos = Math.abs(A[0] * B[0] + A[1] * B[1]), dx = b[0] - a[0], dy = b[1] - a[1], p = (dx * B[1] - dy * B[0]) / sin, q = (dx * A[1] - dy * A[0]) / sin, h = (1.5 + 1.5 * cos) / Math.abs(sin); if (p > -h && p < o.len + h && q > -h && q < r.len + h) out.push([p - h, p + h]); } return out;
  }
  // a spot for the windsock: on grass beside the runway, near its middle
  sockAt(st, o) {
    const free = (x, y) => [[-.35, -.35], [.35, -.35], [-.35, .35], [.35, .35], [0, 0]].every(([a, b]) => { const i = Math.floor(x + a), j = Math.floor(y + b); return i >= 0 && j >= 0 && i < N && j < N && (st.ground[j * N + i] === G.GRASS || st.ground[j * N + i] === G.FIELD); });
    for (let k = 0; k < o.len / 2 - 2; k++) for (const s of k ? [k, -k] : [0]) for (const c of [-1.6, 1.6]) { const L = c * (o.axis > 1 ? 1.45 : 1.25), p = rwPoint(o, o.len / 2 + .5 + s, L); if (free(p[0], p[1])) return p; } return null;
  }
  addRunway(o, g, un = []) {
    const sx = (o.names || AXIS[o.axis].names).map(n => n.slice(2)), hid = (a, b) => un.some(([p, q]) => a < q - .05 && b > p + .05), L0 = o.len, off = [0, 1].map(e => { let k = 0; for (let n = 0; n < 3; n++) for (const [p, q] of un) { const a = e ? L0 - q : p, b = e ? L0 - p : q; if (a < k + (sx[e] ? 2.9 : 1.95) && b > k) k = Math.ceil(b); } return k > L0 * .4 ? -1 : k; }); // paint that would be cut in two moves up to where the runway is clear
    const md = this.rwMode(o), L = o.len, nm = o.names || AXIS[o.axis].names, sfx = [nm[0].slice(2), nm[1].slice(2)];
    if (o.axis > 1) { // on the diagonal: bare pavement step by step, then the paint at its true distance from each end
      const S2 = Math.SQRT2, b = `g_rwd_${o.axis}_`, m = `g_rwo_${o.axis}_`; for (let k = 0; k < o.n; k++) { const p = k * S2, c = p + S2 / 2, e = Math.min(c, L - c), [x, y] = rwPoint(o, p); this.put(g, b + (e < 2.4 ? 'e' : e < 8.3 ? 't' : 'd' + k % 3), x, y, 0, null, null, md, 0); }
      for (const e of [0, 1]) { const q = e ? '_hi' : '_lo', at = (k, n) => { const [x, y] = rwPoint(o, e ? L - k - 1 : k); this.put(g, m + n + q, x, y, 0, null, null, md, 0); }; at(0, 'thr'); if (nm[e].slice(0, 2) === AXIS[o.axis].names[e]) at(1, 'num'); else this.digits(o, e, nm[e].slice(0, 2), 0, g, md); if (sfx[e]) at(2, 'l' + sfx[e]); at(6, 'aim'); if (L >= 16) { at(4, 'tdz'); at(7, 'tdz'); } }
      return;
    }
    const own0 = nm[0].slice(0, 2) === AXIS[o.axis].names[0], own1 = nm[1].slice(0, 2) === AXIS[o.axis].names[1]; this.later = []; const n = L, p = `g_rwy_${o.axis}_`, base = o.axis ? ['n18', 'n36'] : ['n09', 'n27'];
    for (let k = 0; k < n; k++) {
      let t = 'c' + k % 2, e = n - 1 - k; const i = off[0] < 0 ? 99 : k - off[0], j = off[1] < 0 ? 99 : e - off[1];
      if (i === 0) t = 'thr_lo'; else if (j === 0) t = 'thr_hi'; else if (i === 1) { if (own0) t = base[0]; else this.later.push([0, k]); } else if (j === 1) { if (own1) t = base[1]; else this.later.push([1, n - 1 - k]); } else if (hid(k, k + 1) || i < 3 && off[0] > 0 || j < 3 && off[1] > 0 ? !(i === 2 && sfx[0] || j === 2 && sfx[1]) : false) ; else if (i === 2 && sfx[0]) t = 'l' + sfx[0] + '_lo'; else if (j === 2 && sfx[1]) t = 'l' + sfx[1] + '_hi'; else if (n >= 16 && (k === 4 || k === 7)) t = 'tdz_lo'; else if (n >= 16 && (e === 4 || e === 7)) t = 'tdz_hi'; else if (k === 6) t = 'aim_lo'; else if (e === 6) t = 'aim_hi';
      if (o.axis) this.put(g, p + t, o.x, o.y + k, 0, null, null, md, 0); else this.put(g, p + t, o.x + k, o.y, 0, null, null, md, 0);
    }
    for (const e of [0, 1]) if (off[e] > 0) { const v = Math.min(...un.map(([p, q]) => e ? L0 - q : p)) + .64; if (v > .4) for (const [t, x, y] of this.paver.arrow(o, e, v)) this.put(g, t, x, y, 0, null, null, md, 0); } // the threshold is displaced past a crossing
    for (const [e, k] of this.later) this.digits(o, e, nm[e].slice(0, 2), k - 1, g, md);
  }
  // a number no ready-made picture has, painted digit by digit: e the end it is read from, k how far in from it
  digits(o, e, txt, k, g, md) {
    const A = AXIS[o.axis].u, s = e ? -1 : 1, U = [A[0] * s, A[1] * s], R = [-U[1], U[0]], [cx, cy] = rwPoint(o, e ? o.len - 1.45 - k : 1.45 + k), x0 = Math.floor(cx - 1.1), y0 = Math.floor(cy - 1.1);
    for (let y = y0; y <= cy + 1.1; y++) for (let x = x0; x <= cx + 1.1; x++) { const n = this.paver.digit(txt, cx - x, cy - y, U, R); if (n) this.put(g, n, x, y, 0, null, null, md, 0); }
  }
  rwyLights(o, L, st) {
    // lights and aerials stand on open ground only, never on another runway, a taxiway, a road or a building
    const open = (a, c, m) => { for (const da of [-m, m]) for (const dc of [-m, m]) { const [x, y] = rwPoint(o, a + da, c - 1.5 + dc), i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= N || j >= N) return false; const t = st.ground[j * N + i]; if (t !== G.GRASS && t !== G.FIELD) return false; } return true; };
    const S = this.stat, n = o.len, at = (a, c) => rwPoint(o, a, c - 1.5), X = this.rws.filter(r => r.axis !== o.axis), clear = (x, y) => !X.some(r => Math.abs(rwLat(r, x, y)) < 1.62 && rwAlong(r, x, y) > .05 && rwAlong(r, x, y) < r.len - .05);
    if (o.ils) for (const e of [0, 1]) { if (![.6, 1.5, 2.4].every(c => open(e ? n + .9 : -.9, c, .15))) continue; const [x, y] = at(e ? n + .4 : -1.4, 0); this.put(S, 'ils_loc_' + o.axis, x, y, 0); }
    if (!o.lights) return; const W = [255, 236, 190], R = [255, 60, 40];
    for (let k = 1; k < n; k++) for (const c of [0.6, 2.4]) { const [x, y] = at(k, c); if (clear(x, y)) this.lamp(L, x, y, .03, 8, W, 1); }
    { const T = this.thr || (this.thr = new Map()), l = []; for (let c = .74; c < 2.3; c += .25) for (const e of [0, 1]) { const [x, y] = at(e ? n - .08 : .08, c); if (clear(x, y)) l.push([x, y, e]); } T.set(o.id, l); } // green or red: see dynamic()
    for (const e of [0, 1]) for (let k = 0; k < 4; k++) { const a = e ? n + .9 + k * .8 : -.9 - k * .8, bar = k === 2 ? [.9, 1.2, 1.5, 1.8, 2.1] : [1.35, 1.5, 1.65]; if (!bar.every(c => open(a, c, .3))) break; for (const c of bar) { const [x, y] = at(a, c); this.lamp(L, x, y, .05, 5, W, .9); } } // the approach row stops where something is in the way
    for (const e of [0, 1]) {   // PAPI on the pilot's left: two white outboard, two red next to the runway
      const far = (e === 1) === (o.axis !== 1), k = [0, 1, -1, 2, -2, 3].find(k => [.25, .75].every(d => open(e ? n - 6.5 - k : 6.5 + k, far ? 3 + d : -d, .2))); if (k === undefined || n < 13 + k) continue; const [x, y] = at(e ? n - 7 - k : 6 + k, far ? 2.36 : -.36), nm = 'papi_' + o.axis + (far ? 'm' : ''); this.put(S, nm, x, y, 0); this.put(this.gshadow, nm + '~s', x, y, 0);
      for (let i = 0; i < 4; i++) { const d = .144 + i * .239, [a, b] = at(e ? n - 6.5 - k : 6.5 + k, far ? 2.36 + d : .64 - d); this.lamp(L, a, b, .06, 5, i < 2 ? R : W, 1); }
    }
  }

  // ---- camera helpers
  resize() {
    const r = { width: view.W || 1, height: view.H || 1 }, dpr = Math.min(window.devicePixelRatio || 1, this.dprCap), w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (w !== this.view.w || h !== this.view.h || dpr !== this.view.dpr) { const k = dpr / this.view.dpr; if (this.view.w > 1) this.cam.s = clamp(this.cam.s * k, this.minS, this.maxS); this.view = { w, h, dpr }; this.cv.width = w; this.cv.height = h; }
    this.minS = this.peaks.name ? clamp(.17 * dpr, .17, .4) : clamp(0.24 * dpr, 0.24, 0.5); /* between mountains one may stand further back */ this.maxS = 2.4 * dpr;
  }
  toArt(cx, cy) { const v = this.view; return [this.cam.x + (cx * v.dpr - v.w / 2) / this.cam.s, this.cam.y + (cy * v.dpr - v.h / 2) / this.cam.s]; }
  toWorld(cx, cy) { const [a, b] = this.toArt(cx, cy); return [(a / 48 + b / 24) / 2, (b / 24 - a / 48) / 2]; }
  toScreen(x, y, z = 0) { const v = this.view; return [(((x - y) * 48 - this.cam.x) * this.cam.s + v.w / 2) / v.dpr, (((x + y) * 24 - z * 58.79 - this.cam.y) * this.cam.s + v.h / 2) / v.dpr]; }
  // the front-most building whose picture covers this screen point: a tower is tapped by its shaft, not only by its footings
  pick(st, cx, cy) {
    const [a, b] = this.toArt(cx, cy); let best = null, bd = -1;
    for (const id in st.objects) {
      const o = st.objects[id], s = this.atlas.sprites[facing(o)], [ex, ey] = isArc(o) ? [o.ax, o.ay] : isDiag(o) ? centreOf(o) : [o.x, o.y], [mx, my] = centreOf(o), fr = 2 * (mx + my); if (!s || !this.tex[s.page] || fr <= bd) continue;
      const px = Math.floor(a - (ex - ey) * 48 + s.ox), py = Math.floor(b - (ex + ey) * 24 + s.oy); if (px < 0 || py < 0 || px >= s.w || py >= s.h) continue;
      const d = this.atlas.read(s.page, s.x + px, s.y + py, 1, 1); if (!d || d[0] < 2) continue; best = o; bd = fr;
    }
    return best;
  }
  centre(x, y) { this.cam.x = (x - y) * 48; this.cam.y = (x + y) * 24; }
  zoomAt(cx, cy, k) { const [a, b] = this.toArt(cx, cy), s = clamp(this.cam.s * k, this.minS, this.maxS), v = this.view; this.cam.s = s; this.cam.x = a - (cx * v.dpr - v.w / 2) / s; this.cam.y = b - (cy * v.dpr - v.h / 2) / s; this.bound(); }
  bound() { const c = this.cam, u = clamp((c.x / 48 + c.y / 24) / 2, 2, N - 2), w = clamp((c.y / 24 - c.x / 48) / 2, 2, N - 2); c.x = (u - w) * 48; c.y = (u + w) * 24; }

  target(w, h) {
    const gl = this.gl; if (this.fbo && this.fw === w && this.fh === h) return; if (this.fbo) { gl.deleteFramebuffer(this.fbo); gl.deleteTexture(this.fcol); gl.deleteRenderbuffer(this.fdep); }
    this.fcol = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.fcol); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    this.fdep = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, this.fdep); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT32F, w, h);
    this.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fcol, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.fdep); this.fw = w; this.fh = h;
  }
  // a colour-only target that can be read back smoothly
  soft(name, w, h) {
    const gl = this.gl, o = this[name]; if (o && o.w === w && o.h === h && o.gen === this.gen) return o; if (o && o.gen === this.gen) { gl.deleteFramebuffer(o.f); gl.deleteTexture(o.t); }
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return this[name] = { t, f, w, h, gen: this.gen };
  }
  // draw one full-screen step from one picture into another
  pass(p, src, dst, set) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.viewport(0, 0, dst.w, dst.h); gl.useProgram(p.p); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform1i(p.u.uSrc, 7); gl.uniform2f(p.u.uPx, 1 / src.w, 1 / src.h); set && set(p.u); gl.bindVertexArray(this.emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  // the colour of the grass in this part of the world: factor on red, green and blue, and how much of its own green it loses
  landTint(st) { return LANDS[st.region] || LANDS.wcan; }
  // how far the year has turned: each season fades into the next over its last day and a half
  season(st) {
    const w = this.sea || (this.sea = new Float32Array(4)), D = SEASON_DAYS, y = calLook(st.time) / D, i = Math.floor(y) % 4, f = y - Math.floor(y), k = clamp((f - (1 - 1.5 / D)) / (1.5 / D), 0, 1), e = k * k * (3 - 2 * k); w.fill(0); w[i] = 1 - e; w[(i + 1) % 4] += e;
  }
  // colour of the light for the time of day and weather
  light(st) {
    const h = (st.time / 60) % 24, K = [[0, .36, .41, .62, 1], [4.6, .37, .42, .62, 1], [5.8, .66, .58, .68, .72], [6.8, 1.05, .87, .72, .15], [8.8, 1.06, 1.01, .93, 0], [16, 1.06, 1.01, .93, 0], [18.4, 1.10, .87, .64, .10], [19.6, .84, .60, .56, .55], [20.8, .47, .46, .62, .95], [22, .37, .42, .62, 1], [24, .36, .41, .62, 1]];
    let i = 0; while (K[i + 1][0] < h) i++; const a = K[i], b = K[i + 1], t = (h - a[0]) / (b[0] - a[0]), m = k => a[k] + (b[k] - a[k]) * t; let r = [m(1), m(2), m(3)], n = m(4);
    const w = st.weather.kind, g = { overcast: .82, rain: .70, snow: .84, fog: .86, storm: .55 }[w]; this.gl_ = this.gl_ === undefined ? (g || 1) : this.gl_ + ((g || 1) - this.gl_) * .02;
    if (this.gl_ < 1) { const l = (r[0] + r[1] + r[2]) / 3, k = (1 - this.gl_) * 1.6; r = r.map((v, j) => (v + (l * [.96, 1, 1.06][j] - v) * clamp(k * 1.6, 0, 1)) * this.gl_); n = Math.max(n, (1 - this.gl_) * 1.3); }
    this.amb = r; this.night = clamp(n, 0, 1); return r;
  }

  frame(game, dt) {
    if (!this.ok || !game) return; const gl = this.gl, st = game.state; this.time += dt; this.simT = game.x.sim; this.resize();
    this.orders = game.x.orders; this.fair = game.x.show && game.x.show.T; const tint = (st.paintRev || 0) + st.icao + (st.own ? st.own.c1 + st.own.c2 : ''); if (st.mapRev !== this.rev || this.revOf !== game || this.tint !== tint) { this.tint = tint; this.own = st.own; this.rebuild(st, game); this.revOf = game; }
    const amb = this.light(st), s = this.cam.s, v = this.view, budget = (this.touch ? 2.1e6 : 5.5e6) * this.q, r = s >= 1 ? 1 : Math.min(1, Math.sqrt(budget / (v.w * v.h))), K = s >= 1 ? 1 : s * r, direct = K === s, sc = s / K, up = K >= 1;
    // K = scene pixels per art pixel. The scene is drawn small and enlarged with crisp edges whenever that is cheaper.
    const size = x => direct ? x + (x & 1) : Math.ceil((Math.ceil(x / sc) + 3) / 16) * 16; this.target(size(v.w), size(v.h)); const W = this.fw, Hh = this.fh; this.K = K;
    const IX = Math.floor(this.cam.x * K), IY = Math.floor(this.cam.y * K), cx = IX / K, cy = IY / K; this.vis = [this.cam.x - W / K / 2 - 200, this.cam.y - Hh / K / 2 - 200, this.cam.x + W / K / 2 + 200, this.cam.y + Hh / K / 2 + 260];
    this.dynamic(st, dt); const wx = st.weather, sunny = wx.kind === 'clear' || wx.kind === 'cloud' ? 1 : wx.kind === 'snow' ? .6 : .42; gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST);
    const common = p => { gl.useProgram(p.p); p.u.uCam && gl.uniform2f(p.u.uCam, cx, cy); p.u.uView && gl.uniform2f(p.u.uView, W, Hh); p.u.uK && gl.uniform1f(p.u.uK, K); p.u.uTime && gl.uniform1f(p.u.uTime, this.time); };
    const texs = p => { for (let i = 0; i < UNIT.length; i++) { const n = UNIT[i]; gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, this.tex[i] || this.tex[0]); gl.uniform1i(p.u['uTex' + i], n); } if (p.u.uPal) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.palTex); gl.uniform1i(p.u.uPal, 4); } if (p.u.uNoise) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.noise); gl.uniform1i(p.u.uNoise, 5); } if (p.u.uTs) { gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, this.tsTex); gl.uniform1i(p.u.uTs, 14); } };
    const cloudAmt = { clear: .25, cloud: 1, overcast: 0, rain: 0, snow: 0, fog: 0, storm: 0 }[wx.kind] * (1 - this.night); const wr = (wx.windDir || 270) * Math.PI / 180; this.cl = this.cl || [0, 0]; const sp = (wx.windKt || 5) * dt * 1.6; const wxd = -Math.sin(wr), wyd = Math.cos(wr); this.cl[0] -= (wxd - wyd) * sp; this.cl[1] -= (wxd + wyd) * sp;
    this.wet = (this.wet || 0) + (((wx.kind === 'rain' || wx.kind === 'storm') ? 1 : 0) - (this.wet || 0)) * Math.min(1, dt * .15);
    this.season(st); let ploughed = null; if (!this.rwS) this.rwS = new Float32Array(48); for (let i = 0; i < this.rwL.length; i++) { const r = st.objects[this.rwL[i]], o = i * 4, b = r ? rwOrg(r)[0] * AXIS[r.axis].u[0] + rwOrg(r)[1] * AXIS[r.axis].u[1] : 0; this.rwS[o] = r ? Math.min(1.9, r.sn0 ?? r.snow ?? 0) + r.axis * 2 : 0; this.rwS[o + 1] = b; this.rwS[o + 2] = r ? b + r.len : b; if (r) { const v = AXIS[r.axis].v, q = rwPoint(r, 0, 0); this.rwS[o + 3] = q[0] * v[0] + q[1] * v[1]; if (r.clr && r.clr.length > 5) ploughed = [i, b, r]; } } this.lanes(ploughed);
    this.taxiSnow(st);
    const dk = sunny * (1 - this.night * .5), shT = [1 - .56 * dk, 1 - .51 * dk, 1 - .40 * dk];
    const lit = (p, X = cx, Y = cy, w = W, h = Hh, still = false) => { const T = this.keep; common(p); gl.uniform2f(p.u.uCam, X, Y); gl.uniform2f(p.u.uView, w, h); texs(p); gl.activeTexture(gl.TEXTURE8); const Q = this.lmQ; gl.bindTexture(gl.TEXTURE_2D, still ? Q.t : T.l); gl.uniform1i(p.u.uLm, 8); if (still) { gl.uniform2f(p.u.uLo, 2 * RIM - still[0], 2 * RIM - still[1]); gl.uniform2f(p.u.uLs, .5 / Q.w, .5 / Q.h); } else { gl.uniform2f(p.u.uLo, T.ox, T.oy); gl.uniform2f(p.u.uLs, 1 / T.w, 1 / T.h); } if (p.u.uTwo) { gl.uniform1f(p.u.uTwo, still || !this.mv ? 0 : 1); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, still ? this.noise : this.lmM.t); gl.uniform1i(p.u.uLd, 9); } p.u.uShT && gl.uniform3f(p.u.uShT, ...shT); gl.uniform3f(p.u.uAmb, amb[0], amb[1], amb[2]); gl.uniform1f(p.u.uNight, this.night); p.u.uSnow && gl.uniform1f(p.u.uSnow, wx.snowDepth || 0); p.u.uDirt && gl.uniform1f(p.u.uDirt, era.dirt ? 1 : 0); p.u.uSea && gl.uniform4fv(p.u.uSea, this.sea); p.u.uLand && gl.uniform4fv(p.u.uLand, this.landTint(st)); if (p.u.uRw) { gl.uniform4fv(p.u.uRw, this.rwS); gl.uniform2fv(p.u.uPl, this.plS); gl.uniform1i(p.u.uPi, this.plI); } p.u.uWet && gl.uniform1f(p.u.uWet, this.wet); gl.uniform2f(p.u.uCloud, this.cl[0], this.cl[1]); gl.uniform1f(p.u.uCloudAmt, still ? 0 : cloudAmt); };
    const draw = b => { if (!b.n) return; b.upload(); gl.bindVertexArray(b.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.n); };
    // Everything that stands still is painted once and kept: ground, paving, buildings, trees, with depth, light and shade. Only squares that come into
    // view are painted, and all of them again when the light, the snow or the season has moved on. So a big airport costs no more than an empty field.
    const x0 = IX - W / 2, y0 = -IY - Hh / 2, look = [...amb, st.region ? st.region.charCodeAt(2) + st.region.charCodeAt(3) : 0, this.night * .5, wx.snowDepth || 0, ...this.sea, this.wet * .5, ...shT.map(v => v * .6)], T = this.keeper(W, Hh), was = T.look; T.age += dt;
    let big = 1; if (was && T.rev === this.laid && T.of === game && T.K === K) { big = 0; for (let i = 0; i < look.length; i++) big = Math.max(big, Math.abs(look[i] - was[i])); for (let i = 0; i < 48; i++) big = Math.max(big, Math.abs(this.rwS[i] - T.rw[i]) * .05); }
    if (big > .15 || big > .012 && T.age > .24) { T.at.fill(1e9); T.look = look; T.rw = this.rwS.slice(); T.rev = this.laid; T.of = game; T.K = K; T.age = 0; }
    T.ox = mod(x0, T.w); T.oy = mod(y0, T.h); let fresh = false;
    for (const [i, j, ni, nj] of this.missing(T, x0, y0, W, Hh)) {
      fresh = true; const w = ni * CELL, h = nj * CELL, X = (i * CELL + w / 2) / K, Y = -(j * CELL + h / 2) / K, tx = mod(i, T.nx) * CELL, ty = mod(j, T.ny) * CELL, hw = w / K / 2 + 2 / K, hh = h / K / 2 + 2 / K, box = [X - hw, Y - hh, X + hw, Y + hh];
      this.stillLight(T, X, Y, K, w, h, tx, ty); gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.viewport(tx, ty, w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(tx, ty, w, h); gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST); lit(up ? this.P.g0 : this.P.g1, X, Y, w, h, [tx, ty]); draw(this.cut(this.ground, this.cutS, box)); this.peaks.draw(lit, X, Y, w, h, [tx, ty], box); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); lit(up ? this.P.s0 : this.P.s1, X, Y, w, h, [tx, ty]); draw(this.cut(this.stat, this.cutS, box)); gl.disable(gl.DEPTH_TEST); this.painted = (this.painted || 0) + w * h;
    }
    this.moving(st, cx, cy, K, W, Hh);
    // the kept picture goes on the screen, depth and all
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, W, Hh); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS); gl.disable(gl.BLEND);
    { const O = this.P.over, u = O.u, l = (i, k) => k / Math.max(.05, T.look[i]), tx = (n, t, loc) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, n); }; common(O); tx(7, T.t, u.uSrc); tx(9, T.d, u.uDp); tx(8, T.l, u.uLm); tx(10, this.lmM.t, u.uLd); tx(5, this.noise, u.uNoise); gl.uniform2i(u.uO, T.ox, T.oy); gl.uniform2i(u.uT, T.w, T.h); gl.uniform2f(u.uCloud, this.cl[0], this.cl[1]); gl.uniform1f(u.uCloudAmt, cloudAmt); gl.uniform1f(u.uMv, this.mv ? 1 : 0); gl.uniform3f(u.uShT, ...shT); gl.uniform3f(u.uAmb, ...amb); gl.uniform3f(u.uRat, l(0, amb[0]), l(1, amb[1]), l(2, amb[2])); gl.uniform3f(u.uTop, .40 * amb[0], .56 * amb[1], .70 * amb[2]); gl.uniform3f(u.uBot, .17 * amb[0], .27 * amb[1], .38 * amb[2]); gl.bindVertexArray(this.emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE10); gl.bindTexture(gl.TEXTURE_2D, this.tex[8] || this.tex[0]); /* a picture page lives in ten */ }
    if (fresh || this.glowOf !== T.at) { this.glowOf = T.at; const e = CELL / K; this.cutGlow(this.glowS, this.glowV, [(x0 / K) - e, -(y0 + Hh) / K - e, (x0 + W) / K + e, -y0 / K + e], K); }
    // what lies flat on the ground may only cover ground, never a building: only bare ground has the farthest depth
    gl.depthRange(1, 1); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); if (this.ghostG.n) { lit(up ? this.P.g0 : this.P.g1); draw(this.ghostG); }
    // land tint, grid, placement tiles
    this.polys(st); common(this.P.poly); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const dp = (o, mode) => { if (!o.n) return; gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ARRAY_BUFFER, o.buf); if (o.dirty !== false) { gl.bufferData(gl.ARRAY_BUFFER, o.a.subarray(0, o.n * 7), gl.DYNAMIC_DRAW); o.dirty = false; } gl.drawArrays(mode, 0, o.n); };
    if (this.overlay.grid) dp(this.gridB, gl.LINES); dp(this.poly, gl.TRIANGLES);
    gl.disable(gl.BLEND); gl.depthRange(0, 1); gl.depthMask(true);
    // what moves, with real per-pixel depth
    lit(up ? this.P.s0 : this.P.s1); draw(this.dyn); draw(this.ghostB);
    if (this.rotB.n) { common(this.P.poly); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); dp(this.rotB, gl.TRIANGLES); gl.disable(gl.BLEND); gl.depthMask(true); } // rotors: thin, half see-through, behind whatever stands in front
    // lights and particles
    gl.depthMask(false); gl.enable(gl.BLEND); common(this.P.glow); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); draw(this.partB); gl.blendFunc(gl.ONE, gl.ONE); if (this.night > .08) draw(this.glowV); draw(this.glowD); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
    // whatever shines spills over a little; by day nothing does, so nothing is done
    const S0 = { t: this.fcol, w: W, h: Hh }, bw = Math.max(8, W >> 2), bh = Math.max(8, Hh >> 2), glow = this.night > .04 && this.lean < 2, b1 = this.soft('bl1', bw, bh), b2 = this.soft('bl2', bw, bh); if (glow) { this.pass(this.P.bright, S0, b1, u => gl.uniform1f(u.uT, .92 - .42 * this.night)); this.pass(this.P.blur, b1, b2, u => gl.uniform2f(u.uDir, 1.7, 0)); this.pass(this.P.blur, b2, b1, u => gl.uniform2f(u.uDir, 0, 1.7)); }
    // to the screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, v.w, v.h); const B = this.P.blit; gl.useProgram(B.p); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.fcol); gl.uniform1i(B.u.uScene, 7); gl.uniform2f(B.u.uSize, W, Hh); gl.uniform2f(B.u.uDev, v.w, v.h); gl.uniform1f(B.u.uS, direct ? 1 : sc); gl.uniform1f(B.u.uFine, !direct && sc > 1.02 && this.q > .6 ? 1 : 0); gl.uniform1f(B.u.uBl, glow ? .62 * this.night : 0); gl.uniform1f(B.u.uNight, this.night); this.warm = this.warm === undefined ? sunny : this.warm + ((sunny === 1 ? 1 : .15) - this.warm) * Math.min(1, dt * .5); gl.uniform1f(B.u.uWarm, this.warm * (1 - .6 * Math.min(1, wx.snowDepth || 0))); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D, b1.t); gl.uniform1i(B.u.uBloom, 9); if (direct) gl.uniform2f(B.u.uFrac, (v.w & 1) / 2, (v.h & 1) / 2); else gl.uniform2f(B.u.uFrac, (this.cam.x - cx) * K, -(this.cam.y - cy) * K); this.flash = Math.max(0, this.flash - dt * 3); gl.uniform1f(B.u.uFlash, this.flash);
    const fg = wx.kind === 'fog' ? clamp(1.02 - (wx.visSM || 0) * .22, .5, 1) : { storm: .12, rain: .13, snow: .20 }[wx.kind] || 0; this.fog = this.fog === undefined ? fg : this.fog + (fg - this.fog) * Math.min(1, dt * .25); this.bolt = this.bolt || [0, 0, 0, 0]; this.bolt[3] = Math.max(0, this.bolt[3] - dt * 2.6); const fl = clamp((amb[0] + amb[1] + amb[2]) / 3 * .82, .2, .86);
    gl.uniform1f(B.u.uFog, this.fog); gl.uniform3f(B.u.uFogC, fl * .97, fl, fl * 1.03); gl.uniform1f(B.u.uTime, this.time % 1000); gl.uniform1f(B.u.uPx, 1 / s); gl.uniform2f(B.u.uOrg, this.cam.x, this.cam.y); gl.uniform4f(B.u.uBolt, this.bolt[0] * v.w, this.bolt[1] * v.h, this.bolt[2], this.bolt[3] * (this.bolt[3] > .55 && this.bolt[3] < .7 ? .2 : 1)); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.noise); gl.uniform1i(B.u.uNoise, 5); gl.bindVertexArray(this.emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  }

  // the kept picture: a sheet a little larger than the view that wraps round, so moving the view only paints what comes in at the edge
  // Pavement of a taxiway or road that runs at 45 degrees, or round a bend, also lies on the squares next to it: those go by the taxiway they belong to.
  beside(st) {
    if (this.bsRev === st.mapRev && this.bsOf === st) return this.bs; this.bsRev = st.mapRev; this.bsOf = st; const g = st.ground, B = this.bs = new Array(N * N).fill(null);
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const t = y * N + x, k = g[t]; if (k === G.TAXI || k === G.STAND || k === G.APRON || k === G.ROAD || k === G.HIGHWAY) continue; const Q = [t - 1, t + 1, t - N, t + N], w = Q.some(q => g[q] === G.TAXI), L = Q.map(q => (w ? g[q] === G.TAXI : g[q] === G.ROAD || g[q] === G.HIGHWAY) ? q : 0); if (k === G.BUILDING && !((L[0] || L[1]) && (L[2] || L[3]))) continue; const l = L.filter(Boolean); if (l.length) { B[t] = l; continue; } if (k === G.BUILDING) continue; let d = 9; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = x + i, Y = y + j, e = i * i + j * j; if (e < d && X >= 0 && Y >= 0 && X < N && Y < N && g[Y * N + X] === G.TAXI) { d = e; B[t] = [Y * N + X]; } } } return B;   // also where an exit crosses the corner of a tile of grass on its way to a runway at 45 degrees
  }
  // The squares of the kept picture that show tile x, y have to be painted again.
  stale(T, x, y) { if (!T || !T.K) return; const X = (x - y) * 48, Y = (x + y) * 24, c = T.K / CELL; for (let j = Math.floor(-(Y + 66) * c); j <= Math.floor(-(Y - 18) * c); j++) for (let i = Math.floor((X - 72) * c); i <= Math.floor((X + 72) * c); i++) { const k = (mod(j, T.ny) * T.nx + mod(i, T.nx)) * 2; if (T.at[k] === i && T.at[k + 1] === j) T.at[k] = 1e9; } }
  // The runway that is being ploughed: what each blade has cleared, and only the squares around the blades painted again.
  lanes(p) {
    const P = this.plS || (this.plS = new Float32Array(6)); if (!p) { if (this.plI >= 0 && this.keep) this.keep.at.fill(1e9); this.plI = -1; this.plR = null; return; }
    const [i, b, r] = p; if (this.plR !== r || this.plI !== i) { this.plR = r; this.plI = i; for (let k = 0; k < 6; k += 2) { P[k] = 9e3; P[k + 1] = -9e3; } if (this.keep) this.keep.at.fill(1e9); }
    for (let k = 0; k < 6; k++) { const v = b + r.clr[k] + (k & 1 ? .06 : -.06), o = P[k], far = Math.abs(o) > 8e3; if (Math.abs(r.clr[k]) > 8e3 || Math.abs(v - o) < .07) continue; P[k] = v; const q = far ? v : o, lo = clamp(Math.min(v, q) - b, 0, r.len), hi = clamp(Math.max(v, q) - b, 0, r.len); for (let u = lo; u < hi + 1; u++) { const q = rwPoint(r, Math.min(u, hi), ((k >> 1) - 1) * .52); this.stale(this.keep, Math.floor(q[0]), Math.floor(q[1])); } }
  }
  // The snow on every piece of taxiway, as a picture of 96 by 96. Only the squares of the kept picture where it has really changed are painted again.
  // before there was pavement: what kind of ground each tile is, which way a track runs on from it, and where in its pad a tile of a tie-down lies
  kinds(st) {
    const g = st.ground, P = this.tsP, D = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]], track = { [G.TAXI]: t => t === G.TAXI || t === G.RUNWAY || t === G.STAND, [G.ROAD]: t => t === G.ROAD || t === G.HIGHWAY };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = y * N + x, k = g[t], o = t * 4; P[o + 1] = k === G.TAXI ? 1 : k === G.ROAD || k === G.HIGHWAY ? 2 : k === G.APRON ? 3 : k === G.STAND ? 4 : k === G.BUILDING ? 5 : 0; P[o + 2] = P[o + 3] = 0;
      if (st.under[t] && k !== G.STAND) P[o + 1] = 3; const f = track[k]; if (f) { const on = (i, j) => { const a = x + i, b = y + j; return a >= 0 && b >= 0 && a < N && b < N && f(g[b * N + a]) ? g[b * N + a] : 0; }; let m = 0; D.forEach(([i, j], q) => { const v = on(i, j); if (!v) return; if (v === G.STAND) { const s = st.objects[st.occ[(y + j) * N + x + i]]; if (i && j || !s || (i ? y - s.y !== s.h >> 1 : x - s.x !== s.w >> 1)) return; } /* one way in, in the middle */ if (i && j) { if (v !== k || on(i, 0) || on(0, j)) return; } m |= 1 << q; }); P[o + 2] = m; }
      else if (k === G.RUNWAY) { for (let q = 0; q < 8; q++) { const a = x + D[q][0], b = y + D[q][1]; if (a < 0 || b < 0 || a >= N || b >= N || g[b * N + a] !== G.TAXI || q & 1 && (g[y * N + a] === G.TAXI || g[b * N + x] === G.TAXI)) continue; P[o + 1] = 1; P[o + 2] |= 1 << q | 1 << (q + 4 & 7); } }   // the track runs on to the strip
      else if (k === G.STAND) { const s = st.objects[st.occ[t]]; if (s) P[o + 3] = Math.min(3, x - s.x) | Math.min(3, y - s.y) << 2 | Math.min(3, s.w - 1) << 4 | Math.min(3, s.h - 1) << 6; }
    }
  }
  taxiSnow(st) {
    const gl = this.gl, S = st.tsnow, now = this.time; if (!S || this.tsGen === this.gen && this.tsOf === S && Math.abs(now - (this.tsT || 0)) < .18) return; this.tsT = now;
    if (this.tsGen !== this.gen || this.tsOf !== S) { this.tsGen = this.gen; this.tsOf = S; this.tsV = new Uint8Array(N * N).fill(254); this.tsP = new Uint8Array(N * N * 4); this.matRev = -1; if (this.keep) this.keep.at.fill(1e9); this.tsTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.tsTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE); }
    const V = this.tsV, g = st.ground, T = this.keep, B = this.beside(st), P = this.tsP; let any = false; if (era.dirt && (this.matRev !== st.mapRev || this.matOf !== st)) { this.matRev = st.mapRev; this.matOf = st; this.kinds(st); any = true; } for (let t = 0; t < N * N; t++) { const k_ = g[t], b_ = B[t], v = k_ === G.TAXI || k_ === G.STAND || k_ === G.APRON || k_ === G.ROAD || k_ === G.HIGHWAY ? S[t] : b_ ? Math.round(b_.reduce((a, q) => a + S[q], 0) / b_.length) : 255, d = Math.abs(v - V[t]); if (d <= 9 && (v > 0 || V[t] < 4) && (v === 255) === (V[t] === 255)) continue; V[t] = P[t * 4] = v; any = true; this.stale(T, t % N, (t / N) | 0); }
    if (any) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.tsTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, P); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); }
  }
  keeper(W, Hh) {
    const gl = this.gl, nx = Math.ceil(W / CELL) + 1, ny = Math.ceil(Hh / CELL) + 1, o = this.keep; if (o && o.gen === this.gen && o.nx >= nx && o.ny >= ny && o.nx * o.ny < nx * ny * 3) return o;
    if (o && o.gen === this.gen) { gl.deleteFramebuffer(o.f); gl.deleteFramebuffer(o.lf); for (const t of [o.t, o.d, o.l]) gl.deleteTexture(t); }
    const grow = o && o.gen === this.gen && o.nx * o.ny < nx * ny * 3 ? 1.2 : 1, T = { gen: this.gen, nx: Math.ceil(Math.max(nx, Math.min(nx * grow, this.view.w / CELL + 2))), ny: Math.ceil(Math.max(ny, Math.min(ny * grow, this.view.h / CELL + 2))), age: 0, look: null }; T.w = T.nx * CELL; T.h = T.ny * CELL; T.at = new Int32Array(T.nx * T.ny * 2).fill(1e9);
    const tex = (f, w, h, m) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, m], [gl.TEXTURE_MAG_FILTER, m], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t; };
    T.t = tex(gl.RGBA8, T.w, T.h, gl.NEAREST); T.d = tex(gl.DEPTH_COMPONENT32F, T.w, T.h, gl.NEAREST); T.l = tex(gl.RGBA8, T.w >> 1, T.h >> 1, gl.LINEAR);
    T.f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T.t, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, T.d, 0);
    T.lf = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, T.lf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T.l, 0); return this.keep = T;
  }
  // which squares in view are not painted yet, gathered into as few oblongs as will do; none crosses the seam of the sheet
  missing(T, x0, y0, W, Hh) {
    const i0 = Math.floor(x0 / CELL), i1 = Math.floor((x0 + W - 1) / CELL), j0 = Math.floor(y0 / CELL), j1 = Math.floor((y0 + Hh - 1) / CELL), out = []; let open = [];
    for (let j = j0; j <= j1; j++) {
      const row = [], q = mod(j, T.ny); let run = null; if (q === 0) open = [];
      for (let i = i0; i <= i1; i++) { const p = mod(i, T.nx), k = (q * T.nx + p) * 2; if (T.at[k] === i && T.at[k + 1] === j) { run = null; continue; } T.at[k] = i; T.at[k + 1] = j; if (run && p) run[2]++; else row.push(run = [i, j, 1, 1]); }
      open = row.map(r => { const o = open.find(o => o[0] === r[0] && o[2] === r[2]); if (o) { o[3]++; return o; } out.push(r); return r; });
    }
    return out;
  }
  // the sprites, or the lights, that touch this part of the drawing
  cut(b, out, [x0, y0, x1, y1]) {
    const f = b.f, u = b.u16, q = b.i16; out.reset(); for (let i = 0, s = -1; i <= b.n; i++) { let on = false; if (i < b.n) { const o = i * 11, h = i * 22, x = f[o] - q[h + 14], y = f[o + 1] - q[h + 15]; on = x < x1 + 1 && y < y1 + 1 && x + u[h + 12] > x0 - 1 && y + u[h + 13] > y0 - 1; }
      if (on) { if (s < 0) s = i; } else if (s >= 0) { const n = i - s; while (out.n + n > out.cap) { out.cap *= 2; out.alloc(); } out.u32.set(b.u32.subarray(s * 11, i * 11), out.n * 11); out.n += n; s = -1; } } return out;
  }
  cutGlow(b, out, [x0, y0, x1, y1], K) { const f = b.f, m = 2 / K; out.reset(); for (let i = 0; i < b.n; i++) { const o = i * 8, x = (f[o] - f[o + 1]) * 48, y = (f[o] + f[o + 1]) * 24 - f[o + 2] * 58.79, rx = f[o + 3] + m, ry = f[o + 4] + m; if (x + rx < x0 || x - rx > x1 || y + ry < y0 || y - ry > y1) continue; const k = out.slot(); out.u32.set(b.u32.subarray(o, o + 8), k * 8); } return out; }
  // Light pools (rgb) and shade (alpha) on the ground, at half size, then softened. The ground is lit with it in one go, so lamps show inside shadows.
  lightInto(a, w, h, cx, cy, K, still, fn) {
    const gl = this.gl, com = p => { gl.useProgram(p.p); gl.uniform2f(p.u.uCam, cx, cy); gl.uniform2f(p.u.uView, w, h); gl.uniform1f(p.u.uK, K / 2); }, draw = b => { if (!b.n) return; b.upload(); gl.bindVertexArray(b.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.n); };
    gl.bindFramebuffer(gl.FRAMEBUFFER, a.f); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const hw = w / K, hh = h / K, box = [cx - hw, cy - hh, cx + hw, cy + hh]; if (this.night > .08) { com(this.P.glow); gl.colorMask(true, true, true, false); draw(still ? this.cutGlow(this.poolS, this.cutG, box, K) : this.poolD); }
    gl.colorMask(false, false, false, true); gl.blendEquation(gl.MAX); const o = this.ao; if (still && o.dirty) { gl.bindBuffer(gl.ARRAY_BUFFER, o.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(o.a), gl.STATIC_DRAW); o.n = o.a.length / 6; o.dirty = false; } if (still && o.n) { com(this.P.ao); gl.bindVertexArray(o.vao); gl.drawArrays(gl.TRIANGLES, 0, o.n); }
    const S = this.P.sh; com(S); for (let i = 0; i < UNIT.length; i++) { const n = UNIT[i]; gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, this.tex[i] || this.tex[0]); gl.uniform1i(S.u['uTex' + i], n); } draw(still ? this.cut(this.gshadow, this.cutS, box) : this.dshadow);
    fn && fn(com); gl.blendEquation(gl.FUNC_ADD); gl.colorMask(true, true, true, true); gl.disable(gl.BLEND);
  }
  stillLight(T, X, Y, K, w, h, tx, ty) {
    const gl = this.gl, a = this.soft('lmP', (T.w >> 1) + 2 * RIM, (T.h >> 1) + 2 * RIM); this.lightInto(a, w / 2 + 2 * RIM, h / 2 + 2 * RIM, X + .25, Y + .25, K, true, com => { const L = this.stills; if (!L || !L.length) return; const M = this.P.shm; com(M); gl.uniform2f(M.u.uSun, SUNX, SUNY); gl.uniform2f(M.u.uPt, 1, 0); for (const o of L) { const t = ITEMS[o.type].still, m = this.shm[t]; if (!m || !this.tex[this.atlas.sprites[t + '@0'].page]) continue; const x = o.x + o.w / 2, y = o.y + o.h / 2, sx = (x - y) * 48, sy = (x + y) * 24, r = o.w * 130; if (Math.abs(sx - X) > w / K + r || Math.abs(sy - Y) > h / K + r) continue; gl.uniform4f(M.u.uAt, x, y, 0, 0); gl.uniform2f(M.u.uHd, Math.cos(o.hd * Math.PI / 4), Math.sin(o.hd * Math.PI / 4)); gl.bindVertexArray(m.v); gl.drawArrays(gl.TRIANGLES, 0, m.n); } });
    // softened twice: once with its rim, to light these squares right up to their edges, and once into the sheet for whatever drives through later
    const p = this.P.soft, Q = this.lmQ = this.soft('lmR', a.w, a.h); gl.useProgram(p.p); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.uniform1i(p.u.uSrc, 7); gl.uniform2f(p.u.uPx, 1 / a.w, 1 / a.h); gl.bindVertexArray(this.emptyVAO);
    for (const [f, x, y, m] of [[Q.f, RIM, RIM, 2], [T.lf, tx / 2, ty / 2, 0]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(x - m, y - m, w / 2 + 2 * m, h / 2 + 2 * m); gl.uniform2f(p.u.uO, RIM - x, RIM - y); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  }
  // the shade and the headlights of what moves; only the patches they touch are softened
  moving(st, cx, cy, K, W, Hh) {
    const gl = this.gl, w = W >> 1, h = Hh >> 1, k = K / 2, a = this.soft('lm0', w, h), b = this.lmM = this.soft('lm1', w, h), R = this.pr; let n = 0;
    const add = (x0, y0, x1, y1) => { const l = Math.max(0, (x0 - cx) * k + w / 2 - 4), r = Math.min(w, (x1 - cx) * k + w / 2 + 4), t = Math.max(0, h / 2 - (y1 - cy) * k - 4), u = Math.min(h, h / 2 - (y0 - cy) * k + 4); if (r <= l || u <= t) return; if (n < 96) { R[n * 4] = Math.floor(l); R[n * 4 + 1] = Math.floor(t); R[n * 4 + 2] = Math.ceil(r); R[n * 4 + 3] = Math.ceil(u); } n++; };
    const S = this.dshadow; for (let i = 0; i < S.n; i++) { const o = i * 11, q = i * 22, x = S.f[o] - S.i16[q + 14], y = S.f[o + 1] - S.i16[q + 15]; add(x, y, x + S.u16[q + 12], y + S.u16[q + 13]); }
    if (this.night > .08) { const P = this.poolD; for (let i = 0; i < P.n; i++) { const o = i * 8, x = (P.f[o] - P.f[o + 1]) * 48, y = (P.f[o] + P.f[o + 1]) * 24, r = P.f[o + 3], s = P.f[o + 4]; add(x - r, y - s, x + r, y + s); } }
    const L = this.shL || (this.shL = []); L.length = 0; for (const a of everybody(st)) { if (a.visible === false || a.x === undefined || a.z > 14 || a.inH || this.indoors(st, a)) continue; const m = this.shm[a.type]; if (!m || !this.ready(a.type) || a.x < -2 || a.y < -2 || a.x - SUNX * a.z > N + 2 || a.y > N + 2) continue; const x = a.x - SUNX * a.z, y = a.y - SUNY * a.z, r = AIRCRAFT[a.type].len / 36 * 1.25 + .4, X = (x - y) * 48, Y = (x + y) * 24, was = n; add(X - r * 68, Y - r * 34, X + r * 68, Y + r * 34); if (n > was) L.push(a, m); }
    this.mv = n; if (!n) return; if (n > 96) { n = 1; R[0] = R[1] = 0; R[2] = w; R[3] = h; }
    this.lightInto(a, w, h, cx, cy, K, false, com => { if (!L.length) return; const M = this.P.shm; com(M); gl.uniform2f(M.u.uSun, SUNX, SUNY); for (let i = 0; i < L.length; i += 2) { const a = L[i], m = L[i + 1]; gl.uniform4f(M.u.uAt, a.x, a.y, a.z, 0); gl.uniform2f(M.u.uHd, Math.cos(a.hdg), Math.sin(a.hdg)); gl.uniform2f(M.u.uPt, Math.cos(this.att(a)), Math.sin(this.att(a))); gl.bindVertexArray(m.v); gl.drawArrays(gl.TRIANGLES, 0, m.n); } });
    const p = this.P.softq; gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(p.p); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.uniform1i(p.u.uSrc, 7); gl.uniform2f(p.u.uPx, 1 / w, 1 / h); gl.uniform2f(p.u.uO, 0, 0); gl.uniform4fv(p.u.uR, R.subarray(0, n * 4)); gl.bindVertexArray(this.emptyVAO); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
  indoors(st, a) { if (a.z > .1) return false; const x = Math.floor(a.x), y = Math.floor(a.y), o = x >= 0 && y >= 0 && x < N && y < N && st.objects[st.occ[y * N + x]]; return !!o && isHangar(ITEMS[o.type]); }
  polys(st) {
    const o = this.poly, O = this.overlay; o.n = 0; o.dirty = true;
    if (O.land) for (let p = 0; p < 25; p++) { const px = p % 5, py = p / 5 | 0, x = BORDER + px * PARCEL, y = BORDER + py * PARCEL; if (st.owned[p]) this.quad(o, x + .1, y + .1, x + PARCEL - .1, y + PARCEL - .1, [.3, .9, .5, .10]); else this.quad(o, x + .1, y + .1, x + PARCEL - .1, y + PARCEL - .1, O.land === p + 1 ? [1, .85, .2, .42] : [1, .95, .7, .14]); }
    // edge of the land you own
    const own = (px, py) => px >= 0 && py >= 0 && px < 5 && py < 5 && st.owned[py * 5 + px], dim = .34 + .66 * (1 - this.night), c = [.93 * dim, .90 * dim, .68 * dim, .5], t = .045;
    for (let py = 0; py < 5; py++) for (let px = 0; px < 5; px++) if (own(px, py)) { const x = BORDER + px * PARCEL, y = BORDER + py * PARCEL; for (let k = 0; k < PARCEL; k++) { if (!own(px - 1, py)) this.quad(o, x - t, y + k + .1, x + t, y + k + .6, c); if (!own(px + 1, py)) this.quad(o, x + PARCEL - t, y + k + .1, x + PARCEL + t, y + k + .6, c); if (!own(px, py - 1)) this.quad(o, x + k + .1, y - t, x + k + .6, y + t, c); if (!own(px, py + 1)) this.quad(o, x + k + .1, y + PARCEL - t, x + k + .6, y + PARCEL + t, c); } }
    for (const q of O.tiles) this.quad(o, q.x + .03, q.y + .03, q.x + .97, q.y + .97, q.c || (q.ok ? [.35, 1, .5, .42] : [1, .22, .16, .55]));
    if (this.orders && this.orders.length) { const k = .26 + .12 * Math.sin(this.time * 3); for (const w of this.orders) for (const t of w.tiles) { const x = t % N, y = (t / N) | 0; this.quad(o, x + .03, y + .03, x + .97, y + .97, w.item === 'demolish' || w.item === 'move' ? [1, .62, .1, k] : [.3, .75, 1, k]); } } // coming down, and planned
    { // closed by the player: a cross on the runway, a tint on stands and taxiway
      const cross = (x, y, r, w, c) => { this.quad(o, x - r, y - w, x + r, y + w, c); this.quad(o, x - w, y - r, x + w, y - w, c); this.quad(o, x - w, y + w, x + w, y + r, c); }; // along the map's own axes, so that it is an X on the screen
      for (const id in st.objects) { const q = st.objects[id]; if (q.closed && q.type === 'runway') for (const p of q.len > 20 ? [2.2, q.len / 2, q.len - 2.2] : [2.2, q.len - 2.2]) { const [x, y] = rwPoint(q, p); cross(x, y, 1.25, .17, [1, .82, .12, .95]); } else if (q.shut) { const [x, y] = centreOf(q); cross(x, y, Math.min(q.w, q.h) * .36, .09, [1, .82, .12, .9]); } }
      for (const t of st.shutT || []) { const x = t % N, y = (t / N) | 0; this.quad(o, x + .06, y + .06, x + .94, y + .94, [1, .5, .08, .34]); }
    }
    if (O.way) { const P = O.way.p; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, nx = -dy / n * .075, ny = dx / n * .075, c = i <= O.way.free ? [.45, 1, .55, .9] : [1, .72, .2, .85]; if (i > O.way.free && i % 2) continue; for (const [x, y] of [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] + nx, a[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]) this.pv(o, x, y, 0, c); } }
    if (O.block && O.block.visible && !O.block.gone && O.block.z < 1) { const B = O.block, R = AIRCRAFT[B.type].len / 36 + .25, k = 30; for (let i = 0; i < k; i++) { const a = i / k * TAU, b = (i + 1) / k * TAU, p = (q, r) => [B.x + Math.cos(q) * r, B.y + Math.sin(q) * r], c = [1, .28, .2, .9]; for (const z of [p(a, R), p(b, R), p(b, R + .11), p(a, R), p(b, R + .11), p(a, R + .11)]) this.pv(o, z[0], z[1], 0, c); } }
    for (const q of O.shapes || []) { const p = q.p, c = q.c ? q.c : q.ok ? [.35, 1, .5, .42] : [1, .22, .16, .5]; if (p.length > 4) for (let i = 0, n = p.length; i < n / 2 - 1; i++) for (const k of [i, i + 1, n - 2 - i, i, n - 2 - i, n - 1 - i]) this.pv(o, p[k][0], p[k][1], 0, c); else for (const k of [0, 1, 2, 0, 2, 3]) this.pv(o, p[k][0], p[k][1], 0, c); }
    if (O.ramps) { const b = .5 + .5 * Math.sin(this.time * 3.4), q = O.ramps.o === 'lounge' ? [.35, .78, 1] : [1, .84, .25]; for (const p of O.ramps.l) { const n = p.length, [cx, cy] = [p.reduce((a, c) => a + c[0], 0) / n, p.reduce((a, c) => a + c[1], 0) / n]; for (let i = 0; i < n; i++) { const A = p[i], B = p[(i + 1) % n], w = .17, k = c => { const d = Math.hypot(c[0] - cx, c[1] - cy) || 1; return [c[0] - (c[0] - cx) / d * w * 1.41, c[1] - (c[1] - cy) / d * w * 1.41]; }, C = k(B), D = k(A), f = [...q, .16 + .14 * b], e = [...q, .75 + .25 * b]; for (const z of [[cx, cy], A, B]) this.pv(o, z[0], z[1], 0, f); for (const z of [A, B, C, A, C, D]) this.pv(o, z[0], z[1], 0, e); } } } // the ramps that go with it
    for (const l of O.lines) { const dx = l[2] - l[0], dy = l[3] - l[1], n = Math.hypot(dx, dy) || 1, nx = -dy / n * .07, ny = dx / n * .07, cc = l[4]; this.pv(o, l[0] + nx, l[1] + ny, 0, cc); this.pv(o, l[2] + nx, l[3] + ny, 0, cc); this.pv(o, l[2] - nx, l[3] - ny, 0, cc); this.pv(o, l[0] + nx, l[1] + ny, 0, cc); this.pv(o, l[2] - nx, l[3] - ny, 0, cc); this.pv(o, l[0] - nx, l[1] - ny, 0, cc); }
    if (O.sel) { const { x, y, r } = O.sel, k = 28, w = .09, ph = this.time * .6; for (let i = 0; i < k; i += 2) { const a = i / k * TAU + ph, b = (i + 1) / k * TAU + ph, p = (q, e) => [x + Math.cos(q) * (r + e), y + Math.sin(q) * (r + e)], A = p(a, 0), B = p(b, 0), C = p(b, w), D = p(a, w), cc = [1, .95, .5, .95]; for (const z of [A, B, C, A, C, D]) this.pv(o, z[0], z[1], 0, cc); } }
    if (O.grid && this.gridRev !== st.mapRev) { const g = this.gridB; g.n = 0; g.dirty = true; this.gridRev = st.mapRev; const cc = [1, 1, 1, .13]; for (let py = 0; py < 5; py++) for (let px = 0; px < 5; px++) if (own(px, py)) { const x = BORDER + px * PARCEL, y = BORDER + py * PARCEL; for (let k = 0; k <= PARCEL; k++) { this.pv(g, x + k, y, 0, cc); this.pv(g, x + k, y + PARCEL, 0, cc); this.pv(g, x, y + k, 0, cc); this.pv(g, x + PARCEL, y + k, 0, cc); } } }
  }

  seen(x, y, z) { const a = (x - y) * 48, b = (x + y) * 24 - z * 58.79, v = this.vis; return a > v[0] && a < v[2] && b > v[1] && b < v[3]; }
  // Modelled sitting on the tail wheel, so this is relative to that. a.tu: how far the tail is up, 1 in the air and on the main wheels alone.
  att(a) { const T = TAIL[a.type]; return !T ? a.pitch || 0 : a.z > .02 ? (a.pitch || 0) - T : -T * (a.tu || 0); }
  // The rotors turn for real: blades with a smear behind them, and a faint disc once they are up to speed.
  rotors(a, A, w, dt) {
    const R = ROTOR[a.type]; if (!R || !A.rotor) return; const M = this.rotA || (this.rotA = new Map()), v = a.props ?? 1, o = this.rotB, L = this.amb, k = c => c.map((q, i) => q / 255 * Math.min(1.1, L[i])), dk = k([38, 41, 45]), tip = k([226, 196, 92]), gr = k([70, 74, 80]); if (M.size > 60) M.clear(); const th = ((M.get(a.id) ?? a.id * 1.3) + v * v * 19 * Math.min(.05, dt)) % TAU; M.set(a.id, th);
    const tri = (p, q, r, c1, c2, c3) => { this.pv(o, p[0], p[1], p[2], c1); this.pv(o, q[0], q[1], q[2], c2 || c1); this.pv(o, r[0], r[1], r[2], c3 || c1); }, h = A.rotor, at = (r, t) => w([h[0] + Math.cos(t) * r, h[1] + Math.sin(t) * r, h[2] + (v < .5 ? -.10 * (r / R[0]) ** 2 * R[0] * (1 - v) : .035 * r)]), c = w(h), n = R[1], solid = 1 - .42 * clamp((v - .35) / .5, 0, 1);
    if (v > .45) { const f = (v - .45) / .55, m = 28; for (let i = 0; i < m; i++) { const p = at(R[0], i / m * TAU), q = at(R[0], (i + 1) / m * TAU); tri(c, p, q, [...gr, .10 * f], [...gr, .27 * f], [...gr, .27 * f]); const e = at(R[0] * .93, i / m * TAU), g = at(R[0] * .93, (i + 1) / m * TAU), Y = [...tip, .34 * f]; tri(e, p, q, Y); tri(e, q, g, Y); } }
    for (let i = 0; i < n; i++) { const t = th + i * TAU / n, bw = .21, s = (r, d) => { const p = at(r, t), q = Math.atan2(d, r); void p; return at(Math.hypot(r, d), t + q); }, r0 = .35, r1 = R[0] * .9, r2 = R[0], C = [...dk, .96 * solid], T = [...tip, .96 * solid]; const a0 = s(r0, -bw), a1 = s(r0, bw), b0 = s(r1, -bw), b1 = s(r1, bw), d0 = s(r2, -bw), d1 = s(r2, bw); tri(a0, b0, b1, C); tri(a0, b1, a1, C); tri(b0, d0, d1, T); tri(b0, d1, b1, T);
      if (v > .3) { const z = Math.min(1, (v - .3) / .5), W = TAU / n * .5 * z, m = 4; for (let j = 0; j < m; j++) { const A0 = .42 * z * (1 - j / m), A1 = .42 * z * (1 - (j + 1) / m); tri(c, at(R[0], t - W * j / m), at(R[0], t - W * (j + 1) / m), [...dk, A0 * .7], [...dk, A0], [...dk, A1]); } } }
    if (R[2] && A.trot) { const q = A.trot, m = 12, r = R[2], tt = th * 4.7, P = (e, r) => w([q[0] + Math.cos(e) * r, q[1], q[2] + Math.sin(e) * r]), z = w(q); if (v > .3) for (let i = 0; i < m; i++) tri(z, P(i / m * TAU, r), P((i + 1) / m * TAU, r), [...gr, .3 * v]); for (let i = 0; i < R[3]; i++) { const e = tt + i * TAU / R[3], f = .09 / r; tri(P(e, .05), P(e - f, r), P(e + f, r), [...dk, v > .5 ? .45 : .95]); } }
  }
  heliSprite(a) { const h = ((Math.round(a.hdg / TAU * 32) % 32) + 32) % 32, p = (a.pitch || 0) * 57.3; if (p < -3.4) return a.type + '@' + h + 'd'; if (p > 3) return a.type + '@' + h + 'u'; const q = ((Math.round(a.hdg / TAU * 64) % 64) + 64) % 64; return a.type + '@' + (q >> 1) + (q & 1 ? 'h' : ''); }
  acSprite(a) {
    if (a.kind === 'heli') return this.heliSprite(a);
    const h = ((Math.round(a.hdg / TAU * 32) % 32) + 32) % 32; const ty = a.type === 'b744' && AIRLINES[a.airline] && AIRLINES[a.airline].cargo ? 'b744f' : a.type; const hh = ((Math.round(a.hdg / TAU * 64) % 64) + 64) % 64; let n = ty + '@' + (hh >> 1) + (hh & 1 ? 'h' : ''); if (!this.atlas.sprites[n]) n = ty + '@' + h; const tail = TAIL[a.type], onW = tail && a.z <= .02, p = onW ? tail * (1 - (a.tu || 0)) * 57.3 : (a.pitch || 0) * 57.3, air = onW ? (a.tu || 0) > .25 : a.z > .02 || p > 1.5; // onW: a tail wheel airplane on the ground, tail up while it is fast
    if (air) { let q = ((Math.round(h / 8) * 8) % 32), up = (a.gear ?? 1) < .5; if (Math.abs(((h - q + 48) % 32) - 16) <= 2 || true) { const f = up ? (p > 8 ? 'p13u' : 'p3u') : p > 10.5 ? 'p13' : p > 5.5 ? 'p8' : 'p3'; const m = ty + '@' + q + f; if (Math.abs(((h - q + 48) % 32) - 16) <= 1 && this.atlas.sprites[m]) n = m; } }
    return n;
  }
  dynamic(st, dt) {
    if (this.time > (this.askT || 0)) { this.askT = this.time + 1.5; for (const a of everybody(st)) this.ready(a.type); let up = ''; for (const t of this.shown || []) up += this.ready(t) ? 1 : 0; if (up !== this.shownUp) { this.shownUp = up; this.rev = -1; } if (this.lean < 2) for (const c of st.contracts) this.ready(c.type); this.rid(); } // have their pictures here before they are
    const D = this.dyn, Sh = this.dshadow, GL = this.glowD, t = this.time, nt = this.night; D.reset(); Sh.reset(); GL.reset(); this.poolD.reset(); this.partB.reset(); this.ghostB.reset(); this.ghostG.reset(); this.rotB.n = 0; this.rotB.dirty = true;
    for (const a of everybody(st)) {
      if (a.visible === false || a.x === undefined || !this.seen(a.x, a.y, a.z)) continue; const c1 = this.col(a.c1), c2 = this.col(a.c2), hl = a.phase === 'stored' || a.phase === 'turnaround' && a.zz === 1 ? 4 : 0; const nm = this.acSprite(a); { const at = +nm.slice(nm.indexOf('@') + 1).match(/^\d+/)[0], half = nm.endsWith('h') ? .5 : 0; this.put(D, nm, a.x, a.y, a.z, c1, c2, 0, hl, 0, a.kind === 'heli' && /[ud]$/.test(nm) ? 0 : angDiff((at + half) * TAU / 32, a.hdg), Math.min(60, Math.round(AIRCRAFT[a.type].len * .26))); } if (a.speed > 2.6 && !this.lean) this.fast = t;
      const m = this.atlas.meta[a.type]; if (!m) continue; const A = m.anchors, ch = Math.cos(a.hdg), sh = Math.sin(a.hdg), pt = this.att(a), cp = Math.cos(pt), sp = Math.sin(pt), w = q => { const X = (q[0] * cp - q[2] * sp) / 18, Y = q[1] / 18, Z = (q[0] * sp + q[2] * cp) / 18; return [a.x + X * ch - Y * sh, a.y + X * sh + Y * ch, a.z + Z]; };
      if (a.kind === 'heli') this.rotors(a, A, w, dt); const pr = PROPS[a.type]; if (pr) { const h = ((Math.round(a.hdg / TAU * 32) % 32) + 32) % 32; for (let i = 0; i < 4; i++) { const q = A['prop' + i]; if (!q) break; const [x, y, z] = w(q); this.put(D, `prop${pr}@${h}f${(a.props ?? 1) > .15 ? Math.floor(t * 24 + i) % 3 : 3}`, x, y, z, null, null, 0, 0, .02); } }
      const li = a.lights || {}, b = (t + a.id * .37) % 1.2;
      if (li.beacon && b < .12) for (const q of [A.beacon_t, A.beacon_b]) if (q) { const p = w(q); this.glow(GL, p[0], p[1], p[2], 13, [255, 40, 30], .95, 0, 0, .3); }
      if (li.nav && nt > .15) { for (const [q, c] of [[A.nav_l, [255, 50, 40]], [A.nav_r, [60, 255, 110]], [A.tail, [255, 250, 235]]]) if (q) { const p = w(q); this.glow(GL, p[0], p[1], p[2], 6, c, .9 * nt, 0, 0, .3); } }
      if (li.strobe && ((t + a.id * .61) % 1.35) < .06) for (const q of [A.nav_l, A.nav_r]) if (q) { const p = w(q); this.glow(GL, p[0], p[1], p[2], 16, [255, 255, 255], .9, 0, 0, .4); }
      if (li.landing) { for (const q of [A.land_l, A.land_r]) if (q) { const p = w(q); this.glow(GL, p[0], p[1], p[2], 10 + nt * 8, [255, 246, 214], .55 + .4 * nt, 0, 0, .3); } if (nt > .2 && a.z < 2) { const d = 1.6 + a.z * 2.2; this.glow(this.poolD, a.x + ch * d, a.y + sh * d, 0.02, 70, [255, 238, 190], .8 * nt * (1 - a.z / 2), 2, 35); } }
    }
    for (const a of st.jets || []) if (a.sm && a.run > .6) { // the smoke of a display team: puffs that stay where they were left, wider and thinner with age
      const c = Math.cos(a.hdg), s = Math.sin(a.hdg), g = this.lean > 1 ? .5 : .26, L = Math.min(a.run, 34), col = a.sm.map((q, i) => q * Math.min(1, this.amb[i])); for (let d = .45 + a.run % g; d < L; d += d < 6 ? g / 2 : g) { const x = a.x - c * d, y = a.y - s * d; if (!this.seen(x, y, a.z)) continue; const k = d / 34; this.glow(this.partB, x, y, a.z + .04 - k * .25, 8 + k * 24, col, (this.lean > 1 ? .95 : .8) * Math.min(1, .45 + d) * Math.pow(1 - k, 1.3), 3, 0, .4); } }
    if (this.carE !== era.id) { this.carE = era.id; this.CAR = (era.cars || ['#c23b32', '#e8e6df', '#2f5f9e', '#3a3d42', '#9aa1a8', '#d9a62e', '#3f7a52', '#7a3f2c']).map(hexU8); } const CAR = this.CAR;
    this.iceTrucks(st, D, Sh, nt); this.trains(st, D);
    { const W = this.fair; if (W && W.length && this.ready('tents_r0')) for (const [t, n, k] of W) { const x = t % N + .5, y = ((t / N) | 0) + .5; if (this.seen(x, y, 0)) this.put(D, n + '_r' + (k ? 0 : 1), x, y, 0, null, null, 0, 0); } } // the fair at the airshow
    for (const v of st.vehicles) { if (!this.seen(v.x, v.y, 0) || this.rigged.has(v.id)) continue; const h = ((Math.round(v.hdg / TAU * 16) % 16) + 16) % 16, n = 'v_' + (era.veh[v.kind] || LOOK[v.kind] || v.kind) + '@' + h; if (era.id && n[2] === 'o' && !this.ready(n.slice(0, n.indexOf('@')))) continue; const tn = angDiff(h * TAU / 16, v.hdg); this.put(D, n, v.x, v.y, 0, CAR[(v.c || 0) & 7], null, 0, 0, 0, tn, 4); if (v.inc || v.kind === 'amb') { const f = (t * 3.2 + v.id * .37) % 1, k = v.kind === 'recov' || v.kind === 'pushback' ? 0 : 1, q = f < .5 ? 1 : -1; this.glow(GL, v.x - Math.sin(v.hdg) * .07 * q, v.y + Math.cos(v.hdg) * .07 * q, .24, k ? 9 : 7, k ? (q > 0 ? [255, 40, 30] : [70, 120, 255]) : [255, 170, 40], f % .5 < .3 ? 1 : .1, 0, 0, .3); } this.put(Sh, n + '~s', v.x, v.y, 0, null, null, 0, 0, 0, tn); if (nt > .3) { const x = v.x + Math.cos(v.hdg) * .42, y = v.y + Math.sin(v.hdg) * .42; this.glow(this.poolD, x, y, .03, 20, [255, 236, 190], .7 * nt, 2, 10); } if (v.busy && !v.inc && v.kind !== 'amb' && v.kind !== 'car' && v.kind !== 'taxi' && v.kind !== 'van' && (t * 2 + v.id * .3) % 1 < .25) this.glow(GL, v.x, v.y, .22, 6, [255, 170, 40], .9, 0, 0, .3); }
    for (const id in st.objects) {
      const o = st.objects[id];
      if (o.type === 'runway') { const T = o.lights && this.thr && this.thr.get(o.id); if (T) for (const [x, y, e] of T) if (this.seen(x, y, 0)) this.lamp(GL, x, y, .03, 6, e === (o.active || 0) ? [60, 255, 130] : [255, 60, 40], 1); /* green at the end they come in over, red at the far one */ const Z = this.socks || (this.socks = {}), z = Z[o.id]; let p = z && z.v === this.laid ? z.p : 0; if (p === 0) { p = this.sockAt(st, o); Z[o.id] = { v: this.laid, p }; } if (!p) continue; const wd = st.weather.windDir, to = ((wd + 180 - 90) % 360 + 360) % 360, wob = Math.sin(t * 2.2) * 4 + Math.sin(t * 3.7) * 3; this.put(D, 'windsock@' + ((Math.round((to + wob) / 22.5) % 16) + 16) % 16, p[0], p[1], 0); continue; }
      const it = ITEMS[o.type]; if (!it) continue;
      if (o.gate && (o.size === 'M' || o.size === 'L') && o.kind === 'pax') { const F = o.cg ? frameOf(o) : null, f = Math.max(!F && (o.rot === 4 || o.rot === 6) ? 1 : 0, Math.round(clamp(o.bridge || 0, 0, 1) * 3)), n = `bridge_${F ? 'c' : ''}${o.size.toLowerCase()}_r${o.rot}_${f}`, [bx, by] = F ? [F.cx + F.ux * F.n / 2, F.cy + F.uy * F.n / 2] : isDiag(o) ? centreOf(o) : [o.x, o.y]; this.put(D, n, bx, by, 0); this.put(Sh, n + '~s', bx, by, 0); }
      if (it.pads && nt > .1) for (const [x, y] of spotsOf(o)) { if (!this.seen(x, y, 0)) continue; const n = it.pads > 1 ? 14 : 16, r = it.pads > 1 ? .756 : .811; for (let i = 0; i < n; i++) { const a = i * TAU / n + .19; this.glow(GL, x + Math.cos(a) * r, y + Math.sin(a) * r, .03, 5.5, [70, 255, 130], .95 * nt, 4, 0, .04); } this.glow(this.poolD, x, y, .02, 74, [190, 240, 200], .34 * nt, 2, 37); }
      if (o.type === 'radar') this.put(D, 'radar_top@' + Math.floor(t * 3.4 + o.id * 5) % 16, ...onPlan(o, 1, 1, .5, .644), .925);
      if (o.type === 'beacon' && nt > .1) { const a = t * 1.5 + o.id, [X, Y] = centreOf(o); for (const [q, c] of [[a, [120, 255, 160]], [a + Math.PI, [255, 250, 235]]]) { const f = Math.max(0, Math.cos(q - Math.PI / 4)); this.glow(GL, X, Y, 1.265, 9 + 40 * f ** 6, c, nt * (.25 + .75 * f ** 4), 0, 0, .8); for (let k = 1; k < 5; k++) this.glow(this.poolD, X + Math.cos(q) * k * 1.3, Y + Math.sin(q) * k * 1.3, .02, 50 + k * 16, c, .30 * nt * (1 - k / 5.5), 2, 25 + k * 8); } }
      if ((o.type === 'tower' || o.type === 'tower_l') && t % 2 < .25) this.glow(GL, o.x + o.w / 2, o.y + o.h / 2, o.type === 'tower' ? 1.95 : 3.5, 10, [255, 50, 40], .9 * (.35 + .65 * nt), 0, 0, 2);
    }
    if (this.overlay.doomed) for (const id of this.overlay.doomed) { const o = st.objects[id], it = o && ITEMS[o.type]; if (it && it.tool === 'place' && it.cat !== 'stands') this.addObject(st, o, null, this.ghostB, null, 2); }
    const gh = this.overlay.ghost; if (gh) { const it = ITEMS[gh.type], tn = gh.ok ? 1 : 2; if (it && it.cat === 'stands' && isDiag(gh)) this.turnedGround(gh, this.ghostG); else if (it && it.cat === 'stands' && !isGaRamp(gh)) this.put(this.ghostG, spot(gh), gh.x, gh.y, 0, null, null, 1, 0); else if (it && it.tool === 'place') { this.addObject(st, gh, null, this.ghostB, null, tn); if (gh.link) this.addLink(st, gh.link, this.ghostB, null, tn); } }
    this.particles(st, dt);
  }

  // ---- small effects: tyre smoke, exhaust, rain, snow
  emit(o) { if (this.parts.length < (this.lean > 1 ? 150 : 500)) this.parts.push(o); }
  puff(x, y, z, n, col = [215, 215, 215]) { for (let i = 0; i < n; i++) this.emit({ x: x + (Math.random() - .5) * .2, y: y + (Math.random() - .5) * .2, z: z + .03, vx: (Math.random() - .5) * .5, vy: (Math.random() - .5) * .5, vz: .15 + Math.random() * .25, l: .5 + Math.random() * .7, t: 0, r: 2 + Math.random() * 2, g: 5, c: col, a: .5 }); }
  debris(x, y, w, h) { for (let i = 0; i < 10 + w * h * 3; i++) this.emit({ x: x + Math.random() * w, y: y + Math.random() * h, z: .05, vx: (Math.random() - .5) * .8, vy: (Math.random() - .5) * .8, vz: .3 + Math.random() * .6, l: .5 + Math.random() * .6, t: 0, r: 1.5 + Math.random() * 3, g: 4, c: [168 + Math.random() * 40, 148 + Math.random() * 30, 116], a: .7 }); }
  // De-ice trucks at work: two wait in every bay and work down either side of whoever stops there; at a stand the truck drives along the left side.
  // The rest of the game only knows that the aircraft is being sprayed, and how far along it is.
  iceTrucks(st, D, Sh, nt) {
    const I = this.ice || (this.ice = new Map()), now = this.simT || 0, last = this.iceAt ?? now, dt = Math.max(0, Math.min(.25, now - last)); this.iceAt = now; const live = new Set(); this.rigged = new Set();
    const rig = (k, home, to, a, p) => { // home and to: [x, y, heading]
      live.add(k); let r = I.get(k); if (!r) I.set(k, r = { x: home[0], y: home[1], h: home[2], b: 0 }); r.a = a; r.p = p; const t = to || home, dx = t[0] - r.x, dy = t[1] - r.y, d = Math.hypot(dx, dy); r.on = !!to && p > 0;
      if (to || r.b <= 0) { const m = Math.min(d, (r.b > 0 && to ? .9 : 1.7) * dt); if (d > 1e-6) { r.x += dx / d * m; r.y += dy / d * m; } let q = t[2] - r.h; q -= TAU * Math.round(q / TAU); r.h += Math.max(-4 * dt, Math.min(4 * dt, q)); } r.b = Math.max(0, Math.min(1, r.b + (to && d < .3 ? dt / .45 : -dt / .4))); r.far = d; return r; };
    const show = r => { if (!this.seen(r.x, r.y, 0)) return; const h = ((Math.round(r.h / TAU * 16) % 16) + 16) % 16, n = 'v_deice' + (r.b > .66 ? 'R' : r.b > .2 ? 'M' : '') + '@' + h; this.put(D, n, r.x, r.y, 0, null, null); this.put(Sh, n + '~s', r.x, r.y, 0); if (nt > .3) this.glow(this.poolD, r.x + Math.cos(r.h) * .42, r.y + Math.sin(r.h) * .42, .03, 20, [255, 236, 190], .7 * nt, 2, 10); if (r.a && (this.time * 2) % 1 < .25) this.glow(this.glowD, r.x, r.y, .22, 6, [255, 170, 40], .9, 0, 0, .3); };
    for (const id in st.objects) { const o = st.objects[id]; if (o.type !== 'deice') continue; const [cx, cy] = centreOf(o), u = o.rot > 3 ? o.rot & 1 ? [-Math.SQRT1_2, Math.SQRT1_2] : [Math.SQRT1_2, Math.SQRT1_2] : o.rot & 1 ? [0, 1] : [1, 0], v = [-u[1], u[0]]; let a = null; for (const q of st.aircraft) if (q.bay === o.id && q.ds !== undefined && q.ds - q.s < 2.6) a = q;
      for (const e of [-1, 1]) { const at = (f, l) => [cx + u[0] * f * e + v[0] * l * e, cy + u[1] * f * e + v[1] * l * e, Math.atan2(-u[1] * e, -u[0] * e)], L = a ? AIRCRAFT[a.type].len / 18 : 0, p = a ? (a.dz || 0) / SPRAY[AIRCRAFT[a.type].stand] : 0, lat = a && AIRCRAFT[a.type].stand === 'S' ? .78 : .93, f0 = Math.min(1.25, L * .44 + .16), f1 = L * .12 + .16; show(rig(o.id * 2 + (e > 0 ? 1 : 0), at(.72, .93), a ? at(f0 + (f1 - f0) * Math.min(1, p * 1.1), lat) : null, a, p)); } }
    for (const w of st.vehicles) if (w.kind === 'deice') { const a = w.busy && w.job && st.aircraft.find(q => q.id === w.job.ac), k = -w.id; if (!a && !I.has(k)) { continue; } let to = null, p = 0; if (a) { const L = AIRCRAFT[a.type].len / 18, S = AIRCRAFT[a.type].stand === 'S', f = -L * .36 + L * .62 * Math.min(1, a.deiced || 0), l = S ? -.62 : -.93; p = a.deiced > 0 ? Math.max(.01, a.deiced) : 0; to = [a.x + Math.cos(a.hdg) * f - Math.sin(a.hdg) * l, a.y + Math.sin(a.hdg) * f + Math.cos(a.hdg) * l, a.hdg]; }
      const r = rig(k, [w.x, w.y, w.hdg], to, a || null, p); if (!a && r.b <= 0 && r.far < .12) { I.delete(k); live.delete(k); continue; } this.rigged.add(w.id); show(r); }
    for (const k of I.keys()) if (!live.has(k)) I.delete(k);
  }
  // an engine on fire, sparks from bare rims, foam from the trucks
  trouble(st, dt) {
    const R = Math.random;
    for (const a of st.aircraft) { if (!(a.burn > 0 || a.flat || a.foam > 0) || a.visible === false || !this.seen(a.x, a.y, a.z)) continue; const m = this.atlas.meta[a.type]; if (!m) continue; const c = Math.cos(a.hdg), s = Math.sin(a.hdg), at = (f, r, z) => [a.x + (c * f - s * r) / 18, a.y + (s * f + c * r) / 18, a.z + z / 18], E = engineOf(a.type, m.anchors), sc = Math.min(1.7, .7 + AIRCRAFT[a.type].len / 50);
      if (a.burn > 0) { const [x, y, z] = at(...E), v = a.speed || 0, k = .35 + .65 * a.burn; this.glow(this.glowD, x, y, z, (13 + 4 * Math.sin(this.time * 23) + 3 * R()) * sc * k, [255, 120, 30], .95 * k, 0, 0, .5); this.glow(this.glowD, x, y, z, 6 * sc * k, [255, 225, 130], 1, 0, 0, .5);
        if (R() < dt * 34) this.emit({ x, y, z, vx: -c * v * .5 + (R() - .5) * .25, vy: -s * v * .5 + (R() - .5) * .25, vz: .35 + R() * .3, l: .35 + R() * .3, t: 0, r: 2.6 * sc * k, g: 1, c: R() < .5 ? [255, 150, 40] : [255, 96, 24], a: .85 }); if (R() < dt * 32) this.emit({ x, y, z: z + .06, vx: -c * v * .35 + (R() - .5) * .2 + .14, vy: -s * v * .35 + (R() - .5) * .2, vz: .5 + R() * .35, l: 1.5 + R() * 1.4, t: 0, r: 4 * sc * k, g: 17 * sc, c: [46, 44, 46], a: .9 * k }); }
      else if (a.foam > 0 && a.speed < .1 && R() < dt * 5) { const [x, y, z] = at(...E); this.emit({ x, y, z, vx: .1, vy: 0, vz: .3, l: 1.6, t: 0, r: 3, g: 9, c: [225, 228, 232], a: .3 }); }
      if (a.flat && a.z < .05 && a.speed > .4) { const fast = Math.min(1, a.speed / 3), [x, y] = at(-AIRCRAFT[a.type].len * .04, (R() < .5 ? -1 : 1) * AIRCRAFT[a.type].len * .06, 0); if (R() < dt * 40 * fast) this.emit({ x, y, z: .03, vx: -c * a.speed * .3 + (R() - .5) * .8, vy: -s * a.speed * .3 + (R() - .5) * .8, vz: .2 + R() * .3, l: .25 + R() * .25, t: 0, r: 1.1, g: 0, c: [255, 214, 110], a: 1 }); if (R() < dt * 16 * fast) this.emit({ x, y, z: .04, vx: (R() - .5) * .3, vy: (R() - .5) * .3, vz: .15, l: 1 + R() * .6, t: 0, r: 3, g: 9, c: [70, 68, 70], a: .32 }); } }
    for (const r of (this.ice || new Map()).values()) if (r.on && r.b > .9 && r.a && this.seen(r.x, r.y, 0)) { // warm fluid out of the cab on the boom, and the steam that comes off the skin. First orange, then green
      const a = r.a, L = AIRCRAFT[a.type].len / 18, c = Math.cos(r.h), s = Math.sin(r.h), x = r.x + c * .24 - s * .56, y = r.y + s * .24 + c * .56, ca = Math.cos(a.hdg), sa = Math.sin(a.hdg), u = (x - a.x) * ca + (y - a.y) * sa, col = r.p > .6 ? [150, 214, 150] : [240, 172, 96];
      for (let n = dt * 80; n > 0; n--) if (n >= 1 || R() < n) { const f = Math.max(-L / 2, Math.min(L / 2, u + (R() - .5) * .5)), o = (R() - .5) * Math.min(.5, L * .22), T = .34; this.emit({ x, y, z: .47, vx: (a.x + ca * f - sa * o - x) / T, vy: (a.y + sa * f + ca * o - y) / T, vz: -.85, l: T, t: 0, r: 1.5, g: 9, c: col, a: .7 }); }
      for (let n = dt * 26; n > 0; n--) if (n >= 1 || R() < n) { const f = Math.max(-L / 2, Math.min(L / 2, u + (R() - .5) * .7)), o = (R() - .5) * .4; this.emit({ x: a.x + ca * f - sa * o, y: a.y + sa * f + ca * o, z: .28, vx: .12, vy: 0, vz: .3 + R() * .25, l: 1.6 + R() * 1.2, t: 0, r: 4 + R() * 3, g: 16, c: [238, 242, 244], a: .36 }); }
    }
    for (const v of st.vehicles) if (v.spray) { const a = st.aircraft.find(a => a.burn > 0 || a.foam > 0); if (!a) continue; const m = this.atlas.meta[a.type], E = m ? engineOf(a.type, m.anchors) : [0, 0, 2], c = Math.cos(a.hdg), s = Math.sin(a.hdg), tx = a.x + (c * E[0] - s * E[1]) / 18, ty = a.y + (s * E[0] + c * E[1]) / 18, T = .5; for (let n = dt * 60; n > 0; n--) if (n >= 1 || R() < n) this.emit({ x: v.x, y: v.y, z: .2, vx: (tx - v.x) / T + (R() - .5) * .2, vy: (ty - v.y) / T + (R() - .5) * .2, vz: .5, l: T, t: 0, r: 1.5, g: 2.5, c: [240, 246, 250], a: .75 }); }
  }
  particles(st, dt) {
    const P = this.parts, B = this.partB, L = this.amb; let j = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i]; p.t += dt; if (p.t >= p.l) continue; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz *= 1 - dt; const k = p.t / p.l; this.glow(B, p.x, p.y, p.z, p.r + p.g * k, [p.c[0] * Math.min(1, L[0]), p.c[1] * Math.min(1, L[1]), p.c[2] * Math.min(1, L[2])], p.a * (1 - k), p.r + p.g > 3 ? 3 : 1, 0, .4); P[j++] = p; } P.length = j;
    for (const a of st.aircraft) if (a.visible !== false && a.phase === 'takeoff' && Math.random() < dt * 24 && this.seen(a.x, a.y, a.z)) { const q = AIRCRAFT[a.type], b = q.len / 36 * .8; this.emit({ x: a.x - Math.cos(a.hdg) * b, y: a.y - Math.sin(a.hdg) * b, z: a.z + .12, vx: -Math.cos(a.hdg) * 1.2, vy: -Math.sin(a.hdg) * 1.2, vz: .06, l: .7, t: 0, r: 2, g: 7, c: q.engines === 'jet' ? [196, 196, 200] : [180, 176, 168], a: .16 }); }
    for (const a of st.helis || []) if (a.visible && a.z < 1.5 && (a.props ?? 1) > .8 && a.phase !== 'turnaround' && this.seen(a.x, a.y, 0) && Math.random() < dt * 46 * (1.5 - a.z)) { const q = Math.random() * TAU, r = AIRCRAFT[a.type].span / 36, s = .8 + Math.random() * .7, wh = (st.weather.snowDepth || 0) > .1; this.emit({ x: a.x + Math.cos(q) * r, y: a.y + Math.sin(q) * r, z: .03, vx: Math.cos(q) * s, vy: Math.sin(q) * s, vz: .08 + Math.random() * .12, l: .8 + Math.random() * .6, t: 0, r: 2, g: 8, c: wh ? [240, 244, 250] : [176, 166, 140], a: wh ? .34 : .17 }); } // the wind from the rotor over the ground
    this.trouble(st, dt); const w = st.weather.kind; if (w === 'rain' || w === 'snow' || w === 'storm') { const v = this.vis, n = w === 'snow' ? 380 : w === 'storm' ? 640 : 420, sn = w === 'snow', T = this.time, W = v[2] - v[0], H = v[3] - v[1], c = sn ? [245, 248, 255] : [170, 190, 215]; for (let i = 0; i < n; i++) { const r = hash(i, 17), sp = sn ? .10 + (r % 7) * .012 : 1.1 + (r % 5) * .08, ph = (T * sp + (r % 997) / 997) % 1, a = v[0] + ((r >>> 8) % 1009) / 1009 * W + (sn ? Math.sin(T + i) * 14 + ph * (st.weather.windKt || 6) * 5 : -ph * (w === 'storm' ? 130 : 60)), b = v[1] + ph * H, x = (a / 48 + b / 24) / 2, y = (b / 24 - a / 48) / 2; this.glow(B, x, y, 0, sn ? 1 : .6, c, sn ? .9 : .5, 1, sn ? 1 : 7, 60); } }
    if (w === 'storm' && Math.random() < dt * .09) { this.flash = .5; if (Math.random() < .6) this.bolt = [.08 + Math.random() * .84, .1 + Math.random() * .5, Math.random(), 1]; this.onThunder && this.onThunder(); }
    if (this.sea && this.sea[2] > .3 && w !== 'rain' && w !== 'storm') { const v = this.vis, T = this.time, W = v[2] - v[0], H = v[3] - v[1]; for (let i = 0; i < 16 * this.sea[2]; i++) { const r = hash(i, 29), ph = (T * (.05 + (r % 7) * .006) + (r % 991) / 991) % 1, a = v[0] + (((r >>> 7) % 1013) / 1013 + ph * .25) % 1 * W, b = v[1] + ph * H + Math.sin(T * 1.7 + i) * 10; this.glow(B, (a / 48 + b / 24) / 2, (b / 24 - a / 48) / 2, 0, 1.1, i % 3 ? [222, 164, 48] : [196, 92, 38], .85, 1, 1.1, 60); } }
  }
}
