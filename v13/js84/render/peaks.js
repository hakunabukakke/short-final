// The mountains round a valley (sim/vale.js): a net over the land, shaded on the graphics chip, painted into the kept picture with real depth, so the
// trees on it, the field below it and the airplanes in front of it all sort themselves out. It also carries the land on past the edge of the map.
import { N } from '../config.js';
import { valeOf, elev, cover, noise } from '../sim/vale.js';
const M0 = -62, M1 = N + 62, CH = 12;
const VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aC;
uniform vec2 uCam,uView; uniform float uK; out vec3 vP,vN; out vec2 vC; out vec2 vW;
void main(){ vec2 p=vec2((aP.x-aP.y)*48.0,(aP.x+aP.y)*24.0-aP.z*58.79); vP=aP; vN=aN; vC=aC; vW=vec2((aP.x-aP.y)*48.0,(aP.x+aP.y)*24.0); vec2 q=(p-uCam)*uK/uView*2.0; gl_Position=vec4(q.x,-q.y,0.0,1.0); }`;
const FS = `#version 300 es
precision highp float; in vec3 vP,vN; in vec2 vC; in vec2 vW; out vec4 o; uniform sampler2D uNoise; uniform vec3 uAmb,uGrass,uShT; uniform float uNight,uSnow,uTop; uniform vec4 uSea,uLand; uniform float uK;
float n(vec2 p){ return texture(uNoise,p).g; }
void main(){
  vec2 w=vP.xy, iso=vW*vec2(1.0,2.0); vec3 nn=normalize(vN); float h=vP.z, up=step(0.02,h);
  // the grass of the field, shaded the way the field is, so that the two meet without a line
  vec3 c=uGrass; float n1=texture(uNoise,iso/2100.0+0.31).r, n2=texture(uNoise,iso/640.0).g, n3=texture(uNoise,iso/150.0).b, L=dot(c,vec3(0.3,0.6,0.1));
  float dry=smoothstep(0.36,0.76,n1*0.70+n2*0.30)*0.50+smoothstep(0.52,0.85,n2)*0.14; c=mix(mix(c,L*vec3(1.02,1.045,0.76),0.42),L*vec3(1.17,1.08,0.76),dry)*(0.90+0.14*n2+0.09*n3); c*=0.94+0.12*texture(uNoise,iso/37.0).b; L=dot(c,vec3(0.3,0.6,0.1));
  vec3 s=c*vec3(0.94,1.03,0.88)*uSea.x+c*uSea.y+mix(c,L*vec3(1.26,1.08,0.62),0.55)*uSea.z+mix(c,L*vec3(1.18,1.05,0.78),0.80)*uSea.w; s=mix(s,vec3(dot(s,vec3(0.3,0.6,0.1))),uLand.w)*uLand.rgb; c=s;
  vec3 open_=c;
  // three flat looks at the noise, by the way the ground faces, so that steep ground is not smeared
  vec3 a=abs(nn); a=pow(a,vec3(4.0)); a/=a.x+a.y+a.z; vec3 P=vP*vec3(1.0,1.0,1.2);
  #define TRI(k) (n(P.yz*(k))*a.x+n(P.xz*(k))*a.y+n(P.xy*(k))*a.z)
  float r1=TRI(0.031), r2=TRI(0.113), r3=TRI(0.41), slope=1.0-nn.z;
  // heath and scree above the trees, then rock where it is steep or high
  vec3 heath=mix(vec3(0.43,0.42,0.28),vec3(0.50,0.47,0.34),r2); float hi=h/uTop; c=mix(c,heath,up*smoothstep(0.30,0.62,hi+(r1-0.5)*0.35)*0.8);
  float rk=clamp((slope*1.55+hi*0.80-0.66+(r2-0.5)*0.55+(r3-0.5)*0.30)*4.0,0.0,1.0); vec3 rock=mix(vec3(0.36,0.33,0.31),vec3(0.62,0.56,0.50),r3*0.55+r1*0.45); float band=abs(fract(h*0.55+r2*1.1+r1)-0.5)*2.0; rock*=0.90+0.13*smoothstep(0.2,0.8,band)+0.16*(texture(uNoise,vP.xy*0.9+vP.z*0.31).b-0.45); c=mix(c,rock,rk*up);
  // the forest: dark crowns, thinning out towards the top
  float f=smoothstep(0.28,0.62,vC.x+(r3-0.5)*0.55); vec3 tree=mix(vec3(0.105,0.165,0.095),vec3(0.20,0.285,0.145),r3*0.75+0.25*r2); float leaf=smoothstep(0.56,0.66,n(w*0.047+0.3)); tree=mix(tree,mix(vec3(0.27,0.36,0.16),vec3(0.70,0.52,0.14),uSea.z)*(0.7+0.6*r3),leaf*0.55*(1.0-uSea.w*0.5)); tree*=mix(vec3(1.0),vec3(0.72,0.78,0.92),min(1.0,uSnow*1.6)); c=mix(c,tree,f*up*0.93);
  c=mix(c,open_*vec3(1.05,1.08,0.95),vC.y*up*0.85);
  // snow: what lies everywhere, what stays on the tops, and the runs in winter
  float cap=smoothstep(0.0,0.10,hi-(1.02-0.60*uSea.w-0.18*uSea.x-0.14*uSea.z)+(r1-0.5)*0.30+(r3-0.5)*0.10-slope*0.35), lie=smoothstep(0.0,0.35,uSnow*1.35-(texture(uNoise,iso/300.0).g*0.6+texture(uNoise,iso/90.0).b*0.4)+0.12)*(1.0-0.74*f*up)*(1.0-0.55*rk*up); float sn=max(cap*up*(1.0-(0.5-0.3*uSea.w)*rk),lie*0.92); sn=max(sn,vC.y*up*max(uSea.w,uSnow)*0.95); c=mix(c,vec3(0.82,0.87,0.95)*(0.90+0.14*texture(uNoise,iso/90.0).b),sn);
  // the sun from the south west, as on the field; slopes that turn away from it get the light of the sky
  float d=dot(nn,normalize(vec3(-0.42,0.62,0.86)))/0.755, foot=smoothstep(0.0,1.1,h), li=mix(1.0,0.40+0.60*clamp(d,0.0,1.55),foot); li=mix(li,min(li,1.03),sn); li*=mix(1.0,0.90+0.22*(r3-0.3),up*f); vec3 sky=mix(vec3(0.80,0.90,1.10),vec3(1.03,1.0,0.95),clamp(d,0.0,1.0));
  // haze with height and distance
  c=mix(c,vec3(0.56,0.62,0.68),up*0.20*smoothstep(0.2,1.3,hi));
  vec3 cn=mix(c,dot(c,vec3(0.3,0.6,0.1))*vec3(0.94,0.98,1.30),0.52*uNight); o=vec4(cn*uAmb*li*mix(vec3(1.0),mix(sky,min(sky,vec3(1.0)),sn),foot),1.0);
  if(vP.x>95.999&&abs(vP.y-74.5)<0.5) o.rgb=vec3(0.27,0.27,0.28)*uAmb*(abs(vP.y-74.5)<0.03?1.9:1.0);
  float dep=(vP.x+vP.y)*0.61237+vP.z*0.5-0.02; gl_FragDepth=h<0.02?1.0:1.0-clamp((dep+12.0)/160.0,0.0,1.0);
}`;
const GRASS = [.33, .40, .22];
export class Peaks {
  constructor(R) { this.R = R; this.name = ''; this.gen = -1; }
  sync(st) { // the net for this valley, once
    const v = valeOf(st), R = this.R, gl = R.gl, want = v ? st.vale : ''; if (this.name === want && (this.gen === R.gen || !v)) return !!v; if (this.vao && this.gen === R.gen) { gl.deleteVertexArray(this.vao); gl.deleteBuffer(this.vb); gl.deleteBuffer(this.ib); } this.vao = null; this.name = want; this.gen = R.gen; if (!v) return false; this.grass(); /* now, not while drawing: reading a picture turns the painting to another sheet */
    if (this.pg !== R.gen) { this.pg = R.gen; this.P = R.prog(VS, FS); }
    const n = M1 - M0 + 1, H = new Float32Array(n * n), at = (i, j) => H[(j < 0 ? 0 : j >= n ? n - 1 : j) * n + (i < 0 ? 0 : i >= n ? n - 1 : i)]; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = elev(v, i + M0, j + M0);
    const V = new Float32Array(n * n * 8); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 8, h = H[j * n + i], dx = (at(i - 1, j) - at(i + 1, j)) * .72, dy = (at(i, j - 1) - at(i, j + 1)) * .72, l = Math.hypot(dx, dy, 1), c = h > 0 ? cover(v, i + M0, j + M0, h) : [0, 0]; V[o] = i + M0; V[o + 1] = j + M0; V[o + 2] = h; V[o + 3] = dx / l; V[o + 4] = dy / l; V[o + 5] = 1 / l; /* a little steeper to the light than it is */ V[o + 6] = c[0]; V[o + 7] = c[1]; }
    const I = [], B = this.chunks = []; for (let q = 0; q < 2 * n / CH; q++) for (let p = 0; p <= q; p++) { const ci = p * CH, cj = (q - p) * CH; if (ci >= n - 1 || cj >= n - 1) continue; const s = I.length; let hi = 0; for (let j = cj; j < Math.min(n - 1, cj + CH); j++) for (let i = ci; i < Math.min(n - 1, ci + CH); i++) { const x = i + M0, y = j + M0, a = j * n + i, z = Math.max(H[a], H[a + 1], H[a + n], H[a + n + 1]); if (x >= 0 && y >= 0 && x < N && y < N && !(z > 0)) continue; hi = Math.max(hi, z); I.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
      if (I.length > s) { const x = ci + M0, y = cj + M0, e = CH; B.push([s, I.length - s, (x - y - e) * 48, (x + y) * 24 - hi * 58.79, (x + e - y) * 48, (x + y + 2 * e) * 24]); } }
    this.vao = gl.createVertexArray(); this.vb = gl.createBuffer(); this.ib = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferData(gl.ARRAY_BUFFER, V, gl.STATIC_DRAW); for (const [k, c, o] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, c, gl.FLOAT, false, 32, o); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(I), gl.STATIC_DRAW); gl.bindVertexArray(null); return true;
  }
  grass() { if (this.gc) return this.gc; const c = this.R.atlas.toCanvas('g_grass_0'); if (!c) return GRASS; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } return this.gc = n ? [r / n / 255, g / n / 255, b / n / 255] : GRASS; }
  draw(lit, X, Y, w, h, still, box) { // into the squares of the kept picture that are being painted
    if (!this.vao) return; const gl = this.R.gl, u = this.P.u; lit(this.P, X, Y, w, h, still); gl.uniform3f(u.uGrass, ...(this.gc || GRASS)); gl.uniform1f(u.uTop, this.top); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.bindVertexArray(this.vao);
    for (const [s, c, x0, y0, x1, y1] of this.chunks) if (x0 < box[2] && x1 > box[0] && y0 < box[3] && y1 > box[1]) gl.drawElements(gl.TRIANGLES, c, gl.UNSIGNED_INT, s * 4); gl.bindVertexArray(null);
  }
  // trees on the lower slopes, in front of the painted forest
  trees(st, put) {
    const v = valeOf(st); if (!v) return; this.top = v.top; const L = []; for (let q = -60; q < 2 * N + 60; q++) for (let x = Math.max(-34, q - N - 34); x <= Math.min(N + 34, q + 34); x++) { const y = q - x, r = noise(x * 7.31, y * 5.17, 91), z = elev(v, x + .5, y + .5), on = z > 0 || x < 0 || y < 0 || x >= N || y >= N; if (!on || z > v.top * .55 || Math.abs(y - 74) < 2) continue; const c = z > 0 ? cover(v, x + .5, y + .5, z)[0] : noise(x * .12, y * .12, 77) > .66 ? .5 : .03; if (r > c * .82) continue; L.push([1 + Math.floor(noise(x * 3.3, y * 3.9, 92) * 11.99), x, y, z]); } for (const t of L) put('s_' + t[0], t[1], t[2], t[3]);
  }
}
