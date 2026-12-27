// Loads the indexed-colour sprite pages. Each texel is data, not colour:
//   R = index into the model's own palette (0 empty, 1 shadow), G = depth inside the sprite, B = livery shade or night glow.
export class Atlas {
  constructor() { this.sprites = {}; this.meta = {}; this.pages = []; this.images = []; this.palettes = []; this.blobs = []; }

  async load(base, onProgress) {
    this.base = base; const js = await (await fetch(base + 'sprites14.json')).json();
    if (js.pages.length > 4) { js.pages.splice(4, 0, ['', 0, 0, 0, 3]); for (const k in js.sprites) if (js.sprites[k][0] > 3) js.sprites[k][0]++; } // number four is the paver's own page, made in the browser
    this.palettes = js.palettes; this.meta = js.meta; this.pages = js.pages;
    for (const k in js.sprites) {
      const s = js.sprites[k];
      this.sprites[k] = { page: s[0], x: s[1], y: s[2], w: s[3], h: s[4], ox: s[5], oy: s[6], d0: s[7], d1: s[8], pal: s[9] || 0 };
    }
    const now = js.pages.filter(p => !p[4]), got = js.pages.map(() => 0), total = now.reduce((a, p) => a + (p[3] || 3e6), 0);
    const get = async (p, i) => {
      const r = await fetch(base + p[0]); let blob;
      if (r.body && r.body.getReader) {
        const rd = r.body.getReader(), parts = [];
        for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got[i] += value.length; !p[4] && onProgress && onProgress(got.reduce((a, b) => a + b, 0) / total); }
        blob = new Blob(parts, { type: /webp$/.test(p[0]) ? 'image/webp' : 'image/png' });
      } else blob = await r.blob();
      const im = await this.decode(blob); this.blobs[i] = blob; return im;
    };
    await Promise.all(js.pages.map(async (p, i) => { if (!p[4]) this.images[i] = await get(p, i); }));
    // The big aircraft come along once the game is on screen; three tries before giving up on them.
    this.rest = async onPage => { this.onPage = onPage; for (let i = 0; i < js.pages.length; i++) if (js.pages[i][4] === 1) await this.fetch(i, onPage); };
    // Pages marked 2 hold aircraft that not every airport sees: fetched the first time one of them is on its way.
    this.fetch = async (i, onPage) => { for (let k = 0; k < 3; k++) try { this.images[i] = await get(js.pages[i], i); onPage(i); return true; } catch (e) { await new Promise(r => setTimeout(r, 1500 * (k + 1))); } return false; };
    this.asked = new Map(); this.want = i => { if (js.pages[i][4] !== 2 || !this.onPage) return null; let p = this.asked.get(i); if (!p) { p = this.fetch(i, this.onPage); this.asked.set(i, p); p.then(ok => { if (!ok) setTimeout(() => this.asked.delete(i), 20000); }); } return p; };
  }

  // The files stay in memory as they came, small; the unpacked pictures live only on the graphics card. A phone that puts the game to sleep
  // throws unpacked pictures away, and then this makes them anew.
  async decode(blob) {
    try { return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
    catch (e) {
      const im = new Image(), u = URL.createObjectURL(blob);
      await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = u; });
      URL.revokeObjectURL(u); return im;
    }
  }
  // Each page carries a strip of what it should say. A browser that unpacks the small files with the least change of colour gets the PNG instead.
  right(i, d) { const c = this.pages[i][5]; if (!c || !d) return true; for (let k = 0; k < 32; k++) for (let j = 0; j < 3; j++) if (d[k * 4 + j] !== c[2][k * 3 + j]) return false; return true; }
  async second(i) { const p = this.pages[i]; if (!/webp$/.test(p[0])) return false; try { const r = await fetch(this.base + p[0].replace('webp', 'png')); if (!r.ok) return false; this.blobs[i] = await r.blob(); p[0] = p[0].replace('webp', 'png'); return true; } catch (e) { return false; } }
  drop(i) { const im = this.images[i]; if (im && im.close) im.close(); this.images[i] = null; }
  // raw texels of one page, from the picture while it is there, else back from the graphics card
  read(page, x, y, w, h) {
    const im = this.images[page]; if (!im) return this.fromCard ? this.fromCard(page, x, y, w, h) : null;
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, x, y, w, h, 0, 0, w, h); return g.getImageData(0, 0, w, h).data;
  }

  // Decode one sprite to a normal 2D canvas, for the interface.
  tins(name) { const m = this.meta[name.replace(/_r\d.*$/, '')]; return m && m.paint; } // the colours a building comes in
  toCanvas(name, c1, c2) {
    const tin = this.tins(name); c1 = c1 || (tin ? tin[0] : '#c8322b'); c2 = c2 || (tin ? tin[1] : '#f4f1e8'); if (this.plain) { const c = this.plain(name); if (c !== undefined) return c; }
    const s = this.sprites[name]; const raw = s && this.read(s.page, s.x, s.y, s.w, s.h); if (!raw) return null;
    const c = document.createElement('canvas'); c.width = s.w; c.height = s.h;
    const g = c.getContext('2d', { willReadFrequently: true });
    const im = g.createImageData(s.w, s.h), d = im.data, L = [hexLin(c1), hexLin(c2)];
    d.set(raw); for (let i = 0; i < d.length; i += 4) {
      const idx = d[i], b = d[i + 2];
      if (idx < 2) { d[i + 3] = 0; continue; }
      if (b >= 64) {
        const l = L[b >= 160 ? 1 : 0], sh = Math.pow(((b - 64) % 96) / 95, 2.2) * 1.4;
        for (let k = 0; k < 3; k++) d[i + k] = 255 * Math.pow(Math.min(1, l[k] * Math.min(sh, 1) + Math.max(sh - 1, 0) * 0.8), 1 / 2.2);
      } else { const P = this.palettes[s.pal], q = (idx - 2) * 3; d[i] = P[q]; d[i + 1] = P[q + 1]; d[i + 2] = P[q + 2]; }
    }
    g.putImageData(im, 0, 0); return c;
  }

  // Sprite fitted into a w x h canvas with crisp pixels.
  icon(name, w, h, c1, c2, dpr = 2) {
    const src = this.toCanvas(name, c1, c2); if (!src) return null;
    const c = document.createElement('canvas'); c.width = w * dpr; c.height = h * dpr; c.style.width = w + 'px'; c.style.height = h + 'px';
    const g = c.getContext('2d'); let k = Math.min(c.width / src.width, c.height / src.height);
    g.imageSmoothingQuality = 'high';
    const W = src.width * k, H = src.height * k; g.drawImage(src, Math.round((c.width - W) / 2), Math.round((c.height - H) / 2), W, H);
    return c;
  }
}
export const hexLin = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
export const hexU8 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
