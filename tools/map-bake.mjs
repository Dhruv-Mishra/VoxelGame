// Bake the map's base images (src/74-map.js draws streets, buildings and names over them): `node tools/map-bake.mjs [port]`, with
// tools/serve.mjs running and a fresh output.html. Boots the game headless, reads the layers to bake from UI.map.layers (name, bounds,
// px per metre) and writes assets/map-<name>.webp: a dusk chart of the ground with hill shading, 20 m contours and water depth.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), pw = require('playwright');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..'), port = +process.argv[2] || 8765;
const launch = (opts) => pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], ...opts });
const browser = await launch({}).catch(() => launch({ channel: 'chrome' }));
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.goto(`http://127.0.0.1:${port}/output.html?nostream&v=${Date.now()}`);
  await page.waitForFunction(() => window.__af && window.__af.ready, null, { timeout: 600000 });
  const images = await page.evaluate(() => {
    const AF = window.__af, W = AF.W, O = AF.outland, P = AF.PLAN, isle = P.world.island;
    AF.outlandSites?.settle?.(); AF.wayside?.settle?.();
    const SEA = [31, 58, 74], SHOAL = [52, 98, 112], LAKE = [44, 86, 103], mix = (a, b, k) => a + (b - a) * k, clamp = (v) => Math.min(1, Math.max(0, v));
    const bake = (L) => {
      const w = Math.ceil((L.x1 - L.x0) * L.px), h = Math.ceil((L.z1 - L.z0) * L.px), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const g = cv.getContext('2d'), im = g.createImageData(w, h), D = im.data, H = new Float32Array(w * h), city = new Uint8Array(w * h);
      const X = (c) => L.x0 + (c + 0.5) / L.px, Z = (r) => L.z0 + (r + 0.5) / L.px;
      for (let r = 0, i = 0; r < h; r++) for (let c = 0; c < w; c++, i++) { const k = W.col(X(c), Z(r)); city[i] = k >= 0 ? 1 : 0; H[i] = k >= 0 ? W.H[k] * 0.25 : O.h(X(c), Z(r)); }
      for (let r = 0, i = 0; r < h; r++) for (let c = 0; c < w; c++, i++) {
        const x = X(c), z = Z(r), e = H[i], we = c ? H[i - 1] : e, no = r ? H[i - w] : e, o = i * 4, wy = city[i] ? null : O.waterY(x, z), wet = city[i] ? e < -1.1 : wy !== null && e <= (wy ?? -1.25) + 0.05;
        let col;
        if (wet) {
          const lake = !city[i] && wy > 0, edge = clamp(Math.min(c, r, w - 1 - c, h - 1 - r) / 30), k = lake ? 0 : 1 - (1 - Math.pow(clamp((-1.25 - e) / 2.6), 0.7)) * edge;
          col = lake ? LAKE : [mix(SHOAL[0], SEA[0], k), mix(SHOAL[1], SEA[1], k), mix(SHOAL[2], SEA[2], k)];
        } else {
          const hex = AF.PAL.hex[city[i] ? W.C[W.col(x, z)] : O.colTop(x, z, e, (Math.abs(e - we) + Math.abs(e - no)) * L.px / 2, 2)] || 0x83916b, R = hex >> 16 & 255, G = hex >> 8 & 255, B = hex & 255, lum = R * 0.3 + G * 0.59 + B * 0.11;
          let k = Math.min(1.3, Math.max(0.6, 1 + ((e - we) * 0.12 + (e - no) * 0.1) * L.px * 1.6));
          if (!city[i] && (Math.floor(e / 20) !== Math.floor(we / 20) || Math.floor(e / 20) !== Math.floor(no / 20))) k *= 0.8;
          col = [(mix(lum, R, 0.62) * 0.5 + 17) * k, (mix(lum, G, 0.62) * 0.5 + 27) * k, (mix(lum, B, 0.62) * 0.5 + 33) * k];
        }
        D[o] = col[0]; D[o + 1] = col[1]; D[o + 2] = col[2]; D[o + 3] = 255;
      }
      g.putImageData(im, 0, 0); g.scale(L.px, L.px); g.translate(-L.x0, -L.z0);
      const box = (x0, z0, x1, z1, fill) => { g.fillStyle = fill; g.fillRect(Math.min(x0, x1), Math.min(z0, z1), Math.abs(x1 - x0), Math.abs(z1 - z0)); };
      for (const b of AF.buildings) if (b.box && b.kind !== 'zoo') box(b.box[0], b.box[2], b.box[3], b.box[5], '#5c7282');
      for (const p of O.wayside || []) box(p.x - p.rx * 0.7, p.z - p.rz * 0.7, p.x + p.rx * 0.7, p.z + p.rz * 0.7, '#5c7282');
      for (const s of [isle.airstrip, P.world.key.airstrip]) if (s) { box(s.x0, s.z - s.w / 2, s.x1, s.z + s.w / 2, '#7d909c'); g.strokeStyle = '#c9d6de'; g.lineWidth = 0.8; g.setLineDash([9, 8]); g.beginPath(); g.moveTo(s.x0 + 8, s.z); g.lineTo(s.x1 - 8, s.z); g.stroke(); g.setLineDash([]); }
      const pier = isle.landing && isle.landing.pier; if (pier) box(pier.x0, pier.z0, pier.x1, pier.z1, '#a08e6d');
      return cv.toDataURL('image/webp', 0.88);
    };
    return AF.ui.map.layers.map((L) => [L.name, bake(L)]);
  });
  fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
  for (const [name, url] of images) { const file = path.join(root, 'assets', 'map-' + name + '.webp'), bytes = Buffer.from(url.split(',')[1], 'base64'); fs.writeFileSync(file, bytes); console.log('wrote', file, (bytes.length / 1024).toFixed(0) + ' KB'); }
} finally { await browser.close(); }
