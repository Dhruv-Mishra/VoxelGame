// ================================================================ 02-voxel.js
try {
// ===== 02-voxel: world grid, heightmap, models, meshers, material, collision  (OWNER: coordinator) =====
// Units: metres. Block (voxel) = 0.25 m. World x in [-660, 460), z in [-300, 300), y in [-16, 160). The strip west of x -300 is the
// new west side (New Friends Colony, the zoo, the airfield); east of x 300 is Eastport (the Solace River). Ground is a HEIGHTMAP of block columns (W.H, W.C); everything standing on it is VOXELS.
const VS = 0.25, INV = 4;
const NX = 4480, NY = 704, NZ = 2400, CS = 16;
const X0 = -660, Y0 = -16, Z0 = -300;
const CX = NX / CS, CY = NY / CS, CZ = NZ / CS;
const W = AF.W = { VS, NX, NY, NZ, X0, Y0, Z0, CS, x1: X0 + NX * VS, z1: Z0 + NZ * VS };
W.chunks = new Array(CX * CY * CZ).fill(null);
const uniformChunks = new Map(), sharedChunks = new WeakSet(), compactPending = new Set();
let compactEnabled = false;
const chunkValue = (chunk, index) => !chunk ? 0 : !chunk.pal ? chunk[index] : chunk.pal[chunk.bits === 4 ? (chunk.idx[index >> 1] >> ((index & 1) * 4)) & 15 : chunk.idx[index]];
const expandChunk = (chunk) => { const d = new Uint16Array(4096), s = denseOf(chunk, d); if (s !== d) d.set(s); return d; };
// a chunk as a dense 4096-cell array: dense chunks as they are, compacted ones decoded into dst
const denseOf = (ch, dst) => {
  if (!ch.pal) return ch;
  const pal = ch.pal, idx = ch.idx;
  if (ch.bits === 4) for (let i = 0; i < 2048; i++) { const b = idx[i]; dst[i * 2] = pal[b & 15]; dst[i * 2 + 1] = pal[b >> 4]; }
  else for (let i = 0; i < 4096; i++) dst[i] = pal[idx[i]];
  return dst;
};
const DEC_V = new Uint16Array(4096), DEC_C = new Uint16Array(4096);
const LUT = new Int16Array(65536).fill(-1), LPAL = new Uint16Array(257);
const compactChunk = (key) => {
  const chunk = W.chunks[key];
  compactPending.delete(key);
  if (!chunk || chunk.pal || sharedChunks.has(chunk)) return;
  // palette via a flat lookup table (a Map per voxel made the end-of-boot compaction take ~2 s)
  let n = 0;
  for (let index = 0; index < 4096; index++) {
    const value = chunk[index];
    if (LUT[value] < 0) { if (n === 256) { n++; break; } LUT[value] = n; LPAL[n++] = value; }
  }
  const done = () => { for (let i = 0; i < Math.min(n, 256); i++) LUT[LPAL[i]] = -1; };
  if (n > 256) { done(); return; }
  if (n === 1) {
    const value = LPAL[0]; done();
    if (!value) { W.chunks[key] = null; return; }
    let shared = uniformChunks.get(value);
    if (!shared) { shared = new Uint16Array(4096).fill(value); uniformChunks.set(value, shared); sharedChunks.add(shared); }
    W.chunks[key] = shared;
    return;
  }
  const bits = n <= 16 ? 4 : 8, indices = new Uint8Array(bits === 4 ? 2048 : 4096);
  if (bits === 4) for (let index = 0; index < 4096; index += 2) indices[index >> 1] = LUT[chunk[index]] | (LUT[chunk[index + 1]] << 4);
  else for (let index = 0; index < 4096; index++) indices[index] = LUT[chunk[index]];
  W.chunks[key] = { pal: LPAL.slice(0, n), idx: indices, bits };
  done();
};
W.compactChunks = () => {
  let samples = 0, mismatches = 0;
  for (let key = 0; key < W.chunks.length; key++) {
    const chunk = W.chunks[key];
    if (chunk && samples < 8192 && key % 7 === 0) {
      const index = (key * 53) & 4095, before = chunkValue(chunk, index);
      compactChunk(key);
      const column = Math.floor(key / CZ), bx = (Math.floor(column / CY) << 4) + (index >> 8), by = ((column % CY) << 4) + ((index >> 4) & 15), bz = ((key % CZ) << 4) + (index & 15);
      if (W.get(bx, by, bz) !== before) mismatches++;
      samples++;
    } else compactChunk(key);
  }
  AF.chunkCompactionCheck = { samples, mismatches };
  compactEnabled = true;
};
W.H = new Int16Array(NX * NZ);        // ground top in blocks above y=0 (top surface y = H*0.25)
W.C = new Uint16Array(NX * NZ);       // top colour index
W.S = new Uint16Array(NX * NZ);       // side colour index (0 = use top colour for the top block, dirt below)
W.C.fill(AF.col('grass'));
const GOFF = -Y0 * INV;               // block index (by) of the cell sitting just above y=0

W.bx = (x) => Math.floor((x - X0) * INV);
W.by = (y) => Math.floor((y - Y0) * INV);
W.bz = (z) => Math.floor((z - Z0) * INV);
W.xOf = (bx) => X0 + bx * VS; W.yOf = (by) => Y0 + by * VS; W.zOf = (bz) => Z0 + bz * VS;

W.get = (bx, by, bz) => {
  if (bx < 0 || by < 0 || bz < 0 || bx >= NX || by >= NY || bz >= NZ) return 0;
  const ch = W.chunks[((bx >> 4) * CY + (by >> 4)) * CZ + (bz >> 4)];
  return chunkValue(ch, ((bx & 15) * 16 + (by & 15)) * 16 + (bz & 15));
};
W.set = (bx, by, bz, c) => {
  if (bx < 0 || by < 0 || bz < 0 || bx >= NX || by >= NY || bz >= NZ) return;
  const ci = ((bx >> 4) * CY + (by >> 4)) * CZ + (bz >> 4);
  let ch = W.chunks[ci];
  const index = ((bx & 15) * 16 + (by & 15)) * 16 + (bz & 15);
  if (chunkValue(ch, index) === c) return;
  if (!ch) { if (!c) return; ch = W.chunks[ci] = new Uint16Array(4096); }
  else if (ch.pal || sharedChunks.has(ch)) ch = W.chunks[ci] = expandChunk(ch);
  ch[index] = c;
  if (compactEnabled) compactPending.add(ci);
  W.dirty.add(((bx >> 7) * 64 + (bz >> 7)));
};
W.dirty = new Set();
// metre helpers. fill() is [x0,x1) etc, snapped to the block grid with Math.round.
W.setM = (x, y, z, c) => W.set(W.bx(x), W.by(y), W.bz(z), c);
W.getM = (x, y, z) => W.get(W.bx(x), W.by(y), W.bz(z));
W.fillB = (bx0, by0, bz0, bx1, by1, bz1, c) => {
  if (bx0 > bx1) [bx0, bx1] = [bx1, bx0]; if (by0 > by1) [by0, by1] = [by1, by0]; if (bz0 > bz1) [bz0, bz1] = [bz1, bz0];
  for (let x = bx0; x < bx1; x++) for (let y = by0; y < by1; y++) for (let z = bz0; z < bz1; z++) W.set(x, y, z, c);
};
const rb = (v, o) => Math.round((v - o) * INV);
W.fill = (x0, y0, z0, x1, y1, z1, c) => W.fillB(rb(x0, X0), rb(y0, Y0), rb(z0, Z0), rb(x1, X0), rb(y1, Y0), rb(z1, Z0), c);
W.clear = (x0, y0, z0, x1, y1, z1) => W.fill(x0, y0, z0, x1, y1, z1, 0);
// hollow box shell (walls only, no floor/ceiling) with thickness t metres
W.walls = (x0, y0, z0, x1, y1, z1, c, t = 0.25) => {
  W.fill(x0, y0, z0, x1, y1, z0 + t, c); W.fill(x0, y0, z1 - t, x1, y1, z1, c);
  W.fill(x0, y0, z0, x0 + t, y1, z1, c); W.fill(x1 - t, y0, z0, x1, y1, z1, c);
};

// ---- heightmap
W.col = (x, z) => { const bx = W.bx(x), bz = W.bz(z); return (bx < 0 || bz < 0 || bx >= NX || bz >= NZ) ? -1 : bx * NZ + bz; };
W.hB = (bx, bz) => (bx < 0 || bz < 0 || bx >= NX || bz >= NZ) ? (AF.outland ? AF.outland.hB(bx, bz) : 0) : W.H[bx * NZ + bz];
W.groundY = (x, z) => { const i = W.col(x, z); return i < 0 ? (AF.outland ? AF.outland.groundY(x, z) : 0) : W.H[i] * VS; };
// set ground rect [x0,x1) x [z0,z1) to height hBlocks with top colour c (and optional side colour s)
W.ground = (x0, z0, x1, z1, hBlocks, c, s) => {
  const a = rb(Math.min(x0, x1), X0), b = rb(Math.max(x0, x1), X0), d = rb(Math.min(z0, z1), Z0), e = rb(Math.max(z0, z1), Z0);
  for (let bx = Math.max(0, a); bx < Math.min(NX, b); bx++) for (let bz = Math.max(0, d); bz < Math.min(NZ, e); bz++) {
    const i = bx * NZ + bz; if (hBlocks != null) W.H[i] = hBlocks; if (c) W.C[i] = c; if (s != null) W.S[i] = s;
  }
  W.tDirty = true;
};
// paint only the colour
W.paint = (x0, z0, x1, z1, c) => W.ground(x0, z0, x1, z1, null, c);
// per-column callback over a rect: fn(bx, bz, i, x, z)
W.eachCol = (x0, z0, x1, z1, fn) => {
  const a = Math.max(0, rb(x0, X0)), b = Math.min(NX, rb(x1, X0)), d = Math.max(0, rb(z0, Z0)), e = Math.min(NZ, rb(z1, Z0));
  for (let bx = a; bx < b; bx++) for (let bz = d; bz < e; bz++) fn(bx, bz, bx * NZ + bz, X0 + (bx + 0.5) * VS, Z0 + (bz + 0.5) * VS);
};

// ---------------------------------------------------------------- models (dense small voxel grids)
// const m = new AF.Model(w,h,d); m.set(x,y,z,c); m.box(x0,y0,z0,x1,y1,z1,c) [exclusive max]
// geometry = AF.meshModel(m, { vs: 1/16, anchor:[0.5,0,0.5] })   (anchor = fraction of size at the local origin)
class Model {
  constructor(w, h, d) { this.w = w; this.h = h; this.d = d; this.v = new Uint16Array(w * h * d); }
  idx(x, y, z) { return (x * this.h + y) * this.d + z; }
  in(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d; }
  get(x, y, z) { return this.in(x, y, z) ? this.v[(x * this.h + y) * this.d + z] : 0; }
  set(x, y, z, c) { x |= 0; y |= 0; z |= 0; if (this.in(x, y, z)) this.v[(x * this.h + y) * this.d + z] = c; return this; }
  box(x0, y0, z0, x1, y1, z1, c) {
    for (let x = Math.max(0, Math.min(x0, x1) | 0); x < Math.min(this.w, Math.max(x0, x1)); x++)
      for (let y = Math.max(0, Math.min(y0, y1) | 0); y < Math.min(this.h, Math.max(y0, y1)); y++)
        for (let z = Math.max(0, Math.min(z0, z1) | 0); z < Math.min(this.d, Math.max(z0, z1)); z++) this.v[(x * this.h + y) * this.d + z] = c;
    return this;
  }
  sphere(cx, cy, cz, r, c, fn) { // fn(x,y,z) optional filter/colour picker returning colour or 0
    for (let x = Math.floor(cx - r); x <= cx + r; x++) for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let z = Math.floor(cz - r); z <= cz + r; z++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, dz = z + 0.5 - cz;
      if (dx * dx + dy * dy + dz * dz <= r * r) { const k = fn ? fn(x, y, z) : c; if (k) this.set(x, y, z, k); }
    }
    return this;
  }
  line(x0, y0, z0, x1, y1, z1, c, r = 0) {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0))) + 1;
    for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t; if (r > 0) this.sphere(x, y, z, r, c); else this.set(Math.floor(x), Math.floor(y), Math.floor(z), c); }
    return this;
  }
  // mirror x: copy left half onto right half
  mirrorX() { for (let x = 0; x < this.w >> 1; x++) for (let y = 0; y < this.h; y++) for (let z = 0; z < this.d; z++) this.set(this.w - 1 - x, y, z, this.get(x, y, z)); return this; }
}
AF.Model = Model;

// stamp a Model into the WORLD grid: model voxel = world block. rot = 0..3 quarter turns about Y (around model origin corner).
// (x,y,z) metres = where model voxel (0,0,0)'s min corner lands (before rotation). skipAir default true.
W.stamp = (m, x, y, z, rot = 0, opts = {}) => {
  const bx = rb(x, X0), by = rb(y, Y0), bz = rb(z, Z0);
  for (let i = 0; i < m.w; i++) for (let j = 0; j < m.h; j++) for (let k = 0; k < m.d; k++) {
    const c = m.v[(i * m.h + j) * m.d + k]; if (!c && opts.skipAir !== false) continue;
    let u = i, w = k;
    if (rot === 1) { u = k; w = m.w - 1 - i; } else if (rot === 2) { u = m.w - 1 - i; w = m.d - 1 - k; } else if (rot === 3) { u = m.d - 1 - k; w = i; }
    W.set(bx + u, by + j, bz + w, c);
  }
};

// ---------------------------------------------------------------- geometry emission (shared by all meshers)
// Vertex layout: position(3) uv(2: block units, in-plane) aPal(1: palette index) aAN(1: riser*32 + ao*8 + normalIndex)
// riser = low same-colour terrain step: its normal bends to +y with distance so hillside terraces don't alias into moire
// normal index: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z
// Typed arrays grown by doubling (JS number arrays cost ~68 bytes a vertex, garbage and a per-element conversion pass that was the
// single largest streaming cost); the final geometry takes native copies.
class GeoBuf {
  constructor() { this.n = 0; this.cap = 0; this.p = this.uv = this.pal = this.an = this.idx = null; }
  grow(need) {
    let cap = Math.max(1024, this.cap * 2); while (cap < need) cap *= 2;
    const p = new Float32Array(cap * 3), uv = new Float32Array(cap * 2), pal = new Uint16Array(cap), an = new Uint8Array(cap), idx = new Uint32Array(cap / 4 * 6), n = this.n;
    if (n) { p.set(this.p.subarray(0, n * 3)); uv.set(this.uv.subarray(0, n * 2)); pal.set(this.pal.subarray(0, n)); an.set(this.an.subarray(0, n)); idx.set(this.idx.subarray(0, n / 4 * 6)); }
    this.p = p; this.uv = uv; this.pal = pal; this.an = an; this.idx = idx; this.cap = cap;
  }
  copyFrom(o) {
    this.n = 0; if (!o.n) return;
    this.grow(o.n); const n = o.n;
    this.p.set(o.p.subarray(0, n * 3)); this.uv.set(o.uv.subarray(0, n * 2)); this.pal.set(o.pal.subarray(0, n)); this.an.set(o.an.subarray(0, n)); this.idx.set(o.idx.subarray(0, n / 4 * 6));
    this.n = n;
  }
  // append another buffer's quads (a mesher worker's result: exact-length arrays with local indices)
  append(o) {
    if (!o.n) return;
    const b = this.n; if (b + o.n > this.cap) this.grow(b + o.n);
    this.p.set(o.p, b * 3); this.uv.set(o.uv, b * 2); this.pal.set(o.pal, b); this.an.set(o.an, b);
    const ix = this.idx, src = o.idx, i0 = b / 4 * 6;
    for (let i = 0; i < src.length; i++) ix[i0 + i] = src[i] + b;
    this.n = b + o.n;
  }
  quad(v0, v1, v2, v3, uv0, uv1, uv2, uv3, pal, nIdx, ao, fl = 0) { // v* = [x,y,z], ao = [a0..a3] 0..3 ; CCW when seen from outside
    const b = this.n; if (b + 4 > this.cap) this.grow(b + 4);
    const p = this.p, t = this.uv, an = this.an, o = b * 3, u = b * 2;
    p[o] = v0[0]; p[o + 1] = v0[1]; p[o + 2] = v0[2]; p[o + 3] = v1[0]; p[o + 4] = v1[1]; p[o + 5] = v1[2];
    p[o + 6] = v2[0]; p[o + 7] = v2[1]; p[o + 8] = v2[2]; p[o + 9] = v3[0]; p[o + 10] = v3[1]; p[o + 11] = v3[2];
    t[u] = uv0[0]; t[u + 1] = uv0[1]; t[u + 2] = uv1[0]; t[u + 3] = uv1[1]; t[u + 4] = uv2[0]; t[u + 5] = uv2[1]; t[u + 6] = uv3[0]; t[u + 7] = uv3[1];
    this.pal[b] = this.pal[b + 1] = this.pal[b + 2] = this.pal[b + 3] = pal;
    nIdx += fl;
    an[b] = ao[0] * 8 + nIdx; an[b + 1] = ao[1] * 8 + nIdx; an[b + 2] = ao[2] * 8 + nIdx; an[b + 3] = ao[3] * 8 + nIdx;
    this.tri(b, ao[0] + ao[2] < ao[1] + ao[3]);
  }
  tri(b, flip) {
    const ix = this.idx, i = b / 4 * 6;
    if (flip) { ix[i] = b + 1; ix[i + 1] = b + 2; ix[i + 2] = b + 3; ix[i + 3] = b + 1; ix[i + 4] = b + 3; ix[i + 5] = b; }
    else { ix[i] = b; ix[i + 1] = b + 1; ix[i + 2] = b + 2; ix[i + 3] = b; ix[i + 4] = b + 2; ix[i + 5] = b + 3; }
    this.n = b + 4;
  }
  // allocation-free quad from scratch arrays: P (12 floats, corners 0..3), T (8 floats), order o0..o3 = corner indices, ao a0..a3 (coordinator perf)
  quadS(P, T, o0, o1, o2, o3, pal, nIdx, a0, a1, a2, a3) {
    const b = this.n; if (b + 4 > this.cap) this.grow(b + 4);
    const p = this.p, t = this.uv, an = this.an, o = b * 3, u = b * 2;
    p[o] = P[o0 * 3]; p[o + 1] = P[o0 * 3 + 1]; p[o + 2] = P[o0 * 3 + 2]; p[o + 3] = P[o1 * 3]; p[o + 4] = P[o1 * 3 + 1]; p[o + 5] = P[o1 * 3 + 2];
    p[o + 6] = P[o2 * 3]; p[o + 7] = P[o2 * 3 + 1]; p[o + 8] = P[o2 * 3 + 2]; p[o + 9] = P[o3 * 3]; p[o + 10] = P[o3 * 3 + 1]; p[o + 11] = P[o3 * 3 + 2];
    t[u] = T[o0 * 2]; t[u + 1] = T[o0 * 2 + 1]; t[u + 2] = T[o1 * 2]; t[u + 3] = T[o1 * 2 + 1]; t[u + 4] = T[o2 * 2]; t[u + 5] = T[o2 * 2 + 1]; t[u + 6] = T[o3 * 2]; t[u + 7] = T[o3 * 2 + 1];
    this.pal[b] = this.pal[b + 1] = this.pal[b + 2] = this.pal[b + 3] = pal;
    an[b] = a0 * 8 + nIdx; an[b + 1] = a1 * 8 + nIdx; an[b + 2] = a2 * 8 + nIdx; an[b + 3] = a3 * 8 + nIdx;
    this.tri(b, a0 + a2 < a1 + a3);
  }
  geometry() { const gen = this.geometryG(); let step; do step = gen.next(); while (!step.done); return step.value; }
  // compact types (shader reads them as floats): 12 + 4 + 2 + 1 = 19 bytes per vertex (+ index). Also used by 49-outland on its own
  // scratch buffers (typed arrays of exact length), so only n / p / uv / pal / an / idx are read here.
  *geometryG(floatUV = false) {
    if (!this.p) this.grow(0);
    const n = this.n, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n * 3), 3)); yield;
    let uv;
    if (floatUV) { uv = this.uv.slice(0, n * 2); for (let i = 0; i < uv.length; i++) uv[i] *= 0.25; }
    else uv = new Int16Array(this.uv.subarray(0, n * 2));
    geo.setAttribute('aBU', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('aPal', new THREE.BufferAttribute(this.pal.slice(0, n), 1));
    geo.setAttribute('aAN', new THREE.BufferAttribute(this.an.slice(0, n), 1)); yield;
    const ix = this.idx.subarray(0, n / 4 * 6);
    geo.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 1)); yield;
    yield* geometryBoundsG(geo); return geo;
  }
}
AF.GeoBuf = GeoBuf;
function* geometryBoundsG(geo) {
  const values = geo.attributes.position.array, box = new THREE.Box3();
  for (let offset = 0; offset < values.length; offset += 6144) {
    const end = Math.min(values.length, offset + 6144);
    for (let index = offset; index < end; index += 3) { box.min.x = Math.min(box.min.x, values[index]); box.max.x = Math.max(box.max.x, values[index]); box.min.y = Math.min(box.min.y, values[index + 1]); box.max.y = Math.max(box.max.y, values[index + 1]); box.min.z = Math.min(box.min.z, values[index + 2]); box.max.z = Math.max(box.max.z, values[index + 2]); }
    yield;
  }
  const sphere = new THREE.Sphere(); box.getCenter(sphere.center); let radius2 = 0;
  for (let offset = 0; offset < values.length; offset += 6144) { const end = Math.min(values.length, offset + 6144); for (let index = offset; index < end; index += 3) radius2 = Math.max(radius2, (values[index] - sphere.center.x) ** 2 + (values[index + 1] - sphere.center.y) ** 2 + (values[index + 2] - sphere.center.z) ** 2); yield; }
  sphere.radius = Math.sqrt(radius2); geo.boundingBox = box; geo.boundingSphere = sphere;
}
AF.geometryBoundsG = geometryBoundsG;

// Greedy mesher over a padded dense grid accessor.
// dims [sx,sy,sz]; get(x,y,z) valid for -1..s (padding); scale (m per voxel); origin [ox,oy,oz] (metres of voxel 0 corner);
// uvOff [ux,uy,uz] added to voxel coords for uv continuity; out: {opaque:GeoBuf, glass:GeoBuf}
const AOK = [0, 1, 2, 3];
const QP = new Float64Array(12), QT = new Float64Array(8);
// pad: Uint16Array of (sx+2)*(sy+2)*(sz+2) with a 1-voxel border, index ((x+1)*(sy+2)+(y+1))*(sz+2)+(z+1).
// 65535 in the pad = "solid, never drawn" (underground). sliceCnt (optional): [[per-x count],[per-y],[per-z]] of drawable voxels.
function greedyPad(...args) { const gen = greedyPadG(...args); while (!gen.next().done); }
function* greedyPadG(sx, sy, sz, pad, scale, origin, uvOff, out, flat, sliceCnt, uvScale = 1) {
  const P = AF.PAL, OP = P.opaque, GL = P.glass, dims = [sx, sy, sz];
  const SZ = sz + 2, SX = (sy + 2) * SZ, stride = [SX, SZ, 1];
  const I0 = SX + SZ + 1, loose = flat === 'loose', dk = loose ? 3.1 : 1.6, br = loose ? 3.1 : 2.1;   // 'loose' (foliage): one colour merges whatever its AO
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3, v = (d + 2) % 3;
    const du = dims[u], dv = dims[v], su = stride[u], sv = stride[v], sd = stride[d];
    const mask = new Int32Array(du * dv);
    const cnt = sliceCnt ? sliceCnt[d] : null;
    for (let side = 0; side < 2; side++) {
      const dir = side === 0 ? 1 : -1, off = sd * dir;
      const nIdx = d * 2 + side;
      for (let k = 0; k < dims[d]; k++) {
        yield;
        if (cnt && !cnt[k]) continue;
        let any = false;
        const base = I0 + k * sd;
        for (let j = 0; j < dv; j++) {
          const rowBase = base + j * sv, mrow = j * du;
          for (let i = 0; i < du; i++) {
            const idx = rowBase + i * su;
            const c = pad[idx];
            let key = 0;
            if (c !== 0 && c !== 65535) {
              const f = idx + off, nb = pad[f];
              const glass = GL[c] === 1;
              const visible = glass ? (nb === 0) : !(nb === 65535 || (nb !== 0 && OP[nb] === 1));
              if (visible) {
                let ao = 255;
                if (!glass && (!flat || loose)) {
                  let t;
                  t = pad[f - su]; const s10 = (t === 65535 || (t !== 0 && OP[t] === 1)) ? 1 : 0;
                  t = pad[f + su]; const s12 = (t === 65535 || (t !== 0 && OP[t] === 1)) ? 1 : 0;
                  t = pad[f - sv]; const s01 = (t === 65535 || (t !== 0 && OP[t] === 1)) ? 1 : 0;
                  t = pad[f + sv]; const s21 = (t === 65535 || (t !== 0 && OP[t] === 1)) ? 1 : 0;
                  t = pad[f - su - sv]; const c00 = (t === 65535 || (t !== 0 && OP[t] === 1)) ? 1 : 0;
                  t = pad[f + su - sv]; const c20 = (t === 65535 || (t !== 0 && OP[t] === 1)) ? 1 : 0;
                  t = pad[f + su + sv]; const c22 = (t === 65535 || (t !== 0 && OP[t] === 1)) ? 1 : 0;
                  t = pad[f - su + sv]; const c02 = (t === 65535 || (t !== 0 && OP[t] === 1)) ? 1 : 0;
                  const a0 = (s10 && s01) ? 0 : 3 - (s10 + s01 + c00), a1 = (s12 && s01) ? 0 : 3 - (s12 + s01 + c20);
                  const a2 = (s12 && s21) ? 0 : 3 - (s12 + s21 + c22), a3 = (s10 && s21) ? 0 : 3 - (s10 + s21 + c02);
                  ao = a0 | (a1 << 2) | (a2 << 4) | (a3 << 6);
                }
                key = (c << 8 | ao) + 1; any = true;
              }
            }
            mask[mrow + i] = key;
          }
        }
        if (!any) continue;
        const plane = k + (side === 0 ? 1 : 0);
        for (let j = 0; j < dv; j++) for (let i = 0; i < du;) {
          const key = mask[i + j * du];
          if (!key) { i++; continue; }
          const ab = (key - 1) & 255;
          const c = (key - 1) >> 8;
          let w = 1, h = 1, done = false, q0 = ab & 3, q1 = (ab >> 2) & 3, q2 = (ab >> 4) & 3, q3 = (ab >> 6) & 3;
          if (ab === 255) {
            while (i + w < du && mask[i + w + j * du] === key) w++;
            while (j + h < dv) { for (let q = 0; q < w; q++) if (mask[i + q + (j + h) * du] !== key) { done = true; break; } if (done) break; h++; }
          } else {
            // shaded cells of one colour merge up to 8 long as long as the corners interpolate to about what they
            // replace: splitting on every AO change made half of all quads in the city (and two thirds of a tree's) single cells
            while (w < 8 && i + w < du) {
              const k2 = mask[i + w + j * du]; if (!k2 || (k2 - 1) >> 8 !== c) break; const b = (k2 - 1) & 255; if (b === 255) break;
              const n1 = (b >> 2) & 3, n2 = (b >> 4) & 3, t = w / (w + 1); const e = q0 + (n1 - q0) * t - q1, g = q3 + (n2 - q3) * t - q2; if (e > dk || g > dk || e < -br || g < -br) break;
              q1 = n1; q2 = n2; w++;
            }
            while (h < 8 && j + h < dv) {
              for (let q = 0; q < w; q++) { const k2 = mask[i + q + (j + h) * du]; if (!k2 || (k2 - 1) >> 8 !== c || ((k2 - 1) & 255) === 255) { done = true; break; } } if (done) break;
              const n3 = ((mask[i + (j + h) * du] - 1) >> 6) & 3, n2 = ((mask[i + w - 1 + (j + h) * du] - 1) >> 4) & 3, t = h / (h + 1); const e = q0 + (n3 - q0) * t - q3, g = q1 + (n2 - q1) * t - q2; if (e > dk || g > dk || e < -br || g < -br) break;
              q3 = n3; q2 = n2; h++;
            }
          }
          // corners (i,j) (i+w,j) (i+w,j+h) (i,j+h) written into the scratch arrays without allocation
          const pd = origin[d] + plane * scale, ou = origin[u], ov = origin[v];
          const ua = ou + i * scale, ub = ou + (i + w) * scale, va = ov + j * scale, vb = ov + (j + h) * scale;
          QP[d] = QP[3 + d] = QP[6 + d] = QP[9 + d] = pd;
          QP[u] = ua; QP[v] = va; QP[3 + u] = ub; QP[3 + v] = va; QP[6 + u] = ub; QP[6 + v] = vb; QP[9 + u] = ua; QP[9 + v] = vb;
          const tu0 = (i + uvOff[u]) * uvScale, tu1 = (i + w + uvOff[u]) * uvScale, tv0 = (j + uvOff[v]) * uvScale, tv1 = (j + h + uvOff[v]) * uvScale;
          QT[0] = tu0; QT[1] = tv0; QT[2] = tu1; QT[3] = tv0; QT[4] = tu1; QT[5] = tv1; QT[6] = tu0; QT[7] = tv1;
          const buf = GL[c] ? out.glass : out.opaque;
          if (side === 0) buf.quadS(QP, QT, 0, 1, 2, 3, c, nIdx, q0, q1, q2, q3);
          else buf.quadS(QP, QT, 0, 3, 2, 1, c, nIdx, q0, q3, q2, q1);
          for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) mask[i + a + (j + b) * du] = 0;
          i += w;
        }
      }
    }
  }
}
const padModel = (m) => {
  const H2 = m.h + 2, D2 = m.d + 2, pad = new Uint16Array((m.w + 2) * H2 * D2);
  for (let x = 0; x < m.w; x++) for (let y = 0; y < m.h; y++) {
    const src = (x * m.h + y) * m.d, dst = ((x + 1) * H2 + (y + 1)) * D2 + 1;
    for (let z = 0; z < m.d; z++) pad[dst + z] = m.v[src + z];
  }
  return pad;
};
// compat: greedy with a get(x,y,z) accessor valid on -1..s
function greedy(sx, sy, sz, get, scale, origin, uvOff, out, flat) {
  const H2 = sy + 2, D2 = sz + 2, pad = new Uint16Array((sx + 2) * H2 * D2);
  for (let x = -1; x <= sx; x++) for (let y = -1; y <= sy; y++) for (let z = -1; z <= sz; z++) pad[((x + 1) * H2 + (y + 1)) * D2 + (z + 1)] = get(x, y, z) || 0;
  greedyPad(sx, sy, sz, pad, scale, origin, uvOff, out, flat);
}
AF.greedy = greedy;

// Downsampled, AO-free version of a model geometry (used for distant regions). Cached on the geometry. The generator form lets
// the region streamer build a big model's LOD a slab at a time instead of in one long step.
// Shared sparse histogram, always emptied before yielding to another model.
const lodVotes = new Uint32Array(AF.PAL.glass.length), lodUsed = new Uint16Array(lodVotes.length);
AF.lodOfG = function* (g) {
  if (g.userData.lod !== undefined) return g.userData.lod;
  const src = g.userData.src;
  if (!src || src.vs >= 0.45 || src.m.w * src.m.h * src.m.d > 4e6) { g.userData.lod = null; delete g.userData.src; return null; }   // already coarse: keep as is
  const m = src.m, F = src.lodFactor || (src.vs >= 0.2 ? 2 : Math.max(2, Math.round(0.33 / src.vs))), w = Math.ceil(m.w / F), h = Math.ceil(m.h / F), d = Math.ceil(m.d / F);
  const L = new Model(w, h, d);
  const glass = AF.PAL.glass;
  for (let x = 0; x < w; x++) {
    const x1 = Math.min(m.w, (x + 1) * F);
    for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) {
      const y1 = Math.min(m.h, (y + 1) * F), z1 = Math.min(m.d, (z + 1) * F);
      let best = 0, bn = 0, used = 0;
      for (let a = F * x; a < x1; a++) for (let b = F * y; b < y1; b++) {
        const base = (a * m.h + b) * m.d;
        for (let c = F * z; c < z1; c++) {
          const v = m.v[base + c]; if (!v || glass[v]) continue;
          const k = ++lodVotes[v];
          if (k === 1) lodUsed[used++] = v;
          if (k > bn) { bn = k; best = v; }
        }
      }
      while (used) lodVotes[lodUsed[--used]] = 0;
      if (best) L.v[(x * h + y) * d + z] = best;
    }
    yield;
  }
  const out = { opaque: new GeoBuf(), glass: new GeoBuf() };
  const vs2 = src.vs * F, an = src.anchor;
  yield* greedyPadG(w, h, d, padModel(L), vs2, [-m.w * src.vs * an[0], -m.h * src.vs * an[1], -m.d * src.vs * an[2]], [0, 0, 0], out, true);
  const geo = out.opaque.n ? yield* out.opaque.geometryG() : null;
  if (g.userData.lod !== undefined) { if (geo) geo.dispose(); return g.userData.lod; }   // a synchronous caller finished it meanwhile
  g.userData.lod = geo;
  delete g.userData.src;
  return geo;
};
AF.lodOf = (g) => { if (g.userData.lod !== undefined) return g.userData.lod; const gen = AF.lodOfG(g); let step; do step = gen.next(); while (!step.done); return step.value; };
// close the pores of a clumped model (tree crowns): cells with five solid neighbours fill in, then all air that cannot be reached from
// outside. What nobody can see stops costing quads: about half of a crown's
AF.solidify = (m, solid = (c) => c !== 0) => {
  const { w, h, d, v } = m, X = h * d, Y = d, N = v.length, fill = [];
  for (let pass = 0; pass < 2; pass++) {
    fill.length = 0;
    for (let x = 1; x < w - 1; x++) for (let y = 1; y < h - 1; y++) for (let z = 1; z < d - 1; z++) {
      const i = x * X + y * Y + z; if (v[i]) continue;
      const a = v[i - X], b = v[i + X], c = v[i - Y], e = v[i + Y], f = v[i - 1], g = v[i + 1];
      if ((a ? 1 : 0) + (b ? 1 : 0) + (c ? 1 : 0) + (e ? 1 : 0) + (f ? 1 : 0) + (g ? 1 : 0) >= 5) fill.push(i, e || a || b || f || g || c);
    }
    for (let k = 0; k < fill.length; k += 2) v[fill[k]] = fill[k + 1]; if (!fill.length) break;
  }
  const out = new Uint8Array(N), st = new Int32Array(N); let n = 0; const push = (i) => { if (!out[i] && !v[i]) { out[i] = 1; st[n++] = i; } };
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { push(x * X + y * Y); push(x * X + y * Y + d - 1); }
  for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) { push(x * X + z); push(x * X + (h - 1) * Y + z); }
  for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) { push(y * Y + z); push((w - 1) * X + y * Y + z); }
  while (n) { const i = st[--n], z = i % d, y = Math.floor(i / d) % h, x = Math.floor(i / X); if (x) push(i - X); if (x < w - 1) push(i + X); if (y) push(i - Y); if (y < h - 1) push(i + Y); if (z) push(i - 1); if (z < d - 1) push(i + 1); }
  let c = 0; for (let i = 0; i < N; i++) if (v[i]) c = v[i]; else if (!out[i]) v[i] = c; return m;
};
AF.meshModel = (m, o = {}) => {
  const vs = o.vs ?? 1 / 16, an = o.anchor ?? [0.5, 0, 0.5];
  const out = { opaque: new GeoBuf(), glass: new GeoBuf() };
  const origin = [-m.w * vs * an[0], -m.h * vs * an[1], -m.d * vs * an[2]];
  greedyPad(m.w, m.h, m.d, padModel(m), vs, origin, [0, 0, 0], out, o.flat);
  const g = out.opaque.geometry();
  g.userData.vs = vs; g.userData.src = { m, vs, anchor: an };
  if (out.glass.n) g.userData.glass = out.glass.geometry();
  return g;   // g.userData.glass holds the transparent part (if any)
};
AF.meshModelG = function* (m, o = {}) {
  const vs = o.vs ?? 1 / 16, an = o.anchor ?? [0.5, 0, 0.5], out = { opaque: new GeoBuf(), glass: new GeoBuf() }, H2 = m.h + 2, D2 = m.d + 2, pad = new Uint16Array((m.w + 2) * H2 * D2);
  for (let x = 0; x < m.w; x++) { for (let y = 0; y < m.h; y++) { const src = (x * m.h + y) * m.d, dst = ((x + 1) * H2 + y + 1) * D2 + 1; for (let z = 0; z < m.d; z++) pad[dst + z] = m.v[src + z]; } yield; }
  yield* greedyPadG(m.w, m.h, m.d, pad, vs, [-m.w * vs * an[0], -m.h * vs * an[1], -m.d * vs * an[2]], [0, 0, 0], out, o.flat);
  const geo = yield* out.opaque.geometryG(); geo.userData.vs = vs; geo.userData.src = { m, vs, anchor: an };
  if (out.glass.n) geo.userData.glass = yield* out.glass.geometryG(); return geo;
};
// a prop source whose positions were packed to 16 bits (prop-source-memory) back as metres, for drawing it as an object of its own
AF.unpackProp = (g) => {
  const k = g.userData.positionScale; if (!k) return g; if (g.userData.metres) return g.userData.metres;
  const a = g.attributes.position.array, p = new Float32Array(a.length); for (let i = 0; i < p.length; i++) p[i] = a[i] * k;
  const m = new THREE.BufferGeometry(); for (const n in g.attributes) m.setAttribute(n, n === 'position' ? new THREE.BufferAttribute(p, 3) : g.attributes[n]);
  m.setIndex(g.index); m.boundingBox = g.boundingBox; m.boundingSphere = g.boundingSphere; Object.assign(m.userData, g.userData, { positionScale: undefined, glass: g.userData.glass && AF.unpackProp(g.userData.glass) }); return g.userData.metres = m;
};
// Build a THREE.Mesh (with glass child) from a model; castShadow on by default
AF.modelMesh = (m, o = {}) => {
  const g = m.isBufferGeometry ? AF.unpackProp(m) : AF.meshModel(m, o);
  const mesh = new THREE.Mesh(g, AF.mat.voxel); mesh.castShadow = o.cast ?? true; mesh.receiveShadow = true;
  if (g.userData.glass) { const gm = new THREE.Mesh(g.userData.glass, AF.mat.glass); gm.renderOrder = 2; mesh.add(gm); }
  return mesh;
};

// ---------------------------------------------------------------- world meshing (runs as build stage 500)
// Regions of 128x128 columns (32 m). Each region -> 1 opaque mesh (terrain + voxels + static props) + 1 glass mesh.
Object.assign(AF.world, { group: null, regions: new Map(), props: [], water: [] });   // AF.world also holds the shared clock + seed (01-core)
const REG = 128;
// static props: geometry from AF.meshModel placed in the world (merged into region meshes). rot = quarter turns.
AF.placeStatic = (geo, x, y, z, rot = 0, o = {}) => {
  const pr = { geo, x, y, z, rot: ((rot % 4) + 4) % 4 }; AF.world.props.push(pr); AF.world.indexProp(pr);
  if (o.collide !== false) {
    const bb = geo.boundingBox || (geo.computeBoundingBox(), geo.boundingBox);
    let a = [bb.min.x, bb.min.z], b = [bb.max.x, bb.max.z];
    const r = ((rot % 4) + 4) % 4;
    const R = (p) => r === 0 ? p : r === 1 ? [p[1], -p[0]] : r === 2 ? [-p[0], -p[1]] : [-p[1], p[0]];
    const pa = R(a), pb = R(b);
    pr.col = AF.addCollider(x + Math.min(pa[0], pb[0]), y + bb.min.y, z + Math.min(pa[1], pb[1]), x + Math.max(pa[0], pb[0]), y + bb.max.y, z + Math.max(pa[1], pb[1]));
  }
  return pr;
};
// take a static prop out of the world again (e.g. a parked car the player drives off in): rebuilds that region's prop meshes
AF.removeStatic = (pr) => {
  const i = AF.world.props.indexOf(pr); if (i < 0) return;
  AF.world.props.splice(i, 1);
  if (pr.col) AF.removeCollider(pr.col);
  const k = regionKeyOf(pr.x, pr.z), list = AF.world.propsByRegion.get(k);
  if (list) { const j = list.indexOf(pr); if (j >= 0) list.splice(j, 1); }
  const reg = AF.world.lod.get(k); if (!reg) return;
  const wasNear = reg.nearBuilt; FADE.cancel(reg); freeNear(reg); dropMesh(reg.far); reg.far = null;
  const mf = mergeProps(reg.props, farPick), fg = mf && pack(srcOf(mf), { k }); reg.farBytes = fg ? geoBytes(fg) : 0;
  if (fg) { reg.far = regMesh(fg, AF.mat.world, true); reg.far.visible = !!reg.farSeen; }
  if (wasNear) { buildNear(reg); if (reg.showNear) { if (reg.near) reg.near.visible = true; if (reg.nearGlass) reg.nearGlass.visible = true; } }
};
AF.addWater = (geo, mat) => { AF.world.water.push({ geo, mat }); };

function meshTerrainRegion(rx, rz, buf) { runSync(meshTerrainRegionG(rx, rz, buf)); }
// scratch quad corners / uvs for GeoBuf.quadS (filled and consumed with no yield in between, so concurrent generators can share them)
const TQ = new Float64Array(12), TU = new Float64Array(8);
const aoT = (a, b, c) => (a && b) ? 0 : 3 - (a + b + c);
function* meshTerrainRegionG(rx, rz, buf) {
  const H = W.H, C = W.C, S = W.S, dirtI = AF.col('dirt');
  const bx0 = rx * REG, bz0 = rz * REG, bx1 = Math.min(NX, bx0 + REG), bz1 = Math.min(NZ, bz0 + REG);
  const w = bx1 - bx0, d = bz1 - bz0;
  const vox = (bx, by, bz) => { const c = W.get(bx, by, bz); return c && AF.PAL.opaque[c] ? 1 : 0; };
  // ground height + "a voxel stands on this column's ground" for the region and a 1-column border, read once: a flat neighbour
  // at the same height answers the AO test from the table, only steps down need a voxel lookup
  const PW = d + 2, hh = new Int32Array((w + 2) * PW), gv = new Uint8Array((w + 2) * PW);
  for (let i = -1; i <= w; i++) for (let k = -1; k <= d; k++) { const j = (i + 1) * PW + k + 1, h = W.hB(bx0 + i, bz0 + k); hh[j] = h; gv[j] = vox(bx0 + i, h + GOFF, bz0 + k); }
  const occ = (j, bx, bz, h) => { const n = hh[j]; return n > h ? 1 : n === h ? gv[j] : vox(bx, h + GOFF, bz); };
  // top faces, greedy over (h, colour, ao)
  const key = new Float64Array(w * d);
  for (let i = 0; i < w; i++) { for (let k = 0; k < d; k++) {
    const bx = bx0 + i, bz = bz0 + k, ci = bx * NZ + bz, j = (i + 1) * PW + k + 1, h = hh[j];
    if (gv[j]) { key[i * d + k] = 0; continue; }   // covered by a voxel floor: hidden
    const s10 = occ(j - PW, bx - 1, bz, h), s12 = occ(j + PW, bx + 1, bz, h), s01 = occ(j - 1, bx, bz - 1, h), s21 = occ(j + 1, bx, bz + 1, h);
    const c00 = occ(j - PW - 1, bx - 1, bz - 1, h), c20 = occ(j + PW - 1, bx + 1, bz - 1, h), c22 = occ(j + PW + 1, bx + 1, bz + 1, h), c02 = occ(j - PW + 1, bx - 1, bz + 1, h);
    let ao = 255;
    if (s10 | s12 | s01 | s21 | c00 | c20 | c22 | c02) ao = aoT(s10, s01, c00) | (aoT(s12, s01, c20) << 2) | (aoT(s12, s21, c22) << 4) | (aoT(s10, s21, c02) << 6);
    key[i * d + k] = ((h + 32768) * 8192 + C[ci]) * 256 + ao + 1;
  } yield; }
  for (let i = 0; i < w; i++) { for (let k = 0; k < d;) {
    const kk = key[i * d + k]; if (!kk) { k++; continue; }
    const v = kk - 1, aob = v % 256, rest = Math.floor(v / 256), c = rest % 8192, h = Math.floor(rest / 8192) - 32768, lit = aob === 255;
    let len = 1, wid = 1, stop = false, a0 = aob & 3, a1 = (aob >> 2) & 3, a2 = (aob >> 4) & 3, a3 = (aob >> 6) & 3;
    if (lit) {
      while (k + len < d && key[i * d + k + len] === kk) len++;
      while (i + wid < w) { for (let t = 0; t < len; t++) if (key[(i + wid) * d + k + t] !== kk) { stop = true; break; } if (stop) break; wid++; }
    } else {      // shaded cells merge like in greedyPadG (corners: 0 (x, z), 1 (x+, z), 2 (x+, z+), 3 (x, z+))
      const like = (x) => { if (!x || Math.floor((x - 1) / 256) !== rest) return -1; const b = (x - 1) % 256; return b === 255 ? -1 : b; };
      while (len < 6 && k + len < d) { const b = like(key[i * d + k + len]); if (b < 0) break; const n3 = (b >> 6) & 3, n2 = (b >> 4) & 3, t = len / (len + 1); if (Math.abs(a0 + (n3 - a0) * t - a3) > 1.01 || Math.abs(a1 + (n2 - a1) * t - a2) > 1.01) break; a3 = n3; a2 = n2; len++; }
      while (wid < 6 && i + wid < w) { let b0 = 0, b1 = 0; for (let t = 0; t < len; t++) { const b = like(key[(i + wid) * d + k + t]); if (b < 0) { stop = true; break; } if (!t) b0 = b; b1 = b; } if (stop) break; const n1 = (b0 >> 2) & 3, n2 = (b1 >> 4) & 3, t = wid / (wid + 1); if (Math.abs(a0 + (n1 - a0) * t - a1) > 1.01 || Math.abs(a3 + (n2 - a3) * t - a2) > 1.01) break; a1 = n1; a2 = n2; wid++; }
    }
    const y = h * VS, xa = X0 + (bx0 + i) * VS, xb = xa + wid * VS, za = Z0 + (bz0 + k) * VS, zb = za + len * VS;
    const u0 = bx0 + i, v0 = bz0 + k;
    // +y face, CCW from above: (xa,za) -> (xa,zb) -> (xb,zb) -> (xb,za); scratch corners (allocation-free: the array literals per
    // quad were most of the ~50 MB/s of garbage the terrain mesher made while streaming)
    TQ[0] = xa; TQ[1] = y; TQ[2] = za; TQ[3] = xa; TQ[4] = y; TQ[5] = zb; TQ[6] = xb; TQ[7] = y; TQ[8] = zb; TQ[9] = xb; TQ[10] = y; TQ[11] = za;
    TU[0] = u0; TU[1] = v0; TU[2] = u0; TU[3] = v0 + len; TU[4] = u0 + wid; TU[5] = v0 + len; TU[6] = u0 + wid; TU[7] = v0;
    buf.quadS(TQ, TU, 0, 1, 2, 3, c, 2, a0, a3, a2, a1);
    for (let a = 0; a < wid; a++) for (let t = 0; t < len; t++) key[(i + a) * d + k + t] = 0;
    k += len;
  } yield; }
  // side faces: for each column edge where the neighbour is lower
  const side = function* (dx, dz, nIdx) {
    // run along the axis perpendicular to (dx,dz)
    const alongX = dz !== 0;
    const nA = alongX ? w : d, nB = alongX ? d : w;
    // the current run (set before emit): one emit per side pass instead of a closure per run
    let eb = 0, ea = 0, erun = 0;
    const emit = (ylo, yhi, col, fl = 0) => {
      if (yhi <= ylo) return;
      const Y0b = ylo * VS, Y1b = yhi * VS;
      if (alongX) {
        const zf = Z0 + (bz0 + eb + (dz > 0 ? 1 : 0)) * VS, xa = X0 + (bx0 + ea) * VS, xb = xa + erun * VS, u0 = bx0 + ea;
        const xl = dz > 0 ? xa : xb, xr = dz > 0 ? xb : xa, ul = dz > 0 ? u0 : u0 + erun, ur = dz > 0 ? u0 + erun : u0;
        TQ[0] = xl; TQ[1] = Y0b; TQ[2] = zf; TQ[3] = xr; TQ[4] = Y0b; TQ[5] = zf; TQ[6] = xr; TQ[7] = Y1b; TQ[8] = zf; TQ[9] = xl; TQ[10] = Y1b; TQ[11] = zf;
        TU[0] = ul; TU[1] = ylo; TU[2] = ur; TU[3] = ylo; TU[4] = ur; TU[5] = yhi; TU[6] = ul; TU[7] = yhi;
      } else {
        const xf = X0 + (bx0 + eb + (dx > 0 ? 1 : 0)) * VS, za = Z0 + (bz0 + ea) * VS, zb = za + erun * VS, u0 = bz0 + ea;
        const zl = dx > 0 ? zb : za, zr = dx > 0 ? za : zb, ul = dx > 0 ? u0 + erun : u0, ur = dx > 0 ? u0 : u0 + erun;
        TQ[0] = xf; TQ[1] = Y0b; TQ[2] = zl; TQ[3] = xf; TQ[4] = Y0b; TQ[5] = zr; TQ[6] = xf; TQ[7] = Y1b; TQ[8] = zr; TQ[9] = xf; TQ[10] = Y1b; TQ[11] = zl;
        TU[0] = ul; TU[1] = ylo; TU[2] = ur; TU[3] = ylo; TU[4] = ur; TU[5] = yhi; TU[6] = ul; TU[7] = yhi;
      }
      buf.quadS(TQ, TU, 0, 1, 2, 3, col, nIdx + fl, 1, 1, 3, 3);
    };
    for (let b = 0; b < nB; b++) {
      let a = 0;
      while (a < nA) {
        const bx = bx0 + (alongX ? a : b), bz = bz0 + (alongX ? b : a), ci = bx * NZ + bz, h = H[ci], nh = W.hB(bx + dx, bz + dz);
        if (nh >= h || bx + dx < 0 || bz + dz < 0 || bx + dx >= NX || bz + dz >= NZ) { a++; continue; }
        const topC = C[ci], sideC = S[ci] || (h - nh > 1 ? dirtI : topC);
        let run = 1;
        while (a + run < nA) {
          const bx2 = bx0 + (alongX ? a + run : b), bz2 = bz0 + (alongX ? b : a + run), c2 = bx2 * NZ + bz2;
          if (H[c2] !== h || W.hB(bx2 + dx, bz2 + dz) !== nh || C[c2] !== topC || (S[c2] || (h - nh > 1 ? dirtI : C[c2])) !== sideC) break;
          run++;
        }
        eb = b; ea = a; erun = run;
        if (W.sideFn && h - nh > 1) {
          // optional per-block side colouring (layered cliffs): W.sideFn(bx, bz, blockY, topColour) -> colour index or 0 for default
          let y0 = nh, cur = W.sideFn(bx, bz, nh, topC) || sideC;
          for (let y = nh + 1; y <= h - 1; y++) { const c2 = y === h - 1 ? -1 : (W.sideFn(bx, bz, y, topC) || sideC); if (c2 !== cur) { emit(y0, y, cur); y0 = y; cur = c2; } }
          emit(h - 1, h, topC);
        } else if (sideC === topC) emit(nh, h, topC, h - nh <= 2 ? 32 : 0); else { emit(nh, h - 1, sideC); emit(h - 1, h, topC); }
        a += run;
      }
      yield;
    }
  };
  yield* side(1, 0, 0); yield* side(-1, 0, 1); yield* side(0, 1, 4); yield* side(0, -1, 5);
}

// region meshers are generators (yield after every chunk) so regions can be streamed in a few ms per frame; runSync drives one to the end
const runSync = (g) => { let r = g.next(); while (!r.done) r = g.next(); return r.value; };

// ---- MESHER WORKERS (PERF.md §5): the greedy pass (~75 % of a region's voxel time) runs on a pool of Web Workers. The main thread
// builds each chunk's padded grid, ships batches of 16, and appends the quads in submission order (output identical to the sync
// path). Async generators yield WAIT while a batch is out; runSync (runtime edits) meshes in place instead.
const WAIT = Symbol('wait');
const BATCH = 16;
const VW = AF.world.workers = { list: [], on: false, tried: false, next: 1, jobs: new Map(), wake: null, stats: { workers: 0, batches: 0, chunks: 0, ms: 0, failed: 0 } };
// a batch: { S (16 full chunk | 8 coarse 0.5 m | 4 far 1 m cells), F (cell size in blocks), count, pads ((S+2)^3 each), meta (origin
// xyz, uv offset xyz), cnt (drawable voxels per slice, full chunks only) }; vwRun meshes one, on a worker or here
function vwRun(m, out) {
  const S = m.S, F = m.F, N = (S + 2) * (S + 2) * (S + 2);
  for (let i = 0; i < m.count; i++) {
    const o = m.meta.subarray(i * 6, i * 6 + 6), c = m.cnt && m.cnt.subarray(i * 3 * S, (i + 1) * 3 * S);
    const g = greedyPadG(S, S, S, m.pads.subarray(i * N, (i + 1) * N), VS * F, [o[0], o[1], o[2]], [o[3], o[4], o[5]], out, F > 1, c && [c.subarray(0, S), c.subarray(S, 2 * S), c.subarray(2 * S)], F);
    while (!g.next().done);
  }
}
const vwSource = () => `'use strict';
const AF = { PAL: { opaque: new Uint8Array(8192), glass: new Uint8Array(8192) } }, VS = ${VS};
const AOK = [0, 1, 2, 3], QP = new Float64Array(12), QT = new Float64Array(8);
const GeoBuf = ${GeoBuf.toString()};
const greedyPadG = ${greedyPadG.toString()};
const vwRun = ${vwRun.toString()};
const pack = (b, tr) => { const n = b.n; if (!n) return { n: 0 }; const o = { n, p: b.p.slice(0, n * 3), uv: b.uv.slice(0, n * 2), pal: b.pal.slice(0, n), an: b.an.slice(0, n), idx: b.idx.slice(0, n / 4 * 6) }; tr.push(o.p.buffer, o.uv.buffer, o.pal.buffer, o.an.buffer, o.idx.buffer); return o; };
onmessage = (e) => {
  const m = e.data; if (m.pal) { AF.PAL.opaque.set(m.pal.o); AF.PAL.glass.set(m.pal.g); return; }
  const t0 = performance.now(), out = { opaque: new GeoBuf(), glass: new GeoBuf() };
  vwRun(m, out);
  const tr = [], res = { id: m.id, ms: performance.now() - t0, opaque: pack(out.opaque, tr), glass: pack(out.glass, tr) };
  postMessage(res, tr);
};`;
const vwFail = (err) => {
  if (VW.on) AF.warnOnce('mesher workers failed: meshing on the main thread', err && (err.message || err));
  VW.on = false; VW.stats.failed++;
  for (const j of VW.jobs.values()) j.done = true;   // the region falls back to vwRun for batches without a result
  VW.jobs.clear(); if (VW.wake) VW.wake();
};
const vwStart = () => {
  if (VW.tried) return VW.on; VW.tried = true;
  if (typeof Worker === 'undefined' || AF.Q.has('noworker')) return false;
  try {
    const url = URL.createObjectURL(new Blob([vwSource()], { type: 'text/javascript' }));
    const n = Math.max(1, Math.min(AF.MOBILE ? 2 : 4, (navigator.hardwareConcurrency || 4) - 2));
    for (let i = 0; i < n; i++) {
      const w = new Worker(url); w.busy = 0; w.palN = -1; w.onerror = vwFail;
      w.onmessage = (e) => {
        const m = e.data, j = VW.jobs.get(m.id); w.busy--;
        if (!j) return;
        VW.jobs.delete(m.id); j.res = m; j.done = true; VW.stats.ms += m.ms; VW.pinged = true;
        if (VW.wake) { const f = VW.wake; VW.wake = null; f(); }
      };
      VW.list.push(w);
    }
    VW.on = true; VW.stats.workers = n;
  } catch (err) { vwFail(err); }
  return VW.on;
};
// a batch is { count, pads, meta (origin xyz, uv offset xyz), cnt (drawable voxels per slice, 3 x 16) }
const vwBatch = (S = 16, F = 1) => ({ S, F, count: 0, pads: new Uint16Array((S + 2) ** 3 * BATCH), meta: new Float64Array(6 * BATCH), cnt: S === 16 ? new Int32Array(48 * BATCH) : null, done: false, res: null });
const vwSubmit = (b) => {
  if (!VW.on) { b.done = true; return b; }
  let w = VW.list[0]; for (const x of VW.list) if (x.busy < w.busy) w = x;
  const P = AF.PAL; if (w.palN !== P.n) { w.palN = P.n; w.postMessage({ pal: { o: P.opaque, g: P.glass } }); }
  const id = VW.next++; VW.jobs.set(id, b); w.busy++; VW.stats.batches++; VW.stats.chunks += b.count;
  w.postMessage({ id, S: b.S, F: b.F, count: b.count, pads: b.pads, meta: b.meta, cnt: b.cnt });
  return b;
};
// add one padded grid to the region's open batch (submitted when full); returns the open batch
const vwAdd = (batch, jobs, S, F, pad, ox, oy, oz, ux, uy, uz, cnt) => {
  if (!batch) batch = vwBatch(S, F);
  const i = batch.count++, N = (S + 2) ** 3;
  batch.pads.set(pad, i * N);
  const m = batch.meta; m[i * 6] = ox; m[i * 6 + 1] = oy; m[i * 6 + 2] = oz; m[i * 6 + 3] = ux; m[i * 6 + 4] = uy; m[i * 6 + 5] = uz;
  if (cnt) { batch.cnt.set(cnt[0], i * 48); batch.cnt.set(cnt[1], i * 48 + 16); batch.cnt.set(cnt[2], i * 48 + 32); }
  if (batch.count === BATCH) { jobs.push(vwSubmit(batch)); return null; }
  return batch;
};
// wait for a region's batches, then append their quads in submission order
function* vwCollect(jobs, batch, out) {
  if (batch) jobs.push(vwSubmit(batch));
  while (jobs.some((j) => !j.done)) yield WAIT;
  for (const j of jobs) { if (j.res) { out.opaque.append(j.res.opaque); out.glass.append(j.res.glass); } else vwRun(j, out); }
}
// resolves on the next worker result (or after 30 ms): boot and the stream pump wait on it instead of spinning
VW.idle = () => new Promise((resolve) => {
  if (VW.pinged) { VW.pinged = false; resolve(); return; }
  const t = setTimeout(resolve, 30); VW.wake = () => { clearTimeout(t); VW.pinged = false; resolve(); };
});
function meshVoxelRegion(rx, rz, out) { runSync(meshVoxelRegionG(rx, rz, out)); }
function* meshVoxelRegionG(rx, rz, out, par = false) {
  const bx0 = rx * REG, bz0 = rz * REG;
  par = par && vwStart();
  const jobs = []; let batch = null;
  const fullC = new Map(), OPq = AF.PAL.opaque;
  const isFull = (cx, cy, cz) => {
    if (cx < 0 || cz < 0 || cx >= CX || cz >= CZ || cy < 0 || cy >= CY) return false;
    const key = (cx * CY + cy) * CZ + cz; let f = fullC.get(key);
    if (f === undefined) { const ch = W.chunks[key]; f = !!ch; if (ch) for (let i = 0; i < 4096; i++) { const c = chunkValue(ch, i); if (c === 0 || OPq[c] !== 1) { f = false; break; } } fullC.set(key, f); }
    return f;
  };
  const pad = new Uint16Array(18 * 18 * 18);
  const cnt = [new Int32Array(16), new Int32Array(16), new Int32Array(16)];
  const hcol = new Int32Array(18 * 18);
  const NB = new Array(27).fill(null);
  for (let cx = bx0 >> 4; cx < Math.min(CX, (bx0 + REG) >> 4); cx++) for (let cz = bz0 >> 4; cz < Math.min(CZ, (bz0 + REG) >> 4); cz++) {
    const ox = cx * 16, oz = cz * 16;
    let colsReady = false;
    for (let cy = 0; cy < CY; cy++) {
      const ch = W.chunks[(cx * CY + cy) * CZ + cz]; if (!ch) continue;
      const D = denseOf(ch, DEC_V);
      cnt[0].fill(0); cnt[1].fill(0); cnt[2].fill(0);
      let any = false;
      for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) { const b = (x * 16 + y) * 16; for (let z = 0; z < 16; z++) if (D[b + z]) { any = true; cnt[0][x]++; cnt[1][y]++; cnt[2][z]++; } }
      if (!any) continue;
      // skip chunks buried inside solid mass (all 6 neighbours fully opaque): no face can be visible (coordinator perf, Port Solace)
      if (isFull(cx, cy, cz) && isFull(cx - 1, cy, cz) && isFull(cx + 1, cy, cz) && isFull(cx, cy, cz - 1) && isFull(cx, cy, cz + 1) && isFull(cx, cy + 1, cz) && (cy === 0 || isFull(cx, cy - 1, cz))) { AF.stats.skipFull = (AF.stats.skipFull || 0) + 1; continue; }
      if (!colsReady) { for (let x = -1; x <= 16; x++) for (let z = -1; z <= 16; z++) hcol[(x + 1) * 18 + (z + 1)] = W.hB(ox + x, oz + z) + GOFF; colsReady = true; }
      const oy = cy * 16;
      pad.fill(0);
      // interior (an element loop: a 16-wide subarray view per row was ~10 MB/s of garbage while streaming)
      for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) {
        const src = (x * 16 + y) * 16, dst = ((x + 1) * 18 + (y + 1)) * 18 + 1;
        for (let z = 0; z < 16; z++) pad[dst + z] = D[src + z];
      }
      // border shell from the 26 neighbour chunks, read directly (engine R2 boot: no per-voxel W.get; same values —
      // an out-of-world or empty neighbour chunk reads 0 exactly like W.get)
      for (let a = -1; a <= 1; a++) for (let b2 = -1; b2 <= 1; b2++) for (let c = -1; c <= 1; c++) {
        const nx = cx + a, ny = cy + b2, nz = cz + c;
        NB[(a + 1) * 9 + (b2 + 1) * 3 + (c + 1)] = (nx < 0 || ny < 0 || nz < 0 || nx >= CX || ny >= CY || nz >= CZ) ? null : W.chunks[(nx * CY + ny) * CZ + nz];
      }
      for (let x = -1; x <= 16; x++) {
        const ax = x < 0 ? 0 : x > 15 ? 2 : 1, lx = (x & 15) * 256;
        for (let y = -1; y <= 16; y++) {
          const ay = y < 0 ? 0 : y > 15 ? 2 : 1, ly = (y & 15) * 16, row = ((x + 1) * 18 + (y + 1)) * 18 + 1;
          const inner = ax === 1 && ay === 1;
          for (let z = -1; z <= 16; z++) {
            if (inner && z === 0) { z = 15; continue; }
            const nch = NB[ax * 9 + ay * 3 + (z < 0 ? 0 : z > 15 ? 2 : 1)];
            pad[row + z] = chunkValue(nch, lx + ly + (z & 15));
          }
        }
      }
      // underground = solid
      for (let x = -1; x <= 16; x++) for (let z = -1; z <= 16; z++) {
        const top = hcol[(x + 1) * 18 + (z + 1)] - oy;   // cells with local y < top are underground
        if (top <= -1) continue;
        const yMax = Math.min(16, top - 1);
        for (let y = -1; y <= yMax; y++) { const i = ((x + 1) * 18 + (y + 1)) * 18 + (z + 1); if (pad[i] === 0) pad[i] = 65535; }
      }
      const tg = performance.now();
      if (par) batch = vwAdd(batch, jobs, 16, 1, pad, X0 + ox * VS, Y0 + oy * VS, Z0 + oz * VS, ox, oy, oz, cnt);
      else greedyPad(16, 16, 16, pad, VS, [X0 + ox * VS, Y0 + oy * VS, Z0 + oz * VS], [ox, oy, oz], out, false, cnt);
      AF.stats.greedyMs = (AF.stats.greedyMs || 0) + performance.now() - tg; AF.stats.chunksMeshed = (AF.stats.chunksMeshed || 0) + 1;
      yield;
    }
  }
  if (par) yield* vwCollect(jobs, batch, out);
}

// ---- COARSE region LOD: every chunk downsampled 2x (0.5 m cells, no AO) for regions far from the camera. A coarse cell is solid when
// >= 2 of its 8 blocks are (thin walls + lines survive, lone specks drop); it takes the most common opaque colour, else glass.
const coarseCache = new Map();
const coarseChunk = (key) => {
  let c = coarseCache.get(key); if (c !== undefined) return c;
  const ch = W.chunks[key]; if (!ch) { coarseCache.set(key, null); return null; }
  const D = denseOf(ch, DEC_C);
  c = new Uint16Array(512); let any = false;
  const OP = AF.PAL.opaque, cols = new Uint16Array(8), cnts = new Uint8Array(8);
  for (let X = 0; X < 8; X++) for (let Y = 0; Y < 8; Y++) for (let Z = 0; Z < 8; Z++) {
    let n = 0, nOp = 0, gl = 0, nc = 0;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let d = 0; d < 2; d++) {
      const v = D[(((X * 2 + a) * 16) + Y * 2 + b) * 16 + Z * 2 + d]; if (!v) continue;
      n++;
      if (OP[v] !== 1) { gl = v; continue; }
      nOp++;
      let j = 0; while (j < nc && cols[j] !== v) j++;
      if (j === nc) { cols[nc] = v; cnts[nc++] = 1; } else cnts[j]++;
    }
    if (n < 2) continue;
    let best = gl;
    if (nOp >= 2 || !gl) { let bn = 0; for (let j = 0; j < nc; j++) if (cnts[j] > bn) { bn = cnts[j]; best = cols[j]; } }
    if (best) { c[(X * 8 + Y) * 8 + Z] = best; any = true; }
  }
  if (!any) c = null;
  coarseCache.set(key, c);
  return c;
};
// FAR level: coarse cells downsampled 2x again (1 m cells, same >= 2 of 8 rule)
const farCache = new Map();
const farChunk = (key) => {
  let c = farCache.get(key); if (c !== undefined) return c;
  const s = coarseChunk(key); if (!s) { farCache.set(key, null); return null; }
  c = new Uint16Array(64); let any = false;
  const OP = AF.PAL.opaque, cols = new Uint16Array(8), cnts = new Uint8Array(8);
  for (let X = 0; X < 4; X++) for (let Y = 0; Y < 4; Y++) for (let Z = 0; Z < 4; Z++) {
    let n = 0, nOp = 0, gl = 0, nc = 0;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let d = 0; d < 2; d++) {
      const v = s[((X * 2 + a) * 8 + Y * 2 + b) * 8 + Z * 2 + d]; if (!v) continue;
      n++;
      if (OP[v] !== 1) { gl = v; continue; }
      nOp++;
      let j = 0; while (j < nc && cols[j] !== v) j++;
      if (j === nc) { cols[nc] = v; cnts[nc++] = 1; } else cnts[j]++;
    }
    if (n < 2) continue;
    let best = gl;
    if (nOp >= 2 || !gl) { let bn = 0; for (let j = 0; j < nc; j++) if (cnts[j] > bn) { bn = cnts[j]; best = cols[j]; } }
    if (best) { c[(X * 4 + Y) * 4 + Z] = best; any = true; }
  }
  if (!any) c = null;
  farCache.set(key, c);
  return c;
};
// F = 2 (coarse, 0.5 m cells) or 4 (far, 1 m cells)
function meshVoxelRegionCoarse(rx, rz, out, F = 2) { runSync(meshVoxelRegionCoarseG(rx, rz, out, F)); }
function* meshVoxelRegionCoarseG(rx, rz, out, F = 2, par = false) {
  const S = 16 / F, P = S + 2, get = F === 2 ? coarseChunk : farChunk;
  const bx0 = rx * REG, bz0 = rz * REG;
  par = par && vwStart();
  const jobs = []; let batch = null;
  const pad = new Uint16Array(P * P * P), hcol = new Int32Array(P * P);
  for (let cx = bx0 >> 4; cx < Math.min(CX, (bx0 + REG) >> 4); cx++) for (let cz = bz0 >> 4; cz < Math.min(CZ, (bz0 + REG) >> 4); cz++) {
    const ox = cx * 16, oz = cz * 16;
    let colsReady = false;
    for (let cy = 0; cy < CY; cy++) {
      const me = get((cx * CY + cy) * CZ + cz); if (!me) continue;
      if (!colsReady) {   // lowest ground (fine blocks) under each coarse column, incl. the 1-cell border
        for (let X = -1; X <= S; X++) for (let Z = -1; Z <= S; Z++) { let h = 1e9; for (let a = 0; a < F; a++) for (let d = 0; d < F; d++) h = Math.min(h, W.hB(ox + X * F + a, oz + Z * F + d)); hcol[(X + 1) * P + Z + 1] = h + GOFF; }
        colsReady = true;
      }
      const oy = cy * 16;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) {
        const nx = cx + a, ny = cy + b, nz = cz + d;
        const nch = (nx < 0 || ny < 0 || nz < 0 || nx >= CX || ny >= CY || nz >= CZ) ? null : (a | b | d ? get((nx * CY + ny) * CZ + nz) : me);
        const xs = a < 0 ? S - 1 : 0, xe = a < 0 ? S : a > 0 ? 1 : S, ys = b < 0 ? S - 1 : 0, ye = b < 0 ? S : b > 0 ? 1 : S, zs = d < 0 ? S - 1 : 0, ze = d < 0 ? S : d > 0 ? 1 : S;
        for (let x = xs; x < xe; x++) for (let y = ys; y < ye; y++) for (let z = zs; z < ze; z++) {
          const px = a < 0 ? 0 : a > 0 ? S + 1 : x + 1, py = b < 0 ? 0 : b > 0 ? S + 1 : y + 1, pz = d < 0 ? 0 : d > 0 ? S + 1 : z + 1;
          pad[(px * P + py) * P + pz] = nch ? nch[(x * S + y) * S + z] : 0;
        }
      }
      for (let X = -1; X <= S; X++) for (let Z = -1; Z <= S; Z++) {
        const top = hcol[(X + 1) * P + Z + 1] - oy;   // fine y below which everything is underground
        for (let Y = -1; Y <= S; Y++) { if (Y * F + F - 1 >= top) break; const i = ((X + 1) * P + Y + 1) * P + Z + 1; if (pad[i] === 0) pad[i] = 65535; }
      }
      if (par) batch = vwAdd(batch, jobs, S, F, pad, X0 + ox * VS, Y0 + oy * VS, Z0 + oz * VS, ox / F, oy / F, oz / F, null);
      else greedyPad(S, S, S, pad, VS * F, [X0 + ox * VS, Y0 + oy * VS, Z0 + oz * VS], [ox / F, oy / F, oz / F], out, true, null, F);
      yield;
    }
  }
  if (par) yield* vwCollect(jobs, batch, out);
}
// FAR level terrain: F x F columns -> one cell at their most common height; low same-colour steps are soft risers
function meshTerrainRegionFar(rx, rz, buf, F) {
  const H = W.H, C = W.C, SC = W.S, dirtI = AF.col('dirt');
  const bx0 = rx * REG, bz0 = rz * REG, w = ((Math.min(NX, bx0 + REG) - bx0) / F) | 0, d = ((Math.min(NZ, bz0 + REG) - bz0) / F) | 0;
  const P = d + 2, hs = new Int32Array((w + 2) * P), cs = new Uint16Array((w + 2) * P), ss = new Uint16Array((w + 2) * P);
  const vals = new Int32Array(F * F);
  for (let i = -1; i <= w; i++) for (let k = -1; k <= d; k++) {
    const bx = bx0 + i * F, bz = bz0 + k * F, o = (i + 1) * P + k + 1;
    if (bx < 0 || bz < 0 || bx + F > NX || bz + F > NZ) { hs[o] = -99999; continue; }
    let n = 0; for (let a = 0; a < F; a++) for (let b = 0; b < F; b++) vals[n++] = H[(bx + a) * NZ + bz + b];
    let best = vals[0], bn = 0;
    if (vals.some((v) => v !== best)) for (let p = 0; p < n; p++) { let m = 0; for (let q = 0; q < n; q++) if (vals[q] === vals[p]) m++; if (m > bn) { bn = m; best = vals[p]; } }
    let ci = bx * NZ + bz;
    for (let a = 0; a < F; a++) for (let b = 0; b < F; b++) if (H[(bx + a) * NZ + bz + b] === best) { ci = (bx + a) * NZ + bz + b; a = b = F; }
    hs[o] = best; cs[o] = C[ci]; ss[o] = SC[ci];
  }
  const done = new Uint8Array(w * d);
  for (let i = 0; i < w; i++) for (let k = 0; k < d; k++) {
    if (done[i * d + k]) continue;
    const o = (i + 1) * P + k + 1, h = hs[o], c = cs[o];
    let len = 1; while (k + len < d && !done[i * d + k + len] && hs[o + len] === h && cs[o + len] === c) len++;
    let wid = 1;
    for (; i + wid < w; wid++) { let ok = true; for (let t = 0; t < len; t++) { const q = (i + wid + 1) * P + k + t + 1; if (done[(i + wid) * d + k + t] || hs[q] !== h || cs[q] !== c) { ok = false; break; } } if (!ok) break; }
    for (let a = 0; a < wid; a++) for (let t = 0; t < len; t++) done[(i + a) * d + k + t] = 1;
    const y = h * VS, xa = X0 + (bx0 + i * F) * VS, xb = xa + wid * F * VS, za = Z0 + (bz0 + k * F) * VS, zb = za + len * F * VS, u0 = bx0 + i * F, v0 = bz0 + k * F;
    buf.quad([xa, y, za], [xa, y, zb], [xb, y, zb], [xb, y, za], [u0, v0], [u0, v0 + len * F], [u0 + wid * F, v0 + len * F], [u0 + wid * F, v0], c, 2, [3, 3, 3, 3]);
  }
  const L = [1, 1, 3, 3];
  for (const [dx, dz, nIdx] of [[1, 0, 0], [-1, 0, 1], [0, 1, 4], [0, -1, 5]]) {
    for (let i = 0; i < w; i++) for (let k = 0; k < d; k++) {
      const o = (i + 1) * P + k + 1, h = hs[o], nh = hs[o + dx * P + dz];
      if (nh === -99999 || nh >= h) continue;
      const topC = cs[o], soft = h - nh <= F, sideC = soft ? topC : (ss[o] || (W.sideFn && W.sideFn(bx0 + i * F, bz0 + k * F, (h + nh) >> 1, topC)) || dirtI);
      const bx = bx0 + i * F, bz = bz0 + k * F;
      const face = (ylo, yhi, col, fl) => {
        if (yhi <= ylo) return;
        const Y0b = ylo * VS, Y1b = yhi * VS;
        if (dz !== 0) {
          const zf = Z0 + (bz + (dz > 0 ? F : 0)) * VS, xa = X0 + bx * VS, xb = xa + F * VS;
          if (dz > 0) buf.quad([xa, Y0b, zf], [xb, Y0b, zf], [xb, Y1b, zf], [xa, Y1b, zf], [bx, ylo], [bx + F, ylo], [bx + F, yhi], [bx, yhi], col, nIdx, L, fl);
          else buf.quad([xb, Y0b, zf], [xa, Y0b, zf], [xa, Y1b, zf], [xb, Y1b, zf], [bx + F, ylo], [bx, ylo], [bx, yhi], [bx + F, yhi], col, nIdx, L, fl);
        } else {
          const xf = X0 + (bx + (dx > 0 ? F : 0)) * VS, za = Z0 + bz * VS, zb = za + F * VS;
          if (dx > 0) buf.quad([xf, Y0b, zb], [xf, Y0b, za], [xf, Y1b, za], [xf, Y1b, zb], [bz + F, ylo], [bz, ylo], [bz, yhi], [bz + F, yhi], col, nIdx, L, fl);
          else buf.quad([xf, Y0b, za], [xf, Y0b, zb], [xf, Y1b, zb], [xf, Y1b, za], [bz, ylo], [bz + F, ylo], [bz + F, yhi], [bz, yhi], col, nIdx, L, fl);
        }
      };
      if (soft) face(nh, h, topC, 32); else { face(nh, h - 1, sideC, 0); face(h - 1, h, topC, 0); }
    }
  }
}

// ---- static props: merged per region with typed arrays. FAR version (downsampled, flat) always exists;
// the NEAR full-detail version is streamed in for regions within AF.LOD_DIST of the camera and freed beyond it.
const ROTN = [[0, 1, 2, 3, 4, 5], [5, 4, 2, 3, 0, 1], [1, 0, 2, 3, 5, 4], [4, 5, 2, 3, 1, 0]];
AF.world.propsByRegion = new Map();
const regionKeyOf = (x, z) => { const bx = W.bx(x), bz = W.bz(z); if (bx < 0 || bz < 0 || bx >= NX || bz >= NZ) return -1; return (bx >> 7) * 64 + (bz >> 7); };
AF.world.indexProp = (pr) => { const k = regionKeyOf(pr.x, pr.z); if (k < 0) return; let a = AF.world.propsByRegion.get(k); if (!a) AF.world.propsByRegion.set(k, a = []); a.push(pr); };
function mergeProps(list, pick) { const gen = mergePropsG(list, pick); let step; do { step = gen.next(); } while (!step.done); return step.value; }
function* mergePropsG(list, pick, floatUV = false) {
  let nv = 0, ni = 0;
  const parts = [];
  for (const pr of list) { const g = pick(pr); if (!g) continue; parts.push([pr, g]); nv += g.attributes.position.count; ni += g.index.count; }
  if (!nv) return null;
  const P = new Float32Array(nv * 3); yield;
  const U = floatUV ? new Float32Array(nv * 2) : new Int16Array(nv * 2), L = new Uint16Array(nv), N = new Uint8Array(nv), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); yield;
  let vo = 0, io = 0;
  for (const [pr, g] of parts) {
    const p = g.attributes.position.array, uv = g.attributes.aBU.array, pal = g.attributes.aPal.array, an = g.attributes.aAN.array, ix = g.index.array, r = pr.rot, rn = ROTN[r];
    const positionScale = g.userData.positionScale || 1;
    const n = g.attributes.position.count;
    for (let i = 0; i < n; i++) {
      let x = p[i * 3] * positionScale, z = p[i * 3 + 2] * positionScale;
      if (r === 1) { const t = x; x = z; z = -t; } else if (r === 2) { x = -x; z = -z; } else if (r === 3) { const t = x; x = -z; z = t; }
      const j = vo + i;
      P[j * 3] = pr.x + x; P[j * 3 + 1] = pr.y + p[i * 3 + 1] * positionScale; P[j * 3 + 2] = pr.z + z;
      U[j * 2] = uv[i * 2]; U[j * 2 + 1] = uv[i * 2 + 1]; L[j] = pal[i];
      const a = an[i], nidx = a % 8; N[j] = a - nidx + rn[nidx];
      if ((i & 255) === 255) yield;
    }
    for (let i = 0; i < ix.length; i++) { I[io + i] = vo + ix[i]; if ((i & 2047) === 2047) yield; }
    vo += n; io += ix.length;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('aBU', new THREE.BufferAttribute(U, 2));
  geo.setAttribute('aPal', new THREE.BufferAttribute(L, 1));
  geo.setAttribute('aAN', new THREE.BufferAttribute(N, 1));
  geo.setIndex(new THREE.BufferAttribute(I, 1));
  yield* geometryBoundsG(geo);
  return geo;
}
function afDisposeArray() { this.array = null; }
AF.world.mergeProps = mergeProps;
AF.world.mergePropsG = mergePropsG;
AF.test('voxel: resumable model and prop buffers match synchronous meshing', () => {
  const drain = gen => { let step; do { step = gen.next(); } while (!step.done); return step.value; };
  const model = new AF.Model(12, 16, 10).box(1, 0, 1, 10, 14, 9, AF.col('grass'));
  const sync = AF.meshModel(model, { flat: true }), asyncGeo = drain(AF.meshModelG(model, { flat: true }));
  const same = (left, right) => ['position', 'aBU', 'aPal', 'aAN'].every(name => { const values = left.attributes[name].array, other = right.attributes[name].array; return values.length === other.length && values.every((value, index) => value === other[index]); }) && left.index.array.every((value, index) => value === right.index.array[index]);
  const props = [0, 1, 2, 3].map(rot => ({ geo: sync, x: rot * 20, y: 2, z: -12, rot })), merged = mergeProps(props, prop => prop.geo), resumed = drain(mergePropsG(props, prop => prop.geo));
  const ok = same(sync, asyncGeo) && same(merged, resumed) && asyncGeo.boundingSphere.radius === sync.boundingSphere.radius;
  for (const geo of [sync, asyncGeo, merged, resumed]) geo.dispose();
  return { ok, info: 'model attributes, four rotations, indices and bounds' };
});
// ---- PACKED STATIC GEOMETRY (PERF.md §5b). Every world mesh (regions, clusters, merged props) is stored as one interleaved buffer of
// 16 bytes a vertex: position 3 x int16 (1/512 m steps around the mesh's own origin, exact for every voxel size in use), aBU 2 x int16,
// aPA = palette index + aAN. All attribute offsets and the stride are multiples of 4 (Metal and D3D take them as they are; tightly
// packed 1- and 2-byte attributes made iOS keep a converted second copy), and every mesh shares one index buffer (0 1 2 0 2 3 …; a
// flipped AO diagonal is stored as a rotated quad). Quads are sorted by the way they face, so a draw is a few index ranges and the
// directions that cannot face the camera (or the sun, in the shadow maps) are never submitted: 03-cull picks them per frame.
// userData: quads, bytes, box (world AABB), segs [{ k, s: [first quad per direction], n: [count], lo: [plane bound], box, far, off }].
const PACK = { index: null, quads: 0 };
const sharedIndex = (quads) => {
  if (PACK.quads < quads) {
    let n = Math.max(65536, PACK.quads); while (n < quads) n *= 2;
    const a = new Uint32Array(n * 6); for (let q = 0, i = 0, v = 0; q < n; q++, v += 4) { a[i++] = v; a[i++] = v + 1; a[i++] = v + 2; a[i++] = v; a[i++] = v + 2; a[i++] = v + 3; }
    PACK.index = new THREE.BufferAttribute(a, 1); PACK.index.onUpload(afDisposeArray); PACK.quads = n;
  }
  return PACK.index;
};
// highest opaque voxel of every column of a region (block index, -1 = none): a cell below it, inside a building's box, is indoors
const roofTops = new Map(), DEC_R = new Uint16Array(4096);
const roofTop = (k) => {
  let t = roofTops.get(k); if (t) { roofTops.delete(k); roofTops.set(k, t); return t; }
  t = new Int16Array(REG * REG).fill(-1); const OP = AF.PAL.opaque, c0 = (k >> 6) * 8, d0 = (k & 63) * 8;
  for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) {
    const cx = c0 + a, cz = d0 + b; if (cx >= CX || cz >= CZ) continue; let left = 256;
    for (let cy = CY - 1; cy >= 0 && left; cy--) {
      const ch = W.chunks[(cx * CY + cy) * CZ + cz]; if (!ch) continue; const D = denseOf(ch, DEC_R);
      for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) { const o = (a * 16 + x) * REG + b * 16 + z; if (t[o] >= 0) continue; for (let y = 15; y >= 0; y--) { const c = D[(x * 16 + y) * 16 + z]; if (c && OP[c]) { t[o] = cy * 16 + y; left--; break; } } }
    }
  }
  roofTops.set(k, t); if (roofTops.size > 12) roofTops.delete(roofTops.keys().next().value); return t;
};
const housesIn = (k) => { const x0 = X0 + (k >> 6) * REG * VS - 2, z0 = Z0 + (k & 63) * REG * VS - 2, x1 = x0 + REG * VS + 4, z1 = z0 + REG * VS + 4; return AF.buildings.filter((b) => b.box[0] < x1 && b.box[3] > x0 && b.box[2] < z1 && b.box[5] > z0); };
const NX3 = [1, -1, 0, 0, 0, 0], NY3 = [0, 0, 1, -1, 0, 0], NZ3 = [0, 0, 0, 0, 1, -1];
// src: { n, p, uv, pal, an, idx } (GeoBuf or merged arrays). o: k = region (bakes the indoor flag), segs = [{ k, q }] consecutive quad
// counts (clusters), split = interior quads go to their own segment with a draw distance (props), glass = flag panes with a room behind
function* packG(src, o = {}) {
  const n = src.n / 4, p = src.p, uv = src.uv, pal = src.pal, an = src.an, ix = src.idx; if (!n) return null;
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (let i = 0, e = src.n * 3; i < e; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; if ((i & 65535) === 0) yield; }
  const cx = Math.round((x0 + x1) * 2) / 4, cy = Math.round((y0 + y1) * 2) / 4, cz = Math.round((z0 + z1) * 2) / 4, half = Math.max(x1 - cx, cx - x0, y1 - cy, cy - y0, z1 - cz, cz - z0);
  let inv = 512; while (half * inv > 32766) inv /= 2;
  const segs = [], segOf = o.split || o.segs ? new Uint8Array(n) : null;
  const seg = (k, far) => { const g = { k, far: far || 0, off: false, s: [0, 0, 0, 0, 0, 0], n: [0, 0, 0, 0, 0, 0], lo: [1e9, -1e9, 1e9, -1e9, 1e9, -1e9], x0: 1e9, y0: 1e9, z0: 1e9, x1: -1e9, y1: -1e9, z1: -1e9 }; segs.push(g); return g; };
  if (o.segs) { let q = 0; for (let i = 0; i < o.segs.length; i++) { seg(o.segs[i].k); segOf.fill(i, q, q += o.segs[i].q); } } else { seg(o.k ?? -1); if (o.split) seg(o.k ?? -1, 1); }
  // indoor flag per quad: the cell in front of the face (behind it, for a pane of glass) sits under a roof inside a building
  const houses = o.k !== undefined ? housesIn(o.k) : null, top = houses && houses.length ? roofTop(o.k) : null, inside = top ? new Uint8Array(n) : null;
  if (top) { const bx0 = (o.k >> 6) * REG, bz0 = (o.k & 63) * REG, sg = o.glass ? -0.2 : 0.13;
    for (let q = 0, i = 0; q < n; q++, i += 12) {
      const d = an[q * 4] & 7, x = (p[i] + p[i + 6]) / 2 + NX3[d] * sg, y = (p[i + 1] + p[i + 7]) / 2 + NY3[d] * sg, z = (p[i + 2] + p[i + 8]) / 2 + NZ3[d] * sg;
      const a = Math.floor((x - X0) * INV) - bx0, b = Math.floor((z - Z0) * INV) - bz0; if (a < 0 || b < 0 || a >= REG || b >= REG || Math.floor((y - Y0) * INV) >= top[a * REG + b]) continue;
      for (const h of houses) { const B = h.box; if (x > B[0] && x < B[3] && y > B[1] - 0.5 && y < B[4] && z > B[2] && z < B[5]) { inside[q] = 1; if (o.split) segOf[q] = 1; break; } }
      if ((q & 4095) === 4095) yield;
    } }
  for (let q = 0, i = 0; q < n; q++, i += 12) {
    const a = an[q * 4], d = a & 64 ? 2 : a & 7, g = segs[segOf ? segOf[q] : 0]; g.n[d]++;
    for (let v = 0; v < 12; v += 3) { const x = p[i + v], y = p[i + v + 1], z = p[i + v + 2]; if (x < g.x0) g.x0 = x; if (x > g.x1) g.x1 = x; if (y < g.y0) g.y0 = y; if (y > g.y1) g.y1 = y; if (z < g.z0) g.z0 = z; if (z > g.z1) g.z1 = z; const c = d < 2 ? x : d < 4 ? y : z; if (d & 1 ? c > g.lo[d] : c < g.lo[d]) g.lo[d] = c; }
    if ((q & 4095) === 4095) yield;
  }
  let at = 0; const put = []; for (const g of segs) { const w = []; for (let d = 0; d < 6; d++) { g.s[d] = w[d] = at; at += g.n[d]; } put.push(w); }
  const D = new Int16Array(n * 32); yield;
  for (let q = 0; q < n; q++) {
    const b = q * 4, a = an[b], d = a & 64 ? 2 : a & 7, w = put[segOf ? segOf[q] : 0], fl = inside && inside[q] ? 128 : 0; let o2 = w[d]++ * 32;
    // which way each corner points along the face (bits 8-11 of aAN): the shader closes the pinholes between merged quads with it
    const u = d < 2 ? 1 : 0, w2 = d < 4 ? 2 : 1, mu = (p[b * 3 + u] + p[b * 3 + 6 + u]) / 2, mw = (p[b * 3 + w2] + p[b * 3 + 6 + w2]) / 2, flat = !(a & 64);
    const r = ix[q * 6] - b;      // 1 when the mesher flipped the diagonal: start the quad one corner later
    for (let k = 0; k < 4; k++, o2 += 8) { const v = b + ((k + r) & 3), i = v * 3; D[o2] = Math.round((p[i] - cx) * inv); D[o2 + 1] = Math.round((p[i + 1] - cy) * inv); D[o2 + 2] = Math.round((p[i + 2] - cz) * inv); D[o2 + 4] = uv[v * 2]; D[o2 + 5] = uv[v * 2 + 1]; D[o2 + 6] = pal[v]; D[o2 + 7] = an[v] | fl | (flat ? (p[i + u] < mu ? 256 : 512) | (p[i + w2] < mw ? 1024 : 2048) : 0); }
    if ((q & 2047) === 2047) yield;
  }
  const geo = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(D, 8), S = 32767 / inv;
  geo.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0, true)); geo.setAttribute('aBU', new THREE.InterleavedBufferAttribute(ib, 2, 4)); geo.setAttribute('aPA', new THREE.InterleavedBufferAttribute(ib, 2, 6));
  geo.setIndex(sharedIndex(n)); geo.setDrawRange(0, n * 6);
  const ex = (x1 - x0) / 2, ey = (y1 - y0) / 2, ez = (z1 - z0) / 2; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(((x0 + x1) / 2 - cx) / S, ((y0 + y1) / 2 - cy) / S, ((z0 + z1) / 2 - cz) / S), Math.sqrt(ex * ex + ey * ey + ez * ez) / S);
  Object.assign(geo.userData, { packed: true, quads: n, bytes: D.byteLength, S, cx, cy, cz, segs: segs.filter((g) => g.n[0] + g.n[1] + g.n[2] + g.n[3] + g.n[4] + g.n[5] > 0), box: new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)) });
  return geo;
}
const pack = (src, o) => runSync(packG(src, o));
// merged prop arrays as a packG source
const srcOf = (g) => {
  const p = g.attributes.position.array, uv = g.attributes.aBU.array, pal = g.attributes.aPal.array, an = g.attributes.aAN.array, ix = g.index.array, n = p.length / 3; let quads = n % 4 === 0 && ix.length === n * 1.5;
  for (let q = 0; quads && q < n / 4; q++) { const r = ix[q * 6] - q * 4; if (r !== 0 && r !== 1 || ix[q * 6 + 1] !== q * 4 + r + 1) quads = false; }
  if (quads) return { n, p, uv, pal, an, idx: ix };
  // a prop that is not built from voxel quads: every triangle becomes a quad with a doubled corner
  const t = ix.length / 3, o = { n: t * 4, p: new Float32Array(t * 12), uv: new Float32Array(t * 8), pal: new Uint16Array(t * 4), an: new Uint8Array(t * 4), idx: new Uint32Array(t * 6) };
  for (let i = 0; i < t; i++) { for (let k = 0; k < 4; k++) { const v = ix[i * 3 + Math.min(k, 2)], d = i * 4 + k; o.p[d * 3] = p[v * 3]; o.p[d * 3 + 1] = p[v * 3 + 1]; o.p[d * 3 + 2] = p[v * 3 + 2]; o.uv[d * 2] = uv[v * 2]; o.uv[d * 2 + 1] = uv[v * 2 + 1]; o.pal[d] = pal[v]; o.an[d] = an[v]; } o.idx[i * 6] = i * 4; }
  AF.stats.oddProps = (AF.stats.oddProps || 0) + 1; return o;
};
AF.world.pack = pack;
function afDisposeRegionArray() { if (this.array) AF.regionArrayBytesFreed = (AF.regionArrayBytesFreed || 0) + this.array.byteLength; this.array = null; }
AF.staticUploadQueue = [];
AF.releaseStaticGeometry = (geo) => {
  if (geo.userData.releaseStatic) return;
  if (geo.userData.packed) { geo.userData.releaseStatic = true; geo.attributes.position.data.onUpload(afDisposeRegionArray); AF.staticUploadQueue.push(geo); return; }
  if (!geo.boundingBox) geo.computeBoundingBox();
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  geo.userData.releaseStatic = true;
  for (const attribute of Object.values(geo.attributes)) attribute.onUpload(afDisposeRegionArray);
  if (geo.index) geo.index.onUpload(afDisposeRegionArray);
  AF.staticUploadQueue.push(geo);
};
const regMesh = (geo, mat, cast) => {
  AF.releaseStaticGeometry(geo);
  const m = new THREE.Mesh(geo, mat), D = geo.userData, n = D.segs.length * 6; m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.position.set(D.cx, D.cy, D.cz); m.scale.setScalar(D.S); m.updateMatrix(); if (mat === AF.mat.worldGlass) m.renderOrder = 2;
  m._multiDrawStarts = new Int32Array(n); m._multiDrawCounts = new Int32Array(n); m._multiDrawCount = 0; m.userData.dirs = D.segs; AF.world.allRanges(m);
  AF.world.group.add(m); if (AF.shadow) AF.shadow.touch(); return m; };
// draw ranges of a packed mesh: neighbouring directions merge into one range (index offsets in bytes)
const addRange = (m, s, n) => { const i = m._multiDrawCount; if (i && m._multiDrawStarts[i - 1] + m._multiDrawCounts[i - 1] * 4 === s * 24) { m._multiDrawCounts[i - 1] += n * 6; return; } m._multiDrawStarts[i] = s * 24; m._multiDrawCounts[i] = n * 6; m._multiDrawCount = i + 1; };
AF.world.addRange = addRange;
AF.world.allRanges = (m) => { m._multiDrawCount = 0; for (const g of m.userData.dirs) if (!g.off) for (let d = 0; d < 6; d++) if (g.n[d]) addRange(m, g.s[d], g.n[d]); };
// shadow maps draw the faces turned away from the light (their front sides receive the shadow): half of the quads. Returns the triangles.
AF.world.dirRanges = (m, L) => { m._multiDrawCount = 0; let t = 0; for (const g of m.userData.dirs) { if (g.off || g.far) continue; for (let d = 0; d < 6; d++) { const f = NX3[d] * L.x + NY3[d] * L.y + NZ3[d] * L.z; if (g.n[d] && f < 0.02) { addRange(m, g.s[d], g.n[d]); t += g.n[d] * 2; } } } return t; };
AF.world.dirRestore = AF.world.allRanges;
AF.test('voxel: uploaded region arrays are released', () => {
  let bad = 0;
  for (const mesh of AF.world.group.children) {
    const geo = mesh.geometry, position = geo && geo.attributes.position;
    if (!position || !geo.userData.packed || position.data.array !== null) continue;
    if (!geo.boundingSphere || !geo.userData.box || geo.attributes.aPA.data !== position.data) bad++;
  }
  return { ok: !bad && AF.regionArrayBytesFreed > 0, info: ((AF.regionArrayBytesFreed || 0) / 1048576).toFixed(1) + ' MiB position/index arrays released; invalid bounds/index ' + bad };
});
const dropMesh = (m) => { if (!m) return; AF.world.group.remove(m); const g = m.geometry; g.userData.memDisposed = true; if (g.userData.packed) g.index = null; g.dispose(); };   // the index buffer is shared: three would delete it with the geometry
AF.world.lod = new Map();   // key -> {cx, cz, far, near, nearGlass, props}
AF.world.coarse = new Map(); // key -> [coarse region meshes] (shown instead of the full region beyond AF.REGION_LOD)
AF.LOD_DIST = 110;
AF.REGION_LOD = 130;
AF.FAR_LOD = 1e9;
// LOD CROSS-FADE (PERF.md §4, locked): every swap between voxel-material LOD copies (region full <-> 0.5 m coarse, cluster
// regions <-> 1 m far copy, props near <-> far, far-prop cull) dithers over FADE.dur instead of popping. All swaps requested
// while a ramp runs start together with the next ramp (shared uFadeK; at most FADE.dur late). Owners must not write .visible
// on their LOD meshes while owner.fadeE is set. Non-voxel meshes (glass) switch when the ramp starts. ?nofade disables.
const FADE = AF.world.fade = { on: !AF.Q.has('nofade') && !AF.SHOT && !AF.TEST, dur: 0.3, k: 1, act: [], pend: [], mats: null, swaps: 0, warmKey: '' };
const fadeMats = () => FADE.mats || (FADE.mats = { in: AF.mat.patchVoxel(new AF.VoxelMaterial(), 'fadeIn'), out: AF.mat.patchVoxel(new AF.VoxelMaterial(), 'fadeOut'), inW: AF.mat.patchVoxel(new AF.VoxelMaterial(), 'world-fadeIn'), outW: AF.mat.patchVoxel(new AF.VoxelMaterial(), 'world-fadeOut') });
const isV = (m) => m.material === AF.mat.voxel || m.material === AF.mat.world;
const seenByCam = (m) => m.visible && (m.layers.mask & 1) !== 0 && !!m.parent;
FADE.swap = (owner, outs, ins, done) => {
  const live = AF.ready && FADE.on && !AF.stream.loading;
  const e = { owner, outs: [], ins: [], done };
  for (const m of outs) if (m && seenByCam(m)) e.outs.push(m);
  for (const m of ins) {
    if (!m) continue;
    if (!live) { m.layers.set(0); m.visible = true; continue; }
    if (seenByCam(m) && isV(m)) continue;     // already on screen: nothing to fade in
    m.visible = false; e.ins.push(m);                                // shown when the ramp starts
  }
  if (!live) { for (const m of e.outs) m.visible = false; if (done) done(); return; }
  owner.fadeE = e; FADE.pend.push(e); FADE.swaps++;
};
const fadeStart = () => {
  const M = fadeMats(), V = AF.mat.voxel, VW2 = AF.mat.world;
  const t = FADE.act; FADE.act = FADE.pend; FADE.pend = t; FADE.pend.length = 0; FADE.k = 0;
  for (const e of FADE.act) {
    for (const m of e.outs) if (m.material === V) m.material = M.out; else if (m.material === VW2) m.material = M.outW;
    for (const m of e.ins) { m.layers.set(0); m.visible = true; if (m.material === V) m.material = M.in; else if (m.material === VW2) m.material = M.inW; }
  }
};
const fadeFinish = (e) => {
  const M = fadeMats(), V = AF.mat.voxel;
  for (const m of e.outs) { m.visible = false; if (m.material === M.out) m.material = V; else if (m.material === M.outW) m.material = AF.mat.world; }
  for (const m of e.ins) if (m.material === M.in) m.material = V; else if (m.material === M.inW) m.material = AF.mat.world;
  if (AF.shadow) AF.shadow.touch();
  if (e.owner.fadeE === e) e.owner.fadeE = null;
  if (e.done) e.done();
};
const fadeEnd = () => { for (const e of FADE.act) fadeFinish(e); FADE.act.length = 0; FADE.k = 1; };
// drop an owner's swap before it decides again: a pending one leaves the old state (ins hidden, outs shown), a running one completes
FADE.cancel = (owner) => {
  const e = owner.fadeE; if (!e) return; owner.fadeE = null;
  let i = FADE.pend.indexOf(e); if (i >= 0) { FADE.pend.splice(i, 1); return; }
  i = FADE.act.indexOf(e); if (i >= 0) { FADE.act.splice(i, 1); fadeFinish(e); }
};
AF.onTick('lod-fade', 881, (dt) => {
  const U = AF.mat.uniforms;
  if (AF.stream.loading) { if (FADE.act.length) fadeEnd(); if (FADE.pend.length) { fadeStart(); fadeEnd(); } }
  if (FADE.act.length) { FADE.k += dt / FADE.dur; if (FADE.k >= 1) fadeEnd(); }
  if (!FADE.act.length && FADE.pend.length) fadeStart();
  U.uFadeK.value = Math.min(1, FADE.k);
  // first use of a fade variant would compile a big program mid-game (measured 0.2-1.5 s on ANGLE): whenever the voxel material gains
  // a program variant (tier, light / shadow state, env map) compile both fade variants for receive-shadow on and off with
  // compileAsync (KHR_parallel_shader_compile: the driver compiles off the main thread) against the scene's lights
  if (!AF.ready || !FADE.on || FADE.compiling) return;
  if (FADE.warmKey !== 'done') {
    FADE.warmKey = 'done'; const M = fadeMats(), group = FADE.warmGroup || (FADE.warmGroup = []);
    // the real fade meshes' vertex formats (ANGLE / D3D11 builds a variant per program and integer layout on the first draw)
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)).setAttribute('aBU', new THREE.BufferAttribute(new Int16Array(6), 2)).setAttribute('aPal', new THREE.BufferAttribute(new Uint16Array(3), 1)).setAttribute('aAN', new THREE.BufferAttribute(new Uint8Array(3), 1));
    const ib = new THREE.InterleavedBuffer(new Int16Array(24), 8), gw = new THREE.BufferGeometry().setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0, true)).setAttribute('aBU', new THREE.InterleavedBufferAttribute(ib, 2, 4)).setAttribute('aPA', new THREE.InterleavedBufferAttribute(ib, 2, 6));
    for (const [geo, mat] of [[g, M.in], [g, M.out], [gw, M.inW], [gw, M.outW]]) { const w = new THREE.Mesh(geo, mat); w.frustumCulled = false; group.push(w); }
    FADE.compiling = true;
    Promise.all(group.map((w) => AF.stream.compileAhead(w))).finally(() => { FADE.compiling = false; });
  }
});
// FAR clusters: 4 x 4 regions (128 m) merged into ONE 1 m mesh (voxels + terrain) — ~16x fewer far draw calls,
// shadow casters and state changes than per-region copies. Built lazily after the first frame, one member region per frame
// (farthest clusters first), shown when the whole cluster box is beyond AF.FAR_LOD. AF.world.farStats = { built, kept, pending, ms }.
const CL = 4;
const farQueue = []; let farQ0 = false;
const FS = AF.world.farStats = { built: 0, kept: 0, pending: 0, ms: 0, clusters: 0 };
const CLS = AF.world.clusters = new Map();
const clusterOf = (rx, rz) => {
  const ck = (rx >> 2) * 64 + (rz >> 2); let c = CLS.get(ck);
  if (!c) {
    const m = CL * REG * VS, x0 = X0 + (rx >> 2) * m, z0 = Z0 + (rz >> 2) * m;
    c = { ck, x0, z0, x1: x0 + m, z1: z0 + m, regs: [], far: [], lvl: 0, built: false, i: 0, out: null };
    CLS.set(ck, c); FS.clusters = CLS.size;
  }
  return c;
};
function farStep(c) {
  if (c.built || !c.regs.length) return true;
  const t = performance.now();
  if (!c.out) c.out = { opaque: new GeoBuf(), glass: new GeoBuf() };
  const k = c.regs[c.i++];
  // per-region index ranges of the merged copy: a half-streamed cluster hides the parts whose full regions are ready (partial reveal)
  const o0 = c.out.opaque.n, g0 = c.out.glass.n;
  meshTerrainRegionFar(k >> 6, k & 63, c.out.opaque, 4);
  meshVoxelRegionCoarse(k >> 6, k & 63, c.out, 4);
  (c.ranges || (c.ranges = [])).push({ k, oq: (c.out.opaque.n - o0) / 4, gq: (c.out.glass.n - g0) / 4 });
  coarseCache.clear(); farCache.clear();
  if (c.i >= c.regs.length) farFinish(c);
  FS.ms += performance.now() - t;
  return c.built;
}
function farFinish(c) {
  const o = c.out; c.out = null; c.built = true; FS.built++;
  const segs = (f) => c.ranges.map((r) => ({ k: r.k, q: r[f] }));
  if (o.opaque.n) { const m = regMesh(pack(o.opaque, { segs: segs('oq') }), AF.mat.world, true); m.userData.far = true; m.userData.cluster = c.ck; m.visible = false; c.far.push(m); c.farO = m; FS.kept++; }
  if (o.glass.n) { const g = regMesh(pack(o.glass, { segs: segs('gq') }), AF.mat.worldGlass, false); g.userData.far = true; g.visible = false; c.far.push(g); c.farG = g; }
}
// boot: the same build with the cells meshed on the workers (meshWorld runs several clusters at once)
function* buildFarG(c) {
  if (c.built || !c.regs.length) return 0;
  if (!c.out) c.out = { opaque: new GeoBuf(), glass: new GeoBuf() };
  while (c.i < c.regs.length) {
    const k = c.regs[c.i++], o0 = c.out.opaque.n, g0 = c.out.glass.n;
    meshTerrainRegionFar(k >> 6, k & 63, c.out.opaque, 4);
    yield* meshVoxelRegionCoarseG(k >> 6, k & 63, c.out, 4, true);
    (c.ranges || (c.ranges = [])).push({ k, oq: (c.out.opaque.n - o0) / 4, gq: (c.out.glass.n - g0) / 4 });
    if (coarseCache.size > 12000) coarseCache.clear();   // several clusters run at once: clearing after each region rebuilt the neighbours over and over
  }
  farFinish(c);
  return 0;
}
const buildFar = (c) => { while (!farStep(c)); };
AF.world.buildFarAll = () => { while (farQueue.length) buildFar(farQueue.pop()); FS.pending = 0; };
AF.test('voxel: far clusters (1 m, 4x4 regions) replace their regions', () => {
  let c = null;
  for (const x of CLS.values()) if (x.far.length) { c = x; break; }
  if (!c) for (const x of CLS.values()) if (!x.built) { buildFar(x); if (x.far.length) { c = x; break; } }
  const f = c && c.far[0];
  const fullQ = c ? c.regs.reduce((s, k) => { const r = AF.world.regLod.get(k); return s + (r ? r.q / 4 : 0); }, 0) : 0;
  const ok = !!f && f.material === AF.mat.world && f.userData.far && AF.FAR_LOD > AF.REGION_LOD && f.geometry.userData.quads < fullQ;
  return { ok, info: 'cluster ' + (f ? f.geometry.userData.quads + ' quads vs ' + Math.round(fullQ) + ' for ' + c.regs.length + ' regions' : 'none') + ', FAR_LOD ' + AF.FAR_LOD + ', clusters ' + CLS.size + ' built ' + FS.built };
});
AF.onTick('far-lod-build', 879, () => {
  if (!AF.ready || !AF.world.regLod) return;
  if (!farQ0) {
    farQ0 = true; const c = AF.camera.position, dist = (x) => Math.hypot((x.x0 + x.x1) / 2 - c.x, (x.z0 + x.z1) / 2 - c.z);
    farQueue.push(...[...CLS.values()].sort((a, b) => dist(a) - dist(b)));
  }
  if (!farQueue.length) return;
  if (AF.SHOT) { AF.world.buildFarAll(); return; }
  const t0 = performance.now();
  while (farQueue.length && performance.now() - t0 < 3) { if (farStep(farQueue[farQueue.length - 1])) farQueue.pop(); }
  FS.pending = farQueue.length;
});
// far prop meshes skip what can't be seen from a distance: furniture under a roof and tiny clutter
const roofOver = (x, y, z) => { const bx = W.bx(x), bz = W.bz(z), OP = AF.PAL.opaque; for (let by = W.by(y), e = Math.min(NY - 1, W.by(y + 14)); by <= e; by++) { const c = W.get(bx, by, bz); if (c && OP[c]) return true; } return false; };
function farSkipOf(pr) {
  if (pr.farSkip === undefined) {
    const g = pr.geo, bb = g.boundingBox || (g.computeBoundingBox(), g.boundingBox);
    const big = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
    pr.farSkip = big < 0.7 || (big < 9 && roofOver(pr.x, pr.y + bb.max.y + 0.3, pr.z));
  }
  return pr.farSkip;
}
function farPick(pr) { return farSkipOf(pr) ? null : (AF.lodOf(pr.geo) || pr.geo); }
function* buildNearG(reg) {
  const mg = yield* mergePropsG(reg.props, (pr) => pr.geo), mgg = yield* mergePropsG(reg.props, (pr) => pr.geo.userData.glass || null);
  const g = mg ? yield* packG(srcOf(mg), { k: reg.k, split: true }) : null, gg = mgg ? yield* packG(srcOf(mgg), { k: reg.k, split: true }) : null;
  // freed / rebuilt while this ran (streamed job): drop the result
  if (reg.nearBuilt || AF.world.lod.get(reg.k) !== reg) { if (g) g.dispose(); if (gg) gg.dispose(); return; }
  reg.near = g ? regMesh(g, AF.mat.world, true) : null;
  reg.nearGlass = gg ? regMesh(gg, AF.mat.worldGlass, false) : null;
  reg.nearBytes = (g ? geoBytes(g) : 0) + (gg ? geoBytes(gg) : 0);
  // hidden until prop-lod shows (or fades) them in
  if (reg.near) reg.near.visible = false;
  if (reg.nearGlass) reg.nearGlass.visible = false;
  reg.nearBuilt = true;
}
function buildNear(reg) {
  const t = performance.now();
  runSync(buildNearG(reg));
  AF.stats.nearMs = Math.round(performance.now() - t);
}
function freeNear(reg) { dropMesh(reg.near); dropMesh(reg.nearGlass); reg.near = reg.nearGlass = null; reg.nearBuilt = false; reg.nearBytes = 0; }

const dropRegion = (k) => {
  const old = AF.world.regions.get(k); if (old) for (const m of old) dropMesh(m); AF.world.regions.delete(k);
  const oldC = AF.world.coarse.get(k); if (oldC) for (const m of oldC) dropMesh(m); AF.world.coarse.delete(k);
  const oldL = AF.world.lod.get(k); if (oldL) { freeNear(oldL); dropMesh(oldL.far); } AF.world.lod.delete(k);
  if (AF.world.regLod) AF.world.regLod.delete(k);
  setMissing(k, true);
};
// full -> 0.5 m only (streaming budget): the region keeps showing its coarse copy, the full mesh is rebuilt on approach
const demote = (k, r) => { for (const m of r.full) dropMesh(m); r.full = []; r.fullOk = false; r.bF = 0; AF.world.regions.delete(k); };
const geoBytes = (g) => g.userData.bytes;
AF.meshRegion = (rx, rz) => runSync(meshRegionG(rx, rz, 'both'));
const COARSE_ON = !AF.Q.has('nocoarse');
// mode 'both' (boot, edits): full 0.25 m + 0.5 m copy from scratch. Streaming builds only what the distance asks for: 'full' near the
// camera (no 0.5 m copy that the full mesh would replace at once), 'coarse' farther out; a full region moving away back-fills its
// 0.5 m copy later. Nothing is attached before the last yield, so a streamed job can be abandoned at any step.
function* meshRegionG(rx, rz, mode = 'both', par = false) {
  const k = rx * 64 + rz, wantF = mode !== 'coarse', wantC = COARSE_ON && mode !== 'full';
  if (mode === 'both') dropRegion(k);
  const RL = AF.world.regLod || (AF.world.regLod = new Map()), old = RL.get(k);
  const out = { opaque: new GeoBuf(), glass: new GeoBuf() };
  const T = AF.stats.meshT || (AF.stats.meshT = { terrain: 0, voxel: 0, coarse: 0, far: 0, gpu: 0 });
  let tt = performance.now(); STR.phase = 'terrain';
  yield* meshTerrainRegionG(rx, rz, out.opaque);
  const terrainQ = out.opaque.n;
  T.terrain += performance.now() - tt;
  yield;
  tt = performance.now();
  // coarse copy first (terrain quads are shared: copy them before the fine voxels are appended)
  const cout = { opaque: new GeoBuf(), glass: new GeoBuf() };
  if (wantC && !wantF) cout.opaque = out.opaque;
  else if (wantC && terrainQ) cout.opaque.copyFrom(out.opaque);
  if (wantF) { STR.phase = 'voxel'; yield* meshVoxelRegionG(rx, rz, out, par); }
  T.voxel += performance.now() - tt; tt = performance.now();
  if (wantC) {
    for (let cx = (rx * REG) >> 4, e = Math.min(CX, (rx * REG + REG) >> 4); cx < e; cx++) for (let cz = (rz * REG) >> 4, f = Math.min(CZ, (rz * REG + REG) >> 4); cz < f; cz++) for (let cy = 0; cy < CY; cy++) coarseCache.delete((cx * CY + cy) * CZ + cz);
    STR.phase = 'coarse'; yield* meshVoxelRegionCoarseG(rx, rz, cout, 2, par);
  }
  T.coarse += performance.now() - tt;
  yield;
  // only keep a coarse copy when it actually saves something (a coarse-first build keeps it: the full count is not known yet)
  const nO = wantF ? out.opaque.n : 0, nC = cout.opaque.n, vq = wantF ? nO - terrainQ : old ? old.vq : -1, qF = wantF ? nO : old ? old.qF : 0;
  const keepC = wantC && (vq < 0 || (vq > 400 && nC < qF * 0.8));
  // typed-array conversion happens here: one geometry per step so a dense block never costs a streamed frame much
  STR.phase = 'convert';
  const gO = nO ? yield* packG(out.opaque, { k }) : null; yield;
  const gG = wantF && out.glass.n ? yield* packG(out.glass, { k, glass: true }) : null; yield;
  const gCO = keepC && nC ? yield* packG(cout.opaque, { k }) : null; yield;
  const gCG = keepC && cout.glass.n ? yield* packG(cout.glass, { k, glass: true }) : null;
  const props = AF.world.propsByRegion.get(k) || [];
  const mkReg = props.length && !AF.world.lod.has(k);
  let farQ = 0, fg = null;
  if (mkReg) {
    // warm the per-model far LODs a few ms at a time (AF.lodOf builds them lazily) so the merge below is just copying
    STR.phase = 'props'; let tw = performance.now();
    for (const pr of props) {
      if (!farSkipOf(pr) && pr.geo.userData.lod === undefined) yield* AF.lodOfG(pr.geo);
      if (performance.now() - tw > 2) { yield; tw = performance.now(); }
    }
    const tf = performance.now();
    const mf = yield* mergePropsG(props, farPick); fg = mf ? yield* packG(srcOf(mf), { k }) : null;
    T.far += performance.now() - tf;
  }
  // attach (no yields below)
  STR.phase = 'attach';
  const cl = clusterOf(rx, rz); if (!cl.regs.includes(k)) cl.regs.push(k);
  let r = RL.get(k);
  if (!r) { r = { cx: X0 + (rx + 0.5) * REG * VS, cz: Z0 + (rz + 0.5) * REG * VS, full: [], coarse: [], fullOk: false, coarseOk: false, lvl: -1, hid: cl.lvl === 1 && !cl.part, q: 0, vq: -1, qF: 0, bF: 0, bC: 0 }; RL.set(k, r); setMissing(k, false); }
  // new meshes start hidden: prop-lod shows them (straight away for a new region, else with a cross-fade from what is on screen);
  // a level that got built meanwhile (runtime edit) is not added twice
  const addF = wantF && !r.fullOk, addC = wantC && !r.coarseOk;
  for (const g of [addF ? null : gO, addF ? null : gG, addC ? null : gCO, addC ? null : gCG]) if (g) g.dispose();
  if (addF) {
    if (gO) { r.bF += geoBytes(gO); const m = regMesh(gO, AF.mat.world, true); m.userData.region = k; m.visible = false; r.full.push(m); }
    if (gG) { r.bF += geoBytes(gG); const m = regMesh(gG, AF.mat.worldGlass, false); m.visible = false; r.full.push(m); }
    r.fullOk = true; r.vq = vq; r.qF = qF; AF.world.regions.set(k, r.full);
    if (!r.coarse.length) r.q = nO;
    if (vq <= 400) r.coarseOk = true;   // the keep rule would drop a 0.5 m copy of this region anyway
  }
  if (addC) {
    if (gCO) { r.bC += geoBytes(gCO); const m = regMesh(gCO, AF.mat.world, true); m.userData.region = k; m.userData.coarse = true; m.visible = false; r.coarse.push(m); }
    if (gCG) { r.bC += geoBytes(gCG); const m = regMesh(gCG, AF.mat.worldGlass, false); m.userData.coarse = true; m.visible = false; r.coarse.push(m); }
    r.coarseOk = true; r.sh = undefined;
    if (r.coarse.length) { AF.world.coarse.set(k, r.coarse); r.q = nC; } else AF.world.coarse.delete(k);
  }
  if (mkReg && AF.world.lod.has(k)) { if (fg) fg.dispose(); }
  else if (mkReg) {
    AF.world.lod.set(k, { k, cx: r.cx, cz: r.cz, props, far: fg ? regMesh(fg, AF.mat.world, true) : null, farBytes: fg ? geoBytes(fg) : 0, near: null, nearGlass: null, nearBuilt: false, nearBytes: 0 });
    if (fg) farQ = fg.userData.quads;
  } else if (!props.length) AF.world.lod.delete(k);
  return nO / 4 + farQ;
}
// REGION STREAMING (not in ?test / ?shot / ?near / ?nostream): boot meshes only the regions around AF.PLAN.bootFocus plus the 1 m
// clusters for the whole island. One scheduler (streamWork) then runs a single job at a time, always the best one over all regions,
// ranked by distance to the camera or to the shared look-ahead (AF.stream.ahead); P = AF.LOD.prefetch loads ahead of display:
//   props  near props of a region within AF.LOD_DIST * P (score d - 8)
//   full   0.25 m mesh for a region within REGION_LOD * P + 24 m (score d)
//   coarse 0.5 m copy for an empty region within FAR_LOD * P + 48 (score d + 32), back-fill for a full region moving away (score d)
// Jobs inside the display ranges are "urgent": they also get a slice of every rendered frame and preempt a running far job. Full meshes the
// camera left behind stay resident until a byte budget is used up (zipping back is instant); then the farthest drop to their 0.5 m
// copy, and whole clusters showing their 1 m copy unload farthest first (always beyond FAR_LOD + 600 m, phones + 300 m).
const STR = AF.world.stream = { on: false, pending: new Set(), gen: null, key: -1, kind: '', phase: '', urgent: false, parked: [], rest: 0, chk: 0, done: 0, unloaded: 0, demoted: 0, aborted: 0, t: 0, maxStep: 0, maxPhase: '', ms: {}, bytes: 0, fullBytes: 0, jobs: { full: 0, coarse: 0, props: 0 } };
// regions with a job in flight: the foreground one (STR.gen) or one parked while its chunks are on the mesher workers
const busyKey = (k) => (STR.gen && STR.key === k) || STR.parked.some((p) => p.key === k);
const BUDGET = AF.MOBILE ? { full: 48, all: 128, drop: 300 } : { full: 192, all: 448, drop: 600 };   // MB, MB, m beyond FAR_LOD
const regionCluster = (k) => CLS.get(((k >> 6) >> 2) * 64 + ((k & 63) >> 2));
const clDist = (cl, c, vy) => Math.hypot(Math.max(cl.x0 - c.x, 0, c.x - cl.x1), Math.max(cl.z0 - c.z, 0, c.z - cl.z1), vy);
// STR.pending = regions with nothing resident; cl.pending counts them per cluster (partial reveal shows their 1 m slice)
function setMissing(k, miss) {
  if (!STR.on) return;
  const cl = regionCluster(k); if (!cl) return;
  if (miss) { if (!STR.pending.has(k)) { STR.pending.add(k); cl.pending = (cl.pending || 0) + 1; } }
  else if (STR.pending.delete(k)) cl.pending = Math.max(0, cl.pending - 1);
}
const ALL = [];   // every region { k, x, z } (centre), filled by meshWorld
const LA = AF.stream.ahead;   // shared look-ahead (01-stream): 2.5 s of camera velocity, or the travel destination
const PK = { k: -1, t: 0, s: 0, fresh: false };   // best job of the last scan: t 1 full, 2 coarse, 3 props
function pickJob() {
  const c = AF.camera.position, vy = Math.max(0, c.y - 12) * 0.7, RL = AF.world.regLod, LOD = AF.world.lod, P = AF.LOD.prefetch;
  const RD = AF.REGION_LOD * P, FD = Math.min(AF.FAR_LOD || 1e9, 5000) * P, D = AF.LOD_DIST * P;
  PK.k = -1; PK.t = 0; PK.s = 1e9;
  for (let i = 0; i < ALL.length; i++) {
    const g = ALL[i], k = g.k, d = Math.hypot(g.x - c.x, g.z - c.z, vy), de = Math.min(d, Math.hypot(g.x - LA.x, g.z - LA.z, vy) + 16);
    if (de - 8 >= PK.s || busyKey(k)) continue;
    const r = RL.get(k);
    let s = 1e9, t = 0;
    if (STR.on) {
      if (!r || !r.fullOk) { if (de < RD + 24) { s = de; t = 1; } else if (!r && de < FD + 48) { s = de + 32; t = 2; } }
      else if (!r.coarseOk && COARSE_ON && de > AF.REGION_LOD - 24 && de < FD + 48) { s = de; t = 2; }   // full mesh shown too far out: as urgent as its distance
    }
    const reg = LOD.get(k);
    if (reg && !reg.nearBuilt && de < D && de - 8 < s && !(r && r.hid)) { s = de - 8; t = 3; }
    if (s < PK.s) { PK.s = s; PK.k = k; PK.t = t; }
  }
  PK.fresh = PK.k >= 0;
  if (!PK.fresh) STR.rest = AF.clock.t + 0.15;   // nothing to do: no rescans for a moment
  return PK.fresh;
}
const isUrgent = () => (PK.t === 3 && PK.s < AF.LOD_DIST) || (PK.t === 1 && PK.s < AF.REGION_LOD);
// the view still lacks detail it shows (or is about to): urgent work, or any full / props job, or a coarse copy inside 2x REGION_LOD
STR.near = () => {
  if (!AF.world.regLod) return false;
  if ((STR.gen && STR.urgent) || STR.parked.some((p) => p.urgent)) return true;
  if (!pickJob()) return (!!STR.gen && STR.kind !== 'coarse') || STR.parked.some((p) => p.kind !== 'coarse');
  return PK.t !== 2 || PK.s < AF.REGION_LOD * 2;
};
const jobDone = (kind) => { if (kind !== 'props') { STR.done++; coarseCache.clear(); } };
// a parked job whose batches are back becomes the foreground job again (or finishes)
const resume = () => {
  for (let i = 0; i < STR.parked.length; i++) {
    const p = STR.parked[i], s = p.gen.next();
    if (s.value === WAIT) continue;
    STR.parked.splice(i, 1);
    if (s.done) { jobDone(p.kind); return true; }
    STR.gen = p.gen; STR.key = p.key; STR.kind = p.kind; STR.urgent = p.urgent;
    return true;
  }
  return false;
};
const streamWork = (budget) => {
  if (!AF.ready || !AF.world.regLod) return false;
  const t0 = performance.now();
  while (performance.now() - t0 < budget) {
    if (!STR.gen) {
      if (resume()) continue;
      if (STR.parked.length > VW.list.length) return false;   // every worker has work: wait for answers
      if (!PK.fresh && (AF.clock.t < STR.rest || !pickJob())) return false;
      PK.fresh = false;
      const k = STR.key = PK.k, r = AF.world.regLod.get(k), reg = AF.world.lod.get(k);
      if (PK.t === 3 ? !reg || reg.nearBuilt : PK.t === 1 ? r && r.fullOk : r && r.coarseOk) continue;   // stale pick: rescan
      STR.urgent = isUrgent();
      if (PK.t === 3) { STR.kind = 'props'; STR.phase = 'near'; STR.gen = buildNearG(reg); }
      else { STR.kind = PK.t === 1 ? 'full' : 'coarse'; STR.gen = meshRegionG(k >> 6, k & 63, STR.kind, true); }
      STR.jobs[STR.kind]++;
    }
    const ts = performance.now(), step = STR.gen.next(), fin = step.done, st = performance.now() - ts;
    if (st > STR.maxStep) { STR.maxStep = st; STR.maxPhase = STR.kind + ':' + STR.phase + ':' + STR.key; }
    STR.ms[STR.phase] = (STR.ms[STR.phase] || 0) + st;
    if (fin) { STR.gen = null; STR.urgent = false; STR.rest = 0; jobDone(STR.kind); }
    else if (step.value === WAIT) { STR.parked.push({ gen: STR.gen, key: STR.key, kind: STR.kind, urgent: STR.urgent }); STR.gen = null; STR.urgent = false; }
  }
  return true;
};
function evict() {
  const c = AF.camera.position, vy = Math.max(0, c.y - 12) * 0.7, RL = AF.world.regLod, RD = AF.REGION_LOD * AF.LOD.prefetch, FD = Math.min(AF.FAR_LOD || 1e9, 5000), MB = 1048576;
  let bF = 0, bA = 0;
  for (const r of RL.values()) { bF += r.bF; bA += r.bF + r.bC; }
  for (const reg of AF.world.lod.values()) bA += reg.nearBytes + reg.farBytes;
  const busy = (k) => busyKey(k);
  if (bF > BUDGET.full * MB) {
    const cand = [];
    for (const [k, r] of RL) if (r.fullOk && r.coarse.length && !r.fadeE && (r.hid || r.lvl === 1) && !busy(k)) { const d = Math.hypot(r.cx - c.x, r.cz - c.z, vy); if (d > RD + 40) cand.push({ k, r, d }); }
    cand.sort((a, b) => b.d - a.d);
    for (const e of cand) { if (bF <= BUDGET.full * MB) break; bF -= e.r.bF; bA -= e.r.bF; demote(e.k, e.r); STR.demoted++; }
  }
  const cls = [];
  for (const cl of CLS.values()) {
    if (!cl.built || cl.part || cl.lvl !== 1 || cl.fadeE || cl.regs.some(busy)) continue;
    const d = clDist(cl, c, vy); if (d < FD + 64) continue;
    let b = 0, any = false; for (const k of cl.regs) {
      const r = RL.get(k), reg = AF.world.lod.get(k);
      if (r) { any = true; b += r.bF + r.bC; }
      if (reg) { any = true; b += reg.nearBytes + reg.farBytes; }
    }
    if (any) cls.push({ cl, d, b });
  }
  cls.sort((a, b) => b.d - a.d);
  for (const e of cls) {
    if (e.d < FD + BUDGET.drop && bA <= BUDGET.all * MB) break;
    for (const k of e.cl.regs) dropRegion(k);
    bA -= e.b; STR.unloaded++;
  }
  STR.bytes = bA; STR.fullBytes = bF;
}
AF.stream.register('region-stream', { order: 10, work: (ms) => streamWork(ms), near: STR.near });
AF.onTick('region-stream', 878, (dt) => {
  if (!AF.ready || !AF.world.regLod) return;
  // a far job yields to an urgent one (nothing is attached before its last step, so dropping it is safe)
  if (STR.gen && !STR.urgent && (STR.chk += dt) > 0.25) { STR.chk = 0; if (pickJob() && isUrgent()) { STR.gen = null; STR.aborted++; } }
  if (!STR.gen && !PK.fresh && AF.clock.t >= STR.rest) pickJob();
  const urgent = STR.gen ? STR.urgent : PK.fresh && isUrgent();
  // idle slots of the fps cap carry the bulk; the rendered frame pays a slice only while something near lacks its detail
  const idle = AF.frameStats && AF.frameStats.idleT > AF.clock.t - 0.25;
  streamWork(AF.mode === 'cine' ? 9 : urgent ? (idle ? 3 : AF.MOBILE ? 3.5 : 5) : idle ? 0.5 : AF.MOBILE ? 2 : 3);
  if (STR.on && (STR.t += dt) > 1) { STR.t = 0; evict(); }
});
const segOff = (m, k, off) => { if (m) for (const g of m.userData.dirs) if (g.k === k || k < 0) g.off = off; };
function setPartial(cl, on, RL, keepRegions) {
  cl.part = on; cl.partN = -1;
  if (on) return;
  segOff(cl.farO, -1, false); segOff(cl.farG, -1, false);
  if (keepRegions) return;
  for (const k of cl.regs) {
    const r = RL.get(k); if (!r || r.hid) continue;
    FADE.cancel(r); r.hid = true; r.lvl = 3;
    for (const m of r.full) m.visible = false;
    for (const m of r.coarse) m.visible = false;
  }
}
function updatePartial(cl, RL) {
  cl.partN = cl.pending;
  for (const rg of cl.ranges) {
    const r = RL.get(rg.k), ready = !!r;
    segOff(cl.farO, rg.k, ready); segOff(cl.farG, rg.k, ready);
    if (ready && r.hid) { r.hid = false; r.lvl = -1; }
  }
}
// VIEW-AWARE LOD (PERF.md §4): a swap the player can see is the pop the eye catches, so what is on screen keeps its detail a band
// longer (x1.25) before it drops, and with the camera moving whatever lies ahead in view gains detail VA.lead earlier (1.5 s of
// travel, <= 90 m: loaded already, the streamer ranks on the 2.5 s look-ahead). Out of view everything follows the plain distance,
// so turning round never meets less detail than before; the extra cost is a few regions at the edge of the ring while moving.
const VA = { fx: 0, fz: -1, cos: 0, lead: 0, vLen: 0, vx: 0, vz: 0, cx: 0, cz: 0 }, VDIR = new THREE.Vector3();
function viewAim() {
  const cam = AF.camera, A = AF.stream.ahead; cam.getWorldDirection(VDIR);
  const h = Math.hypot(VDIR.x, VDIR.z); VA.cx = cam.position.x; VA.cz = cam.position.z;
  if (h < 0.25) VA.cos = -2;   // looking (nearly) straight down: all around is on screen
  else { VA.fx = VDIR.x / h; VA.fz = VDIR.z / h; VA.cos = Math.cos(Math.min(Math.PI, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) + 0.38)); }
  VA.vx = A.vx; VA.vz = A.vz; const vl = Math.hypot(A.vx, A.vz); VA.vLen = vl; VA.lead = Math.min(90, vl * 1.5);
}
function inView(x, z, rad) {
  if (VA.cos < -1) return true;
  const dx = x - VA.cx, dz = z - VA.cz, d2 = dx * dx + dz * dz;
  if (d2 < rad * rad * 2.25) return true;
  const d = Math.sqrt(d2);
  return dx * VA.fx + dz * VA.fz > d * VA.cos - rad;
}
const leadAt = (x, z) => {
  if (VA.lead <= 0 || VA.vLen <= 1e-4) return 0;
  const dx = x - VA.cx, dz = z - VA.cz, d2 = dx * dx + dz * dz;
  if (d2 < 1e-4) return VA.lead;
  const dot = (dx * VA.vx + dz * VA.vz) / (Math.sqrt(d2) * VA.vLen);
  return dot > 0 ? VA.lead * dot : 0;
};
// a region with only its 0.5 m copy resident shows that until the streamer delivers the full mesh
function regWant(r, c, RD, vy) {
  if (!r.fullOk) return 1;
  if (!r.coarse.length) return 0;
  const dx = r.cx - c.x, dz = r.cz - c.z, d2 = dx * dx + dz * dz + vy * vy;
  if (r.lvl === 1) {
    if (d2 >= (RD + 80) * (RD + 80)) return 1;
    const vis = inView(r.cx, r.cz, 23);
    const d = Math.sqrt(d2);
    return d < RD - 10 + (vis ? leadAt(r.cx, r.cz) : 0) ? 0 : 1;
  }
  const vis = inView(r.cx, r.cz, 23);
  const dropLimit = (vis ? RD * 1.25 : RD) + 12;
  return d2 > dropLimit * dropLimit ? 1 : 0;
}
const OUTS_BUF = [], INS_BUF = [];
AF.onTick('prop-lod', 880, () => {
  if (!AF.world.group) return;
  const c = AF.camera.position, D = AF.LOD_DIST;
  viewAim();
  // region LOD: full voxels near the camera, the 0.5 m coarse copy beyond AF.REGION_LOD; whole 128 m clusters swap to their merged
  // 1 m copy once the nearest point of the cluster is beyond AF.FAR_LOD (hysteresis so nothing flickers on a boundary)
  const RL = AF.world.regLod;
  if (RL) {
    const RD = AF.REGION_LOD, FD = AF.FAR_LOD || 1e9, vy = Math.max(0, c.y - 12) * 0.7;
    for (const cl of CLS.values()) {
      if (!cl.built) continue;
      const dx = Math.max(cl.x0 - c.x, 0, c.x - cl.x1), dz = Math.max(cl.z0 - c.z, 0, c.z - cl.z1), ccx = (cl.x0 + cl.x1) / 2, ccz = (cl.z0 + cl.z1) / 2;
      const vis = inView(ccx, ccz, 91), dist = Math.sqrt(dx * dx + dz * dz + vy * vy);
      const near = cl.lvl ? dist <= FD - 16 + (vis ? leadAt(ccx, ccz) : 0) : dist <= (vis ? FD * 1.15 : FD * 1.08) + 16;
      const want = cl.pending > 0 || !near ? 1 : 0;
      // PARTIAL REVEAL (PERF.md §5): a streaming cluster in view range shows each region as soon as it is meshed and hides that
      // region's slice of the 1 m copy (geometry groups, one extra draw per slice only while half-loaded)
      const part = cl.pending > 0 && near && !!cl.ranges && cl.farO && !!STR.on;
      if (part !== !!cl.part) setPartial(cl, part, RL);
      if (part && cl.partN !== cl.pending) updatePartial(cl, RL);
      if (want === cl.lvl) continue;
      cl.lvl = want; FADE.cancel(cl);
      for (const k of cl.regs) { const r = RL.get(k); if (r) FADE.cancel(r); }
      if (!want && cl.part) {
        // the last slices just finished: everything else is already on screen
        setPartial(cl, false, RL, true);
        for (const m of cl.far) m.visible = false;
        for (const k of cl.regs) { const r = RL.get(k); if (r && r.hid) { r.hid = false; r.lvl = -1; } }
        continue;
      }
      if (want && cl.part) {
        // went back to streaming while revealing (boot, unload): keep the revealed regions, show the rest of the 1 m copy
        for (const m of cl.far) { m.visible = true; m.layers.set(0); }
        cl.partN = -1; updatePartial(cl, RL);
        continue;
      }
      if (want) {
        // regions -> the cluster's 1 m copy: what is on screen now fades out; shadow-only stand-ins go at once
        OUTS_BUF.length = 0;
        for (const k of cl.regs) {
          const r = RL.get(k); if (!r) continue;
          r.hid = true; r.lvl = 3;
          for (const m of r.full) if (seenByCam(m)) OUTS_BUF.push(m); else m.visible = false;
          for (const m of r.coarse) if (seenByCam(m)) OUTS_BUF.push(m); else m.visible = false;
        }
        FADE.swap(cl, OUTS_BUF, cl.far);
      } else {
        // 1 m copy -> regions, each straight at its own level (full or 0.5 m)
        INS_BUF.length = 0;
        for (const k of cl.regs) {
          const r = RL.get(k); if (!r) continue;
          r.hid = false; r.lvl = -1; r.lvl = regWant(r, c, RD, vy); r.sh = false;
          for (const m of r.full) { if (m.material === AF.mat.world) m.castShadow = true; if (r.lvl === 0) INS_BUF.push(m); else m.visible = false; }
          for (const m of r.coarse) { if (r.lvl === 1) INS_BUF.push(m); else { m.visible = false; m.layers.set(0); } }
        }
        FADE.swap(cl, cl.far, INS_BUF);
      }
    }
    for (const r of RL.values()) {
      if (r.fadeE) continue;
      const want = r.hid ? 3 : regWant(r, c, RD, vy);
      if (want !== r.lvl) {
        const prev = r.lvl; r.lvl = want; r.sh = false;
        if ((prev === 0 || prev === 1) && want < 2) {
          // full <-> 0.5 m: fade the copy on screen out, the other in (the coarse copy may be a shadow stand-in on layer 1)
          for (const m of r.full) if (m.material === AF.mat.world) m.castShadow = true;
          FADE.swap(r, prev === 0 ? r.full : r.coarse, want === 0 ? r.full : r.coarse, () => { for (const m of r.coarse) if (!m.visible) m.layers.set(0); });
        } else {
          for (const m of r.full) { m.visible = want === 0; if (m.material === AF.mat.world) m.castShadow = true; }
          for (const m of r.coarse) { m.visible = want === 1; m.layers.set(0); }
        }
      }
    }
  }
  // near props are built by the stream scheduler (streamWork, 'props' jobs); ?shot / ?test build them on the spot
  const sync = AF.SHOT || AF.TEST, PC = AF.PROP_CULL || 900;
  const LODM = AF.world.lod;
  for (const k of LODM.keys()) {   // keys(), not entries(): destructuring [k, r] allocated an array per region per frame
    const r = LODM.get(k);
    const rl = RL && RL.get(k), hid = !!(rl && rl.hid);
    const ry = Math.max(0, c.y - 12) * 0.7, d = Math.sqrt((r.cx - c.x) * (r.cx - c.x) + (r.cz - c.z) * (r.cz - c.z) + ry * ry);
    if (hid) { if (r.nearBuilt) { FADE.cancel(r); freeNear(r); } }
    else if (!r.nearBuilt && d < D) { if (sync) buildNear(r); }
    else if (r.nearBuilt && d > D * AF.LOD.prefetch + 70) { FADE.cancel(r); freeNear(r); }
    // near props: the view-aware band as for regions (on screen they stay a little longer; ahead of a moving camera they come early)
    const vis = inView(r.cx, r.cz, 23), lead = vis ? leadAt(r.cx, r.cz) : 0;
    const nearLim = r.showNear ? (vis ? (D + 25) * 1.25 : (D + 25) * 1.15) : (D + 25 + lead);
    const showNear = !hid && r.nearBuilt && d < nearLim, farSeen = !!r.far && !showNear && d < (r.farSeen ? (vis ? PC * 1.15 : PC * 1.08) : PC);
    // near <-> far props and the far-prop cull cross-fade (PERF.md §4); the first decision for a region just sets the state
    if (!r.fadeE && r.showNear !== undefined && (r.showNear !== showNear || r.farSeen !== farSeen)) {
      OUTS_BUF.length = 0; INS_BUF.length = 0;
      if (r.showNear && !showNear) OUTS_BUF.push(r.near, r.nearGlass); else if (!r.showNear && showNear) INS_BUF.push(r.near, r.nearGlass);
      if (r.farSeen && !farSeen) OUTS_BUF.push(r.far); else if (!r.farSeen && farSeen) INS_BUF.push(r.far);
      FADE.swap(r, OUTS_BUF, INS_BUF);
    }
    r.showNear = showNear; r.farSeen = farSeen;
    if (r.fadeE) continue;
    if (r.near) r.near.visible = showNear;
    if (r.nearGlass) r.nearGlass.visible = showNear;
    if (r.far) r.far.visible = farSeen;
  }
});
// PERF.md §4/§5 guard: whatever the camera does, each region shows exactly one copy (full, 0.5 m or its cluster's 1 m slice)
AF.test('voxel: one LOD copy per region on screen', () => {
  const RL = AF.world.regLod; if (!RL) return { ok: false, info: 'no region LOD table' };
  const prev = AF.mode, P = { x: 0, y: 0, z: 0 };
  AF.modes._lodtest = { enter() {}, exit() {}, update() { AF.camera.position.set(P.x, P.y, P.z); AF.camTarget.set(P.x + 40, 0, P.z - 40); AF.camera.lookAt(AF.camTarget); } };
  const on = (m) => m.visible && (m.layers.mask & 1) && m.material !== AF.mat.worldGlass && !!m.parent;
  let bad = 0, checked = 0;
  try {
    AF.setMode('_lodtest');
    for (const [x, y, z] of [[0, 2, -40], [-300, 180, 250], [-550, 40, -150], [0, 2, -40]]) {
      P.x = x; P.y = y; P.z = z; AF.step(3);
      for (const cl of CLS.values()) {
        if (!cl.built) continue;
        const farOn = cl.far.some(on);
        for (const k of cl.regs) {
          const r = RL.get(k); if (!r) continue; checked++;
          const n = (farOn && !(cl.part && !r.hid) ? 1 : 0) + (r.full.some(on) ? 1 : 0) + (r.coarse.some(on) ? 1 : 0);
          if (n !== 1 && !(n === 0 && cl.lvl === 1 && !cl.far.length)) bad++;
        }
      }
    }
  } finally { delete AF.modes._lodtest; if (prev && AF.modes[prev]) AF.setMode(prev); }
  return { ok: bad === 0 && checked > 0, info: checked + ' region checks, ' + bad + ' with zero or two copies' };
});
AF.meshWorld = async (progress) => {
  AF.stats = AF.stats || {}; AF.stats.meshT = null;
  if (!AF.world.group) { AF.world.group = new THREE.Group(); AF.world.group.name = 'world'; AF.scene.add(AF.world.group); }
  const NRX = Math.ceil(NX / REG), NRZ = Math.ceil(NZ / REG);
  let quads = 0, done = 0;
  const t0 = performance.now();
  // ?near=x,z,r (harness only): mesh just the regions within r m of (x,z) so a local look boots in seconds.
  const nearQ = AF.Q && AF.Q.get('near'), NEAR = nearQ ? nearQ.split(',').map(Number) : null;
  if (NEAR && NEAR.length === 3 && NEAR.every(isFinite)) { AF.NEAR = { x: NEAR[0], z: NEAR[1], r: NEAR[2] }; console.log('[af] near mode', nearQ); }
  const rm = REG * VS;
  STR.on = !AF.TEST && !AF.SHOT && !AF.NEAR && !(AF.Q && AF.Q.has('nostream'));
  const BF = AF.PLAN.bootFocus || { x: 100, z: -60, r: 110 }, boot = [], total = NRX * NRZ;
  for (let rx = 0; rx < NRX; rx++) {
    for (let rz = 0; rz < NRZ; rz++) {
      if (AF.NEAR && Math.hypot(X0 + (rx + 0.5) * rm - AF.NEAR.x, Z0 + (rz + 0.5) * rm - AF.NEAR.z) > AF.NEAR.r + rm * 0.71) { done++; continue; }
      const k = rx * 64 + rz, cl = clusterOf(rx, rz); if (!cl.regs.includes(k)) cl.regs.push(k);
      ALL.push({ k, x: X0 + (rx + 0.5) * rm, z: Z0 + (rz + 0.5) * rm });
      if (STR.on && Math.hypot(X0 + (rx + 0.5) * rm - BF.x, Z0 + (rz + 0.5) * rm - BF.z) > (AF.MOBILE ? 40 : 70)) { setMissing(k, true); done++; continue; }
      boot.push(k);
    }
  }
  // a few jobs in flight at once keep every mesher worker busy while the main thread builds pads, terrain and props
  const drain = async (gens, onDone) => {
    const act = [], conc = vwStart() ? VW.list.length + 2 : 1;
    while (gens.length || act.length) {
      while (act.length < conc && gens.length) act.push(gens.shift()());
      let moved = false;
      for (let i = act.length - 1; i >= 0; i--) {
        let r = act[i].next();
        while (!r.done && r.value !== WAIT) r = act[i].next();
        if (r.done) { act.splice(i, 1); moved = true; await onDone(r.value); }
      }
      if (!moved) await VW.idle();
    }
  };
  let shown = 0;
  await drain(boot.map((k) => () => meshRegionG(k >> 6, k & 63, STR.on ? 'full' : 'both', true)), async (q) => {
    quads += q; done++;
    if (progress && done - shown >= 4) { shown = done; await progress(done / total); }
  });
  if (progress) await progress(1);
  const tFar = performance.now();
  // streaming: every cluster's 1 m copy now (the whole island is visible from the first frame), full detail follows the camera
  if (STR.on) { farQ0 = true; await drain([...CLS.values()].map((c) => () => buildFarG(c)), () => {}); coarseCache.clear(); farCache.clear(); }
  coarseCache.clear();
  const tCompact = performance.now();
  W.compactChunks();
  AF.stats.bootMeshMs = { regions: Math.round(tFar - t0), far: Math.round(tCompact - tFar), compact: Math.round(performance.now() - tCompact) };
  for (const w of AF.world.water) { AF.releaseStaticGeometry(w.geo); const m = new THREE.Mesh(w.geo, w.mat || AF.mat.water); m.receiveShadow = true; m.renderOrder = 1; m.name = 'water'; AF.world.group.add(m); w.mesh = m; }
  W.dirty.clear(); W.tDirty = false;
  AF.stats = Object.assign(AF.stats || {}, { quads, meshMs: Math.round(performance.now() - t0) });
  for (const k in AF.stats.meshT) AF.stats.meshT[k] = Math.round(AF.stats.meshT[k]);
  console.log('[af] world meshed:', quads, 'quads in', AF.stats.meshMs, 'ms', JSON.stringify(AF.stats.meshT));
};
// re-mesh regions touched by W.set since the last mesh (for runtime edits: doors, etc.); streamed-out regions pick the edit up when
// they stream back in, and a streamed job for an edited region restarts
AF.remeshDirty = () => {
  for (const k of W.dirty) {
    if (STR.gen && STR.key === k) STR.gen = null;
    STR.parked = STR.parked.filter((p) => p.key !== k);
    if (!STR.on || (AF.world.regLod && AF.world.regLod.has(k))) AF.meshRegion(k >> 6, k & 63);
  }
  W.dirty.clear(); coarseCache.clear(); for (const key of compactPending) compactChunk(key);
};
AF.onTick('chunk-compaction', 870, () => {
  if (!compactEnabled || !compactPending.size) return;
  let budget = 8;
  for (const key of compactPending) { compactChunk(key); if (--budget === 0) break; }
});
// props are kept as sources for merging (a region's near copy is rebuilt every time it streams in): 16-bit positions, 8 bytes a vertex less
AF.onBuild('prop-source-memory', 905, () => {
  const seen = new Set(), done = new Set();
  AF.scene.traverse((object) => { if (object.geometry) seen.add(object.geometry); });
  const shrink = (geo) => {
    if (!geo || !geo.attributes || seen.has(geo) || done.has(geo)) return; done.add(geo);
    const positions = geo.attributes.position && geo.attributes.position.array; if (!(positions instanceof Float32Array)) return;
    for (const K of [32, 80, 96, 128]) {      // the voxel sizes in use are 1/8 .. 1/32 m, 1/20, 1/24 …
      let exact = true; for (let i = 0; i < positions.length; i++) { const v = positions[i] * K, r = Math.round(v); if (Math.abs(v - r) > 1e-3 || r < -32768 || r > 32767) { exact = false; break; } }
      if (!exact) continue;
      const packed = new Int16Array(positions.length); for (let i = 0; i < positions.length; i++) packed[i] = Math.round(positions[i] * K);
      if (!geo.boundingBox) geo.computeBoundingBox(); if (!geo.boundingSphere) geo.computeBoundingSphere();
      geo.setAttribute('position', new THREE.BufferAttribute(packed, 3)); geo.userData.positionScale = 1 / K; return;
    }
  };
  // a model's voxels are only kept to build its distant version: things that are never drawn from afar (indoor furniture, clutter) drop them
  const keep = new Set(); for (const prop of AF.world.props) if (prop.geo.userData.src && !farSkipOf(prop)) keep.add(prop.geo);
  for (const prop of AF.world.props) { const g = prop.geo; if (g.userData.src && !keep.has(g) && !seen.has(g)) { g.userData.lod = null; delete g.userData.src; } shrink(g); shrink(g.userData.glass); shrink(g.userData.lod); }
});
AF.memStats = () => {
  const chunkBuffers = new Set(), staticBuffers = new Set(), sceneBuffers = new Set(), propBuffers = new Set(), modelBuffers = new Set(), sourceGeometries = new Set();
  const addArray = (buffers, array) => { if (array && array.buffer) buffers.add(array.buffer); };
  const addGeometry = (buffers, geo) => {
    if (!geo) return;
    for (const attribute of Object.values(geo.attributes)) addArray(buffers, attribute.array);
    if (geo.index) addArray(buffers, geo.index.array);
  };
  for (const chunk of W.chunks) {
    if (!chunk) continue;
    if (chunk.pal) { addArray(chunkBuffers, chunk.pal); addArray(chunkBuffers, chunk.idx); }
    else addArray(chunkBuffers, chunk);
  }
  for (const chunk of uniformChunks.values()) addArray(chunkBuffers, chunk);
  for (const props of AF.world.propsByRegion.values()) for (const prop of props) {
    sourceGeometries.add(prop.geo);
    if (prop.geo.userData.glass) sourceGeometries.add(prop.geo.userData.glass);
    if (prop.geo.userData.lod) sourceGeometries.add(prop.geo.userData.lod);
  }
  for (const geo of sourceGeometries) {
    addGeometry(propBuffers, geo);
    if (geo.userData.src) addArray(modelBuffers, geo.userData.src.m.v);
  }
  AF.scene.traverse((object) => {
    const geo = object.geometry;
    if (!geo || sourceGeometries.has(geo)) return;
    addGeometry(sceneBuffers, geo);
    if (geo.userData.releaseStatic) addGeometry(staticBuffers, geo);
  });
  for (const geo of AF.staticUploadQueue) if (geo && !sourceGeometries.has(geo)) { addGeometry(staticBuffers, geo); addGeometry(sceneBuffers, geo); }
  const mib = (buffers) => { let bytes = 0; for (const buffer of buffers) bytes += buffer.byteLength; return bytes / 1048576; };
  return { chunks: mib(chunkBuffers), staticGeometry: mib(staticBuffers), sceneGeometry: mib(sceneBuffers), propSources: mib(propBuffers), propModels: mib(modelBuffers), releasedStatic: (AF.regionArrayBytesFreed || 0) / 1048576 };
};
AF.test('voxel: compact chunks stay below 180 MiB and preserve sampled cells', () => {
  const stats = AF.memStats(), check = AF.chunkCompactionCheck;
  return { ok: stats.chunks < 180 && !!check && check.samples >= 3000 && check.mismatches === 0, info: stats.chunks.toFixed(1) + ' MiB; ' + (check ? check.samples + ' samples, ' + check.mismatches + ' mismatches' : 'not compacted') };
});
AF.test('voxel: compact chunk formats and copy-on-write preserve every cell', () => {
  const saved = W.chunks[0], savedOther = W.chunks[1], dirty = W.dirty.has(0), pending = compactPending.has(0);
  let ok = true;
  try {
    for (const count of [1, 16, 32, 257]) {
      const dense = new Uint16Array(4096);
      for (let index = 0; index < 4096; index++) dense[index] = index % count + 1;
      W.chunks[0] = dense; compactChunk(0);
      for (let index = 0; index < 4096; index++) if (W.get(index >> 8, (index >> 4) & 15, index & 15) !== dense[index]) ok = false;
      if (count === 1) W.chunks[1] = W.chunks[0];
      W.set(0, 0, 0, 0);
      if (W.get(0, 0, 0) !== 0 || W.get(0, 0, 1) !== dense[1] || (count === 1 && W.get(0, 0, 16) !== 1)) ok = false;
    }
    W.chunks[0] = new Uint16Array(4096); compactChunk(0);
    if (W.chunks[0] !== null) ok = false;
  } finally {
    W.chunks[0] = saved; W.chunks[1] = savedOther;
    if (!dirty) W.dirty.delete(0);
    if (!pending) compactPending.delete(0);
  }
  return { ok, info: '16384 cells; uniform/nibble/byte/dense/air and isolated writes' };
});

// ---------------------------------------------------------------- collision
AF.colliders = new Map();  // 8 m hash -> [box]
AF.addCollider = (x0, y0, z0, x1, y1, z1, tag) => {
  const b = { x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), tag };
  for (let i = Math.floor(b.x0 / 8); i <= Math.floor(b.x1 / 8); i++) for (let k = Math.floor(b.z0 / 8); k <= Math.floor(b.z1 / 8); k++) {
    const key = i * 100000 + k; let a = AF.colliders.get(key); if (!a) AF.colliders.set(key, a = []); a.push(b);
  }
  return b;
};
AF.removeCollider = (b) => { for (const a of AF.colliders.values()) { const i = a.indexOf(b); if (i >= 0) a.splice(i, 1); } };
// is the point inside something solid?  (voxels with solid flag, the ground, collider boxes)
AF.solidAt = (x, y, z) => {
  const bx = W.bx(x), bz = W.bz(z);
  if (y < W.hB(bx, bz) * VS) return true;
  const c = W.get(bx, W.by(y), bz); if (c && AF.PAL.solid[c]) return true;
  const a = AF.colliders.get(Math.floor(x / 8) * 100000 + Math.floor(z / 8));
  if (a) for (const b of a) if (x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1 && z >= b.z0 && z < b.z1) return true;
  return false;
};
// first solid along a ray (unit direction d): distance t in [t0, t1), or Infinity. Exact: walks every 0.25 m cell the ray crosses
// (voxels + the ground) and slab-tests the collider boxes of every 8 m bucket it crosses, so a one-voxel wall or a thin collider
// can never be skipped (a fixed-step march misses anything thinner than its step).
const slabT = (b, ox, oy, oz, dx, dy, dz, t0) => {
  let tn = t0, tf = Infinity;
  if (dx) { let a = (b.x0 - ox) / dx, c = (b.x1 - ox) / dx; if (a > c) { const s = a; a = c; c = s; } if (a > tn) tn = a; if (c < tf) tf = c; } else if (ox < b.x0 || ox >= b.x1) return Infinity;
  if (dy) { let a = (b.y0 - oy) / dy, c = (b.y1 - oy) / dy; if (a > c) { const s = a; a = c; c = s; } if (a > tn) tn = a; if (c < tf) tf = c; } else if (oy < b.y0 || oy >= b.y1) return Infinity;
  if (dz) { let a = (b.z0 - oz) / dz, c = (b.z1 - oz) / dz; if (a > c) { const s = a; a = c; c = s; } if (a > tn) tn = a; if (c < tf) tf = c; } else if (oz < b.z0 || oz >= b.z1) return Infinity;
  return tn <= tf ? tn : Infinity;
};
AF.rayHit = (ox, oy, oz, dx, dy, dz, t0, t1) => {
  let best = t1;
  // colliders: a 2D walk over the 8 m buckets
  {
    const sx = ox + dx * t0, sz = oz + dz * t0, ax = Math.abs(dx), az = Math.abs(dz);
    let ci = Math.floor(sx / 8), ck = Math.floor(sz / 8);
    const si = dx > 0 ? 1 : -1, sk = dz > 0 ? 1 : -1;
    let ti = ax > 1e-9 ? t0 + (dx > 0 ? (ci + 1) * 8 - sx : sx - ci * 8) / ax : Infinity, tk = az > 1e-9 ? t0 + (dz > 0 ? (ck + 1) * 8 - sz : sz - ck * 8) / az : Infinity;
    const di = ax > 1e-9 ? 8 / ax : Infinity, dk = az > 1e-9 ? 8 / az : Infinity;
    for (let n = 0, tc = t0; n < 512 && tc < best; n++) {
      const a = AF.colliders.get(ci * 100000 + ck);
      if (a) for (const b of a) { const t = slabT(b, ox, oy, oz, dx, dy, dz, t0); if (t < best) best = t; }
      if (ti < tk) { tc = ti; ti += di; ci += si; } else { tc = tk; tk += dk; ck += sk; }
    }
  }
  // voxels + ground: Amanatides-Woo over the block grid
  {
    const gx = (ox + dx * t0 - X0) * INV, gy = (oy + dy * t0 - Y0) * INV, gz = (oz + dz * t0 - Z0) * INV;
    let ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
    const ax = Math.abs(dx) * INV, ay = Math.abs(dy) * INV, az = Math.abs(dz) * INV;
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    let tx = ax > 1e-9 ? t0 + (dx > 0 ? ix + 1 - gx : gx - ix) / ax : Infinity, ty = ay > 1e-9 ? t0 + (dy > 0 ? iy + 1 - gy : gy - iy) / ay : Infinity, tz = az > 1e-9 ? t0 + (dz > 0 ? iz + 1 - gz : gz - iz) / az : Infinity;
    const ex = ax > 1e-9 ? 1 / ax : Infinity, ey = ay > 1e-9 ? 1 / ay : Infinity, ez = az > 1e-9 ? 1 / az : Infinity;
    for (let n = 0, t = t0; n < 16384 && t < best; n++) {
      if (iy < W.hB(ix, iz) + GOFF) { best = t; break; }
      const c = W.get(ix, iy, iz); if (c && AF.PAL.solid[c]) { best = t; break; }
      if (tx < ty) { if (tx < tz) { t = tx; tx += ex; ix += sx; } else { t = tz; tz += ez; iz += sz; } }
      else if (ty < tz) { t = ty; ty += ey; iy += sy; } else { t = tz; tz += ez; iz += sz; }
    }
  }
  return best < t1 ? best : Infinity;
};
// is the straight segment a -> b clear of anything solid?
AF.segClear = (x0, y0, z0, x1, y1, z1) => {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = Math.hypot(dx, dy, dz);
  return L < 1e-6 || AF.rayHit(x0, y0, z0, dx / L, dy / L, dz / L, 0, L) === Infinity;
};
// AABB (centre x,z; feet y; half-width r; height h) overlaps anything solid?
AF.boxBlocked = (x, y, z, r, h) => {
  const bx0 = W.bx(x - r), bx1 = W.bx(x + r - 1e-4), bz0 = W.bz(z - r), bz1 = W.bz(z + r - 1e-4), by0 = W.by(y + 1e-3), by1 = W.by(y + h);
  for (let bx = bx0; bx <= bx1; bx++) for (let bz = bz0; bz <= bz1; bz++) {
    if (W.hB(bx, bz) * VS > y + 1e-3) return true;
    for (let by = by0; by <= by1; by++) { const c = W.get(bx, by, bz); if (c && AF.PAL.solid[c]) return true; }
  }
  for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++) for (let k = Math.floor((z - r) / 8); k <= Math.floor((z + r) / 8); k++) {
    const a = AF.colliders.get(i * 100000 + k); if (!a) continue;
    for (const b of a) if (x + r > b.x0 && x - r < b.x1 && y + h > b.y0 && y + 1e-3 < b.y1 && z + r > b.z0 && z - r < b.z1) return true;
  }
  return false;
};
// highest standing surface at (x,z) at or below y (searching down maxDrop metres). Returns y of the surface.
AF.surfaceBelow = (x, z, y, maxDrop = 60) => {
  const bx = W.bx(x), bz = W.bz(z), g = W.hB(bx, bz) * VS;
  let by = W.by(y - 1e-3);
  const byMin = Math.max(W.by(g), W.by(y - maxDrop));
  for (; by >= byMin; by--) { const c = W.get(bx, by, bz); if (c && AF.PAL.solid[c]) return Math.max(g, W.yOf(by + 1)); }
  let best = g;
  const a = AF.colliders.get(Math.floor(x / 8) * 100000 + Math.floor(z / 8));
  if (a) for (const b of a) if (x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1 && b.y1 <= y + 1e-3 && b.y1 > best) best = b.y1;
  // outland road ribbons / bridge decks are smooth surfaces above the stepped terrain (step-up tolerance 0.3 m)
  if ((bx < 0 || bz < 0 || bx >= NX || bz >= NZ) && AF.outland && AF.outland.deckY) { const d = AF.outland.deckY(x, z, y); if (d > best && d <= y + 0.3) best = d; }
  return best;
};
// Kinematic body mover with step-up. body = {x,y,z, vy, r, h, onGround}; wish = desired horizontal displacement (dx,dz).
AF.moveBody = (b, dx, dz, dt, o = {}) => {
  const r = b.r ?? 0.3, h = b.h ?? 1.7, step = o.step ?? 0.55, grav = o.gravity ?? 22;
  const tryAxis = (ax, dist) => {
    if (!dist) return;
    const n = Math.ceil(Math.abs(dist) / 0.2), s = dist / n;
    for (let i = 0; i < n; i++) {
      const nx = ax === 0 ? b.x + s : b.x, nz = ax === 2 ? b.z + s : b.z;
      if (!AF.boxBlocked(nx, b.y, nz, r, h)) { b.x = nx; b.z = nz; continue; }
      if (b.onGround || o.fly) {
        let up = 0.25, ok = false;
        for (; up <= step + 1e-6; up += 0.25) if (!AF.boxBlocked(nx, b.y + up, nz, r, h)) { ok = true; break; }
        if (ok) { b.x = nx; b.z = nz; b.y += up; b.stepped = up; b.vy = 0; b.onGround = true; continue; }
      }
      b.hitWall = true; return;
    }
  };
  b.hitWall = false; b.stepped = 0;
  tryAxis(0, dx); tryAxis(2, dz);
  if (o.fly) return b;
  b.vy = (b.vy || 0) - grav * dt;
  let dy = b.vy * dt;
  if (dy > 0) { if (AF.boxBlocked(b.x, b.y + dy, b.z, r, h)) { b.vy = 0; dy = 0; } b.y += dy; b.onGround = false; }
  else {
    const sb = AF.surfaceBelow(b.x, b.z, b.y + 0.05, 4);
    // check the footprint corners too so you don't fall through a gap narrower than you
    let s = sb; const rr = r * 0.97; for (const [ox, oz] of [[-rr, -rr], [rr, -rr], [-rr, rr], [rr, rr], [0, rr], [0, -rr], [rr, 0], [-rr, 0]]) s = Math.max(s, AF.surfaceBelow(b.x + ox, b.z + oz, b.y + 0.05, 4));
    if (b.stepped || b.y + dy <= s + 1e-3) { b.y = Math.max(b.y, s); b.vy = 0; b.onGround = true; }
    else { b.y += dy; b.onGround = false; }
  }
  return b;
};

// ---------------------------------------------------------------- pixel font (5x7) for voxel signs
// AF.textModel('BAKERY', fg, {bg, pad:1, depth:1, bold:false}) -> Model (x = text direction, y up, z depth)
{
  const G = {
    A: '0E11111F111111', B: '1E11111E11111E', C: '0E11101010110E', D: '1C12111111121C', E: '1F10101E10101F', F: '1F10101E101010', G: '0E1110171111 0F', H: '1111111F111111', I: '0E04040404040E', J: '0702020202120C', K: '11121418141211', L: '1010101010101F', M: '111B1515111111', N: '11111915131111', O: '0E11111111110E', P: '1E11111E101010', Q: '0E111111151209 ', R: '1E11111E141211', S: '0F10100E01011E', T: '1F040404040404', U: '1111111111110E', V: '11111111110A04', W: '11111115151B11', X: '11110A040A1111', Y: '11110A04040404', Z: '1F01020408101F',
    '0': '0E11131519110E', '1': '040C040404040E', '2': '0E110102040 81F', '3': '1F020402011 10E', '4': '02060A121F0202', '5': '1F101E0101110E', '6': '0608101E11110E', '7': '1F010204080808', '8': '0E11110E11110E', '9': '0E11110F01020C',
    ' ': '00000000000000', '.': '0000000000 0C0C', ',': '00000000000C04', "'": '0C0408000000 00', '&': '0C12140815120D', '-': '000000 1F000000', '!': '04040404040004', '?': '0E110102040004', ':': '000C0C000C0C00', '/': '01010204081010', '$': '040F140E051E04', '#': '0A0A1F0A1F0A0A', '*': '00150E1F0E1500',
  };
  const rows = (s) => { s = s.replace(/ /g, ''); const r = []; for (let i = 0; i < 7; i++) r.push(parseInt(s.substr(i * 2, 2), 16) || 0); return r; };
  const glyphs = {}; for (const k in G) glyphs[k] = rows(G[k]);
  AF.font5x7 = glyphs;
  AF.textModel = (str, fg, o = {}) => {
    str = String(str).toUpperCase();
    const pad = o.pad ?? 1, depth = o.depth ?? 1, bgD = o.bg ? (o.bgDepth ?? 1) : 0, sp = o.spacing ?? 1;
    const w = str.length * (5 + sp) - sp + pad * 2, h = 7 + pad * 2;
    const m = new Model(w, h, depth + bgD);
    if (o.bg) m.box(0, 0, 0, w, h, bgD, o.bg);
    for (let i = 0; i < str.length; i++) {
      const g = glyphs[str[i]] || glyphs['?'];
      for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r] & (1 << (4 - c))) {
        for (let dz = 0; dz < depth; dz++) m.set(pad + i * (5 + sp) + c, pad + 6 - r, bgD + dz, fg);
        if (o.bold) m.set(pad + i * (5 + sp) + c + 1, pad + 6 - r, bgD, fg);
      }
    }
    return m;
  };
}

// ---------------------------------------------------------------- display fonts (engine, v2)
// AF.textModel(str, fg, { font: 'deco' })   condensed 1930s deco display caps, 9 rows tall, 1-voxel strokes, high waist
//                                            (most letters 3 wide; M V W 5, N 4, I 1). Same options: bg, pad, depth, bold, spacing.
//                                            o.shadow: colour of a 1-voxel drop line behind/below each stroke (gilded-letter look).
// AF.textModel(str, fg, { font: 'script' }) 1-voxel neon-tube script: joined lowercase, italic caps/digits. x-height 8, caps 12,
//                                            ascenders 14, descenders 6 voxels (o.unit = 2 voxels per design unit; o.slant 0.3).
//                                            Mesh at vs 1/16 for a ~1.4 m tall neon word; emit with mode:'always', emitK 2-4.
// AF.textSize(str, o) -> {w, h} of the model the same call would return (for centring).
{
  const base = AF.textModel;
  const D = {
    A: '.#./#.#/#.#/###/#.#/#.#/#.#/#.#/#.#', B: '##./#.#/#.#/##./#.#/#.#/#.#/#.#/##.', C: '.##/#../#../#../#../#../#../#../.##',
    D: '##./#.#/#.#/#.#/#.#/#.#/#.#/#.#/##.', E: '###/#../#../##./#../#../#../#../###', F: '###/#../#../##./#../#../#../#../#..',
    G: '.##/#../#../#../#.#/#.#/#.#/#.#/.##', H: '#.#/#.#/#.#/###/#.#/#.#/#.#/#.#/#.#', I: '#/#/#/#/#/#/#/#/#',
    J: '..#/..#/..#/..#/..#/..#/..#/#.#/.#.', K: '#.#/#.#/#.#/##./#.#/#.#/#.#/#.#/#.#', L: '#../#../#../#../#../#../#../#../###',
    M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#/#...#/#...#', N: '#..#/##.#/##.#/#.##/#.##/#..#/#..#/#..#/#..#',
    O: '.#./#.#/#.#/#.#/#.#/#.#/#.#/#.#/.#.', P: '##./#.#/#.#/##./#../#../#../#../#..', Q: '.#./#.#/#.#/#.#/#.#/#.#/#.#/#.#/.##',
    R: '##./#.#/#.#/##./#.#/#.#/#.#/#.#/#.#', S: '.##/#../#../.#./..#/..#/..#/..#/##.', T: '###/.#./.#./.#./.#./.#./.#./.#./.#.',
    U: '#.#/#.#/#.#/#.#/#.#/#.#/#.#/#.#/.#.', V: '#...#/#...#/#...#/#...#/#...#/.#.#./.#.#./..#../..#..',
    W: '#...#/#...#/#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#', X: '#.#/#.#/#.#/.#./#.#/#.#/#.#/#.#/#.#',
    Y: '#.#/#.#/#.#/.#./.#./.#./.#./.#./.#.', Z: '###/..#/..#/.#./#../#../#../#../###',
    '0': '###/#.#/#.#/#.#/#.#/#.#/#.#/#.#/###', '1': '.#/##/.#/.#/.#/.#/.#/.#/.#', '2': '##./..#/..#/..#/.#./#../#../#../###',
    '3': '##./..#/..#/##./..#/..#/..#/..#/##.', '4': '#.#/#.#/#.#/###/..#/..#/..#/..#/..#', '5': '###/#../#../##./..#/..#/..#/..#/##.',
    '6': '.##/#../#../##./#.#/#.#/#.#/#.#/.#.', '7': '###/..#/..#/.#./.#./.#./.#./.#./.#.', '8': '.#./#.#/#.#/.#./#.#/#.#/#.#/#.#/.#.',
    '9': '.#./#.#/#.#/.##/..#/..#/..#/..#/##.',
    ' ': '../../../../../../../../..', '.': './././././././././#'.slice(2), ',': './././././././#/#', "'": '#/#/./././././././.'.slice(0, 17),
    '-': '.../.../.../.../###/.../.../.../...', '!': '#/#/#/#/#/#/././#', ':': '././#/./././#/./.', '&': '.#./#.#/#.#/.#./##./#.#/#.#/#.#/.##',
    '/': '..#/..#/..#/.#./.#./.#./#../#../#..', '?': '##./..#/..#/..#/.#./.#./.#./.../.#.', '$': '.#./.##/#../#../.#./..#/..#/##./.#.',
    '·': '././././#/././././.'.slice(0, 17), '¢': '.#./.##/#../#../#../#../.##/.#./...', '*': '.../#.#/.#./#.#/.../.../.../.../...',
    '"': '#.#/#.#/.../.../.../.../.../.../...', '(': '.#/#./#./#./#./#./#./#./.#', ')': '#./.#/.#/.#/.#/.#/.#/.#/#.',
    '+': '.../.../.../.#./###/.#./.../.../...', '#': '.#.#/.#.#/####/.#.#/.#.#/####/.#.#/.#.#/....'.split('/').slice(0, 9).join('/'),
  };
  const DG = {};
  for (const k in D) { let rows = D[k].split('/'); while (rows.length < 9) rows.push(rows[0].replace(/#/g, '.')); rows = rows.slice(0, 9); DG[k] = { w: rows[0].length, rows }; }
  AF.fontDeco = DG;
  const decoSize = (s, o) => { const sp = o.spacing ?? 1, pad = o.pad ?? 1; let w = 0; for (let i = 0; i < s.length; i++) w += (DG[s[i]] || DG['?']).w + (i ? sp : 0) + (o.bold ? 1 : 0); return { w: w + pad * 2, h: 9 + pad * 2 + (o.shadow ? 1 : 0) }; };
  const decoModel = (str, fg, o) => {
    const s = String(str).toUpperCase(), sp = o.spacing ?? 1, pad = o.pad ?? 1, depth = o.depth ?? 1, bgD = o.bg ? (o.bgDepth ?? 1) : 0;
    const sz = decoSize(s, o), sh = o.shadow ? 1 : 0;
    const m = new Model(sz.w + sh, sz.h, depth + bgD);
    if (o.bg) m.box(0, 0, 0, m.w, m.h, bgD, o.bg);
    let x = pad;
    for (let i = 0; i < s.length; i++) {
      const g = DG[s[i]] || DG['?'];
      for (let r = 0; r < 9; r++) for (let c = 0; c < g.w; c++) if (g.rows[r][c] === '#') {
        const X = x + c, Y = pad + sh + 8 - r;
        if (sh) m.set(X + 1, Y - 1, bgD, o.shadow);
        for (let dz = 0; dz < depth; dz++) { m.set(X, Y, bgD + dz, fg); if (o.bold) m.set(X + 1, Y, bgD + dz, fg); }
      }
      x += g.w + sp + (o.bold ? 1 : 0);
    }
    return m;
  };
  // ---- script: lowercase as strokes on a design grid (baseline 0, x-height 4, ascender 7, descender -3); caps, digits and
  // punctuation are the 5x7 bitmap font turned into 1-voxel strokes between neighbouring pixel centres.
  const S = {
    a: [4, [[3, 3], [2, 4], [1, 4], [0, 3], [0, 1], [1, 0], [2, 0], [3, 2]], [[3, 4], [3, 1], [4, 0]]],
    b: [4, [[0, 7], [0, 1], [1, 0], [2, 0], [3, 1], [3, 3], [2, 4], [1, 4], [0, 3]]],
    c: [4, [[3, 3], [2, 4], [1, 4], [0, 3], [0, 1], [1, 0], [3, 0], [4, 1]]],
    d: [4, [[3, 3], [2, 4], [1, 4], [0, 3], [0, 1], [1, 0], [2, 0], [3, 2]], [[3, 7], [3, 1], [4, 0]]],
    e: [4, [[0, 2], [3, 2], [3, 3], [2, 4], [1, 4], [0, 3], [0, 1], [1, 0], [3, 0], [4, 1]]],
    f: [3, [[0, 4], [2, 4]], [[3, 6], [2, 7], [1, 6], [1, -3]]],
    g: [4, [[3, 3], [2, 4], [1, 4], [0, 3], [0, 1], [1, 0], [2, 0], [3, 1]], [[3, 4], [3, -2], [2, -3], [1, -3], [0, -2]]],
    h: [4, [[0, 7], [0, 0]], [[0, 3], [1, 4], [2, 4], [3, 3], [3, 1], [4, 0]]],
    i: [2, [[1, 6], [1, 6]], [[0, 3], [1, 4], [1, 1], [2, 0]]],
    j: [3, [[2, 6], [2, 6]], [[1, 3], [2, 4], [2, -2], [1, -3], [0, -2]]],
    k: [4, [[0, 7], [0, 0]], [[3, 4], [1, 2], [3, 0], [4, 0]]],
    l: [2, [[0, 1], [0, 7]], [[0, 1], [1, 0], [2, 0]]],
    m: [6, [[0, 4], [0, 0]], [[0, 3], [1, 4], [2, 3], [2, 0]], [[2, 3], [3, 4], [4, 3], [4, 1], [5, 0], [6, 0]]],
    n: [4, [[0, 4], [0, 0]], [[0, 3], [1, 4], [2, 4], [3, 3], [3, 1], [4, 0]]],
    o: [4, [[1, 4], [0, 3], [0, 1], [1, 0], [2, 0], [3, 1], [3, 3], [2, 4], [1, 4]], [[2, 4], [4, 4]]],
    p: [4, [[0, 4], [0, -3]], [[0, 3], [1, 4], [2, 4], [3, 3], [3, 1], [2, 0], [0, 0]]],
    q: [4, [[3, 3], [2, 4], [1, 4], [0, 3], [0, 1], [1, 0], [2, 0], [3, 1]], [[3, 4], [3, -3], [4, -2]]],
    r: [4, [[0, 4], [0, 0]], [[0, 2], [1, 3], [2, 4], [3, 4], [4, 3]]],
    s: [4, [[3, 3], [2, 4], [1, 4], [0, 3], [1, 2], [2, 2], [3, 1], [2, 0], [1, 0], [0, 1]]],
    t: [3, [[0, 4], [2, 4]], [[1, 6], [1, 1], [2, 0], [3, 0]]],
    u: [4, [[0, 4], [0, 1], [1, 0], [2, 0], [3, 1]], [[3, 4], [3, 1], [4, 0]]],
    v: [4, [[0, 4], [0, 2], [2, 0], [3, 2], [3, 4]]],
    w: [5, [[0, 4], [0, 1], [1, 0], [2, 1], [2, 3]], [[2, 1], [3, 0], [4, 1], [4, 4]]],
    x: [4, [[0, 4], [3, 0], [4, 0]], [[0, 0], [3, 4]]],
    y: [4, [[0, 4], [0, 1], [1, 0], [2, 0], [3, 1]], [[3, 4], [3, -2], [2, -3], [1, -3], [0, -2]]],
    z: [4, [[0, 4], [3, 4], [0, 0], [3, 0], [4, 1]]],
  };
  const capStrokes = (ch) => {   // 5x7 bitmap -> strokes between pixel centres (y 0..6), width 4
    const g = AF.font5x7[ch] || AF.font5x7['?'], on = (c, r) => c >= 0 && c < 5 && r >= 0 && r < 7 && !!(g[r] & (1 << (4 - c)));
    const out = [];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (on(c, r)) {
      let lone = true;
      if (on(c + 1, r)) { out.push([[c, 6 - r], [c + 1, 6 - r]]); lone = false; }
      if (on(c, r + 1)) { out.push([[c, 6 - r], [c, 5 - r]]); lone = false; }
      if (on(c + 1, r + 1) && !on(c + 1, r) && !on(c, r + 1)) { out.push([[c, 6 - r], [c + 1, 5 - r]]); lone = false; }
      if (on(c - 1, r + 1) && !on(c - 1, r) && !on(c, r + 1)) { out.push([[c, 6 - r], [c - 1, 5 - r]]); lone = false; }
      if (lone && !on(c - 1, r) && !on(c, r - 1) && !on(c - 1, r - 1) && !on(c + 1, r - 1)) out.push([[c, 6 - r], [c, 6 - r]]);
    }
    return [4, ...out];
  };
  const scriptLayout = (str, o) => {
    const U = o.unit ?? 2, sl = o.slant ?? 0.3, pts = [];   // pts: segments [x0,y0,x1,y1] in voxel units (before slant)
    let x = 0, prevEnd = null;
    for (const ch of String(str)) {
      if (ch === ' ') { x += 3 * U; prevEnd = null; continue; }
      const low = S[ch], gl = low || capStrokes(ch.toUpperCase()), w = gl[0];
      const strokes = gl.slice(1);
      if (low && prevEnd && strokes.length) {   // join from the previous letter's exit to this letter's entry (x-height zone)
        const f = strokes[low === S.i || low === S.j || low === S.f || low === S.t ? 1 : 0] || strokes[0], p = f[0];
        if (p[1] <= 4 && prevEnd[1] <= 4) pts.push([prevEnd[0], prevEnd[1], x + p[0] * U, p[1] * U]);
      }
      for (const st of strokes) for (let i = 0; i < st.length; i++) {
        const a = st[Math.max(0, i - 1)], b = st[i];
        if (i === 0 && st.length > 1) continue;
        pts.push([x + a[0] * U, a[1] * U, x + b[0] * U, b[1] * U]);
      }
      const last = strokes[strokes.length - 1], lp = last && last[last.length - 1];
      prevEnd = low && lp && lp[0] >= w - 1 ? [x + lp[0] * U, lp[1] * U] : null;
      x += (w + (low ? 0.5 : 1.5)) * U;
    }
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    const T = (px, py) => [Math.round(px + py * sl), Math.round(py)];
    const segs = pts.map(([a, b, c, d]) => [...T(a, b), ...T(c, d)]);
    for (const s of segs) { minX = Math.min(minX, s[0], s[2]); maxX = Math.max(maxX, s[0], s[2]); minY = Math.min(minY, s[1], s[3]); maxY = Math.max(maxY, s[1], s[3]); }
    if (!segs.length) { minX = minY = 0; maxX = maxY = 0; }
    const lo = o.fullHeight ? Math.min(minY, -3 * U) : minY, hi = o.fullHeight ? Math.max(maxY, 7 * U) : maxY;   // tight box (m.baseline tells where the baseline is)
    return { segs, minX, maxX, lo, hi };
  };
  const scriptModel = (str, fg, o) => {
    const L = scriptLayout(str, o), pad = o.pad ?? 1, depth = o.depth ?? 1, bgD = o.bg ? (o.bgDepth ?? 1) : 0;
    const w = L.maxX - L.minX + 1 + pad * 2, h = L.hi - L.lo + 1 + pad * 2;
    const m = new Model(w, h, depth + bgD);
    if (o.bg) m.box(0, 0, 0, w, h, bgD, o.bg);
    const put = (x, y) => { for (let dz = 0; dz < depth; dz++) m.set(x - L.minX + pad, y - L.lo + pad, bgD + dz, fg); };
    for (const [x0, y0, x1, y1] of L.segs) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      if (!n) { put(x0, y0); continue; }
      for (let i = 0; i <= n; i++) put(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n));
    }
    m.baseline = pad - L.lo;   // model row of the baseline
    return m;
  };
  AF.fontScript = S;
  AF.textSize = (str, o = {}) => {
    if (o.font === 'deco') { const s = decoSize(String(str).toUpperCase(), o); return { w: s.w + (o.shadow ? 1 : 0), h: s.h }; }
    if (o.font === 'script') { const L = scriptLayout(str, o), pad = o.pad ?? 1; return { w: L.maxX - L.minX + 1 + pad * 2, h: L.hi - L.lo + 1 + pad * 2 }; }
    const s = String(str), pad = o.pad ?? 1, sp = o.spacing ?? 1; return { w: s.length * (5 + sp) - sp + pad * 2, h: 7 + pad * 2 };
  };
  AF.textModel = (str, fg, o = {}) => o.font === 'deco' ? decoModel(str, fg, o) : o.font === 'script' ? scriptModel(str, fg, o) : base(str, fg, o);
}

} catch (e) { AF.partError('02-voxel.js', e); }

