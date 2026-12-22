// ================================================================ 02-shade.js
try {
// ===== 02-shade: the voxel materials and their lighting model (PERF.md §3)  (OWNER: renderer) =====
// One shader lights every voxel surface, on phones and desktops alike. three's physical lights are not used: everything expensive is
// prerendered or moved to the vertex shader.
//   sun      N·L x cached static shadow cascades (03 AF.shade) x a small per-frame map of the moving casters, all hardware PCF
//   ambient  a 6-axis ambient cube (sky, horizon toward / away from the sun, ground bounce), evaluated per vertex; interiors use
//            their own warm level (aAN bit 7, baked by the mesher), so a room is lit as a room wherever the camera stands
//   lamps    a top-down light grid (03) holds every street lamp / sign around the viewer: one lookup, however many lamps
//   mirrors  a small mip-mapped sky map (CPU, 03) instead of a PMREM; metals and glass never render black
//   surfaces brick, planks, setts… are baked once into a mip-mapped texture array (tint, joints, normals)
// Vertex data: position, aBU (in-plane block units), aPal (palette index), aAN = normal 0-5 | ao << 3 | riser 32 | slope 64 | interior 128.
// The replace() anchors other parts patch: `attribute float aPal;`, `vec2 pUV =`, `mod(aPal,`, `floor(aPal /`, `#include <begin_vertex>`,
// `#include <defaultnormal_vertex>`, `#include <clipping_planes_fragment>`, `varying vec3 vAlb;`, `#include <opaque_fragment>`.
AF.mat = {};
{
  const P = AF.PAL;
  const texA = new THREE.DataTexture(P.albedo, 128, 64, THREE.RGBAFormat, THREE.FloatType);
  const texE = new THREE.DataTexture(P.emit, 128, 64, THREE.RGBAFormat, THREE.FloatType);
  const texM = new THREE.DataTexture(P.mat, 128, 64, THREE.RGBAFormat, THREE.FloatType);   // rough, metal, pattern, window
  for (const t of [texA, texE, texM]) { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; }
  AF.PAL.upload = () => { texA.needsUpdate = true; texE.needsUpdate = true; texM.needsUpdate = true; P.dirty = false; };
  AF.onTick('palette', 1, () => { if (P.dirty) AF.PAL.upload(); });
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), V4 = (x = 0, y = 0, z = 0, w = 0) => new THREE.Vector4(x, y, z, w);
  // shared by reference with every voxel material (their uniforms inherit from this object); 03 / 60 drive the values
  const U = AF.mat.uniforms = {
    uPalA: { value: texA }, uPalE: { value: texE }, uPalM: { value: texM }, uNight: { value: 0 }, uEmitBoost: { value: 1 }, uEdge: { value: 1 },
    uAO: { value: V4(0.36, 0.59, 0.84, 1.0) },
    uPatK: { value: 1 }, uWinK: { value: 1 }, uAfTime: { value: 0 }, uDayK: { value: 1 },
    uLitFrac: { value: 0.62 },     // fraction of windows lit at night
    uNeon: { value: 1 },           // neon gate: mode 'neon' colours switch on cell by cell as it rises 0 -> 1
    uFarEmit: { value: 0.5 },      // night emitters brighten with distance so sub-pixel lamps keep their energy
    uCloudK: { value: 0 }, uCloudOff: { value: new THREE.Vector2() }, uCloudScale: { value: 1 / 210 },
    uFadeK: { value: 0 },          // LOD cross-fade progress (fadeIn / fadeOut variants)
    // sun + ambient (linear, already divided by pi)
    uSunW: { value: V3(0.5, 0.5, 0.3) }, uSunC: { value: new THREE.Color(1, 0.95, 0.85) },
    uAmb: { value: Array.from({ length: 6 }, () => V3(0.4, 0.4, 0.4)) }, uAmbIn: { value: V3(0.3, 0.27, 0.24) },
    uIndoor: { value: V4(0, 0, 0, 0) }, uIndoorBox: { value: V4(0, 0, 0, 0) },   // (k, y0, y1, -), (x0, z0, x1, z1) of the building the camera is in
    // shadows: 0 near static, 1 far static, D moving casters; x of uShB = normal offset, y = depth bias, z = texel (uv), w = on
    uSh0: { value: null }, uSh1: { value: null }, uShD: { value: null },
    uShM0: { value: new THREE.Matrix4() }, uShM1: { value: new THREE.Matrix4() }, uShMD: { value: new THREE.Matrix4() },
    uShB0: { value: V4() }, uShB1: { value: V4() }, uShBD: { value: V4() },
    uSkyT: { value: null }, uHazeT: { value: null },                 // octahedral sky (mips = roughness) and fog haze maps
    uLG0: { value: null }, uLG1: { value: null }, uLGB: { value: V4(0, 0, 0, 0) },   // lamp grid: (x0, z0, 1 / size, on)
    uPL: { value: Array.from({ length: 4 }, () => V4(0, -999, 0, 1)) }, uPLC: { value: Array.from({ length: 4 }, () => V3()) }, uPLN: { value: 0 },
    uPatT: { value: null }, uPatR: { value: new Float32Array(20) },
    uFarGlass: { value: 34 },      // windows of a building are opaque beyond this distance (its furniture is not drawn there)
  };
  const LEAN = AF.mat.lean = AF.MOBILE && !AF.Q.has('fullshader');

  // ------------------------------------------------------------ surface patterns, baked once
  // layer 0 = large-scale variation (4 noise octaves, 64 m tile); layers 1-18 = AF.PAT, 4 m tile: R tint / 2, G joint mask, BA normal.
  // A self-contained function: it runs in a worker (Function.toString()) with the main thread as the fallback.
  function bakePatterns(N) {
    const LAYERS = 19, out = new Uint8Array(N * N * 4 * LAYERS), T = 4, lum = new Float32Array(N * N), jn = new Float32Array(N * N), hh = new Float32Array(N * N);
    const hash = (a, b, c) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    // value noise with an integer period in cells
    const vn = (x, y, p, s) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = (n) => ((n % p) + p) % p; const a = hash(w(xi), w(yi), s), b = hash(w(xi + 1), w(yi), s), c = hash(w(xi), w(yi + 1), s), d = hash(w(xi + 1), w(yi + 1), s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
    // running bond: B.d = distance to the joint, B.c / B.r = stone id (wrapped), B.f = fraction up the course
    const B = { d: 0, c: 0, r: 0, f: 0, u: 0 };
    const bond = (u, v, nL, nH, stag) => { const H = T / nH, r = Math.floor(v / H), n = typeof nL === 'function' ? nL(r) : nL, L = T / n, uu = u + ((r * stag) % 1) * L, c = Math.floor(uu / L), fu = uu - c * L, fv = v - r * H; B.d = Math.min(fu, L - fu, fv, H - fv); B.c = ((c % n) + n) % n; B.r = r; B.f = fv / H; B.u = fu / L; };
    const px = T / N, line = (d, w) => 1 - sm(w - px * 0.7, w + px * 0.7, d);
    let l = 1, j = 0, h = 0;
    const G = [null,
      (u, v) => { bond(u, v, 16, 48, 0.5); const k = hash(B.c, B.r, 1); l = (0.82 + 0.34 * k) * (k > 0.88 ? 0.86 : 1); l *= 0.96 + 0.08 * vn(u * 8, v * 8, 32, 2); j = line(B.d, 0.0085) * 0.85; h = sm(0, 0.014, B.d) * (0.8 + 0.4 * hash(B.c, B.r, 3)) + 0.12 * vn(u * 24, v * 24, 96, 4); },   // brick
      (u, v) => { bond(u, v, (r) => 3 + Math.floor(hash(r, 0, 5) * 3), 8, 0.37); l = 0.9 + 0.2 * hash(B.c, B.r, 6) + (vn(u * 12, v * 12, 48, 7) - 0.5) * 0.14; j = line(B.d, 0.006) * 0.42; h = sm(0, 0.022, B.d) + 0.25 * vn(u * 10, v * 10, 40, 8); },   // ashlar
      (u, v) => { bond(u, v, 32, 32, 0); l = 0.95 + 0.1 * hash(B.c, B.r, 9); j = line(B.d, 0.0045) * 0.5; h = sm(0, 0.007, B.d); },   // tile
      (u, v) => { const a = Math.floor(u * 4), b = Math.floor(v * 4); l = (a + b) % 2 ? 0.16 : 1.04; h = 0; },   // checker
      (u, v) => { bond(u, v, (r) => 2 + Math.floor(hash(r, 1, 10) * 2), 32, 0.618); const k = hash(B.c, B.r, 11), g = vn(u * 2, v * 56 + k * 30, 224, 12); l = (0.82 + 0.34 * k) * (0.93 + 0.14 * g); j = line(B.d, 0.0045) * 0.55; h = sm(0, 0.008, B.d) + 0.14 * g; },   // planks
      (u, v) => { bond(u, v, 40, 64, 0.5); l = (0.84 + 0.3 * hash(B.c, B.r, 13)) * (0.8 + 0.2 * sm(0, 0.7, B.f)); j = line(B.d, 0.005) * 0.35; h = 1 - B.f * 0.9; },   // shingle
      (u, v) => { bond(u, v, 28, 40, 0.5); const k = hash(B.c, B.r, 14); l = 0.8 + 0.4 * k; j = line(B.d, 0.011) * 0.6; h = Math.sqrt(sm(0, 0.045, B.d)) * (0.85 + 0.3 * k) + 0.1 * vn(u * 20, v * 20, 80, 15); },   // setts
      (u, v) => { bond(u, v, 8, 10, 0); const ch = Math.abs(((B.f * 3 + Math.abs(B.u - 0.5) * 2) % 1) - 0.5); l = (0.95 + 0.1 * hash(B.c, B.r, 16)) * (0.96 + ch * 0.16); j = line(B.d, 0.006) * 0.35; h = sm(0, 0.012, B.d) + ch * 0.6; },   // terracotta
      (u, v) => { const s = hash(Math.floor(u * 64), Math.floor(v * 64), 17), m = vn(u * 2, v * 2, 8, 18), c = Math.abs(vn(u * 1.5, v * 1.5, 6, 19) - 0.5); l = 0.9 + 0.16 * s + 0.12 * (m - 0.5); j = (1 - sm(0.004, 0.012, c)) * 0.22 * sm(0.45, 0.6, m); h = 0.5 * s + 0.3 * vn(u * 16, v * 16, 64, 20); },   // asphalt
      (u, v) => { const a = vn(u * 26, v * 9, 104, 21), b = vn(u * 9 + 3, v * 26, 104, 22), c = vn(u * 3, v * 3, 12, 23), d = hash(Math.floor(u * 48), Math.floor(v * 48), 24); l = 0.62 + 0.5 * Math.max(a, b) + 0.2 * c + 0.16 * (d - 0.5); j = 0; h = Math.max(a, b) * 1.2 + d * 0.4; },   // grass
      (u, v) => { bond(u, v, 8, 5, 0); const fr = 1 - sm(0.045, 0.055, B.d), g = vn(u * 48, v * 2, 192, 25); l = (0.94 + 0.12 * g) * (1 - 0.14 * fr); j = line(Math.abs(B.d - 0.05), 0.006) * 0.4; h = fr * 0.8 + 0.1 * g + sm(0, 0.006, Math.abs(B.d - 0.05)) * 0.4; },   // panelling
      (u, v) => { bond(u, v, 4, 4, 0); l = 0.95 + 0.1 * hash(B.c, B.r, 26) + 0.08 * (vn(u * 10, v * 10, 40, 27) - 0.5); j = line(B.d, 0.008) * 0.4; h = sm(0, 0.016, B.d) + 0.2 * vn(u * 14, v * 14, 56, 28); },   // slabs
      (u, v) => { const n = vn(u * 2, v * 2, 8, 29) + 0.5 * vn(u * 5, v * 5, 20, 30), w = Math.abs(Math.sin((u * 2 + v * 3) * Math.PI / 2 + n * 5)); bond(u, v, 8, 8, 0); l = 1.02 - 0.24 * (1 - sm(0, 0.1, w)) + (n - 0.75) * 0.08; j = line(B.d, 0.003) * 0.25; h = sm(0, 0.004, B.d); },   // marble
      (u, v) => { const s = vn(u * 0.5, v * 64, 256, 31); l = 0.96 + 0.08 * s; h = s * 0.12; },   // brushed metal
      (u, v) => { const s = hash(Math.floor(u * 56), Math.floor(v * 56), 32); l = 0.86 + 0.22 * s + 0.12 * (vn(u, v, 4, 33) - 0.5); h = s * 0.8; },   // tar
      (u, v) => { const n = vn(u * 20, v * 20, 80, 34), m = vn(u * 5, v * 5, 20, 35); l = 0.95 + 0.06 * n + 0.05 * m; h = 0.5 * n + 0.4 * m; },   // stucco
      (u, v) => { const a = Math.floor(u * 4), b = Math.floor(v * 4), pr = (a + b) % 2, fu = u * 4 - a, fv = v * 4 - b, k = pr ? fu : fv, st = Math.floor(k * 4), d = Math.min(k * 4 - st, 1 - (k * 4 - st)) * 0.0625, cd = Math.min(fu, 1 - fu, fv, 1 - fv) * 0.25; l = (0.86 + 0.26 * hash(a * 4 + st, b, 36)) * (0.95 + 0.1 * vn(pr ? v * 6 : u * 6, pr ? u * 40 : v * 40, 160, 37)); j = Math.max(line(d, 0.003), line(cd, 0.004)) * 0.45; h = sm(0, 0.006, Math.min(d, cd)); },   // parquet
      (u, v) => { const s = hash(Math.floor(u * 64), Math.floor(v * 64), 38), e = Math.max(Math.abs(((u / 2) % 1) - 0.5), Math.abs(((v / 2) % 1) - 0.5)); l = (0.92 + 0.14 * s) * (e > 0.4 && e < 0.455 ? 1.3 : 1); h = s * 0.5; },   // carpet
    ];
    const DEPTH = [0, 0.011, 0.012, 0.004, 0, 0.005, 0.012, 0.018, 0.009, 0.006, 0.02, 0.012, 0.008, 0.002, 0.002, 0.008, 0.006, 0.003, 0.004];   // relief in metres
    for (let id = 1; id < LAYERS; id++) {
      const f = G[id], o0 = id * N * N * 4; let sum = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { l = 1; j = 0; h = 0; f((x + 0.5) * px, (y + 0.5) * px); const i = y * N + x; lum[i] = l; jn[i] = j; hh[i] = h; sum += l; }
      const k = 1 / (sum / (N * N)), dz = DEPTH[id] / px * 0.5;   // mean tint 1: the palette colour stays the colour seen from afar
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, xp = y * N + (x + 1) % N, xm = y * N + (x + N - 1) % N, yp = ((y + 1) % N) * N + x, ym = ((y + N - 1) % N) * N + x, o = o0 + i * 4;
        const nx = -(hh[xp] - hh[xm]) * dz, ny = -(hh[yp] - hh[ym]) * dz, q = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        out[o] = Math.min(255, lum[i] * k * 127.5); out[o + 1] = Math.min(255, jn[i] * 255); out[o + 2] = 127.5 + nx * q * 127; out[o + 3] = 127.5 + ny * q * 127;
      }
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N, o = (y * N + x) * 4;
      out[o] = 255 * (0.6 * vn(u * 6, v * 6, 6, 40) + 0.4 * vn(u * 14, v * 14, 14, 41)); out[o + 1] = 255 * (0.6 * vn(u * 9, v * 9, 9, 42) + 0.4 * vn(u * 25, v * 25, 25, 43));
      out[o + 2] = 255 * (0.65 * vn(u * 30, v * 30, 30, 44) + 0.35 * vn(u * 64, v * 64, 64, 45)); out[o + 3] = 255 * vn(u * 4, v * 4, 4, 46);
    }
    return out;
  }
  {
    const R = U.uPatR.value; R[3] = -0.12; R[7] = 0.02; R[8] = -0.2; R[11] = -0.25; R[14] = -0.05; R[17] = -0.3;
    const N = LEAN ? 256 : 512, flat = new Uint8Array(4 * 4 * 4 * 19); for (let i = 0; i < flat.length; i += 4) { flat[i] = flat[i + 2] = flat[i + 3] = 128; }
    const mk = (data, n) => { const t = new THREE.DataArrayTexture(data, n, n, 19); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = LEAN ? 2 : 8; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t; };
    U.uPatT.value = mk(flat, 4);
    const use = (data) => { const old = U.uPatT.value; U.uPatT.value = mk(data, N); old.dispose(); };
    const here = () => use(bakePatterns(N));
    AF.mat.patternsReady = new Promise((resolve) => {
      if (AF.Q.has('noworker') || typeof Worker === 'undefined') { here(); resolve(); return; }
      try {
        const url = URL.createObjectURL(new Blob(['"use strict";const f=' + bakePatterns.toString() + ';onmessage=(e)=>{const d=f(e.data);postMessage(d,[d.buffer]);};'], { type: 'text/javascript' })), w = new Worker(url);
        w.onmessage = (e) => { use(e.data); w.terminate(); URL.revokeObjectURL(url); resolve(); };
        w.onerror = () => { w.terminate(); here(); resolve(); };
        w.postMessage(N);
      } catch (e) { here(); resolve(); }
    });
  }

  // ------------------------------------------------------------ GLSL
  const vsHead = `
    attribute vec2 aBU;
    #ifdef AF_PACKED
      attribute vec2 aPA;      // 02-voxel packG: palette index, aAN + the corner's direction
      #define aPal aPA.x
      #define aAN mod(aPA.y, 256.0)
    #else
      attribute float aPal; attribute float aAN;
    #endif
    uniform sampler2D uPalA; uniform sampler2D uPalE; uniform sampler2D uPalM;
    uniform vec3 uAmb[6]; uniform vec3 uAmbIn; uniform vec4 uIndoor; uniform vec4 uIndoorBox;
    varying vec3 vAlb; varying vec4 vEmi; varying vec2 vBU; varying float vAO; varying float vJit; varying float vNI;
    varying vec4 vMat; varying vec3 vAfOP; varying vec3 vAfWP; varying vec3 vAfN; varying vec3 vAfAmb; varying float vAfI;
  `;
  const nrmCode = `
    float afIn = step(127.5, aAN), afAN = aAN - afIn * 128.0;
    float nIdx = mod(afAN, 8.0);
    vec3 objectNormal = nIdx < 0.5 ? vec3(1.,0.,0.) : nIdx < 1.5 ? vec3(-1.,0.,0.) : nIdx < 2.5 ? vec3(0.,1.,0.) : nIdx < 3.5 ? vec3(0.,-1.,0.) : nIdx < 4.5 ? vec3(0.,0.,1.) : vec3(0.,0.,-1.);
    if (afAN >= 64.0) objectNormal = normalize(vec3(aBU.x, 1.0, aBU.y));
    else if (afRk > 0.0) objectNormal = normalize(mix(objectNormal, vec3(0., 1., 0.), afRk));
  `;
  const VERT = vsHead + `
    #include <common>
    void main() {
      float afRk = mod(aAN, 128.0) > 31.5 && mod(aAN, 128.0) < 64.0 ? smoothstep(25.0, 80.0, distance((modelMatrix * vec4(position, 1.0)).xyz, cameraPosition)) : 0.0;
      ${nrmCode}
      #include <defaultnormal_vertex>
      vec2 pUV = vec2((mod(aPal, 128.0) + 0.5) / 128.0, (floor(aPal / 128.0) + 0.5) / 64.0);
      vec4 pa = texture2D(uPalA, pUV);
      vAlb = pa.rgb; vJit = pa.a; vEmi = texture2D(uPalE, pUV); vMat = texture2D(uPalM, pUV);
      vNI = nIdx; vAO = mix(floor(mod(afAN, 32.0) / 8.0 + 0.001), 3.0, afRk);
      #include <begin_vertex>
      vec4 afWP = vec4(transformed, 1.0); vec3 afWN = objectNormal;
      #ifdef USE_INSTANCING
        afWP = instanceMatrix * afWP; afWN = mat3(instanceMatrix) * afWN;
      #endif
      afWP = modelMatrix * afWP; afWN = normalize(mat3(modelMatrix) * afWN);
      #ifdef AF_PACKED
        vAfOP = afWP.xyz;       // normalized 16-bit positions: the matrix carries the scale, object space = world
      #else
        vAfOP = position;
      #endif
      vBU = afAN >= 64.0 ? afWP.xz : aBU;
      vAfWP = afWP.xyz; vAfN = afWN;
      // static quads know whether they are inside a building; everything else asks the building the camera is in
      #ifdef AF_PACKED
        vAfI = afIn;
      #else
      vec2 afB0 = step(uIndoorBox.xy, afWP.xz), afB1 = step(afWP.xz, uIndoorBox.zw);
      vAfI = max(afIn, uIndoor.x * afB0.x * afB0.y * afB1.x * afB1.y * step(uIndoor.y, afWP.y) * step(afWP.y, uIndoor.z));
      #endif
      vec3 n2 = afWN * afWN;
      vec3 afA = n2.x * (afWN.x > 0.0 ? uAmb[0] : uAmb[1]) + n2.y * (afWN.y > 0.0 ? uAmb[2] : uAmb[3]) + n2.z * (afWN.z > 0.0 ? uAmb[4] : uAmb[5]);
      vAfAmb = mix(afA, uAmbIn * (0.9 + 0.1 * afWN.y + 0.06 * afWN.x), vAfI);
      vec4 afVP = viewMatrix * afWP;
      #ifdef AF_PACKED
        // merged quads meet in T-junctions: every face reaches a twelfth of a pixel past its edges, at any distance
        float afC = floor(aPA.y / 256.0);
        if (afC > 0.5) { vec2 afS = vec2(mod(afC, 4.0), floor(afC / 4.0)) * 2.0 - 3.0; afVP.xyz += mat3(viewMatrix) * (nIdx < 1.5 ? vec3(0.0, afS) : nIdx < 3.5 ? vec3(afS.x, 0.0, afS.y) : vec3(afS, 0.0)) * max(-afVP.z, 0.0) * 1e-4; }
      #endif
      gl_Position = projectionMatrix * afVP;
    }
  `;
  const fsHead = `
    uniform vec3 diffuse; uniform vec3 emissive; uniform float opacity; uniform vec2 uRM;
    uniform float uNight; uniform float uEmitBoost; uniform float uEdge; uniform vec4 uAO;
    uniform float uPatK; uniform float uWinK; uniform float uAfTime; uniform float uDayK;
    uniform float uLitFrac; uniform float uNeon; uniform float uFarEmit; uniform float uCloudK; uniform vec2 uCloudOff; uniform float uCloudScale;
    uniform vec3 uSunW; uniform vec3 uSunC; uniform vec3 uAmbIn;
    uniform sampler2DShadow uSh0; uniform sampler2DShadow uSh1; uniform sampler2DShadow uShD;
    uniform mat4 uShM0; uniform mat4 uShM1; uniform mat4 uShMD; uniform vec4 uShB0; uniform vec4 uShB1; uniform vec4 uShBD;
    uniform sampler2D uSkyT; uniform sampler2D uHazeT; uniform sampler2D uLG0; uniform sampler2D uLG1; uniform vec4 uLGB;
    uniform vec4 uPL[4]; uniform vec3 uPLC[4]; uniform float uPLN;
    uniform sampler2DArray uPatT; uniform float uPatR[20]; uniform float uFarGlass;
    varying vec3 vAlb; varying vec4 vEmi; varying vec2 vBU; varying float vAO; varying float vJit; varying float vNI;
    varying vec4 vMat; varying vec3 vAfOP; varying vec3 vAfWP; varying vec3 vAfN; varying vec3 vAfAmb; varying float vAfI;
    float afHash(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
    float afH2(vec2 p){ return afHash(vec3(p, 17.0)); }
    float afVN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(afH2(i), afH2(i + vec2(1.0, 0.0)), f.x), mix(afH2(i + vec2(0.0, 1.0)), afH2(i + vec2(1.0, 1.0)), f.x), f.y); }
    vec2 afOct(vec3 d) { d /= abs(d.x) + abs(d.y) + abs(d.z); vec2 o = d.y >= 0.0 ? d.xz : (1.0 - abs(d.zx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.z >= 0.0 ? 1.0 : -1.0); return o * 0.5 + 0.5; }
    /*@SKY*/
  `;
  // cascade lookups: hardware 2x2 PCF per tap (LINEAR + compare); desktop takes a 4-tap tent, phones one tap
  const shadowFns = `
    float afTap(sampler2DShadow m, vec3 c, float t) {
      #ifdef AF_LEAN
        return texture(m, c);
      #else
        vec2 o = vec2(t * 0.75, 0.0);
        return (texture(m, c + vec3(o.xx, 0.0)) + texture(m, c + vec3(-o.x, o.x, 0.0)) + texture(m, c + vec3(o.x, -o.x, 0.0)) + texture(m, c - vec3(o.xx, 0.0))) * 0.25;
      #endif
    }
    float afSunShadow(vec3 wp, vec3 n) {
      float s = 1.0, w = 0.0;
      if (uShB0.w > 0.5) {
        vec3 c = (uShM0 * vec4(wp + n * uShB0.x, 1.0)).xyz; c.z -= uShB0.y;
        vec2 e = min(c.xy, 1.0 - c.xy);
        w = smoothstep(0.0, 0.06, min(e.x, e.y)) * step(c.z, 1.0);
        if (w > 0.0) s = afTap(uSh0, c, uShB0.z);
      }
      if (w < 0.999 && uShB1.w > 0.5) {
        vec3 c = (uShM1 * vec4(wp + n * uShB1.x, 1.0)).xyz; c.z -= uShB1.y;
        vec2 e = min(c.xy, 1.0 - c.xy);
        float f = min(e.x, e.y) > 0.0 && c.z <= 1.0 ? mix(1.0, afTap(uSh1, c, uShB1.z), smoothstep(0.0, 0.06, min(e.x, e.y))) : 1.0;
        s = mix(f, s, w);
      }
      if (uShBD.w > 0.5) {
        vec3 c = (uShMD * vec4(wp + n * uShBD.x, 1.0)).xyz; c.z -= uShBD.y;
        vec2 e = min(c.xy, 1.0 - c.xy);
        if (min(e.x, e.y) > 0.0 && c.z <= 1.0) s = min(s, afTap(uShD, c, uShBD.z));
      }
      if (uCloudK > 0.001) {     // drifting cloud shadows: the cloud layer at y 420, projected along the sun
        vec2 cp = (wp.xz + uSunW.xz * ((420.0 - wp.y) / max(uSunW.y, 0.08))) * uCloudScale + uCloudOff;
        s *= 1.0 - uCloudK * smoothstep(0.5, 0.68, texture(uPatT, vec3(cp * 0.2, 0.0)).r);
      }
      return s;
    }
  `;
  // atmospheric perspective: 60-atmos' height fog + horizon melt, its haze colour read from a small map (03) instead of recomputed
  const fogFn = `
    vec3 afFog(vec3 col, vec3 off) {
      float d = length(off); vec3 dir = off / max(d, 1e-3);
      float k = afFogA.y, y0 = max(cameraPosition.y - afFogA.z, -10.0), y1 = max(cameraPosition.y + off.y - afFogA.z, -10.0);
      float kd = k * (y1 - y0), e0 = exp(-k * y0);
      float I = abs(kd) > 1e-4 ? (e0 - exp(-k * y1)) / kd : e0;
      float F = min(1.0 - exp(-afFogA.x * max(d - afFogC.x, 0.0) * I), afFogC.y);
      float M = smoothstep(afFogC.w, afFogC.w * 1.55, d);
      if (afSkyE.y > 0.0) { vec2 wp = cameraPosition.xz + off.xz, ed = min(wp - afEdge.xy, afEdge.zw - wp); M = max(M, 1.0 - smoothstep(0.0, afSkyE.y, min(ed.x, ed.y))); }
      if (F > 0.002) {
        vec3 c = texture2D(uHazeT, afOct(normalize(vec3(dir.x, dir.y * afFogC.z, dir.z)))).rgb;
        float mu = max(dot(dir, afFogB.xyz), 0.0);
        c += afSunC.rgb * mu * mu * mu * afFogB.w * 0.35 * F;
        c += afCity.rgb * exp(-max(cameraPosition.y + off.y, 0.0) / max(afCity.w, 1.0)) * (1.0 - 0.8 * smoothstep(260.0, 700.0, cameraPosition.z + off.z));
        col = mix(col, c, F);
      }
      M = min(M, afFogC.y);
      if (M > 0.0) col = mix(col, afSkyCol(dir, dir.y), M);
      return col;
    }
  `;
  // (built below) fake rooms behind facade-only windows; phones get a reflection and stable groups of lit panes
  const ROOMS = LEAN ? `
      if (vMat.w > 0.5 && side) {      // phones: stable groups of lit panes; the sky map supplies the daytime reflection
        vec2 pane = floor(vec2(vNI < 1.5 ? vAfWP.z : vAfWP.x, vAfWP.y - 0.25) / vec2(3.8, 3.4));
        float ph = afHash(vec3(pane, vNI)), lit = step(1.0 - uLitFrac, ph);
        afWinMask = 1.0; afRoughAdd -= 0.3;
        afWinEmit = mix(vec3(0.03, 0.045, 0.06) * uDayK, mix(vec3(1.0, 0.66, 0.36), vec3(1.0, 0.84, 0.6), fract(ph * 7.0)) * (0.05 + 0.85 * lit), uNight);
        diffuseColor.rgb *= 0.3;
      }
  ` : `
      if (vMat.w > 0.5 && uWinK > 0.0 && side) {
        vec3 N = vNI < 0.5 ? vec3(1.,0.,0.) : vNI < 1.5 ? vec3(-1.,0.,0.) : vNI < 4.5 ? vec3(0.,0.,1.) : vec3(0.,0.,-1.);
        vec3 T = abs(N.x) > 0.5 ? vec3(0.0, 0.0, N.x) : vec3(-N.z, 0.0, 0.0);
        vec3 V = normalize(vAfWP - cameraPosition);
        float kind = floor(vMat.w + 0.5);
        vec3 RS = kind > 2.5 && kind < 3.5 ? vec3(6.0, 4.2, 6.0) : kind > 1.5 && kind < 2.5 ? vec3(3.6, 3.2, 4.0) : vec3(4.2, 3.6, 5.0);
        vec3 q = vec3(dot(vAfWP, T), vAfWP.y - 0.25, 0.0) / RS;
        vec3 rd = vec3(dot(V, T), V.y, -dot(V, N)) / RS;
        vec3 rc = floor(q); vec3 s0 = vec3(fract(q.xy), 0.0);
        // faces sit on the voxel grid: sample 3 cm behind the face so floor() never lands on the plane (per-pixel noise on D3D)
        float plane = floor((dot(vAfWP, N) - 0.03) * 2.0);
        float rh = afHash(vec3(rc.xy, plane + kind * 13.0));
        float rh2 = afHash(vec3(rc.yx + 3.7, plane * 1.3));
        // night: slowly changing lit / dark / TV rooms
        float slot = floor(uAfTime / 90.0 + rh * 7.0);
        float litR = afHash(vec3(rc.xy + slot * 0.37, plane));
        float lit = step(1.0 - uLitFrac, litR);
        float tv = step(0.93, litR) * (0.6 + 0.4 * sin(uAfTime * 7.0 + rh * 40.0) * sin(uAfTime * 2.3));
        float wsel = floor(rh * 4.0);
        vec3 wall = wsel < 0.5 ? vec3(0.66, 0.58, 0.46) : wsel < 1.5 ? vec3(0.45, 0.52, 0.47) : wsel < 2.5 ? vec3(0.62, 0.47, 0.42) : vec3(0.5, 0.57, 0.6);
        if (kind < 1.5) wall = mix(vec3(0.6, 0.58, 0.52), vec3(0.42, 0.46, 0.44), step(0.5, rh));
        wall *= 0.8 + 0.3 * rh2;
        vec3 rc0 = wall * 0.9; float lk = 1.05, depthShade = 0.62;
        // beyond 140 m a room is a few pixels: same lit / dark / TV state and wall colour, no ray march through the furniture
        if (dot(vAfWP - cameraPosition, vAfWP - cameraPosition) < 19600.0) {
        // a ray level with the floor (or square to the glass) must not divide by the wrong sign: it drew a dark line at eye height
        vec3 rdd = rd; rdd.z = max(rdd.z, 1e-3); if (abs(rdd.x) < 1e-4) rdd.x = 1e-4; if (abs(rdd.y) < 1e-4) rdd.y = 1e-4;
        float tx = ((rdd.x > 0.0 ? 1.0 : 0.0) - s0.x) / rdd.x;
        float ty = ((rdd.y > 0.0 ? 1.0 : 0.0) - s0.y) / rdd.y;
        float tz = 1.0 / rdd.z;
        float t = min(min(tx, ty), tz);
        vec3 hp = s0 + rdd * t;
        // engine R2: richer fake rooms — wall colours, wallpaper stripes, dado panelling, pictures, bookcases, doors, rugs,
        // a ceiling fixture, a wardrobe, and midground cards (a resident who moves every ~90 s, a sofa or a desk) + lamp falloff
        vec3 hm = hp * RS;
        float rh3 = afHash(vec3(rc.xy + 11.3, plane + 2.0));
        float rh4 = afHash(vec3(rc.yx + 5.1, plane + 9.0));
        vec3 woodC = vec3(0.26, 0.16, 0.1) * (0.8 + 0.4 * rh3);
        vec3 hitM = hm;
        if (t == tz) {           // back wall
          rc0 = wall * (1.0 - 0.1 * step(rh3, 0.45) * step(1.5, kind) * step(0.5, fract(hm.x * 2.2)));
          if (rh4 > 0.45 && kind > 1.5) rc0 = hm.y < 0.95 ? woodC * (0.9 + 0.1 * step(0.5, fract(hm.x * 1.6))) : hm.y < 1.02 ? woodC * 1.3 : rc0;
          float pcx = RS.x * (0.3 + 0.4 * rh2), pw = 0.3 + 0.25 * rh3;
          vec2 pq = abs(hm.xy - vec2(pcx, 1.65)) - vec2(pw, pw * 0.7);
          float pm = max(pq.x, pq.y);
          if (pm < 0.0 && rh2 > 0.3) rc0 = pm > -0.05 ? vec3(0.55, 0.4, 0.15) : mix(vec3(0.25, 0.32, 0.22), vec3(0.5, 0.3, 0.2), rh) * (0.75 + 0.5 * afVN(hm.xy * 7.0));
          float bx0 = RS.x * (0.05 + 0.55 * rh4);
          if ((kind < 1.5 || rh3 > 0.6) && hm.x > bx0 && hm.x < bx0 + 1.1 && hm.y < 2.0) {
            float shelf = fract(hm.y / 0.4);
            vec2 bk = vec2(floor(hm.x / 0.07), floor(hm.y / 0.4));
            vec3 book = mix(vec3(0.45, 0.12, 0.08), vec3(0.12, 0.2, 0.35), afH2(bk)) * (0.6 + 0.7 * afH2(bk + 3.0));
            rc0 = (shelf < 0.12 || hm.x < bx0 + 0.05 || hm.x > bx0 + 1.05) ? woodC : shelf > 0.82 ? woodC * 0.5 : book;
          }
          float ddx = abs(hm.x - RS.x * 0.86);
          if (rh > 0.7 && ddx < 0.45 && hm.y < 2.1) rc0 = woodC * ((ddx > 0.38 || hm.y > 2.03) ? 1.4 : 1.0);
        } else if (t == ty) {
          if (rdd.y < 0.0) {     // floor: boards or lino + a rug
            rc0 = mix(vec3(0.34, 0.24, 0.16), vec3(0.4, 0.38, 0.36), step(0.5, rh2)) * (0.8 + 0.2 * fract(hm.z * 1.3 + floor(hm.x * 5.0) * 0.37));
            vec2 rq = abs(hm.xz - RS.xz * 0.5) - RS.xz * vec2(0.28, 0.25);
            float rm = max(rq.x, rq.y);
            if (rm < 0.0 && rh3 > 0.3) rc0 = rm > -0.16 ? vec3(0.55, 0.42, 0.2) : mix(vec3(0.45, 0.12, 0.1), vec3(0.14, 0.2, 0.4), step(0.6, rh4));
          } else {               // ceiling + fixture
            rc0 = vec3(0.85, 0.83, 0.78);
            float dl = length(hm.xz - RS.xz * 0.5);
            rc0 = mix(rc0, vec3(0.95, 0.88, 0.7) * mix(0.35, 3.5, uNight * lit), 1.0 - smoothstep(0.2, 0.26, dl));
          }
        } else {                 // side walls: a wardrobe / cabinet toward the back
          rc0 = wall * 0.85;
          if (hp.z > 0.55 && hm.y < 1.9 && rh2 > 0.4) rc0 = woodC * (0.9 + 0.2 * step(0.5, fract(hp.z * RS.z * 1.2)));
        }
        // midground cards (nearest wins): a resident, then a sofa / desk
        float tcP = (0.28 + 0.3 * rh4) / rdd.z;
        if (step(0.7, afHash(vec3(rc.xy + slot * 0.61, plane + 21.0))) > 0.5 && tcP < t) {
          vec3 hcm = (s0 + rdd * tcP) * RS;
          float px = RS.x * (0.2 + 0.6 * afHash(vec3(rc.xy + slot, plane + 4.0)));
          float dx = abs(hcm.x - px);
          float body = step(dx, mix(0.17, 0.23, smoothstep(0.85, 1.3, hcm.y))) * step(hcm.y, 1.45);
          float head = step(length(vec2(dx, hcm.y - 1.6)), 0.12);
          if (body + head > 0.5) { rc0 = head > 0.5 ? vec3(0.55, 0.4, 0.3) : mix(vec3(0.12, 0.12, 0.16), vec3(0.42, 0.16, 0.12), step(0.5, rh3)); hitM = hcm; t = tcP; }
        }
        float tcF = (0.5 + 0.15 * rh) / rdd.z;
        if (rh2 > 0.25 && tcF < t) {
          vec3 hcm = (s0 + rdd * tcF) * RS;
          float fx0 = RS.x * (0.1 + 0.4 * rh3), fwid = kind < 1.5 ? 1.4 : 1.9, fh = kind < 1.5 ? 0.78 : 0.85;
          if (hcm.x > fx0 && hcm.x < fx0 + fwid && hcm.y < fh) {
            bool under = kind < 1.5 && hcm.y < 0.72 && hcm.x > fx0 + 0.08 && hcm.x < fx0 + fwid - 0.08;
            if (!under) { rc0 = kind < 1.5 ? woodC * (hcm.y > 0.72 ? 1.5 : 1.0) : mix(vec3(0.35, 0.12, 0.1), vec3(0.2, 0.3, 0.25), step(0.5, rh4)) * (hcm.y < 0.45 ? 0.8 : 1.0); hitM = hcm; t = tcF; }
          }
        }
        // lamp falloff: a ceiling pendant, or a table lamp low at the back (30 %)
        vec3 lp = rh4 < 0.3 ? vec3(RS.x * (0.15 + 0.7 * rh3), 1.0, RS.z * 0.8) : vec3(RS.x * 0.5, RS.y - 0.35, RS.z * 0.5);
        vec3 dL = hitM - lp;
        lk = 0.3 + 1.6 / (1.0 + 0.35 * dot(dL, dL));
        depthShade = 1.0 / (1.0 + t * rd.z * 0.9);
        }
        // blinds / curtains at the glass
        float blind = step(1.0 - (0.08 + 0.45 * afHash(vec3(rc.xy, plane + 5.0))) * step(0.45, rh2), s0.y);
        vec3 blindC = mix(vec3(0.82, 0.76, 0.62), vec3(0.6, 0.25, 0.2), step(0.8, rh)) * (0.9 + 0.1 * step(0.5, fract(s0.y * RS.y * 12.0)));
        vec3 lampC = mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.86, 0.66), rh2);
        vec3 nightRoom = rc0 * lampC * 1.6 * lk * lit * depthShade + vec3(0.25, 0.45, 1.0) * tv * 0.9 * (1.0 - lit * 0.6);
        vec3 dayRoom = rc0 * 0.22 * depthShade;
        vec3 room = mix(dayRoom * uDayK, nightRoom, uNight);
        vec3 blindLit = blindC * mix(0.16 * uDayK, 1.4 * lit + 0.05, uNight);
        room = mix(room, blindLit, blind);
        afWinMask = uWinK;
        afWinEmit = room * (vEmi.a >= 1.0 ? 1.0 : 0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.25, uWinK);
        afRoughAdd -= 0.3 * uWinK;
      }
  `;
  const colCode = `
    float afSpecAO = 1.0, afRoughAdd = 0.0, afWinMask = 0.0; vec3 afWinEmit = vec3(0.0), totalEmissiveRadiance = emissive;
    vec3 afN = normalize(vAfN), afG = afN, afV = cameraPosition - vAfWP; float afDist = length(afV); afV /= max(afDist, 1e-4);
    float ao;
    {
      float aoT = clamp(vAO, 0.0, 3.0);
      ao = aoT < 1.0 ? mix(uAO.x, uAO.y, aoT) : aoT < 2.0 ? mix(uAO.y, uAO.z, aoT - 1.0) : mix(uAO.z, uAO.w, aoT - 2.0);
      vec2 cell = floor(vBU + 0.0005), f = vBU - cell, fw = fwidth(vBU);
      float fwm = max(fw.x, fw.y), near = 1.0 - smoothstep(0.08, 0.45, fwm), edgeK = fract(vEmi.a) * 2.0 * uEdge;
      vec3 patMul = vec3(1.0);
      float pv = floor(vMat.z + 0.5);
      bool side = vNI < 1.5 || vNI > 3.5;
      // surface detail, only on world-scale blocks (props meshed finer than ~0.18 m keep their own voxels)
      vec3 fp = fwidth(vAfOP); float bsz = length(fp) / max(length(fw), 1e-5);
      if (bsz > 0.18 && uPatK > 0.0) {
        float pid = side ? mod(pv, 32.0) : floor(pv / 32.0);
        vec4 mac = texture(uPatT, vec3((side ? vec2(vAfOP.x + vAfOP.z, vAfOP.y) : vAfOP.xz) / 64.0, 0.0));
        patMul = vec3(0.93 + 0.14 * mac.r);
        if (pid > 0.5) {
          vec2 puv = vNI < 1.5 ? vAfOP.zy : vNI < 3.5 ? vAfOP.xz : vAfOP.xy;
          vec4 pt = texture(uPatT, vec3(puv * 0.25, floor(pid + 0.5)));
          vec3 tint = vec3(pt.r * 2.0);
          if (pid > 9.5 && pid < 10.5) {        // grass: lush and dry drifts across the lawn
            tint *= mix(vec3(0.84, 0.94, 0.82), vec3(1.12, 1.05, 0.84), smoothstep(0.3, 0.7, mac.g));
            tint *= mix(vec3(1.0), vec3(1.2, 1.06, 0.62), smoothstep(0.62, 0.85, mac.r) * 0.55);
          } else if (pid > 8.5 && pid < 9.5) tint *= 0.86 + 0.28 * mac.b;
          vec3 jc = pid < 1.5 ? min(vec3(0.30, 0.28, 0.25) / max(vAlb, vec3(0.02)), vec3(5.0)) : tint * 0.45;
          patMul *= mix(vec3(1.0), mix(tint, jc, pt.g), uPatK);
          vec2 nm = (pt.ba * 2.0 - 1.0) * uPatK;
          vec3 T = vNI < 1.5 ? vec3(0., 0., 1.) : vec3(1., 0., 0.), Bt = vNI > 1.5 && vNI < 3.5 ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
          afN = normalize(afN + (T * nm.x + Bt * nm.y) * 1.25);
          afRoughAdd = uPatR[int(pid + 0.5)] - (pid > 8.5 && pid < 9.5 ? 0.42 * uNight * smoothstep(0.5, 0.75, mac.b) : 0.0);   // damp patches on the road at night
          edgeK *= 1.0 - 0.7 * uPatK;
        }
      }
      vec2 e2 = min(f, 1.0 - f) / max(fw, vec2(1e-4));
      float edge = 1.0 - smoothstep(0.6, 1.8, min(e2.x, e2.y));
      float j = (afHash(vec3(cell, vNI * 7.0 + 3.0)) - 0.5) * 2.0;
      float shade = 1.0 + j * vJit * 0.09 * near * near;
      shade *= 1.0 - edge * 0.13 * edgeK * near;
      #ifdef AF_GLASS
        shade = 1.0;
      #endif
      diffuseColor.rgb *= vAlb * shade * patMul;
      afSpecAO = ao * ao;
      ${ROOMS}
    }
  `;
  const emiCode = `
    {
      float mode = floor(vEmi.a);
      float on = mode > 1.5 ? 1.0 : mode > 0.5 ? uNight : 0.0;
      if (mode > 2.5 && uNeon < 1.0) {                 // neon: per-cell switch-on sequence with a brief flicker
        float th = afHash(floor((vAfWP - afG * 0.03) / 2.5) + 0.5) * 0.85; float nd = uNeon - th;
        on = nd < 0.0 ? 0.0 : nd > 0.06 ? 1.0 : step(0.45, fract(sin(uAfTime * 37.0 + th * 91.0) * 43758.5));
      }
      vec3 em = vEmi.rgb * on * uEmitBoost;
      if (afWinMask > 0.0) em = mix(em, afWinEmit * uEmitBoost * mix(0.85, 1.25, clamp(length(vEmi.rgb) * 0.5, 0.0, 1.0)), afWinMask);
      em *= 1.0 + uFarEmit * uNight * smoothstep(70.0, 260.0, afDist);
      totalEmissiveRadiance += em;
    }
  `;
  const litCode = `
    float roughnessFactor = clamp((vMat.x >= 0.0 ? vMat.x : uRM.x) + afRoughAdd, 0.05, 1.0), metalnessFactor = max(uRM.y, vMat.y);
    float afNdl = dot(afN, uSunW), afSh = 0.0;
    if (afNdl > 0.0 && dot(afG, uSunW) > 0.0) afSh = afSunShadow(vAfWP, afG);
    afNdl = max(afNdl, 0.0);
    vec3 afDir = uSunC * (afNdl * afSh * mix(1.0, ao, 0.35));
    vec3 afE = vAfAmb * ao * (1.0 + dot(afN - afG, vec3(0.25, 0.5, 0.2))) + afDir;
    // street lamps, signs, shop fronts: rgb = light arriving, a = coverage; second map = where it comes from (xz) and how high
    if (uLGB.w > 0.01 && vAfI < 0.99) {
      vec2 g = (vAfWP.xz - uLGB.xy) * uLGB.z; vec2 ge = min(g, 1.0 - g);
      if (min(ge.x, ge.y) > 0.0) {
        vec4 L0 = texture2D(uLG0, g);
        if (L0.a > 0.004) {
          vec4 L1 = texture2D(uLG1, g);
          float dy = L1.z * 128.0 - 8.0 + (L1.w - 0.5) * 2.0 - vAfWP.y;
          vec3 ld = vec3((L1.x * 2.0 - 1.0) * 7.0, dy, (L1.y * 2.0 - 1.0) * 7.0); float dl = length(ld);
          float att = L0.a * smoothstep(16.0, 2.0, abs(dy)) * smoothstep(0.0, 0.05, min(ge.x, ge.y));
          afE += L0.rgb * L0.rgb * 2.9 * att * (0.16 + 0.84 * max(dot(afN, ld / max(dl, 0.01)), 0.0)) * uLGB.w * (1.0 - vAfI) * mix(1.0, ao, 0.6);
        }
      }
    }
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uPLN) break;
      vec3 L = uPL[i].xyz - vAfWP; float d2 = dot(L, L), rr = uPL[i].w;
      if (d2 >= rr * rr) continue;
      float dl = sqrt(d2), a = 1.0 - d2 / (rr * rr);
      afE += uPLC[i] * (a * a / (1.0 + 0.55 * d2)) * (0.12 + 0.88 * max(dot(afN, L / max(dl, 1e-3)), 0.0)) * mix(1.0, ao, 0.5);
    }
    vec3 outgoingLight = diffuseColor.rgb * (1.0 - metalnessFactor) * afE + totalEmissiveRadiance;
    #ifdef AF_GLASS
    {
      float nv = abs(dot(afN, afV)), fr = 0.05 + 0.95 * pow(1.0 - nv, 5.0);
      vec3 R = reflect(-afV, afN); R.y = abs(R.y) * 0.9 + 0.04;
      vec3 env = textureLod(uSkyT, afOct(R), 0.6).rgb;
      float far = vAfI * smoothstep(uFarGlass * 0.55, uFarGlass, afDist);
      vec3 pane = floor((vAfWP - afG * 0.05) / vec3(3.8, 3.4, 3.8) + 0.01);
      float lit = step(1.0 - uLitFrac, afHash(pane + afG * 3.0)), wh = afHash(pane.zyx + 5.0);
      vec3 room = mix(vec3(0.035, 0.045, 0.055) * (0.5 + uDayK) * (0.6 + 0.8 * wh), mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.8, 0.52), wh) * (0.10 + 0.85 * lit) * 0.8, uNight);
      outgoingLight = mix(outgoingLight, room, far) + env * fr * 0.9;
      vec3 H = normalize(uSunW + afV); float sp = pow(max(dot(afN, H), 0.0), 420.0);
      outgoingLight += uSunC * sp * 9.0 * afSh;
      diffuseColor.a = mix(clamp(diffuseColor.a * 0.72 + fr * 0.75, 0.0, 0.96), 1.0, far);
    }
    #else
    if (roughnessFactor < 0.7 || metalnessFactor > 0.05) {
      vec3 F0 = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);
      float gloss = 1.0 - roughnessFactor, nv = max(dot(afN, afV), 0.0), f5 = pow(1.0 - nv, 5.0);
      vec3 F = F0 + (max(vec3(gloss), F0) - F0) * f5;
      vec3 R = reflect(-afV, afN);
      vec3 env = textureLod(uSkyT, afOct(R), roughnessFactor * 5.5).rgb;
      // the sky map knows nothing of the street: below ~25 degrees a mirror near the ground sees walls and trees, not open sky
      float strt = (1.0 - smoothstep(0.05, 0.5, R.y)) * (1.0 - smoothstep(12.0, 45.0, vAfWP.y));
      env = mix(env, vAfAmb * vec3(1.05, 0.95, 0.85), strt * 0.75);
      env = mix(env, vec3(dot(env, vec3(0.2126, 0.7152, 0.0722))), 0.4 * metalnessFactor) * (1.0 - 0.25 * metalnessFactor);
      env = mix(env, uAmbIn * (1.6 + 1.2 * max(R.y, 0.0)), vAfI);
      outgoingLight += env * F * afSpecAO * mix(gloss, 1.0, metalnessFactor);
      if (afSh > 0.0) {
        vec3 H = normalize(uSunW + afV); float nh = max(dot(afN, H), 0.0), a = roughnessFactor * roughnessFactor, a2 = a * a, dn = nh * nh * (a2 - 1.0) + 1.0;
        outgoingLight += uSunC * afSh * afNdl * F * min(a2 / (dn * dn * 4.0 + 1e-4), 14.0);
      }
    }
    #endif
  `;
  const FRAG = fsHead + shadowFns + fogFn + `
    #include <common>
    #include <clipping_planes_pars_fragment>
    void main() {
      #include <clipping_planes_fragment>
      vec4 diffuseColor = vec4(diffuse, opacity);
      ${colCode}
      ${emiCode}
      ${litCode}
      #include <opaque_fragment>
      gl_FragColor.rgb = afFog(gl_FragColor.rgb, vAfWP - cameraPosition);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;
  AF.voxelShader = { VERT, FRAG };

  // ------------------------------------------------------------ materials
  // Keeps the few MeshStandardMaterial properties the game sets (color, roughness, metalness, emissive, opacity) on a ShaderMaterial.
  class VoxelMaterial extends THREE.ShaderMaterial {
    constructor(o = {}) {
      super();
      this.isVoxelMaterial = true; this.fog = false; this.lights = false;
      this.color = new THREE.Color(0xffffff); this.emissive = new THREE.Color(0); this.roughness = 0.88; this.metalness = 0;
      const { color, emissive, roughness, metalness, ...rest } = o;
      if (color !== undefined) this.color.set(color); if (emissive !== undefined) this.emissive.set(emissive);
      if (roughness !== undefined) this.roughness = roughness; if (metalness !== undefined) this.metalness = metalness;
      this.setValues(rest); this.vertexShader = VERT; this.fragmentShader = FRAG; this.bind();
    }
    bind() {
      const m = this, rm = new THREE.Vector2();
      this.uniforms = Object.assign(Object.create(U), { diffuse: { value: this.color }, emissive: { value: this.emissive }, opacity: { get value() { return m.opacity; } }, uRM: { get value() { return rm.set(m.roughness, m.metalness); } } });
    }
    copy(s) { THREE.Material.prototype.copy.call(this, s); this.color.copy(s.color); this.emissive.copy(s.emissive); this.roughness = s.roughness; this.metalness = s.metalness; this.vertexShader = s.vertexShader; this.fragmentShader = s.fragmentShader; this.bind(); return this; }
  }
  AF.VoxelMaterial = VoxelMaterial;
  // give a material the voxel shader under its own program key; callers wrap onBeforeCompile afterwards to add their own vertex code.
  // A plain three material is converted, so the returned object is the one to use.
  const patch = AF.mat.patchVoxel = (mat, key) => {
    if (!mat.isVoxelMaterial) { const o = { color: mat.color, roughness: mat.roughness, metalness: mat.metalness, transparent: mat.transparent, opacity: mat.opacity, side: mat.side, depthWrite: mat.depthWrite }; mat.dispose(); mat = new VoxelMaterial(o); }
    mat.onBeforeCompile = (sh) => {
      if (/^world/.test(key)) sh.vertexShader = '#define AF_PACKED\n' + sh.vertexShader;
      sh.fragmentShader = (LEAN ? '#define AF_LEAN\n' : '') + (/glass$/i.test(key) ? '#define AF_GLASS\n' : '') + sh.fragmentShader.replace('/*@SKY*/', () => AF.sky.GLSL);
      // screen-door cross-fade: the two variants discard complementary pixels, so in + out always cover the surface once
      if (/fade(In|Out)$/.test(key)) sh.fragmentShader = 'uniform float uFadeK;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{ float afD = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (afD ' + (/fadeIn$/.test(key) ? '>=' : '<') + ' uFadeK) discard; }');
    };
    mat.customProgramCacheKey = () => 'afvox3-' + key;
    return mat;
  };
  AF.mat.voxel = patch(new VoxelMaterial(), 'solid');
  const GLASS = { roughness: 0.12, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1.0, polygonOffsetUnits: -4.0 };
  AF.mat.glass = patch(new VoxelMaterial(GLASS), 'glass');
  // the static city (02-voxel packG vertex layout)
  AF.mat.world = patch(new VoxelMaterial(), 'world'); AF.mat.worldGlass = patch(new VoxelMaterial(GLASS), 'world-glass');
  AF.mat.water = new THREE.MeshStandardMaterial({ color: 0x3b6f8f, roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.82 });
  // PERF.md §3: three re-derives a material's program every time it alternates between instanced and plain meshes in a pass, so
  // instanced voxel users get their own objects (same cache key: no extra programs) and one shared depth material
  AF.mat.voxelInst = patch(new VoxelMaterial(), 'solid');
  AF.mat.voxelInstC = patch(new VoxelMaterial(), 'solid');
  AF.mat.depthInst = new THREE.MeshDepthMaterial();
  AF.mat.splitInstanced = (o) => {
    if (!o.isInstancedMesh) return;
    if (o.material === AF.mat.voxel) o.material = o.instanceColor ? AF.mat.voxelInstC : AF.mat.voxelInst;
    if (o.customDepthMaterial === undefined && (o.material === AF.mat.voxelInst || o.material === AF.mat.voxelInstC)) o.customDepthMaterial = AF.mat.depthInst;
  };

  // ------------------------------------------------------------ one tone curve everywhere (phones apply it in the materials, desktops in the
  // post chain): a filmic shoulder that keeps hue, so neon stays neon and skies do not turn grey or cyan
  AF.TONE_GLSL = `
    vec3 afTone(vec3 c) {
      c = max(c, 0.0) * 0.72;
      vec3 p = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722)) + 1e-5, m = (l * (2.51 * l + 0.03)) / (l * (2.43 * l + 0.59) + 0.14);
      vec3 q = c * (m / l); float over = max(max(q.r, q.g), q.b);
      q = over > 1.0 ? mix(vec3(m), q, clamp((1.0 - m) / max(over - m, 1e-4), 0.0, 1.0)) : q;
      return clamp(mix(p, q, 0.55), 0.0, 1.0);
    }`;
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, AF.TONE_GLSL + '\nvec3 CustomToneMapping( vec3 color ) { return afTone( color * toneMappingExposure ); }');
}
} catch (e) { AF.partError('02-shade.js', e); }
