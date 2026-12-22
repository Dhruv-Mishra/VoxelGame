// ================================================================ 03-skymaps.js
try {
// ===== 03-skymaps: the sky and the street lamps as small prerendered maps (PERF.md §3)  (OWNER: renderer) =====
//   sky map   128 x 128 octahedral half-float: what a mirror sees in every direction, mips = roughness (metals, glass, polished stone)
//   haze map  64 x 64: the fog colour in every direction (60-atmos' haze), one lookup per pixel instead of a page of pow() and exp()
//   lamp grid a top-down window around the viewer: the light of every street lamp, sign and shop front summed per ground cell (colour,
//             reach, direction, height), baked on the CPU when the viewer has moved on. Any number of lamps costs one lookup.
// All three are plain textures filled by JS: no render targets, no shader programs, nothing that differs between browsers.
{
  const U = AF.mat.uniforms, MB = AF.MOBILE, half = THREE.DataUtils.toHalfFloat, cl = AF.clamp;
  // ------------------------------------------------------------ sky + haze
  const N = MB ? 64 : 128, M = 64, LV = Math.log2(N) + 1;
  const mk = (n, mips) => { const t = new THREE.DataTexture(new Uint16Array(n * n * 4), n, n, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = false; if (mips) { t.mipmaps = []; for (let k = n; k >= 1; k >>= 1) t.mipmaps.push({ data: new Uint16Array(k * k * 4), width: k, height: k }); } return t; };
  const sky = mk(N, true), haze = mk(M, false); U.uSkyT.value = sky; U.uHazeT.value = haze;
  const lin = []; for (let k = N; k >= 1; k >>= 1) lin.push(new Float32Array(k * k * 3));
  const dirOf = (i, j, n, o) => { let x = (i + 0.5) / n * 2 - 1, z = (j + 0.5) / n * 2 - 1; const y = 1 - Math.abs(x) - Math.abs(z); if (y < 0) { const t = x; x = (1 - Math.abs(z)) * (t >= 0 ? 1 : -1); z = (1 - Math.abs(t)) * (z >= 0 ? 1 : -1); } const l = Math.hypot(x, y, z); o.x = x / l; o.y = y / l; o.z = z / l; };
  const d = { x: 0, y: 0, z: 0 }, c = new THREE.Color(), g = new THREE.Color();
  const K = AF.skyMaps = { ver: -1, row: -1, t: 0, n: 0, ground: new THREE.Color(0.12, 0.11, 0.1), lampBuilds: 0 };
  const hazeAt = (out) => {
    const F = AF.sky.U, H = F.afSkyH.value, Sx = F.afSkyS.value, B = F.afFogB.value, G = F.afSunC.value;
    const dl = Math.hypot(d.x, d.z) || 1, sl = Math.hypot(B.x, B.z) || 1, az = Math.pow(cl((d.x * B.x + d.z * B.z) / (dl * sl) * 0.5 + 0.5, 0, 1), Math.max(Sx.w, 0.5));
    const mu = Math.max(0, d.x * B.x + d.y * B.y + d.z * B.z), gl = (Math.pow(mu, 5) * 0.28 + Math.pow(mu, 40) * 0.5) * G.w;
    out.setRGB(H.x + (Sx.x - H.x) * az + G.x * gl, H.y + (Sx.y - H.y) * az + G.y * gl, H.z + (Sx.z - H.z) * az + G.z * gl);
  };
  const skyRows = (a, b) => {
    const L = lin[0];
    for (let j = a; j < b; j++) for (let i = 0; i < N; i++) {
      dirOf(i, j, N, d); const y = d.y, o = (j * N + i) * 3;
      if (y < 0) d.y = 0;
      AF.sky.skyAt(d, c);
      if (y < 0.05) { g.copy(K.ground); const k = AF.smooth(0.05, -0.12, y); c.lerp(g, k * 0.85); }
      L[o] = Math.min(c.r, 12); L[o + 1] = Math.min(c.g, 12); L[o + 2] = Math.min(c.b, 12);
    }
  };
  const finish = () => {
    for (let l = 1; l < LV; l++) { const n = N >> l, s = lin[l - 1], q = lin[l], m = n * 2; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) q[(j * n + i) * 3 + k] = (s[((j * 2) * m + i * 2) * 3 + k] + s[((j * 2) * m + i * 2 + 1) * 3 + k] + s[((j * 2 + 1) * m + i * 2) * 3 + k] + s[((j * 2 + 1) * m + i * 2 + 1) * 3 + k]) * 0.25; }
    const one = half(1);
    for (let l = 0; l < LV; l++) { const s = lin[l], q = sky.mipmaps[l].data; for (let i = 0, e = q.length / 4; i < e; i++) { q[i * 4] = half(s[i * 3]); q[i * 4 + 1] = half(s[i * 3 + 1]); q[i * 4 + 2] = half(s[i * 3 + 2]); q[i * 4 + 3] = one; } }
    sky.needsUpdate = true;
    const q = haze.image.data; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { dirOf(i, j, M, d); hazeAt(c); const o = (j * M + i) * 4; q[o] = half(c.r); q[o + 1] = half(c.g); q[o + 2] = half(c.b); q[o + 3] = one; }
    haze.needsUpdate = true; K.n++;
  };
  K.update = () => { skyRows(0, N); finish(); K.ver = AF.sky.version; K.row = -1; };
  AF.onTick('sky-maps', 701, () => {
    if (!AF.sky || !AF.sky.skyAt) return;
    const sync = !AF.ready || AF.SHOT || AF.TEST || AF.stream.loading > 0;
    if (K.row < 0) { if (AF.sky.version === K.ver && K.n) return; if (sync || !K.n) { if (AF.sky.version !== K.ver || !K.n) K.update(); return; } K.ver = AF.sky.version; K.row = 0; return; }
    if (K.row < N) { const e = Math.min(N, K.row + 16); skyRows(K.row, e); K.row = e; return; }
    finish(); K.row = -1;
  });

  // ------------------------------------------------------------ lamp grid
  const G = MB ? 192 : 384, CELL = MB ? 1.5 : 1, SIZE = G * CELL, KINDS = new Set(['street', 'porch', 'sign', 'shop', 'lamp', 'neon', 'night', 'work']);
  const tex = () => { const t = new THREE.DataTexture(new Uint8Array(G * G * 4), G, G, THREE.RGBAFormat, THREE.UnsignedByteType); t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
  const A = tex(), D = tex(); U.uLG0.value = A; U.uLG1.value = D;
  const sum = new Float32Array(G * G * 7), tc = new THREE.Color();   // rgb, weight, dir x, dir z, height
  const LG = AF.lampGrid = { kinds: KINDS, x: 1e9, z: 1e9, job: null, n: 0, ms: 0, cell: CELL, size: SIZE, count: 0 };
  let cand = null;
  const splat = (l, x0, z0) => {
    const r = cl((l.range || 10) * 1.15, 5, 21), k = (l.intensity ?? 1) * (l.kind === 'sign' ? 0.55 : l.kind === 'street' ? 1.15 : 0.9);
    tc.set(l.color ?? 0xffc67a);
    const i0 = Math.max(0, Math.floor((l.x - r - x0) / CELL)), i1 = Math.min(G - 1, Math.ceil((l.x + r - x0) / CELL)), j0 = Math.max(0, Math.floor((l.z - r - z0) / CELL)), j1 = Math.min(G - 1, Math.ceil((l.z + r - z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = l.x - (x0 + (i + 0.5) * CELL), dz = l.z - (z0 + (j + 0.5) * CELL), h = Math.sqrt(dx * dx + dz * dz); if (h >= r) continue;
      const a = 1 - h / r, w = a * a * k, o = (j * G + i) * 7;
      sum[o] += tc.r * w; sum[o + 1] += tc.g * w; sum[o + 2] += tc.b * w; sum[o + 3] += w; sum[o + 4] += w * cl(dx / 7, -1, 1); sum[o + 5] += w * cl(dz / 7, -1, 1); sum[o + 6] += w * l.y;
    }
  };
  const encode = (j0, j1) => {
    const a = A.image.data, b = D.image.data;
    for (let i = j0 * G, e = j1 * G; i < e; i++) {
      const o = i * 7, q = i * 4, w = sum[o + 3];
      if (w < 0.004) { a[q] = a[q + 1] = a[q + 2] = a[q + 3] = 0; b[q] = b[q + 1] = 128; b[q + 2] = 20; b[q + 3] = 128; continue; }
      const iw = 1 / w; a[q] = 255 * Math.min(1, Math.sqrt(sum[o] / 5)); a[q + 1] = 255 * Math.min(1, Math.sqrt(sum[o + 1] / 5)); a[q + 2] = 255 * Math.min(1, Math.sqrt(sum[o + 2] / 5)); a[q + 3] = 255 * Math.min(1, w * 12);
      const h = cl(sum[o + 6] * iw + 8, 0, 127.9) * 255 / 128, hf = Math.floor(h); b[q] = 127.5 + sum[o + 4] * iw * 127; b[q + 1] = 127.5 + sum[o + 5] * iw * 127; b[q + 2] = hf; b[q + 3] = 127.5 + (h - hf) * 0.5 * 127;
    }
  };
  // moved > 1/8 of the window: rebuild around the viewer, ~0.7 ms a frame; the old window stays up until the new one is whole
  const runLamps = (budget) => {
    const J = LG.job, t0 = performance.now();
    while (performance.now() - t0 < budget) {
      if (J.i < J.list.length) { splat(J.list[J.i++], J.x0, J.z0); continue; }
      if (J.row < G) { encode(J.row, Math.min(G, J.row + 24)); J.row += 24; continue; }
      A.needsUpdate = D.needsUpdate = true; U.uLGB.value.set(J.x0, J.z0, 1 / SIZE, U.uLGB.value.w); LG.job = null; LG.n++; LG.count = J.list.length; return true;
    }
    return false;
  };
  AF.on('ready', () => { cand = null; });
  AF.onTick('lamp-grid', 893, () => {
    if (!AF.ready) return;
    const night = AF.mat.uniforms.uNight.value; U.uLGB.value.w = night > 0.02 && LG.n ? night : 0;
    if (night <= 0.02 && LG.n) return;
    const cp = AF.camera.position, sync = AF.SHOT || AF.TEST || AF.stream.loading > 0;
    if (!LG.job && (!LG.n || Math.max(Math.abs(cp.x - LG.x), Math.abs(cp.z - LG.z)) > SIZE / 8)) {
      if (!cand || cand.src !== AF.lights.length) { cand = AF.lights.filter((l) => l.night !== false && KINDS.has(l.kind)); cand.src = AF.lights.length; }
      LG.x = cp.x; LG.z = cp.z; const x0 = Math.round((cp.x - SIZE / 2) / CELL) * CELL, z0 = Math.round((cp.z - SIZE / 2) / CELL) * CELL;
      sum.fill(0); LG.job = { x0, z0, i: 0, row: 0, list: cand.filter((l) => l.enabled !== false && l.x > x0 - 21 && l.x < x0 + SIZE + 21 && l.z > z0 - 21 && l.z < z0 + SIZE + 21) };
    }
    if (LG.job) runLamps(sync ? 1e9 : 0.7);
  });
  AF.test('lighting: the lamp grid covers the street lamps around the viewer', () => ({ ok: LG.n > 0 && LG.count > 0 && K.n > 0, info: LG.count + ' lamps in ' + SIZE + ' m, ' + LG.n + ' builds, sky map v' + K.ver }));
}
} catch (e) { AF.partError('03-skymaps.js', e); }
