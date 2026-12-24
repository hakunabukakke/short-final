// A terminal full of people, made from a small formant voice. Nobody says anything: the syllables are random vowels.
const VOWEL = [[730, 1090, 2440], [530, 1840, 2480], [390, 1990, 2550], [570, 840, 2410], [440, 1020, 2240], [300, 870, 2240], [640, 1190, 2390], [490, 1350, 1690]], SR = 22050;
let seed = 77; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647, P = l => l[Math.floor(R() * l.length)];
// one speaker added into d, which is a loop: writes wrap round the end
function speak(d, { t0, until, f0, vol, tract = 1, rest = [.5, 2.6], far = 0 }) {
  const N = d.length; let t = t0, ph = 0, A = P(VOWEL), y = [0, 0, 0, 0, 0, 0], lpf = 0, nz = 0;
  while (t < until) {
    const syl = 3 + Math.floor(R() * 7), mood = .92 + R() * .2; for (let s = 0; s < syl && t < until; s++) {
      const B = P(VOWEL), len = .1 + R() * .15 + (s === syl - 1 ? .09 : 0), n = Math.floor(len * SR), i0 = Math.floor(t * SR), fall = 1.1 - .24 * s / syl, pa = f0 * mood * fall * (.94 + R() * .14), pb = pa * (.9 + R() * .16), stress = .55 + R() * .45, hs = R() < .55 ? .12 + R() * .16 : 0, hn = Math.floor((.025 + R() * .05) * SR);
      let a = [0, 0, 0], b = [0, 0, 0]; for (let i = 0; i < n; i++) {
        const u = i / n; if (i % 64 === 0) for (let k = 0; k < 3; k++) { const w = Math.min(1, u * 3), F = (A[k] + (B[k] - A[k]) * w) * tract, bw = [80, 110, 170][k], r = Math.exp(-Math.PI * bw / SR); a[k] = 2 * r * Math.cos(2 * Math.PI * F / SR); b[k] = -r * r; }
        ph += (pa + (pb - pa) * u) / SR; if (ph >= 1) ph -= 1; const gl = ph < .6 ? Math.sin(Math.PI * ph / .6) ** 2 : 0, x = (gl - .3) * .1 + (R() - .5) * .006; let o = 0; for (let k = 0; k < 3; k++) { const v = x * [1, .62, .3][k] + a[k] * y[k * 2] + b[k] * y[k * 2 + 1]; y[k * 2 + 1] = y[k * 2]; y[k * 2] = v; o += v; }
        o *= Math.sin(Math.PI * Math.min(1, u * 1.02)) ** .55 * stress; if (hs && i < hn) { const w = R() * 2 - 1; nz += (w - nz) * .5; o += (w - nz) * hs * Math.sin(Math.PI * i / hn); } lpf += (o - lpf) * (1 - far * .72); d[(i0 + i) % N] += lpf * vol;
      }
      A = B; t += len + (R() < .2 ? .05 : .012);
    }
    t += rest[0] + R() * (rest[1] - rest[0]);
  }
}
function level(d, rms) { let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i]; const k = rms / Math.sqrt(s / d.length || 1); for (let i = 0; i < d.length; i++) d[i] *= k; }
// Built one voice at a time so that no frame waits for it.
export function crowdBuffer(c, done, people = 15, sec = 11) {
  const b = c.createBuffer(2, SR * sec, SR), ch = [b.getChannelData(0), b.getChannelData(1)]; let i = 0; const go = () => {
    if (i < people) { const lady = i % 2, far = i / people; speak(ch[i % 4 < 2 ? 0 : 1], { t0: R() * 2, until: sec + R(), f0: lady ? 165 + R() * 60 : 92 + R() * 45, tract: lady ? 1.14 : .98, vol: 1 - far * .6, far }); i++; return done.sync ? go() : setTimeout(go, 12); }
    for (let k = 0; k < 2; k++) { const d = ch[k], o = ch[1 - k]; if (!k) for (let j = 0; j < d.length; j++) { const p = d[j], q = o[j]; d[j] = p + q * .45; o[j] = q + p * .45; } } // everybody is a little in both ears
    for (const d of ch) { for (let s = .3; s < sec - .3; s += .23 + R() * .5) { const n = 500, i0 = Math.floor(s * SR), v = .03 + R() * .05; let y = 0; for (let j = 0; j < n; j++) { y += ((R() * 2 - 1) - y) * .22; d[i0 + j] += y * v * Math.exp(-j / 90); } } level(d, .11); } done.fn(b);
  }; go();
}
export function announcement(c) { const sec = 3.2 + R() * 1.6, b = c.createBuffer(1, Math.floor(SR * (sec + 1)), SR), d = b.getChannelData(0); speak(d, { t0: .05, until: sec, f0: 188 + R() * 30, tract: 1.13, vol: 1, rest: [.18, .45] }); level(d, .13); return b; }
