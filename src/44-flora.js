// ================================================================ 44-flora.js
try {
// ===== 44-flora: every tree, palm, shrub, rock and tuft outside the city. Trees are records placed at boot (F.add / F.scatter, 64 m
//       buckets); ground cover (grass, ferns, flowers) is dealt per 16 m chunk round the camera. All of it draws as shared InstancedMeshes
//       of low-poly models built from tapered beams, three levels of detail per tree shape (round the view the trees are voxel models of
//       the same beams, like the city's), one shader program.
//       LOD changes are cross-faded over time, never by distance (a tree that happens to stand at a threshold is always solid); the
//       far end of a plant's range shrinks it into the ground.  (OWNER: west) =====
const O = AF.outland, W = AF.W, hash = AF.hash2, noise = AF.noise2, smooth = AF.smooth;
const F = AF.flora = { kinds: {}, records: [], meshes: [], stats: { total: 0, biomes: {}, near: 0, mid: 0, far: 0, cover: 0, draws: 0, triangles: 0, workMs: 0, maxSliceMs: 0, generated: false } };
const buckets = new Map(), batches = [], slots = [], matrix = new THREE.Matrix4(), rotation = new THREE.Quaternion(), position = new THREE.Vector3(), scale = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
const frustum = new THREE.Frustum(), projection = new THREE.Matrix4(), sphere = new THREE.Sphere(), wide = new THREE.PerspectiveCamera();
const group = new THREE.Group(); group.name = 'flora'; AF.scene.add(group);
// LOD bands are measured from two eyes: where the view was at the last step and where it is now, mixed by floraK over FADE_S
const uniforms = { floraA: { value: new THREE.Vector3(0, 1e5, 0) }, floraB: { value: new THREE.Vector3(0, 1e5, 0) }, floraK: { value: 1 }, floraShadow: { value: 55 } };
F.eye = { floraA: uniforms.floraA, floraB: uniforms.floraB, floraK: uniforms.floraK };   // (44-farms' crops fade on the same eye)
const FADE_S = 0.35, STEP = 3, EDGE = 20;   // seconds, metres; EDGE = both levels are resident this far either side of a change
let generator = null, selection = null, lastX = Infinity, lastY = Infinity, lastZ = Infinity, revision = 0, selected = -1, ready = false;
const lastQ = new THREE.Quaternion();
const palette = (colors) => colors.map((hex) => AF.col(hex, { jitter: 0.7, edge: 0.1, solid: false, pat: 'none' }));
// crown shapes: 0 round, 1 pine, 2 palm, 3 rock, 4 cactus, 5 shrub, 6 cone (spruce / fir), 7 column (birch / poplar), 8 spread (elm / oak);
// ground cover: 9 grass tuft, 10 fern, 11 flowers
const SHAPE_OF = { round: 0, pine: 1, cone: 6, column: 7, spread: 8, vase: 8, willow: 8 };
for (const spec of AF.land.treeSpecs) F.kinds[spec.id] = { shape: SHAPE_OF[spec.shape] ?? 0, palette: palette(spec.leaves), spec };
for (const [id, shape, leaves] of [['fir', 6, [0x2c5442, 0x3a6650, 0x1c3b2d, 0x4a7a5e]], ['larch', 6, [0x8a9a3a, 0xa0a848, 0x6a7a2e, 0xc0b858]], ['mountain-pine', 1, [0x355e3c, 0x416c46, 0x264a30, 0x557e50]],
  ['beech', 0, [0x5a8a36, 0x6a9a40, 0x44702c, 0x86b056]], ['poplar', 7, [0x6a9a3a, 0x7aaa44, 0x507a2e, 0x96c060]], ['lime', 8, [0x6f9a3c, 0x82aa48, 0x557a2e, 0x9cc05a]],
  ['jungle', 8, [0x568a47, 0x6b9e52, 0x43713c, 0x8cb862]], ['mango', 0, [0x5e9148, 0x72a453, 0x4a763d, 0x96bb60]], ['palm', 2, [0x5a9450, 0x74ac5a, 0x437548, 0x98c26a]], ['shrub', 5, [0x4a7a38, 0x5c8f42, 0x335c2a, 0x7aa850]],
  ['shrub-berry', 5, [0x4d7a36, 0x5f8c40, 0x3a6029, 0xc8485a]], ['shrub-autumn', 5, [0xb84a26, 0xd07030, 0x80321e, 0xe89a48]], ['hibiscus', 5, [0x3f7438, 0x528a42, 0x2c562a, 0xf06a8e]], ['bougainvillea', 5, [0x4a7c3a, 0xc8508e, 0x35602c, 0xe884b4]],
  ['dry-bush', 5, [0x8e955c, 0xa5a46b, 0x747b4f, 0xb4ad7b]], ['cactus', 4, [0x568864, 0x73976b, 0x3c6d50, 0x96a579]], ['rock', 3, [0x8f8f86, 0xa7a498, 0x74786f, 0xb8b2a2]], ['limestone', 3, [0xd2c29b, 0xe6d8b4, 0xab976f, 0xefe5c8]], ['basalt', 3, [0x57504c, 0x69625c, 0x413c3a, 0x7a7168]]]) F.kinds[id] = { shape, palette: palette(leaves) };
const COVER = { lawn: palette([0x7ba844, 0x93bb55, 0x5f8a38, 0xa9c868]), meadow: palette([0x7d9a46, 0x97ad58, 0x64803a, 0xb0bc6c]), forest: palette([0x567f38, 0x6c9444, 0x41642d, 0x82a653]), dune: palette([0xb2b56c, 0xc9c684, 0x939a58, 0xd8d49a]), alpine: palette([0x8c9a56, 0xa3ad68, 0x707f45, 0xb8bd80]),
  fern: palette([0x4a8a3c, 0x64a24a, 0x356a30, 0x84b85c]), pink: palette([0x5f9440, 0xf27ba4, 0x4a7a35, 0xf9a8c4]), white: palette([0x5f9440, 0xf4f1e2, 0x4a7a35, 0xf7dc6a]), gold: palette([0x6a9440, 0xf5c542, 0x507a35, 0xf58f3a]), blue: palette([0x6a9440, 0x7d8cf0, 0x507a35, 0xb59af5]) };
// ---------------------------------------------------------------- placement
const padAt = (x, z, margin) => { for (const pad of O.padsNear(x, z)) if (Math.abs(x - pad.x) < pad.rx + margin && Math.abs(z - pad.z) < pad.rz + margin) return true; return false; };
const blocked = (x, z) => O.roadDistance(x, z) < 14 || O.waterY(x, z) !== null || padAt(x, z, 4);
// the lowest ground under a trunk of radius r: on stepped ground a plant stands in the step, never over its edge
let drop = 0;
const seat = (x, z, r) => { const top = O.h(x, z); let y = top; for (let k = 0; k < 4; k++) y = Math.min(y, O.h(x + (k & 1 ? r : -r), z + (k & 2 ? r : -r))); drop = top - y; return y; };
F.add = (kind, x, z, opts = {}) => {
  const design = F.kinds[kind]; if (!design) throw new Error('Unknown flora kind: ' + kind);
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(opts.scale ?? 1) || (opts.scale ?? 1) <= 0 || !Number.isFinite(opts.rot ?? 0) || !Number.isFinite(opts.y ?? 0)) throw new Error('Invalid flora position/scale');
  if (O.roadDistance(x, z) < 14 || O.waterY(x, z) !== null) return null;
  if (AF.island && AF.island.noFlora && AF.island.noFlora(x, z)) return null;
  const beach = x < -660 && x - O.coastX(z) < 55;
  if (opts.planted !== true && (padAt(x, z, 4) || !beach && O.biome(x, z) === 'farmland' && O.fieldEdge(x, z) > 5 && !(design.shape === 5 && O.fieldMeadow(x, z)))) return null;
  const base = (opts.scale ?? 1) * (design.scale ?? 1), sx = base * (0.85 + hash(x + 109, z) * 0.3), sy = base * (0.85 + hash(x, z + 211) * 0.45), city = W.col(x, z) >= 0; drop = 0;
  const y = opts.y ?? (city ? W.groundY(x, z) : seat(x, z, design.shape === 3 || design.shape === 5 ? 0.6 * base : 0.35) - 0.04), biome = opts.biome ?? O.biome(x, z);
  if (drop > 1.6) return null;   // the lip of a cliff
  const entry = { kind, shape: design.shape, x, y, z, scale: base, sx, sy, rot: opts.rot ?? hash(x * 4, z * 4) * Math.PI * 2, pal: design.palette, biome, planted: !!opts.planted, range: design.shape === 5 ? 145 : design.shape === 3 ? 240 : hash(x + 371, z + 89) < 0.62 ? 0 : 460 };
  const key = Math.floor(x / 64) * 10000 + Math.floor(z / 64); let bucket = buckets.get(key); if (!bucket) { bucket = []; buckets.set(key, bucket); } bucket.push(entry); F.records.push(entry);
  F.stats.total++; F.stats.biomes[biome] = (F.stats.biomes[biome] ?? 0) + 1; revision++;
  if (opts.collide) entry.col = AF.addCollider(x - 0.3, y, z - 0.3, x + 0.3, y + entry.scale * 3, z + 0.3, 'flora-trunk');
  return entry;
};
F.scatter = (kind, { x0, z0, x1, z1, spacing = 12, density = 0.5, seed = 44, ...opts }) => {
  if (!(spacing > 0) || !Number.isFinite(spacing) || ![x0, z0, x1, z1, density].every(Number.isFinite)) throw new Error('Invalid flora scatter');
  let count = 0;
  for (let x = x0; x < x1; x += spacing) for (let z = z0; z < z1; z += spacing) { if (hash(x + seed, z) > density) continue; const px = x + (hash(x, z + seed) - 0.5) * spacing * 0.7, pz = z + (hash(x + seed, z + 7) - 0.5) * spacing * 0.7; if (F.add(kind, px, pz, opts)) count++; }
  return count;
};
// ---------------------------------------------------------------- models: tapered beams. Upward faces carry their slope as the normal
// (02's aBU gradient, bit 6 of aAN), the others the nearest axis; corners are darkened toward the foot of each part (aAN's ao bits).
// Colours -1..-4 are the instance's own palette (main, light, dark, highlight).
const LEAF = -1, LIGHT = -2, DARK = -3, TIP = -4, MARK = [0xfe0101, 0xfe0202, 0xfe0303, 0xfe0404].map((hex) => AF.col(hex, { solid: false }));
class Plant {
  constructor() { this.p = []; this.uv = []; this.pal = []; this.an = []; this.ix = []; this.parts = []; }
  // quad a b c d, facing away from (cx, cy, cz); ao for each corner
  face(a, b, c, d, color, ao, cx, cy, cz, lit = false) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    if (ux * ux + uy * uy + uz * uz < 1e-8) { ux = c[0] - a[0]; uy = c[1] - a[1]; uz = c[2] - a[2]; }
    if (vx * vx + vy * vy + vz * vz < 1e-8) { vx = c[0] - a[0]; vy = c[1] - a[1]; vz = c[2] - a[2]; }
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (nx * ((a[0] + c[0]) / 2 - cx) + ny * ((a[1] + c[1]) / 2 - cy) + nz * ((a[2] + c[2]) / 2 - cz) < 0) { const t = b; b = d; d = t; const s = ao[1]; ao = [ao[0], ao[3], ao[2], s]; nx = -nx; ny = -ny; nz = -nz; }
    const base = this.p.length / 3, slope = lit || ny > 0.4, ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const axis = ax >= ay && ax >= az ? (nx > 0 ? 0 : 1) : ay >= az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5, gx = lit ? 0 : nx / ny, gz = lit ? 0 : nz / ny, quad = [a, b, c, d];
    for (let k = 0; k < 4; k++) {
      const v = quad[k]; this.p.push(v[0], v[1], v[2]); this.pal.push(color); this.an.push(ao[k] * 8 + (slope ? 66 : axis));
      if (slope) this.uv.push(gx, gz); else if (axis < 2) this.uv.push(v[2] * 2, v[1] * 2); else if (axis < 4) this.uv.push(v[0] * 2, v[2] * 2); else this.uv.push(v[0] * 2, v[1] * 2);
    }
    const same = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) < 1e-5;   // (pointed tips are one triangle)
    if (!same(quad[1], quad[2]) && !same(quad[0], quad[1])) this.ix.push(base, base + 1, base + 2); if (!same(quad[2], quad[3]) && !same(quad[3], quad[0])) this.ix.push(base, base + 2, base + 3); return this;
  }
  // beam from A to B: widths / thicknesses at both ends, `turn` about its axis, ends: 1 = cap at B, 2 = cap at A, 3 = both
  beam(A, B, wa, wb, ta, tb, color, { turn = 0, ends = 3, low = 2, high = 3, cap = color } = {}) {
    const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], l = Math.hypot(dx, dy, dz), flat = Math.hypot(dx, dz);
    let sx = 1, sz = 0; if (flat > l * 0.35) { sx = -dz / flat; sz = dx / flat; }
    // s = the horizontal side axis, u = across it
    let ux = -dy * sz / l, uy = (dx * sz - dz * sx) / l, uz = dy * sx / l; if (uy < 0 || flat <= l * 0.35 && uz < 0) { ux = -ux; uy = -uy; uz = -uz; }
    const c = Math.cos(turn), s = Math.sin(turn), px = sx * c + ux * s, py = uy * s, pz = sz * c + uz * s, qx = ux * c - sx * s, qy = uy * c, qz = uz * c - sz * s;
    this.parts.push({ A, d: [dx / l, dy / l, dz / l], l, p: [px, py, pz], q: [qx, qy, qz], wa, wb, ta, tb, color });
    const at = (P, w, t, i, j) => [P[0] + px * w * i / 2 + qx * t * j / 2, P[1] + py * w * i / 2 + qy * t * j / 2, P[2] + pz * w * i / 2 + qz * t * j / 2];
    const a = [at(A, wa, ta, -1, -1), at(A, wa, ta, 1, -1), at(A, wa, ta, 1, 1), at(A, wa, ta, -1, 1)], b = [at(B, wb, tb, -1, -1), at(B, wb, tb, 1, -1), at(B, wb, tb, 1, 1), at(B, wb, tb, -1, 1)];
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, mz = (A[2] + B[2]) / 2, side = [low, low, high, high];
    for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; this.face(a[k], a[n], b[n], b[k], color, side, mx, my, mz); }
    if (ends & 1) this.face(b[0], b[1], b[2], b[3], cap, [high, high, high, high], mx, my, mz); if (ends & 2) this.face(a[0], a[1], a[2], a[3], color, [low, low, low, low], mx, my, mz);
    return this;
  }
  // an upright block centred on (x, z): footprint w -> top, height h
  block(x, y, z, w, h, color, { top = 1, turn = 0, d = w, ...o } = {}) { return this.beam([x, y, z], [x, y + h, z], w, w * top, d, d * top, color, { turn, ...o }); }
  // a leaf strip through points [x, y, z, width] (top faces, and undersides unless told otherwise)
  strip(points, color, under = true, tip = color) {
    for (let i = 1; i < points.length; i++) {
      const A = points[i - 1], B = points[i], dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz) || 1, sx = -dz / l / 2, sz = dx / l / 2, y = (A[1] + B[1]) / 2, last = i === points.length - 1;
      const q = [[A[0] - sx * A[3], A[1], A[2] - sz * A[3]], [A[0] + sx * A[3], A[1], A[2] + sz * A[3]], [B[0] + sx * B[3], B[1], B[2] + sz * B[3]], [B[0] - sx * B[3], B[1], B[2] - sz * B[3]]];
      this.face(q[0], q[1], q[2], q[3], last ? tip : color, [i === 1 ? 2 : 3, i === 1 ? 2 : 3, 3, 3], A[0], y - 9, A[2]);
      if (under) this.face(q[0], q[1], q[2], q[3], DARK, [2, 2, 3, 3], A[0], y + 9, A[2]);
    }
    return this;
  }
  // the same parts as a voxel model: leafy lumps with rounded, ragged edges, lit from above; wood as it is
  *voxels(vs) {
    const S = 13, m = new AF.Model(S * 2, 34, S * 2), leafy = (c) => c < 0, inside = (o, x, y, z, soft) => {
      const rx = x - o.A[0], ry = y - o.A[1], rz = z - o.A[2], a = rx * o.d[0] + ry * o.d[1] + rz * o.d[2], u = a / o.l; if (u < -0.12 || u > 1.12) return 9;
      const w = o.wa + (o.wb - o.wa) * u, t = o.ta + (o.tb - o.ta) * u, p = Math.abs(rx * o.p[0] + ry * o.p[1] + rz * o.p[2]) / Math.max(vs * 0.6, w / 2), q = Math.abs(rx * o.q[0] + ry * o.q[1] + rz * o.q[2]) / Math.max(vs * 0.6, t / 2), v = Math.abs(u - 0.5) * 2;
      return soft ? (p ** 3 + q ** 3 + v ** 4) ** (1 / 3) : Math.max(p, q, v);
    };
    for (let i = 0; i < S * 2; i++) { for (let j = 0; j < 34; j++) for (let k = 0; k < S * 2; k++) {
      const x = (i - S + 0.5) * vs, y = (j + 0.5) * vs, z = (k - S + 0.5) * vs, rag = (AF.hash3(i >> 1, j >> 1, k >> 1) - 0.5) * 0.26; let best = 1.02, color = 0;
      for (const o of this.parts) { const soft = leafy(o.color), d = inside(o, x, y, z, soft) + (soft ? rag : 0); if (d < best) { best = d; color = o.color; } }
      if (color) m.set(i, j, k, color < 0 ? MARK[-color - 1] : color);
    } yield; }
    const g = (x, y, z) => m.get(x, y, z), leaf = (c) => MARK.includes(c), tone = [];
    for (let i = 0; i < m.w; i++) for (let k = 0; k < m.d; k++) for (let j = 0; j < m.h; j++) { const c = g(i, j, k); if (!leaf(c)) continue; const high = !leaf(g(i, j + 1, k)), low = !leaf(g(i, j - 1, k)); if (high) tone.push(i, j, k, c === MARK[1] || c === MARK[3] ? MARK[3] : MARK[1]); else if (low) tone.push(i, j, k, MARK[2]); }
    for (let t = 0; t < tone.length; t += 4) m.set(tone[t], tone[t + 1], tone[t + 2], tone[t + 3]);
    yield; const geo = yield* AF.meshModelG(m, { vs, flat: true }), pal = geo.attributes.aPal, out = new Float32Array(pal.count);
    for (let v = 0; v < out.length; v++) { const slot = MARK.indexOf(pal.getX(v)); out[v] = slot < 0 ? pal.getX(v) : -slot - 1; }
    geo.setAttribute('aPal', new THREE.BufferAttribute(out, 1)); return geo;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('aBU', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aPal', new THREE.BufferAttribute(new Float32Array(this.pal), 1)); g.setAttribute('aAN', new THREE.BufferAttribute(new Uint8Array(this.an), 1)); g.setIndex(this.ix);
    g.computeBoundingBox(); g.computeBoundingSphere(); return g;
  }
}
const bark = (hex) => AF.col(hex, { jitter: 0.5, edge: 0.1, pat: 'none' }), BARK = bark(0x6b5138), BARK_D = bark(0x54402d), PALM = bark(0xa3876a), PALM_D = bark(0x86694d), BIRCH = bark(0xe6e0d2), BIRCH_D = bark(0x6d665c), NUT = bark(0x5d4227);
const cloud = (m, x, y, z, w, h, color, turn, top) => { m.block(x, y - h / 2, z, w, h, color, { turn, low: 2, cap: top }); m.block(x, y - h * 0.68, z, w * 0.72, h * 1.36, color, { turn: turn + 0.785, low: 2, cap: top }); };
// lod: 0 near, 1 mid, 2 far
const DESIGN = {
  0(m, lod) {   // round: maples, beech, mango (11 m tall, 9 m wide)
    m.block(0, 0, 0, lod ? 0.7 : 0.9, lod === 2 ? 5 : 4.2, BARK, { top: 0.7, ends: 0 });
    if (lod === 2) { m.block(0, 3.6, 0, 7.2, 4.4, LEAF, { turn: 0.4, cap: LIGHT, low: 1, ends: 1 }); m.block(0, 5.4, 0, 5, 4.6, LIGHT, { turn: 1.15, top: 0.7, cap: TIP, ends: 1 }); return; }
    if (!lod) for (const [a, r, y] of [[0.4, 2, 5.4], [2.5, 2.1, 5.8], [4.5, 1.9, 5.2]]) m.beam([0, 3.2, 0], [Math.cos(a) * r, y, Math.sin(a) * r], 0.4, 0.3, 0.4, 0.3, BARK_D, { ends: 0 });
    const ring = lod ? [[0.3, 2.4, 5.2], [1.9, 2.3, 5.9], [3.4, 2.5, 5.1], [4.9, 2.3, 5.7]] : [[0.2, 2.6, 5], [1.45, 2.4, 5.9], [2.7, 2.7, 5.1], [3.95, 2.4, 6], [5.2, 2.6, 5.2]];
    ring.forEach(([a, r, y], k) => { const x = Math.cos(a) * r, z = Math.sin(a) * r; if (lod) m.block(x, y - 1.5, z, 4.2, 3.1, k & 1 ? LEAF : DARK, { turn: a, cap: k & 1 ? LIGHT : LEAF, low: 1, top: 0.86 }); else cloud(m, x, y, z, 3.7, 2.4, k & 1 ? LEAF : DARK, a, k & 1 ? LIGHT : LEAF); });
    if (lod) m.block(0, 5.4, 0, 4.8, 4.8, LIGHT, { turn: 0.7, top: 0.72, cap: TIP, low: 2 }); else { cloud(m, 0.2, 7.6, -0.1, 4.6, 2.6, LIGHT, 0.5, LIGHT); cloud(m, -0.3, 9.2, 0.3, 2.8, 1.8, LIGHT, 0.2, TIP); }
  },
  8(m, lod) {   // spread: elm, oak, jungle trees: a tall trunk under a wide flat-topped canopy in two storeys (13 m, 12 m wide)
    m.block(0, 0, 0, lod ? 0.9 : 1.3, lod === 2 ? 7 : 5.6, BARK, { top: 0.6, ends: 0 });
    if (lod === 2) { m.block(0, 5.6, 0, 9.4, 3, LEAF, { turn: 0.5, cap: LIGHT, low: 1, ends: 1 }); m.block(0.3, 7.6, 0, 6.4, 3.2, LIGHT, { turn: 1.2, top: 0.75, cap: TIP, ends: 1 }); return; }
    if (!lod) { for (const [a, r, y] of [[0.2, 3.2, 7.4], [1.8, 3, 7], [3.4, 3.3, 7.6], [5, 3, 7.2]]) m.beam([0, 4.4, 0], [Math.cos(a) * r, y, Math.sin(a) * r], 0.5, 0.32, 0.5, 0.32, BARK_D, { ends: 0 }); for (const a of [0.6, 2.7, 4.8]) m.beam([0, 0.9, 0], [Math.cos(a) * 1.3, -0.2, Math.sin(a) * 1.3], 0.5, 0.3, 0.6, 0.3, BARK, { ends: 0 }); }
    const ring = lod ? [[0.2, 3.3, 6.9], [1.5, 3.1, 7.6], [2.8, 3.4, 7], [4, 3.2, 7.7], [5.2, 3.3, 7.1]] : [[0.1, 3.5, 6.9], [1.15, 3.2, 7.7], [2.25, 3.6, 7], [3.3, 3.3, 7.8], [4.35, 3.5, 7], [5.35, 3.2, 7.5]];
    ring.forEach(([a, r, y], k) => { const x = Math.cos(a) * r, z = Math.sin(a) * r; if (lod) m.block(x, y - 1.2, z, 4.5, 2.5, k & 1 ? LEAF : DARK, { turn: a, cap: k & 1 ? LIGHT : LEAF, low: 1, top: 0.88 }); else { m.block(x, y - 1, z, 4.3, 2, k & 1 ? LEAF : DARK, { turn: a, low: 2, cap: k & 1 ? LIGHT : LEAF }); m.block(x, y - 1.35, z, 3.1, 2.8, k & 1 ? LEAF : DARK, { turn: a + 0.785, low: 2, cap: k & 1 ? LIGHT : LEAF }); } });
    if (lod) m.block(0, 7.4, 0, 5.6, 3, LIGHT, { turn: 0.7, top: 0.75, cap: TIP, low: 2 }); else { cloud(m, 0.4, 9.2, 0.3, 5.2, 1.9, LIGHT, 0.3, LIGHT); cloud(m, -0.6, 10.5, -0.4, 3.2, 1.5, LIGHT, 0.9, TIP); }
  },
  6(m, lod) {   // cone: spruce, fir (15 m, 6.5 m wide)
    m.block(0, 0, 0, 0.7, lod === 2 ? 3 : 2.6, BARK_D, { ends: 0 });
    const tiers = lod === 2 ? 2 : lod ? 4 : 6, y0 = 2.2, H = 12.9;
    for (let k = 0; k < tiers; k++) {
      const u = k / tiers, y = y0 + H * (1 - (1 - u) ** 1.12), h = H / tiers * (lod === 2 ? 1.25 : 1.55) * (1 - u * 0.25), w = 6.4 * (1 - u) ** 0.85 + 0.5, last = k === tiers - 1, color = k < tiers * 0.34 ? DARK : last ? LIGHT : LEAF;
      m.block(0, y, 0, w, h, color, { top: last ? 0.06 : 0.42, turn: k * 0.4, low: 1, ends: lod === 2 ? 0 : 2 }); if (!lod) m.block(0, y + 0.12, 0, w * 0.93, h * 0.95, color, { top: last ? 0.06 : 0.42, turn: k * 0.4 + 0.785, low: 1, ends: 2 });
    }
  },
  1(m, lod) {   // pine: a bare trunk with flat, open storeys (16 m)
    m.block(0, 0, 0, lod ? 0.6 : 0.75, lod === 2 ? 11 : 13.5, BARK, { top: 0.45, ends: 0 });
    const tiers = lod === 2 ? [[5.8, 6, 3.4], [10.2, 4.2, 4.6]] : lod ? [[5.4, 6.4, 1.8], [8.2, 5.4, 1.8], [10.8, 4.2, 1.8], [13, 2.6, 2.4]] : [[4.6, 5.6, 1.1], [6.6, 6.4, 1.2], [8.6, 5.4, 1.2], [10.5, 4.4, 1.2], [12.2, 3.3, 1.2], [13.7, 2.1, 1.9]];
    tiers.forEach(([y, w, h], k) => { const last = k === tiers.length - 1, x = lod === 2 ? 0 : Math.cos(k * 2.4) * 0.5, z = lod === 2 ? 0 : Math.sin(k * 2.4) * 0.5, color = k < 2 && !last ? DARK : last ? LIGHT : LEAF; m.block(x, y, z, w, h, color, { top: last ? 0.35 : 0.6, turn: k * 0.55, low: 1, cap: last ? TIP : LEAF, ends: lod === 2 ? 1 : 3 }); if (!lod) m.block(x, y + 0.1, z, w * 0.8, h * 1.15, color, { top: 0.55, turn: k * 0.55 + 0.785, low: 1, cap: last ? TIP : LIGHT }); });
  },
  7(m, lod) {   // column: birch, poplar, aspen (13 m, 5 m wide)
    const stems = lod ? [[0, 0]] : [[-0.25, 0], [0.45, 0.3]]; stems.forEach(([x, z], k) => { m.beam([x, 0, z], [x * 2.2, 5.5, z * 2.2], 0.42, 0.3, 0.42, 0.3, BIRCH, { ends: 0 }); if (!lod) for (const y of [1.2, 2.6, 3.7]) m.block(x * (1 + y * 0.22), y + k * 0.4, z * (1 + y * 0.22), 0.44, 0.16, BIRCH_D, { ends: 0 }); });
    const parts = lod === 2 ? [[3.2, 3.8, 5.2], [7.6, 3, 5]] : lod ? [[3, 3.6, 3.6], [6, 4, 3.4], [9, 2.8, 3.6]] : [[3, 3, 2.6], [5, 4, 2.6], [7.1, 3.8, 2.4], [9, 3, 2.2], [10.8, 1.9, 2.2]];
    parts.forEach(([y, w, h], k) => { const last = k === parts.length - 1, x = lod === 2 ? 0 : Math.cos(k * 2.6) * 0.35, z = lod === 2 ? 0 : Math.sin(k * 2.6) * 0.35; m.block(x, y, z, w, h, k === 0 ? DARK : last ? LIGHT : LEAF, { turn: k * 0.7, top: last ? 0.5 : 0.92, low: 1, cap: last ? TIP : LIGHT, ends: lod === 2 ? 1 : 3 }); if (!lod) m.block(x, y - 0.25, z, w * 0.74, h * 1.2, k === 0 ? DARK : LEAF, { turn: k * 0.7 + 0.785, top: 0.9, low: 1, cap: last ? TIP : LIGHT }); });
  },
  2(m, lod) {   // palm: a slim curved trunk and drooping fronds (9.5 m)
    const H = 8.4, bend = (u) => [1.5 * u * u, u * H, 0.25 * Math.sin(u * 3)], n = lod === 2 ? 1 : lod ? 2 : 5, top = bend(1);
    for (let k = 0; k < n; k++) { const w = (u) => 0.5 - 0.2 * u + (u < 0.05 ? 0.22 : 0); m.beam(bend(k / n), bend((k + 1) / n), w(k / n), w((k + 1) / n) * (lod ? 1 : 0.92), w(k / n), w((k + 1) / n) * (lod ? 1 : 0.92), k & 1 ? PALM_D : PALM, { ends: 0, low: k ? 3 : 2 }); }
    const fronds = lod === 2 ? 5 : lod ? 7 : 10;
    for (let k = 0; k < fronds; k++) {
      const a = k / fronds * Math.PI * 2 + (k & 1 ? 0.16 : 0), lift = lod === 2 ? 0.5 : k % 3 === 0 ? 1 : k % 3 === 1 ? 0.35 : -0.2, R = lod === 2 ? 3.6 : 3.3 + (k % 3) * 0.28, c = Math.cos(a), s = Math.sin(a), at = (r, y, w) => [top[0] + c * r, top[1] + y, top[2] + s * r, w];
      const color = lift > 0.6 ? LIGHT : lift > 0 ? LEAF : DARK;
      if (lod === 2) m.strip([at(0.1, 0.1, 0.9), at(R * 0.6, 0.35, 1.5), at(R, -1.3, 0)], color, false);
      else if (lod) m.strip([at(0.1, 0.05, 0.6), at(R * 0.5, 0.45 + lift * 0.5, 1.05), at(R, -0.9 + lift * 0.7, 0)], color, true, color);
      else m.strip([at(0.1, 0.05, 0.42), at(R * 0.34, 0.5 + lift * 0.45, 0.95), at(R * 0.7, 0.3 + lift * 0.5, 0.9), at(R, -0.95 + lift * 0.75, 0)], color, true, lift > 0.6 ? TIP : LIGHT);
    }
    if (!lod) { m.block(top[0], top[1] - 0.35, top[2], 0.62, 0.62, PALM_D, { turn: 0.5 }); for (const a of [0.5, 2.6, 4.6]) m.block(top[0] + Math.cos(a) * 0.38, top[1] - 0.52, top[2] + Math.sin(a) * 0.38, 0.32, 0.36, NUT, { turn: a }); }
  },
  5(m, lod) {   // shrub (1.2 m): a dome of small blocks with blossoms on it
    if (lod) { m.block(0, -0.1, 0, 1.5, 0.75, LEAF, { turn: 0.4, cap: LIGHT, low: 1, ends: 1 }); m.block(0.05, 0.4, 0, 0.95, 0.7, LIGHT, { turn: 1.1, top: 0.8, ends: 1 }); return; }
    for (const [x, y, z, w, h, c, t] of [[0, -0.1, 0, 1.15, 0.7, DARK, 0.2], [0.42, -0.05, 0.22, 0.7, 0.6, LEAF, 0.9], [-0.46, -0.05, 0.12, 0.66, 0.7, LEAF, 1.5], [0.06, -0.05, -0.48, 0.72, 0.64, DARK, 0.5], [-0.12, -0.05, 0.5, 0.62, 0.52, LEAF, 2.2], [0.12, 0.42, 0.02, 0.8, 0.55, LIGHT, 0.7], [-0.2, 0.5, -0.12, 0.6, 0.62, LIGHT, 1.3]]) m.block(x, y, z, w, h, c, { turn: t, top: 0.84, low: 1, cap: c === DARK ? LEAF : LIGHT, ends: 1 });
    for (const [x, y, z] of [[0.42, 0.55, 0.3], [-0.5, 0.62, 0.16], [0.16, 0.95, 0.12], [-0.24, 1.1, -0.1], [-0.1, 0.46, 0.55], [0.1, 0.58, -0.5]]) m.block(x, y, z, 0.17, 0.12, TIP, { turn: x * 3, ends: 1 });
  },
  3(m) {   // rock (2.4 m wide)
    m.block(0, -0.4, 0, 2.6, 1.3, LEAF, { top: 0.78, turn: 0.3, d: 2.1, low: 1, cap: LIGHT, ends: 1 }); m.block(0.35, -0.2, -0.2, 1.7, 1.9, LEAF, { top: 0.62, turn: 1, low: 1, cap: TIP, ends: 1 }); m.block(-0.95, -0.4, 0.7, 1.1, 0.95, DARK, { top: 0.75, turn: 0.7, low: 1, cap: LEAF, ends: 1 });
  },
  4(m) {   // cactus (4.2 m)
    m.block(0, 0, 0, 0.62, 4.2, LEAF, { top: 0.86, turn: 0.2, cap: TIP, ends: 1 });
    for (const [a, y, r, h] of [[0.4, 1.4, 0.95, 1.7], [3.4, 2, 0.85, 1.3]]) { const x = Math.cos(a) * r, z = Math.sin(a) * r; m.beam([0, y, 0], [x, y, z], 0.42, 0.42, 0.42, 0.42, DARK, { ends: 1 }); m.block(x, y - 0.2, z, 0.46, h, LEAF, { top: 0.85, turn: a, cap: TIP, ends: 1 }); }
  },
  9(m) {   // a tuft of grass: five blades, lit like the ground they grow from
    for (let k = 0; k < 5; k++) { const a = k * 1.32, c = Math.cos(a), s = Math.sin(a), h = 0.36 + (k * 7 % 5) * 0.07, w = 0.055, r = 0.05 + (k % 3) * 0.05, x = c * r, z = s * r, x1 = c * (r + 0.13), z1 = s * (r + 0.13), q = [[x - s * w, -0.03, z + c * w], [x + s * w, -0.03, z - c * w], [x1, h, z1], [x1, h, z1]], color = k & 1 ? LEAF : LIGHT; m.face(q[0], q[1], q[2], q[3], color, [1, 1, 3, 3], x + c * 9, 0, z + s * 9, true); m.face(q[0], q[1], q[2], q[3], color, [1, 1, 3, 3], x - c * 9, 0, z - s * 9, true); }
  },
  10(m) {   // a fern: six arching fronds
    for (let k = 0; k < 6; k++) { const a = k * 1.047 + (k & 1) * 0.2, c = Math.cos(a), s = Math.sin(a), R = 0.95 + (k % 3) * 0.14, at = (r, y, w) => [c * r, y, s * r, w]; m.strip([at(0.03, 0.05, 0.1), at(R * 0.5, 0.52 + (k & 1) * 0.12, 0.34), at(R, 0.2, 0)], k & 1 ? LEAF : LIGHT, false, k & 1 ? LIGHT : TIP); }
  },
  11(m) {   // flowers: three blossoms over a few leaves
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4, x = Math.cos(a) * 0.17, z = Math.sin(a) * 0.17, h = 0.3 + k * 0.08; m.block(x, h, z, 0.15, 0.1, k === 1 ? TIP : LIGHT, { turn: a, ends: 1 }); m.beam([x * 0.3, 0, z * 0.3], [x, h, z], 0.03, 0.03, 0.03, 0.03, DARK, { ends: 0 }); }
  },
};
// the one flora shader: 02's instanced voxel program + the instance palette, the LOD bands, the shrinking end of range and wind.
// floraBand = the distances this level of detail shows between; per instance floraInfo = range (0 = none), crown radius, crown height
const VERT = `attribute vec4 floraPalette; attribute vec3 floraInfo; uniform vec3 floraA; uniform vec3 floraB; uniform float floraK; uniform vec2 floraBand; uniform float floraSway; uniform float uAfTime; varying float floraV;
`;
const BODY = `#include <begin_vertex>
{
  vec3 fO = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz; float fA = distance(fO, floraA), fB = distance(fO, floraB);
  float wA = step(floraBand.x, fA) * (1. - step(floraBand.y, fA)), wB = step(floraBand.x, fB) * (1. - step(floraBand.y, fB));
  floraV = wB > .5 ? mix(wA, 1., floraK) : -(wA * (1. - floraK));
  // a crown the view is inside of is left out (dithered only at its very edge)
  vec3 fC = cameraPosition - fO; float fIn = floraInfo.y > 0. ? smoothstep(1., 1.25, max(length(fC.xz) / floraInfo.y, abs(fC.y - floraInfo.z) / (floraInfo.z * .95))) : 1.; if (fIn < 1. && floraV > 0.) floraV = min(floraV, fIn);
  float fS = abs(floraV) < .001 ? 0. : floraInfo.x > 0. ? 1. - smoothstep(floraInfo.x * .78, floraInfo.x, distance(fO, cameraPosition)) : 1.;
  float fW = floraSway * position.y; transformed.x += sin(uAfTime * 1.3 + fO.x * .21 + fO.z * .17 + position.y * .2) * fW; transformed.z += cos(uAfTime * 1.05 + fO.z * .23 + position.x * .3) * fW;
  transformed *= fS;
}`;
const FRAG = `#include <clipping_planes_fragment>
{ if (abs(floraV) < .999) { float fD = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (floraV > 0. ? fD >= floraV : fD < 1. + floraV) discard; } }`;
function material(name, sway) {
  const mat = AF.mat.patchVoxel(AF.mat.voxelInst.clone(), 'flora'), compile = mat.onBeforeCompile, band = { value: new THREE.Vector2(0, 1e9) };
  mat.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer); Object.assign(shader.uniforms, uniforms, { floraBand: band, floraSway: { value: sway } });
    shader.vertexShader = VERT + shader.vertexShader.replace('vec2 pUV =', 'float floraPal = aPal < -3.5 ? floraPalette.w : aPal < -2.5 ? floraPalette.z : aPal < -1.5 ? floraPalette.y : aPal < -0.5 ? floraPalette.x : aPal;\nvec2 pUV =').replace('mod(aPal,', 'mod(floraPal,').replace('floor(aPal /', 'floor(floraPal /').replace('#include <begin_vertex>', BODY);
    shader.fragmentShader = 'varying float floraV;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', FRAG);
  };
  mat.customProgramCacheKey = () => 'flora-v3'; mat.name = 'flora-' + name; mat.userData.band = band; return mat;
}
// [shapes drawn, level of detail, model, band, capacity]
const PLAN = [
  ...[0, 1, 2, 6, 7, 8].flatMap((shape) => [[[shape], 'near', shape, 'near', 700], [[shape], 'mid', shape, 'mid', 1800]]),
  [[0], 'far', 0, 'far', 2600], [[8], 'far', 8, 'far', 2600], [[1, 6], 'far', 6, 'far', 6000], [[7], 'far', 7, 'far', 2600], [[2], 'far', 2, 'far', 1600],
  [[5], 'near', 5, 'shrub', 700], [[5], 'far', 5, 'shrubFar', 1800], [[3], 'single', 3, 'all', 1600], [[4], 'single', 4, 'all', 900],
  [[9], 'cover', 9, 'cover', 1400], [[10], 'cover', 10, 'cover', 700], [[11], 'cover', 11, 'cover', 500],
];
const materials = {};
function* models() {
  for (const [name, sway] of [['near', 0.0045], ['mid', 0.0045], ['far', 0.0045], ['shrub', 0.012], ['shrubFar', 0.012], ['all', 0], ['cover', 0.09]]) materials[name] = material(name, sway);
  const depth = AF.mat.depthInst.clone();
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'uniform vec3 floraB; uniform float floraShadow;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed *= 1. - step(floraShadow, distance((modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz, floraB));');
  };
  depth.customProgramCacheKey = () => 'flora-depth3';
  for (let shape = 0; shape < 12; shape++) slots[shape] = { near: null, mid: null, far: null, single: null, cover: null };
  for (const [shapes, lod, model, band, capacity] of PLAN) {
    const plant = new Plant(); DESIGN[model](plant, lod === 'mid' ? 1 : lod === 'far' ? model === 5 ? 1 : 2 : 0); const geo = lod === 'near' && model !== 2 && model !== 5 ? yield* plant.voxels(model === 8 ? 0.65 : model === 6 || model === 0 ? 0.55 : 0.5) : plant.geometry(); yield;
    const pal = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4), info = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3); pal.setUsage(THREE.DynamicDrawUsage); info.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('floraPalette', pal); geo.setAttribute('floraInfo', info);
    const im = new THREE.InstancedMesh(geo, materials[band], capacity); im.name = 'flora-' + model + '-' + lod; im.count = 0; im.frustumCulled = false; im.castShadow = lod === 'near' && model !== 5; im.receiveShadow = true; im.customDepthMaterial = depth; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.layers.set(31); group.add(im); F.meshes.push(im);
    const batch = { lod, mesh: im, capacity, write: 0, tris: geo.index.count / 3, stageMat: new Float32Array(capacity * 16), stagePal: new Float32Array(capacity * 4), stageInfo: new Float32Array(capacity * 3) }; batches.push(batch);
    for (const shape of shapes) slots[shape][lod] = batch;
    yield;
  }
  F.stats.models = Object.fromEntries(batches.map((batch) => [batch.mesh.name, batch.tris]));
}
// ---------------------------------------------------------------- the boot scatter
function* generate() {
  F.stats.phase = 'models';
  yield* models();
  F.stats.phase = 'scatter';
  const choices = ['maple-scarlet', 'maple-orange', 'maple-gold', 'elm-green', 'maple-turning', 'birch', 'oak', 'beech', 'poplar', 'lime', 'red-oak', 'aspen'], conifers = ['pine', 'spruce', 'fir', 'mountain-pine', 'larch', 'spruce'], upland = ['beech', 'birch', 'aspen', 'elm-green', 'poplar', 'lime', 'maple-turning'], shrubs = ['shrub', 'shrub', 'shrub-berry', 'shrub-autumn'];
  for (let x = -1280; x < 1080; x += 7) { for (let z = -1150; z < 270; z += 7) {
    const px = x + (hash(x, z + 11) - 0.5) * 5, pz = z + (hash(x + 13, z) - 0.5) * 5;
    yield;
    if (W.col(px, pz) >= 0 || blocked(px, pz)) continue;
    const biome = O.biome(px, pz), height = O.h(px, pz); if (height < 3) continue;
    const slope = Math.max(Math.abs(O.h(px + 4, pz) - O.h(px - 4, pz)), Math.abs(O.h(px, pz + 4) - O.h(px, pz - 4))) / 8;
    const rnd = hash(x + 991, z), beach = px < -660 && px - O.coastX(pz) < 55;
    // palms stand in groves behind the beach, with open sand between them
    if (beach) { const grove = smooth(0.42, 0.62, noise(px * 0.03 + 9, pz * 0.03)); if (rnd < grove * 0.62) F.add('palm', px, pz, { scale: 0.7 + hash(x, z + 83) * 0.4, biome: 'beach' }); else if (rnd > 0.86) F.add('shrub', px, pz, { scale: 0.65, biome: 'beach' }); continue; }
    if (biome === 'desert') { if (rnd < 0.1 && slope < 0.6) F.add('cactus', px, pz, { scale: 0.8 + hash(x + 4, z) * 0.6, biome }); else if (rnd < 0.36 && noise(px * 0.04, pz * 0.04) > 0.4) F.add('dry-bush', px, pz, { scale: 0.6 + hash(x, z + 98) * 0.7, biome }); else if (rnd > 0.93) F.add('rock', px, pz, { scale: 0.35 + hash(x, z + 98) * 0.6, biome }); continue; }
    let density = biome === 'farmland' ? (O.fieldEdge(px, pz) < 4.5 ? 0.68 : 0) : O.forestDensity(px, pz) * 0.9 + (height < 78 ? 0.035 : 0);
    // mountains: clumped conifer stands on the slopes up to the tree line, open meadows between them
    if (biome === 'range' || biome === 'valley') density = 0.5 * smooth(0.24, 0.5, noise(px * 0.018 + 5, pz * 0.018 - 3)) * (1 - smooth(92, 128, height));
    const shrub = shrubs[Math.floor(hash(x + 3, z + 71) * shrubs.length)];
    if (biome === 'jungle') { if (height < 110 && slope < 1.3 && rnd < density) F.add(hash(x + 17, z) < 0.4 ? 'palm' : 'jungle', px, pz, { scale: 0.95 + hash(x + 4, z) * 0.55, biome }); else if (slope < 1.1 && rnd < density + 0.3) F.add(hash(x + 5, z) < 0.2 ? 'hibiscus' : 'shrub', px, pz, { scale: 0.9 + hash(x, z + 39) * 0.6, biome }); continue; }
    if (biome === 'farmland' && O.fieldMeadow(px, pz) && rnd < 0.035 && slope < 0.5) { F.add('shrub', px, pz, { scale: 0.6, biome }); continue; }
    const mountain = biome === 'range' || biome === 'valley';
    if ((mountain ? height < 128 && slope < 1.7 : height < 118 && slope < 1.1) && rnd < density) {
      const conifer = biome === 'range' && hash(x + 91, z) > 0.12 || biome === 'valley' && height > 40 && hash(x + 91, z) > 0.35, pick = hash(x, z + 55);
      F.add(biome === 'farmland' && rnd > 0.32 ? shrub : conifer ? conifers[Math.floor(pick * conifers.length)] : mountain ? upland[Math.floor(pick * upland.length)] : choices[Math.floor(pick * choices.length)], px, pz, { scale: (0.7 + hash(x + 4, z) * 0.6) * (mountain ? 1 - 0.35 * smooth(80, 128, height) : 1), biome });
    } else if (height < 100 && slope < 0.7 && biome !== 'farmland' && rnd < density + 0.13) F.add(shrub, px, pz, { scale: 0.6 + hash(x, z + 39) * 0.6, biome });
    else if ((biome === 'range' && (height > 48 || slope > 0.25) || biome === 'forest' || biome === 'valley') && rnd > 0.925) F.add('rock', px, pz, { scale: 0.45 + hash(x, z + 98) * 1.3, biome });
  } yield; }
  F.stats.phase = 'islands';
  // Serena Isle: palm groves along the back of the beaches and through the lawns, a jungle of broad crowns and palms up the flanks, scrub
  // and rocks on the cinder slopes, boulders at the cliffs' feet; paths, the strip, the resort lawn and the crater trail stay clear
  const isle = AF.PLAN.world.island, strip = isle.airstrip, R = isle.resort;
  for (let x = isle.cx - isle.rx * 1.12; x < isle.cx + isle.rx * 1.12; x += 6) for (let z = isle.cz - isle.rz * 1.12; z < isle.cz + isle.rz * 1.12; z += 6) {
    yield;
    const px = x + (hash(x, z + 5) - 0.5) * 5, pz = z + (hash(x + 9, z) - 0.5) * 5, height = O.h(px, pz);
    if (height < 0.9 || height > 40 || Math.abs(pz - strip.z) < strip.w / 2 + 12 && px > strip.x0 - 24 && px < strip.x1 + 24 || blocked(px, pz) || O.pathD(px, pz) < 2.4 || (px - R.x) ** 2 + (pz - R.z) ** 2 < (R.r + 4) ** 2) continue;
    const rnd = hash(x + 47, z), size = hash(x, z + 38), grove = noise(px * 0.032 + 5, pz * 0.032 - 8), slope = (Math.abs(O.h(px + 2, pz) - O.h(px - 2, pz)) + Math.abs(O.h(px, pz + 2) - O.h(px, pz - 2))) / 4, o = (k) => ({ scale: k, biome: 'island' });
    const top = O.topIndex(px, pz, height), stone = top >= 77 && top <= 83;
    if (stone || slope > 1.5) { if (rnd < 0.12 && slope < 2.4) F.add(top < 82 && px > isle.cx ? 'limestone' : 'basalt', px, pz, o(0.4 + size * 0.7)); continue; }
    if (height < 4.6) { const back = smooth(1.2, 2.4, height); if (rnd < back * smooth(0.4, 0.58, grove) * 0.75) F.add('palm', px, pz, o(0.72 + size * 0.5)); else if (rnd > 0.955 && height > 2) F.add('hibiscus', px, pz, o(0.8 + size * 0.4)); else if (rnd > 0.93 && height > 1.4) F.add('limestone', px, pz, o(0.25 + size * 0.35)); continue; }
    if (height < 26) {
      const lush = smooth(5, 12, height), wood = smooth(0.38, 0.6, grove) * (0.45 + 0.35 * lush);
      if (rnd < wood) { const pick = hash(x + 31, z + 3); F.add(pick < 0.34 ? 'palm' : pick < 0.78 ? 'jungle' : 'mango', px, pz, o((pick < 0.34 ? 0.85 : 0.62) + size * 0.42)); }
      else if (rnd < wood + 0.1 + 0.12 * lush) F.add(size < 0.18 ? 'hibiscus' : size < 0.26 ? 'bougainvillea' : 'shrub', px, pz, o(0.65 + size * 0.7));
      continue;
    }
    if (rnd < 0.12) F.add('dry-bush', px, pz, o(0.6 + size * 0.5)); else if (rnd < 0.19) F.add('basalt', px, pz, o(0.4 + size * 0.7)); else if (rnd < 0.24 && height < 31) F.add('palm', px, pz, o(0.55 + size * 0.2));
  }
  // Corsair Key: palms along the beach and the lowland, broad crowns and flowering shrubs on the hill; never on the strip or the pads
  const key = AF.PLAN.world.key;
  if (key) for (let x = key.cx - key.rx * 1.1; x < key.cx + key.rx * 1.1; x += 6) for (let z = key.cz - key.rz * 1.1; z < key.cz + key.rz * 1.1; z += 6) {
    yield;
    const px = x + (hash(x, z + 5) - 0.5) * 5, pz = z + (hash(x + 9, z) - 0.5) * 5, height = O.h(px, pz), ks = key.airstrip;
    if (height < 1.2 || Math.abs(pz - ks.z) < ks.w / 2 + 10 && px > ks.x0 - 20 && px < ks.x1 + 20 || blocked(px, pz) || O.pathD(px, pz) < 2.4) continue;
    const rnd = hash(x + 53, z), size = hash(x, z + 31), grove = smooth(0.36, 0.56, noise(px * 0.035 - 4, pz * 0.035 + 7)), o = (k) => ({ scale: k, biome: 'island' });
    if (height < 4.5) { if (rnd < grove * 0.55) F.add('palm', px, pz, o(0.7 + size * 0.5)); else if (rnd > 0.94) F.add(size > 0.5 ? 'hibiscus' : 'limestone', px, pz, o(0.35 + size * 0.5)); }
    else if (rnd < 0.12 + grove * 0.12) F.add('palm', px, pz, o(0.8 + size * 0.4)); else if (rnd < 0.36) F.add(size < 0.6 ? 'mango' : 'jungle', px, pz, o(0.55 + size * 0.35)); else if (rnd < 0.52) F.add(size < 0.35 ? 'bougainvillea' : 'shrub', px, pz, o(0.8 + size * 0.5));
  }
  F.stats.generated = true;
}
// ---------------------------------------------------------------- ground cover: dealt from the ground's own colour, chunk by chunk
const CHUNK = 16, CELL = 1.45, STRIDE = 7, chunks = new Map();
let pass = 0;
function coverChunk(ix, iz) {
  const key = ix * 100000 + iz; let list = chunks.get(key); if (list) { list.used = pass; return list; }
  const out = [];
  if (W.col(ix * CHUNK + 8, iz * CHUNK + 8) < 0) for (let i = 0; i < 11; i++) for (let k = 0; k < 11; k++) {
    const gx = ix * 11 + i, gz = iz * 11 + k, r = hash(gx, gz + 17), x = ix * CHUNK + (i + hash(gx + 7, gz)) * CELL, z = iz * CHUNK + (k + hash(gx, gz + 7)) * CELL; if (r > 0.62 || W.col(x, z) >= 0) continue;
    const y = O.h(x, z); if (y < 1.2) continue;
    const top = O.topIndex(x, z, y), size = 0.75 + hash(gx + 3, gz + 5) * 0.6, clump = noise(x * 0.09 + 3, z * 0.09 - 8), bloom = noise(x * 0.05 - 20, z * 0.05 + 12); let shape = -1, pal = null;
    if (top >= 61 && top <= 64) { if (bloom > 0.66 && r < 0.3) { shape = 11; pal = bloom > 0.76 ? COVER.pink : hash(ix, iz) < 0.5 ? COVER.white : COVER.gold; } else if (r < clump * 0.8) { shape = 9; pal = top > 62 ? COVER.forest : COVER.lawn; } else if (top === 64 && r < 0.5) { shape = 10; pal = COVER.fern; } }
    else if (top === 65 || top === 66) { if (r < 0.34) { shape = 10; pal = COVER.fern; } else if (r < 0.5) { shape = 9; pal = COVER.forest; } }
    else if (top === 59 || top === 60 || top === 68) { if (r < 0.2 + clump * 0.3) { shape = 9; pal = COVER.dune; } }
    else if (top === 1 || top === 40 || top === 41 || top === 23) { if (r < clump * 0.6) { shape = r < 0.16 ? 10 : 9; pal = shape === 10 ? COVER.fern : COVER.forest; } else if (bloom > 0.74 && r < 0.4) { shape = 11; pal = COVER.white; } }
    else if (top === 15 || top === 16 || top === 45 || top === 46 || top === 0 || top === 109) { if (bloom > 0.68 && r < 0.34) { shape = 11; pal = bloom > 0.78 ? COVER.blue : COVER.gold; } else if (r < clump * 0.75) { shape = 9; pal = COVER.meadow; } }
    else if (top === 103 || top === 104) { if (r < clump * 0.5) { shape = 9; pal = COVER.alpine; } else if (bloom > 0.72 && r < 0.4) { shape = 11; pal = COVER.blue; } }
    if (shape < 0 || padAt(x, z, 0.4) || z > 300 && AF.island && AF.island.noFlora(x, z) || AF.boxBlocked(x, y + 0.06, z, 0.12, 0.3)) continue;
    out.push(shape, x, y, z, size, r * 40, 0); out[out.length - 1] = pal;
  }
  list = { n: out.length / STRIDE, data: out, used: pass }; chunks.set(key, list);
  if (chunks.size > 220) { const old = [...chunks.entries()].sort((a, b) => a[1].used - b[1].used); for (let k = 0; k < 60; k++) chunks.delete(old[k][0]); }
  return list;
}
// ---------------------------------------------------------------- selection
const CROWN = [[4.6, 6.6], [3.8, 9], [0, 0], [1.3, 0.8], [0, 0], [0, 0], [4.2, 6.4], [2.9, 7], [6, 7.8]];   // crown radius, height of its middle
function put(batch, x, y, z, sx, sy, rot, pal, range, radius, middle) {
  if (batch.write >= batch.capacity) return; const index = batch.write++;
  position.set(x, y, z); rotation.setFromAxisAngle(up, rot); scale.set(sx, sy, sx); matrix.compose(position, rotation, scale);
  matrix.toArray(batch.stageMat, index * 16); batch.stagePal.set(pal, index * 4); const o = index * 3; batch.stageInfo[o] = range; batch.stageInfo[o + 1] = radius; batch.stageInfo[o + 2] = middle;
}
const putEntry = (batch, e) => { const crown = CROWN[e.shape]; put(batch, e.x, e.y, e.z, e.sx, e.sy, e.rot, e.pal, e.range || far, crown[0] * e.sx, crown[1] * e.sy); };
function upload(attr, count) { attr.clearUpdateRanges(); attr.addUpdateRange(0, Math.max(1, count) * attr.itemSize); attr.needsUpdate = true; }
let far = 800;
function* select() {
  F.stats.phase = 'select'; pass++;
  const cp = AF.camera.position, cx = cp.x, cy = cp.y, cz = cp.z, L = AF.LOD, near = L.floraNear, view = L.view, mid = Math.min(L.floraMid, (AF.MOBILE ? 26 : AF.GFX.lite ? 36 : 44) * view), shrub = (AF.MOBILE ? 34 : 60) * view, cover = (AF.MOBILE ? 26 : 46) * view, behind = (AF.MOBILE ? 60 : 90) ** 2; far = L.floraFar;
  materials.near.userData.band.value.set(-1, mid); materials.mid.userData.band.value.set(mid, near); materials.far.userData.band.value.set(near, 1e9); materials.shrub.userData.band.value.set(-1, shrub); materials.shrubFar.userData.band.value.set(shrub, 1e9);
  uniforms.floraShadow.value = AF.MOBILE ? 25 : 55;
  // a wider frustum than the camera's: a turn of the head finds the trees already selected (no pop while the next pass runs)
  AF.camera.updateMatrixWorld(); wide.copy(AF.camera, false); wide.fov = Math.min(120, AF.camera.fov * 1.4); wide.aspect = AF.camera.aspect * 1.15; wide.updateProjectionMatrix(); projection.multiplyMatrices(wide.projectionMatrix, AF.camera.matrixWorldInverse); frustum.setFromProjectionMatrix(projection);
  for (const batch of batches) batch.write = 0;
  const radius = Math.ceil((far + 104) / 64), bx = Math.floor(cx / 64), bz = Math.floor(cz / 64), bList = [];
  for (let ix = bx - radius; ix <= bx + radius; ix++) for (let iz = bz - radius; iz <= bz + radius; iz++) { const bucket = buckets.get(ix * 10000 + iz); if (bucket) bList.push({ bucket, ix, iz, d2: (ix - bx) ** 2 + (iz - bz) ** 2 }); }
  bList.sort((a, b) => a.d2 - b.d2);
  for (let bi = 0; bi < bList.length; bi++) {
    const { bucket, ix, iz, d2 } = bList[bi];
    if (d2 > 5) { sphere.center.set(ix * 64 + 32, bucket[0].y + 10, iz * 64 + 32); sphere.radius = 92; if (!frustum.intersectsSphere(sphere)) continue; }
    let processed = 0;
    for (const entry of bucket) {
      if (++processed % 32 === 0) yield;
      const dx = entry.x - cx, dy = entry.y - cy, dz = entry.z - cz, distance = dx * dx + dy * dy + dz * dz, range = (entry.range ? Math.min(entry.range, far) : far) + 24;
      if (distance > range * range) continue;
      if (distance > behind) { sphere.center.set(entry.x, entry.y + 7 * entry.sy, entry.z); sphere.radius = 12 + 8 * entry.sx; if (!frustum.intersectsSphere(sphere)) continue; }
      const slot = slots[entry.shape];
      if (slot.single) putEntry(slot.single, entry);
      else if (slot.mid) { if (distance < (mid + EDGE) ** 2) putEntry(slot.near, entry); if (distance > (mid - EDGE) ** 2 && distance < (near + EDGE) ** 2) putEntry(slot.mid, entry); if (distance > (near - EDGE) ** 2) putEntry(slot.far, entry); }
      else { if (distance < (shrub + EDGE) ** 2) putEntry(slot.near, entry); if (distance > (shrub - EDGE) ** 2) putEntry(slot.far, entry); }
    }
    if (bi % 3 === 0) yield;
  }
  // ground cover round the feet (nothing from the air)
  if (W.col(cx, cz) >= 0 ? W.col(cx + cover, cz) < 0 || W.col(cx - cover, cz) < 0 || W.col(cx, cz + cover) < 0 || W.col(cx, cz - cover) < 0 : cy - O.h(cx, cz) < cover * 1.5) {
    const reach = Math.ceil((cover + 20) / CHUNK), ax = Math.floor(cx / CHUNK), az = Math.floor(cz / CHUNK);
    for (let ix = ax - reach; ix <= ax + reach; ix++) for (let iz = az - reach; iz <= az + reach; iz++) {
      const mx = Math.max(ix * CHUNK - cx, 0, cx - ix * CHUNK - CHUNK), mz = Math.max(iz * CHUNK - cz, 0, cz - iz * CHUNK - CHUNK); if (mx * mx + mz * mz > (cover + 20) ** 2) continue;
      const list = coverChunk(ix, iz), D = list.data; yield;
      for (let k = 0; k < list.n; k++) { const o = k * STRIDE, shape = D[o]; put(slots[shape].cover, D[o + 1], D[o + 2], D[o + 3], D[o + 4], D[o + 4], D[o + 5], D[o + 6], shape === 10 ? cover * 1.3 : cover, 0, 0); }
    }
  }
  Object.assign(F.stats, { near: 0, mid: 0, far: 0, cover: 0, draws: 0, triangles: 0 });
  for (const batch of batches) {
    const mesh = batch.mesh, n = batch.write; mesh.count = n; mesh.layers.set(n ? 0 : 31);
    if (n) {
      mesh.instanceMatrix.array.set(batch.stageMat.subarray(0, n * 16)); mesh.geometry.attributes.floraPalette.array.set(batch.stagePal.subarray(0, n * 4)); mesh.geometry.attributes.floraInfo.array.set(batch.stageInfo.subarray(0, n * 3));
      upload(mesh.geometry.attributes.floraPalette, n); upload(mesh.geometry.attributes.floraInfo, n); mesh.instanceMatrix.needsUpdate = true;
    }
    F.stats[batch.lod === 'single' ? 'far' : batch.lod] += n;
    if (n) { F.stats.draws++; F.stats.triangles += n * batch.tris; }
  }
  lastX = cx; lastY = cy; lastZ = cz; lastQ.copy(AF.camera.quaternion); selected = revision;
}
const stale = () => { const p = AF.camera.position, d2 = (p.x - lastX) ** 2 + (p.y - lastY) ** 2 + (p.z - lastZ) ** 2; return selected !== revision || d2 > 196 || Math.abs(lastQ.dot(AF.camera.quaternion)) < 0.985; };
const work = F.work = (ms) => {
  if (!AF.ready) return false; const start = performance.now(), end = start + Math.min(ms, AF.MOBILE ? 1.5 : 2);
  while (performance.now() < end) {
    const slice = performance.now();
    if (!F.stats.generated) { if (!generator) generator = generate(); if (generator.next().done) { generator = null; ready = true; } }
    else { if (!selection && stale()) selection = select(); if (!selection) break; if (selection.next().done) selection = null; }
    const elapsed = performance.now() - slice; if (elapsed > F.stats.maxSliceMs) { F.stats.maxSliceMs = elapsed; F.stats.maxSlicePhase = F.stats.phase; }
  }
  const elapsed = performance.now() - start; F.stats.workMs += elapsed; F.stats.maxWorkMs = Math.max(F.stats.maxWorkMs ?? 0, elapsed); return !ready || !!selection || selected !== revision;
};
F.settle = () => { if (AF.outlandSites) AF.outlandSites.settle(); while (work(6)); };
F.refresh = () => { revision++; };
AF.stream.register('flora-build', { order: 40, gen: true, work, near: () => AF.ready && (!F.stats.generated || !!selection || stale()) });
// the LOD eye follows the camera in steps: each one fades the few trees whose level changed, everything else stays solid
AF.onTick('flora-lod', 877, (dt) => {
  const A = uniforms.floraA.value, B = uniforms.floraB.value, K = uniforms.floraK, cp = AF.camera.position, d2 = B.distanceToSquared(cp);
  if (AF.stream.loading) { A.copy(cp); B.copy(cp); K.value = 1; return; }
  if (K.value < 1) { K.value = Math.min(1, K.value + dt / FADE_S); return; }
  // (never farther from the last selection than its margin: a level that isn't resident is never asked for)
  if (d2 > STEP * STEP && (cp.x - lastX) ** 2 + (cp.y - lastY) ** 2 + (cp.z - lastZ) ** 2 < (EDGE - 2) ** 2) { A.copy(B); B.copy(cp); K.value = 0; }
});
AF.test('flora: biome populations and reusable palm/shrub API', () => {
  F.settle(); const counts = { range: 0, forest: 0, farmland: 0, valley: 0, island: 0 }; for (const entry of F.records) if (entry.shape !== 3 && counts[entry.biome] !== undefined) counts[entry.biome]++;
  return { ok: !!(counts.range > 100 && counts.range < 13000 && counts.forest > 150 && counts.forest < 6000 && counts.farmland > 30 && counts.farmland < 2000 && counts.valley > 5 && counts.island > 300 && F.kinds.palm && F.kinds.shrub && F.kinds.cactus && F.records.some((entry) => entry.sx !== entry.sy)), info: JSON.stringify(counts) };
});
AF.test('flora: natural trees avoid roads, water, paths and crop interiors', () => {
  F.settle(); let bad = 0, checked = 0;
  for (const entry of F.records) { if (entry.shape === 3) continue; checked++; if (O.roadDistance(entry.x, entry.z) < 14 || O.waterY(entry.x, entry.z) !== null || !entry.planted && (O.pathD(entry.x, entry.z) < 1.5 || entry.biome === 'farmland' && O.fieldEdge(entry.x, entry.z) > 5 && !(entry.shape === 5 && O.fieldMeadow(entry.x, entry.z)))) bad++; }
  return { ok: checked > 300 && !bad, info: checked + ' trees/shrubs, ' + bad + ' exclusions violated' };
});
AF.test('flora: every plant stands in the ground', () => {
  F.settle(); let floating = 0, sunk = 0, checked = 0;
  for (const entry of F.records) { if (W.col(entry.x, entry.z) >= 0) continue; checked++; const y = O.h(entry.x, entry.z); if (entry.y > y + 0.02) floating++; else if (entry.y < y - 3.2) sunk++; }
  return { ok: checked > 300 && !floating && sunk < checked * 0.01, info: checked + ' plants, floating ' + floating + ', sunk ' + sunk };
});
AF.test('flora: shared instanced draws in one program with a bounded triangle load', () => {
  F.settle(); const S = F.stats, near = Object.entries(S.models).filter(([name]) => name.endsWith('-near')).every(([, tris]) => tris <= 1500), farOk = Object.entries(S.models).filter(([name]) => /^flora-[01678]-far|^flora-2-far/.test(name)).every(([, tris]) => tris <= 40);
  return { ok: F.meshes.length === PLAN.length && S.draws <= 24 && S.triangles < 300000 && near && farOk && F.meshes.every((mesh) => mesh.frustumCulled === false && mesh.material.customProgramCacheKey() === 'flora-v3'), info: S.draws + ' draws, ' + S.triangles + ' triangles, models ' + JSON.stringify(S.models) };
});
} catch (e) { AF.partError('44-flora.js', e); }
