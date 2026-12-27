// Everything that stands still (ground, fields, trees, buildings and their shadows) is painted once and kept, with its depth.
// Each frame only shows that picture and draws what moves on top. The picture is made of squares on a sheet that wraps round, so moving the
// view paints only what comes in at the edge. As the light changes, a second sheet is filled a strip at a time, and then the two change places.
import * as THREE from './three.module.min.js';
export const CE = 128, EL = .62, FAR = 400, C0 = 260, H2 = Math.SQRT1_2;
export const RIGHT = new THREE.Vector3(H2, 0, -H2), UP = new THREE.Vector3(-Math.sin(EL) * H2, Math.cos(EL), -Math.sin(EL) * H2), FWD = new THREE.Vector3(-Math.cos(EL) * H2, -Math.sin(EL), -Math.cos(EL) * H2);
const mod = (a, n) => ((a % n) + n) % n, ROWS = 4;
// a camera that sees the pixels u0..u1, v0..v1 of the endless picture; S: pixels for one unit. The depth of a place never depends on the view.
export function frameCam(c, u0, v0, u1, v1, S) { const u = (u0 + u1) / 2 / S, v = (v0 + v1) / 2 / S, a = (u1 - u0) / 2 / S, b = (v1 - v0) / 2 / S; c.up.set(0, 1, 0); c.position.set(0, 0, 0).addScaledVector(FWD, -C0).addScaledVector(RIGHT, u).addScaledVector(UP, v); c.lookAt(c.position.x + FWD.x, c.position.y + FWD.y, c.position.z + FWD.z); c.left = -a; c.right = a; c.top = b; c.bottom = -b; c.near = 1; c.far = FAR; c.updateProjectionMatrix(); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); }
const tri = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); return g; }, VS = 'void main(){ gl_Position=vec4(position.xy,0.0,1.0); }';

export class Keep {
  constructor(gl) {
    this.gl = gl; this.samples = 4; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, FAR); this.A = { ok: false }; this.B = { ok: false }; this.painted = 0;
    this.copyMat = new THREE.ShaderMaterial({ uniforms: { tC: { value: null }, tD: { value: null }, off: { value: new THREE.Vector2() } }, vertexShader: VS, fragmentShader: 'uniform sampler2D tC, tD; uniform vec2 off; void main(){ ivec2 p=ivec2(gl_FragCoord.xy-off); gl_FragColor=texelFetch(tC,p,0); gl_FragDepth=texelFetch(tD,p,0).r; }', depthFunc: THREE.AlwaysDepth, blending: THREE.NoBlending, toneMapped: false });
    const q = new THREE.Mesh(tri(), this.copyMat); q.frustumCulled = false; this.copyScene = new THREE.Scene(); this.copyScene.add(q);
    // the kept picture on the screen, with the shade of what moves laid over it. Its alpha says how much of the light there comes from the sun.
    this.u = { tC: { value: null }, tD: { value: null }, sz: { value: new THREE.Vector2() }, base: { value: new THREE.Vector2() }, res: { value: new THREE.Vector2() }, ratio: { value: 1 }, inv: { value: new THREE.Matrix4() }, tS: { value: null }, mS: { value: new THREE.Matrix4() }, flash: { value: 0 } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, depthFunc: THREE.AlwaysDepth, blending: THREE.NoBlending, toneMapped: false, fragmentShader: `#include <packing>
      uniform sampler2D tC, tD, tS; uniform vec2 sz, base, res; uniform float ratio, flash; uniform mat4 inv, mS;
      void main(){ vec2 P=gl_FragCoord.xy*ratio+base; vec4 c=texture2D(tC,P/sz); float d=texelFetch(tD,ivec2(mod(floor(P),sz)),0).r; gl_FragDepth=d;
        vec3 w=(inv*vec4(gl_FragCoord.xy/res*2.0-1.0,d*2.0-1.0,1.0)).xyz, q=(mS*vec4(w,1.0)).xyz;
        if(c.a>0.02&&all(greaterThan(q,vec3(0.002)))&&all(lessThan(q,vec3(0.998)))){ float e=1.1/float(textureSize(tS,0).x), z=q.z-0.0012, s=0.0; for(int i=0;i<5;i++){ vec2 o=i==4?vec2(0.0):vec2(float(i%2)-0.5,float(i/2)-0.5)*1.7*e; s+=step(z,unpackRGBAToDepth(texture2D(tS,q.xy+o))); } float k=1.0-s/5.0; if(k>0.0) c.rgb*=pow(vec3(max(0.02,1.0-c.a*k)),vec3(0.92,0.88,0.82)); }
        gl_FragColor=vec4(c.rgb*(1.0+flash),1.0); }` });
    this.show = new THREE.Mesh(tri(), m); this.show.frustumCulled = false; this.show.renderOrder = -1000;
  }
  target(w, h, samples) { const t = new THREE.WebGLRenderTarget(w, h, { samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); t.texture.internalFormat = 'RGBA8'; return t; }
  size(W, H) {
    const nx = Math.ceil(W / CE) + 2, ny = Math.ceil(H / CE) + 2; this.W = W; this.H = H; if (nx === this.nx && ny === this.ny) return; this.nx = nx; this.ny = ny; for (const k of ['A', 'B']) { const Q = this[k]; if (Q.t) { Q.t.depthTexture.dispose(); Q.t.dispose(); } this[k] = { t: this.target(nx * CE, ny * CE, 0), own: new Array(nx * ny).fill(null), ok: false }; } this.tiles();
  }
  // squares are painted here first, with smooth edges
  tiles() { if (this.tile) { this.tile.depthTexture.dispose(); this.tile.dispose(); } const t = this.tile = this.target(this.nx * CE, ROWS * CE, this.samples); t.texture.colorSpace = THREE.SRGBColorSpace; t.isXRRenderTarget = true; } // (so that colours come out finished, as on the screen)
  start(Q, S, P) { Q.S = S; Q.P = P; Q.ok = true; Q.own.fill(null); }
  // the oblongs of the view that this sheet does not have yet
  missing(Q, u0, v0, u1, v1) {
    const { nx, ny } = this, a = Math.floor(u0 / CE), b = Math.floor((u1 - 1) / CE), c = Math.floor(v0 / CE), d = Math.floor((v1 - 1) / CE), out = []; if (b - a >= nx || d - c >= ny) return null;
    for (let y = c; y <= d; y++) { let run = null; for (let x = a; x <= b + 1; x++) { const sx = mod(x, nx), has = x > b || Q.own[mod(y, ny) * nx + sx] === x + ',' + y; if (run && (has || sx === 0)) { const p = out.find(q => q.x === run.x && q.w === x - run.x && q.y + q.h === y && q.h < ROWS && mod(y, ny) !== 0); if (p) p.h++; else out.push({ ...run, w: x - run.x, h: 1 }); run = null; } if (!has && !run) run = { x, y }; } } return out;
  }
  forget(Q, u0, v0, u1, v1) { if (!Q.ok) return; for (let y = Math.floor(v0 / CE); y <= Math.floor(v1 / CE); y++) for (let x = Math.floor(u0 / CE); x <= Math.floor(u1 / CE); x++) { const i = mod(y, this.ny) * this.nx + mod(x, this.nx); if (Q.own[i] === x + ',' + y) Q.own[i] = null; } }
  paint(Q, r, scene) {
    const gl = this.gl, w = r.w * CE, h = r.h * CE, t = this.tile, sx = mod(r.x, this.nx) * CE, sy = mod(r.y, this.ny) * CE; frameCam(this.cam, r.x * CE, r.y * CE, (r.x + r.w) * CE, (r.y + r.h) * CE, Q.S);
    t.viewport.set(0, 0, w, h); t.scissor.set(0, 0, w, h); t.scissorTest = true; gl.setRenderTarget(t); gl.autoClear = true; gl.render(scene, this.cam); const T = Q.t; T.viewport.set(sx, sy, w, h); T.scissor.set(sx, sy, w, h); T.scissorTest = true; const u = this.copyMat.uniforms; u.tC.value = t.texture; u.tD.value = t.depthTexture; u.off.value.set(sx, sy);
    gl.autoClear = false; gl.setRenderTarget(T); gl.render(this.copyScene, this.cam); gl.setRenderTarget(null); gl.autoClear = true; for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) Q.own[mod(y, this.ny) * this.nx + mod(x, this.nx)] = x + ',' + y; this.painted += r.w * r.h;
  }
  swap() { const q = this.A; this.A = this.B; this.B = q; q.ok = false; }
  put(Q, u0, v0, S, cam, sun) { const u = this.u, k = Q.S / S, sw = this.nx * CE, sh = this.ny * CE; u.tC.value = Q.t.texture; u.tD.value = Q.t.depthTexture; u.sz.value.set(sw, sh); u.ratio.value = k; u.base.value.set(mod(u0 * k, sw), mod(v0 * k, sh)); u.res.value.set(this.W, this.H); u.inv.value.copy(cam.projectionMatrix).multiply(cam.matrixWorldInverse).invert(); u.mS.value = sun.shadow.matrix; this.show.onBeforeRender = () => { u.tS.value = sun.shadow.map ? sun.shadow.map.texture : null; }; }
  // Did the depth really arrive? Some graphics chips fail to keep it when edges are smoothed.
  works(Q) {
    const gl = this.gl, m = new THREE.ShaderMaterial({ uniforms: { tD: { value: Q.t.depthTexture } }, vertexShader: VS, fragmentShader: 'uniform sampler2D tD; void main(){ float d=texelFetch(tD,ivec2(gl_FragCoord.xy*vec2(textureSize(tD,0))/16.0),0).r; gl_FragColor=vec4(d,fract(d*64.0),fract(d*4096.0),1.0); }', toneMapped: false, depthTest: false }), s = new THREE.Scene(), q = new THREE.Mesh(tri(), m); q.frustumCulled = false; s.add(q); const t = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: false }), a = new Uint8Array(1024); gl.setRenderTarget(t); gl.render(s, this.cam); gl.readRenderTargetPixels(t, 0, 0, 16, 16, a); gl.setRenderTarget(null); t.dispose(); m.dispose();
    const seen = new Set(); for (let i = 0; i < 256; i++) if (a[i * 4] > 2 && a[i * 4] < 253) seen.add(a[i * 4 + 1] * 256 + a[i * 4 + 2]); return seen.size > 20;
  }
}
