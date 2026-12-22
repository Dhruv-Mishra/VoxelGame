// ================================================================ 07-outland.js
try {
// The whole part is one function: it runs here, and its source is shipped to the outland mesh workers (49-outland), which run it on
// a stub AF (AF.WORKER) and import the generated network with O.netImport, so both threads sample the very same height function.
function outlandScope(AF) {
// (local copies of the core maths helpers: millions of calls a tile batch, inlined this way)
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { let t = (v - a) / (b - a); if (t <= 0) return 0; if (t >= 1) return 1; return t * t * (3 - 2 * t); };
const W = AF.W, P = AF.PLAN.world, noise = AF.noise2;
const O = AF.outland = { bounds: P.bounds, play: P.play, props: [], pads: [], edgeReady: false, rivers: [], wayside: [], TUNNEL_H: 6.5 };
const tiles = new Map(), edges = new Map(), segments = [], roadGrid = new Map(), riverSegs = [], riverGrid = new Map();
// 34-38 = the city street asphalt + gutter (same AF.col keys as 11-streets, so the outland roads share the city's surface), 39 centre line,
// 40 jungle floor, 41 forest floor, 42 river shingle, 43 river bed, 44 dirt trail, 45 meadow, 46 olive scrub, 47-49 island sand, 50 wet sand,
// 51 basalt, 52 crater scoria, 53 plaza paving
const hex = [AF.PAL.hex[AF.col('grass')], 0x5d8a37, 0x757f80, 0xeef3f5, 0xd8c79e, 0xa19b70, 0x85916b, 0x929078, 0x8a7660, 0x48573d, 0x4a4a4f, 0xe8dfb5, 0xb9a583, 0x948166, 0x6f8a80,
  0x86a04a, 0x78a044, 0x687275, 0x8b897c, 0x4d5a5c, 0x6a6358, 0xcdbb90, 0xe2d2a8, 0x557a34, 0x7a745e, 0x8b816b, 0x8e8862, 0x747e5c, 0x867c6b,
  0xd2ac6c, 0xdfc184, 0xbf985c, 0xc9a64c, 0xb18e3c, 0x67625b, 0x625d56, 0x6c675f, 0x726c63, 0x46423d, 0xcfa640, 0x3f6a2c, 0x4b6b2e, 0x8b887c, 0x5d6057, 0x9a8058, 0x7d8f4a, 0x6a7a3a,
  0xeeddb4, 0xe5d1a2, 0xf4e9cb, 0x9d8b6c, 0x38322f, 0x7a4632, 0xd9cfb6,
  // 54 damp sand, 55 dark lava, 56 lush jungle floor, 57 mossy basalt, 58 red scoria
  0xcdbb94, 0x2c2826, 0x3c6a2c, 0x56613f, 0x8e4a33,
  // Serena Isle + Corsair Key tops: 59 sandy tufts, 60 dune grass, 61-64 the lawns light to deep, 65 / 66 jungle floor, 67 leaf litter,
  // 68 olive scrub, 69 volcanic soil, 70 / 71 light / dark ash, 72-74 scoria (red, orange, dark), 75 / 76 worn path
  0xd3cb8c, 0xa9b164, 0x90ae50, 0x7ca046, 0x68913c, 0x558036, 0x47732f, 0x3a642c, 0x5c6236,
  0x6c863e, 0x6b5646, 0x877464, 0x574a42, 0x8c4c3a, 0xa5674b, 0x66392d, 0xb39b78, 0x9c8463,
  // rock faces, in bands by height: 77-81 limestone (cream .. dark seam), 82-86 basalt (.. ash seam, iron seam), 87 / 88 soil under turf,
  // 89 wave-cut wet rock, 90 algae, 91 sunlit shallows, 92 deeper sand
  0xecdfbe, 0xdfcda4, 0xcbb68b, 0xb39c73, 0x937d5b, 0x645c57, 0x524c48, 0x423d3a, 0x776c62, 0x6c5146, 0x776149, 0x64503c,
  0x6b6350, 0x66734a, 0xd9cc9e, 0xa9b592,
  // 93-97 the range (blue grey, grey, warm grey, dark, pale seam), 98-101 the desert's red beds, 102 mountain soil, 103 / 104 alpine
  // grass, 105 snow in shade, 106-108 the mainland's rocky shore, 109 river-side grass, 110 gravel shoulder
  0x717d84, 0x828a8d, 0x918f88, 0x5c666b, 0xa0a4a3, 0xd29864, 0xbd764a, 0xe2b780, 0xa4603f, 0x7d6f58, 0x8b9850, 0x748641,
  0xd3dfe6, 0x9b978a, 0x86857b, 0xb3ac9a, 0x6f9040, 0xa3957a];
const GRASS = new Set([0, 1, 9, 15, 16, 23, 40, 41, 45, 46, 56, 61, 62, 63, 64, 65, 66, 103, 104, 109]);
const GRAVEL = new Set([12, 42, 44, 67, 69, 70, 71, 72, 73, 74, 75, 76, 102, 110]);
const pal = O.pal = hex.map((value, index) => index >= 34 && index <= 38 ? AF.col(value, { jitter: 0.2, edge: 0.02, pat: 'asphalt' }) : index === 39 ? AF.col(value, { jitter: 0.35, edge: 0.03 })
  : index === 53 ? AF.col(value, { jitter: 0.3, edge: 0.1, pat: 'none', patTop: 'slab' })
  : AF.col(value, { jitter: 0.9, edge: index >= 77 && index <= 108 && !GRASS.has(index) ? 0.12 : 0, pat: GRASS.has(index) ? 'none' : 'stucco', patTop: GRASS.has(index) ? 'grass' : GRAVEL.has(index) ? 'tar' : 'stucco' }));
// the same colours without a surface pattern (entries hex.length.. of O.pal): low steps lit as their top, whose pattern would smear
// down the face
const plain = hex.map((value) => AF.col(value, { jitter: 0.9, edge: 0, pat: 'none', patTop: 'none' }));
for (const index of plain) pal.push(index);
// what the riser under a top is made of: SIDE_LIP metres of the top's own colour (turf, a snow cap), then beds of its rock set by
// absolute height, so the strata line up along a whole cliff
const BED_H = [1, 1, 1, 2, 1, 1, 1];
const BEDS = [[87, 88], [77, 78, 77, 79, 78, 80, 77, 81], [82, 83, 82, 84, 83, 85, 82, 86], [94, 93, 95, 94, 96, 93, 97, 95], [100, 98, 98, 99, 100, 101], [88, 87, 82, 83], [106, 107, 108, 106, 107]];
const SIDE_SET = new Uint8Array(hex.length), SIDE_LIP = new Float32Array(hex.length);
{
  const set = (list, beds, lip) => { for (const index of list) { SIDE_SET[index] = beds; SIDE_LIP[index] = lip; } };
  set([15, 16, 45, 46, 61, 62, 63, 64, 65, 66, 67, 68, 0, 1, 23, 40, 41, 56, 109], 0, 0.5);
  set([77, 78, 79, 80, 81, 59, 60], 1, 0); set([47, 48, 49, 50, 54, 91, 92, 21, 4, 22, 14], 1, -1); set([42, 43], 2, 0); set([69, 70, 71, 72, 73, 74, 82, 83, 84, 85, 86, 51, 55, 57, 89, 90], 2, 0);
  set([2, 8, 17, 18, 20, 93, 94, 95, 96, 97, 102], 3, 0); set([3, 103, 104, 105], 3, 0.5); set([29, 30, 31, 98, 99, 100, 101], 4, 0);
  set([106, 107, 108], 6, 0);
}
const farmW = (x, z) => 1 - smooth(-700, -620, x + (noise(x * 0.004 + 3, z * 0.004 - 8) - 0.5) * 110);
O.jungle = (x, z) => smooth(175, 95, Math.hypot(x - 715, (z + 375) * 1.3) + (noise(x * 0.02 + 61, z * 0.02) - 0.5) * 60);
const waters = O.waters = [P.lake, { name: 'Mirror Lake', cx: 828, cz: -198, rx: 64, rz: 35, waterY: 13 }, { name: 'Westmoor Pond', cx: -1040, cz: -178, rx: 17, rz: 12, waterY: 8 }, { name: 'Mill Pond', cx: -912, cz: 92, rx: 23, rz: 14, waterY: 6 }];
function waterE(x, z, lake) { return Math.hypot((x - lake.cx) / lake.rx, (z - lake.cz) / lake.rz) + (noise(x * 0.045 + 2, z * 0.045) - 0.5) * 0.08; }
let fieldD = 0, fieldId = 0, fieldRow = 0, laneD = 0;
function farmAt(x, z) {
  const ux = x + z * 0.19 + (noise(x * 0.012, z * 0.012) - 0.5) * 15, uz = z - x * 0.12;
  const row = Math.floor(uz / 83), width = 65 + AF.hash2(row, 91) * 58, fx = (ux + AF.hash2(row, 7) * 80) / width;
  const phase = fx - Math.floor(fx), strip = uz - row * 83;
  fieldD = Math.min(phase * width, (1 - phase) * width, strip, 83 - strip);
  fieldId = AF.hash2(Math.floor(fx), row); fieldRow = Math.floor((ux * (fieldId > 0.5 ? 1 : 0.3) + uz * (fieldId > 0.5 ? 0.2 : 0.95)) / 2.5) & 1;
  laneD = Math.min(Math.abs(z + 64 + Math.sin(x * 0.008) * 17), Math.abs(x + 990 + Math.sin(z * 0.013) * 24));
}
function ridges(x, z) {
  let sum = 0, amplitude = 1, weight = 1;
  for (let octave = 0; octave < 3; octave++) {
    const ridge = 1 - Math.abs(noise(x, z) * 2 - 1), signal = ridge * ridge * weight;
    sum += signal * amplitude; weight = clamp(signal * 2.2, 0, 1); amplitude *= 0.48; x = x * 2.07 + 7.3; z = z * 2.07 - 9.1;
  }
  return sum / 1.71;
}
O.coastX = (z, east = false) => east ? 1090 + Math.sin(z * 0.012) * 16 + (noise(z * 0.022 + 19, 6) - 0.5) * 38 : -1285 + Math.sin(z * 0.009) * 18 + (noise(z * 0.016, 3) - 0.5) * 28;
O.dryWeight = (x, z) => smooth(610, 740, x + (noise(x * 0.015, z * 0.015 + 51) - 0.5) * 70) * smooth(-100, 5, z + (noise(x * 0.012 + 29, z * 0.012) - 0.5) * 60) * (1 - smooth(1060, 1140, x)) * (1 - smooth(240, 300, z));
// ---------------------------------------------------------------- SERENA ISLE (05-plan world.island), authored in its own frame
// (u = x - cx, v = z - cz): beaches south and west with low dunes behind them, rolling lowland, basalt cliffs on the east, a smooth
// volcano cone (soft gullies, a rounded rim lip, a bowl crater) with a crater-rim terrace, a lava terrace the spring stream falls over,
// rounded lava knolls, a reef offshore, Moretti's cove and the smugglers' lava tube. Everything here is smooth (no creases, no
// thresholded noise): 49-outland draws the isle as a sloped heightfield (meshSlopedG below), so the shape shows as it is.
const ISLE = P.island;
function islandE(x, z) {
  const u = x - ISLE.cx, v = z - ISLE.cz;
  return Math.hypot(u / ISLE.rx, v / ISLE.rz) + (noise(x * 0.018 + 20, z * 0.018) - 0.5) * 0.13 + (noise(x * 0.07 - 7, z * 0.07 + 3) - 0.5) * 0.012
    + Math.exp(-(((u + 55) / 42) ** 2 + ((v - 118) / 25) ** 2)) * 0.14      // the party beach bay
    - Math.exp(-(((u - 180) / 55) ** 2 + ((v - 60) / 22) ** 2)) * 0.15      // the east peninsula (Moretti's cove)
    - Math.exp(-(((u + 196) / 24) ** 2 + ((v - 10) / 28) ** 2)) * 0.05;     // Serena Point
}
const ISLE_BOX = { x0: ISLE.cx - ISLE.rx * 1.45, x1: ISLE.cx + ISLE.rx * 1.45, z0: ISLE.cz - ISLE.rz * 1.45, z1: ISLE.cz + ISLE.rz * 1.45 };
// open sea: past the city-edge blend and clear of both islands (O.h answers -4 before the pad loop)
const seaFar = (x, z) => {
  if (z <= W.z1 + 90) return false;
  if (x > ISLE_BOX.x0 && x < ISLE_BOX.x1 && z > ISLE_BOX.z0 && z < ISLE_BOX.z1) return false;
  const k = P.key; return !k || Math.abs(x - k.cx) > k.rx * 1.45 || Math.abs(z - k.cz) > k.rz * 1.45;
};
O.seaFar = seaFar;
function reefH(x, z) {
  const r = ISLE.reef; if (!r) return -4;
  const q = ((x - r.x) / r.rx) ** 2 + ((z - r.z) / r.rz) ** 2;
  return q < 1.8 ? Math.min(-1.8, Math.max(-4, -1.85 - q * 1.3 + (noise(x * 0.18, z * 0.18) - 0.5) * 0.5)) : -4;
}
// the cone's soft radial relief, -1 (a gully) .. +1 (a spur): a warped cosine, shared by the shape and the colours
const isleRib = (x, z, ang) => Math.cos(ang * 7 + (noise(x * 0.02 + 5, z * 0.02) - 0.5) * 3.2);
// what isleShape worked out at its last sample (isleArt and the colours reuse it): coast radius, coast angle, cliff weight, the cone's
// t (0 at its foot, 1 on its axis), distance and angle, distances to the strip / the resort / the landing
const IS = { e: 2, th: 0, cliff: 0, t: 0, d: 0, ang: 0, strip: 0, resort: 0, landing: 0 };
// a slope as steps: every `p` metres of rise become a tread (share a of the run, share b of the rise) and a bank
const terr = (h, p, a, b) => { const t = h / p, i = Math.floor(t), f = t - i; return (i + (f < a ? f * b / a : b + (f - a) * (1 - b) / (1 - a))) * p; };
// the island before its cove, stream and tunnel (the stream levels and the tunnel floor are measured on this)
function isleShape(x, z) {
  const u = x - ISLE.cx, v = z - ISLE.cz, e = islandE(x, z);
  IS.e = e; IS.cliff = 0; IS.t = 0;
  if (e > 1.18) return reefH(x, z);
  const th = Math.atan2(v / ISLE.rz, u / ISLE.rx);
  // east coast: a raised rim with sheer basalt cliffs (the runway's approach line, th -0.48, stays a beach)
  const cliff = smooth(-0.3, -0.12, th) * (1 - smooth(0.85, 1.05, th));
  let height = -4 + smooth(1.18, 0.82, e) * 9;
  const cone = ISLE.cone, cu = x - cone.x, cv = z - cone.z, distance = Math.hypot(cu, cv), t = Math.max(0, 1 - distance / cone.r), ang = Math.atan2(cv, cu);
  // low dunes behind the beaches, gently rolling lowland inland (both fade out on the cone, and on the hotel's beach front, where the
  // promenade boardwalk, cabanas and beach paths keep the old even slope)
  const R0 = ISLE.resort, calm = smooth(R0.r + 40, R0.r + 75, Math.hypot(x - R0.x, z - R0.z));
  const dune = smooth(0.85, 0.9, e) * (1 - smooth(0.93, 0.975, e)) * calm;
  if (dune > 0) height += dune * (0.35 + 0.75 * noise(x * 0.045 - 11, z * 0.06 + 4));
  const roll = smooth(0.86, 0.64, e) * smooth(cone.r * 0.5, cone.r * 1.05, distance) * calm;
  if (roll > 0) height += roll * (noise(x * 0.011 + 13, z * 0.011 - 41) - 0.5) * 3.2;
  if (cliff > 0) height = lerp(height, -4 + smooth(1.05, 0.99, e) * (13 + (noise(x * 0.03, z * 0.03 + 9) - 0.5) * 5) - smooth(0.96, 0.78, e) * 4, cliff);
  IS.th = th; IS.cliff = cliff; IS.t = t; IS.d = distance; IS.ang = ang;
  if (t > 0) {
    // the flanks: soft radial gullies and spurs (a warped cosine, no creases), strongest half way up
    const flank = smooth(0.06, 0.32, t) * (1 - smooth(0.7, 0.86, t));
    height += t ** 1.3 * 50 * (1 + isleRib(x, z, ang) * 0.055 * flank);
  }
  // the rim: a rounded lip, then a smooth bowl down to the crater floor (its lake: 44-island)
  height += Math.exp(-(((distance - cone.craterR - 1.5) / 2.6) ** 2)) * 2.2;
  if (distance < cone.craterR + 1.5) { const s = smooth(5, cone.craterR + 1.5, distance); height = 39 + (height - 39) * s * s; }
  // the crater-rim trail: a level bench round the summit (steep toward the lip, a soft shoulder outward)
  const bench = distance - cone.craterR - 4;
  if (bench > -2.6 && bench < 6) height = lerp(RIM_Y, height, bench < 0 ? smooth(1.5, 2.6, -bench) : smooth(1.4, 6, bench));
  // a basalt shelf on the south-west flank: the stream crosses it and falls over its lip
  const tm = Math.exp(-(((ang - 2.1) / 0.42) ** 2));
  if (tm > 0.01) { const w = tm * smooth(37, 46, distance) * smooth(68.5, 65.5, distance + (noise(x * 0.05, z * 0.05) - 0.5) * 2.4); if (w > 0) height = lerp(height, 18.5 + (66 - distance) * 0.06, w); }
  // rounded lava knolls on the eastern hills, Serena Point and the upper flanks
  const tor = smooth(0.64, 0.88, noise(x * 0.04 + 31, z * 0.04 - 17));
  if (tor > 0) height += tor * tor * 6.5 * smooth(0.95, 0.85, e) * smooth(cone.craterR + 8, cone.craterR + 20, distance) * Math.max(smooth(60, 80, u), smooth(-160, -180, u), smooth(0.25, 0.4, t));
  height += Math.exp(-(((u + 196) / 18) ** 2 + ((v - 10) / 24) ** 2)) * 4;
  // the strip's cut and fill: the embankment widens with its depth (no raw cut faces into the cone's foot)
  const strip = ISLE.airstrip, stripD = Math.hypot(Math.max(strip.x0 - x, 0, x - strip.x1), Math.max(Math.abs(z - strip.z) - strip.w / 2, 0));
  height = lerp(strip.y, height, smooth(0, 14 + Math.min(16, Math.abs(height - strip.y) * 2), stripD));
  const resort = ISLE.resort; IS.strip = stripD; IS.resort = Math.hypot(x - resort.x, z - resort.z) - resort.r;
  height = lerp(resort.y, height, smooth(0, 18, IS.resort));
  const pit = ISLE.pool; if (pit && Math.abs(x - pit.x) < pit.rx && Math.abs(z - pit.z) < pit.rz) height = pit.y;
  const landing = ISLE.landing; IS.landing = Math.hypot(x - landing.x, z - landing.z) - landing.r;
  height = lerp(landing.y, height, smooth(0, 10, IS.landing));
  return e > 1 ? Math.max(height, reefH(x, z)) : height;
}
const RIM_Y = (() => { const c = ISLE.cone, d = c.craterR + 4; return Math.round((5 + (1 - d / c.r) ** 1.3 * 50 + Math.exp(-((2.5 / 2.6) ** 2)) * 2.2) * 4) / 4; })();
// the cove: a ring of cliffs round a deep basin, a dog-leg channel to the sea, the cave ledge
const COVE = ISLE.cove;
function coveH(x, z, height) {
  const c = COVE; if (!c || Math.abs(x - c.x) > 75 || Math.abs(z - c.z) > 55) return height;
  const r = Math.hypot(x - c.x, z - c.z) + (noise(x * 0.09 + 2, z * 0.09) - 0.5) * 3;
  let cd = Infinity, ax = c.x, az = c.z;
  for (const [bx, bz] of c.channel) {
    const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    cd = Math.min(cd, Math.hypot(x - ax - dx * t, z - az - dz * t)); ax = bx; az = bz;
  }
  const ring = smooth(c.r + 30, c.r + 6, r), rim = c.rim + (noise(x * 0.07 - 3, z * 0.07 + 8) - 0.5) * 4;
  if (ring > 0 && rim > height) height += (rim - height) * ring;
  const water = Math.min(r - c.r, cd + (noise(x * 0.1, z * 0.1 - 4) - 0.5) * 2 - c.channelHW);
  if (water < 1.6) height = lerp(-3.6, height, smooth(-0.4, 1.6, water));
  const L = c.ledge; if (x >= L.x0 && x < L.x1 && z >= L.z0 && z < L.z1) height = L.y;
  return height;
}
// steep water falls in steps: level reaches held until the ground has dropped `drop` metres (or the reach turns gentle), then a sheer
// fall. bed[i] = the level over segment i (its two ends) for the terrain; pts / levels = the water's ribbon, a doubled point at each
// fall set a little past the lip, so the sheet hangs clear of the stepped rock behind it.
function cascade(pts, levels, drop) {
  const outP = [pts[0]], outL = [levels[0]], bed = [null], falls = [];
  let current = levels[0], held = false;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1], length = Math.hypot(dx, dz) || 1, steep = (levels[i - 1] - levels[i]) / length > 0.25;
    if (!steep && !held) { bed.push([current, levels[i]]); current = levels[i]; outP.push(pts[i]); outL.push(current); continue; }
    held = true; bed.push([current, current]);
    if (current - levels[i] < drop && steep && i < pts.length - 1) { outP.push(pts[i]); outL.push(current); continue; }
    const next = levels[i], ux = dx / length, uz = dz / length; held = false;
    if (current - next > 0.05) {
      outP.push([pts[i][0] + ux * 0.85, pts[i][1] + uz * 0.85], [pts[i][0] + ux * 0.9, pts[i][1] + uz * 0.9]); outL.push(current, next);
      falls.push({ x: pts[i][0], z: pts[i][1], ux, uz, y0: current, y1: next, at: i });
    } else { outP.push(pts[i]); outL.push(next); }
    current = next;
  }
  return { pts: outP, levels: outL, bed, falls };
}
// the stream: levels fall from the spring to the sea (a terrace lip makes the falls); its bed is carved like the mainland rivers
const ST = ISLE.stream ? (() => {
  const line = catmull(ISLE.stream.pts, 3), base = [];
  let level = Infinity;
  for (const [x, z] of line) { level = Math.min(level, isleShape(x, z) - 0.9); base.push(Math.max(level, -1.25)); }
  base[base.length - 1] = -1.25;
  const { pts, levels, bed, falls } = cascade(line, base, 2.2);
  // the tallest fall has a plunge pool at its foot
  let tall = falls[0]; for (const fall of falls) if (fall.y0 - fall.y1 > tall.y0 - tall.y1) tall = fall;
  const pool = { x: tall.x + tall.ux * 3, z: tall.z + tall.uz * 3, y: tall.y1, r: 3.6 };
  const segs = []; for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], dx = b[0] - a[0], dz = b[1] - a[1]; segs.push({ x: a[0], z: a[1], dx, dz, len2: dx * dx + dz * dz || 1, y0: bed[i][0], y1: bed[i][1] }); }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return { name: 'Serena Falls', pts, levels, hw: ISLE.stream.w / 2, segs, pool, falls, lip: [tall.x, tall.z], box: [x0 - 12, z0 - 12, x1 + 12, z1 + 12] };
})() : null;
O.isleStream = ST;
let stD = Infinity, stY = 0;
function streamAt(x, z) {
  stD = Infinity; const s = ST; if (!s || x < s.box[0] || x > s.box[2] || z < s.box[1] || z > s.box[3]) return;
  let best = Infinity;
  for (const g of s.segs) {
    const t = clamp(((x - g.x) * g.dx + (z - g.z) * g.dz) / g.len2, 0, 1), dx = x - g.x - g.dx * t, dz = z - g.z - g.dz * t, d = dx * dx + dz * dz;
    if (d < best) { best = d; stY = g.y0 + (g.y1 - g.y0) * t; }
  }
  stD = Math.sqrt(best);
}
function streamCarve(x, z, height) {
  const P0 = ST.pool, pd = Math.hypot(x - P0.x, z - P0.z);
  if (pd < P0.r + 2) height = pd < P0.r ? Math.min(height, P0.y - 0.5 - 1.2 * (1 - (pd / P0.r) ** 2)) : Math.min(height, Math.max(P0.y + 0.3, lerp(P0.y + 0.3, height, (pd - P0.r) / 2)));
  streamAt(x, z); if (stD > ST.hw + 9) return height;
  const hw = ST.hw;
  if (stD < hw) return Math.min(height, stY - 0.5 - 0.9 * (1 - (stD / hw) ** 2));
  let out = Math.min(height, stY + 0.3 + (stD - hw) * Math.min(1.4, 0.45 + Math.max(0, height - stY) * 0.05));
  if (stD < hw + 2 && height > stY - 0.7) out = Math.max(out, stY + 0.3);   // (no banks out at sea)
  return out;
}
// ---- the smugglers' tunnel: centre-line, half-width / height swelling into chambers, a floor falling 0.5 m steps to the cove.
// mainAt(x,z) fills TN_ (s along, d across, hw, floor, ceil) and returns 0 outside the band, 1 inside it, 2 inside the hollow.
const TUN = ISLE.tunnel;
const TN = TUN ? (() => {
  const pts = TUN.pts, cs = [0];
  for (let i = 1; i < pts.length; i++) cs.push(cs[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const L = cs[cs.length - 1], dir = [pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]], dl = Math.hypot(dir[0], dir[1]);
  const out = [dir[0] / dl, dir[1] / dl], front = [pts[0][0] + out[0] * 3, pts[0][1] + out[1] * 3];
  const yE = Math.round(isleShape(front[0], front[1]) * 2) / 2, yX = TUN.exitY;
  // the cleft ramps from the mouth down to the hillside 8 m out
  const cleftSlope = clamp((yE - isleShape(pts[0][0] + out[0] * 8.5, pts[0][1] + out[1] * 8.5)) / 8, 0, 0.45);
  const chambers = TUN.chambers.map(([i, hw, h, len, flat]) => ({ s: cs[i], hw, h, len: len || 6, flat: !!flat }));
  return { pts, cs, L, yE, yX, out, cleftSlope, chambers, box: [x0 - 34, z0 - 34, x1 + 34, z1 + 34], MZ: 1.5, band: 1.25 };
})() : null;
// k = which tube (0 the smugglers' tunnel, 1 the secret passage below), open = an opened end of the secret passage
const TN_ = { s: 0, d: 0, hw: 0, floor: 0, ceil: 0, end: false, k: 0, open: false };
O.tunnelInfo = TN_;
function mainAt(x, z) {
  const T = TN; if (!T || x < T.box[0] || x > T.box[2] || z < T.box[1] || z > T.box[3]) return 0;
  TN_.k = 0; TN_.open = false;
  let best = Infinity, bs = 0, before = false;
  for (let i = 1; i < T.pts.length; i++) {
    const a = T.pts[i - 1], b = T.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz, raw = ((x - a[0]) * dx + (z - a[1]) * dz) / len2, t = clamp(raw, 0, 1);
    const d = (x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2;
    if (d < best) { best = d; bs = T.cs[i - 1] + Math.sqrt(len2) * t; before = i === 1 && raw < 0 || i === T.pts.length - 1 && raw > 1; }
  }
  const d = Math.sqrt(best); if (d > 30) return 0;
  let hw = TUN.hw, h = TUN.h, fs = bs;
  // a chamber swells the tube over `len` metres either side; a flat one (the Moretti stash hall) levels its floor at its centre
  for (const c of T.chambers) { const k = Math.exp(-(((bs - c.s) / c.len) ** 2)); hw += (c.hw - TUN.hw) * k; h += (c.h - TUN.h) * k; if (c.flat) fs = lerp(fs, c.s, clamp(k * 1.7, 0, 1)); }
  hw += (noise(x * 0.45 + 3, z * 0.45 - 5) - 0.5) * 0.9 * smooth(0, 3, bs) * smooth(T.L, T.L - 3, bs);
  const floor = Math.round(lerp(T.yE, T.yX, fs / T.L) * 2) / 2;
  TN_.s = before ? (bs < 1 ? -d : T.L + d) : bs; TN_.d = before ? 0 : d; TN_.hw = hw; TN_.floor = floor;
  TN_.ceil = floor + Math.round((h + (noise(x * 0.5 + 9, z * 0.5) - 0.5) * 0.8) * 2) / 2; TN_.end = before;
  return !before && d < hw ? 2 : 1;
}
// ---- the secret passage (05-plan island.secret): from the stair behind the bookcase in Hotel Serena's study, under the lawns and the
// cone's north flank, to a rocky cleft near the smugglers' tunnel mouth. Its floor profile is measured on the bare island here (plan
// data + isleShape only, so the mesh workers derive the same one): the stair from the study floor down to `base`, then as high as
// 2.2 m of rock over the tallest roof allows (rising at most `k` per metre), level for the last `level` metres to the hillside. Only
// its ends open (no terrain drawn: the study covers one, the cleft's walls line the other); elsewhere the island is drawn whole over
// a roof kept >= 0.25 m under the surface (on the flat resort lawn too, where the cover is thinnest).
const SEC = ISLE.secret;
const SC = SEC ? (() => {
  const pts = SEC.pts, cs = [0];
  for (let i = 1; i < pts.length; i++) cs.push(cs[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cs[cs.length - 1], n = Math.floor(L * 2) + 1, reach = SEC.hw + SEC.band + 3;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const at = (s) => { let i = 1; while (i < cs.length - 1 && cs[i] < s) i++; const a = pts[i - 1], b = pts[i], len = cs[i] - cs[i - 1], u = clamp((s - cs[i - 1]) / len, 0, 1); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / len, (b[1] - a[1]) / len]; };
  // the lowest ground across the passage (centre and 1 m past each wall) every 0.5 m
  const nat = new Float32Array(n), F = new Float32Array(n), C = new Float32Array(n), U = new Float32Array(n), off = SEC.hw + 1;
  for (let i = 0; i < n; i++) { const [x, z, dx, dz] = at(i / 2); nat[i] = Math.min(isleShape(x, z), isleShape(x - dz * off, z + dx * off), isleShape(x + dz * off, z - dx * off)); }
  const last = pts[pts.length - 1], exitY = SEC.join && mainAt(last[0], last[1]) === 2 ? TN_.floor : Math.round(isleShape(last[0], last[1]) * 2) / 2;
  const steps = Math.round((SEC.top - SEC.base) * 2), stairEnd = SEC.landing + SEC.run * (steps - 1), levelS = L - SEC.level, kS = SEC.k * 0.5;
  for (let i = 0; i < n; i++) U[i] = i / 2 >= levelS ? Infinity : nat[i] - SEC.h - 0.25 - 2.2;
  for (let i = 1; i < n; i++) U[i] = Math.min(U[i], U[i - 1] + kS);
  for (let i = n - 2; i >= 0; i--) U[i] = Math.min(U[i], U[i + 1] + kS);
  for (let i = 0; i < n; i++) {
    const s = i / 2;
    F[i] = s < SEC.landing ? SEC.top : s < stairEnd + SEC.run ? Math.max(SEC.base, SEC.top - 0.5 * (Math.floor((s - SEC.landing) / SEC.run + 1e-6) + 1))
      : s >= levelS ? exitY : Math.max(SEC.base, Math.floor(Math.min(U[i], exitY) * 2) / 2);
    // joined to the tube: climb to its floor at most k per metre (never a wall at the level stretch)
    if (SEC.join && s > stairEnd + SEC.run && s < levelS) F[i] = Math.max(F[i], Math.floor((exitY - (levelS - s) * SEC.k) * 2) / 2);
    // the roof (1 m of rock over the ceiling) stays 0.25 m under the ground
    C[i] = Math.floor((nat[i] - 1.25) * 2) / 2;
  }
  // the cleft: from where the rock over a 2.5 m portal thins under 1.5 m to the hillside
  let mouthS = L; while (!SEC.join && mouthS > levelS && nat[Math.floor(mouthS * 2)] - exitY < 4) mouthS -= 0.5;
  return { pts, cs, L, n, at, nat, F, C, exitY, stairEnd, levelS, mouthS, openA: SEC.openA, hw: SEC.hw, band: SEC.band, reach, box: [x0 - reach, z0 - reach, x1 + reach, z1 + reach] };
})() : null;
const TS_ = { s: 0, d: 0, hw: 0, floor: 0, ceil: 0, end: false, k: 1, open: false };
O.secretInfo = TS_;
// fills TS_ (s along, d across, hw, floor, ceil, open, end) and returns 0 outside the passage's reach or behind its stair, 1 within
// it (end: on the hillside in front of the cleft), 2 inside the hollow
function secretAt(x, z) {
  const T = SC; if (!T || x < T.box[0] || x > T.box[2] || z < T.box[1] || z > T.box[3]) return 0;
  let best = Infinity, bs = 0, past = false;
  for (let i = 1; i < T.pts.length; i++) {
    const a = T.pts[i - 1], b = T.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz, raw = ((x - a[0]) * dx + (z - a[1]) * dz) / len2, t = clamp(raw, 0, 1);
    const d = (x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2;
    if (d < best) { best = d; bs = T.cs[i - 1] + Math.sqrt(len2) * t; past = i === 1 && raw < 0 || i === T.pts.length - 1 && raw > 1; }
  }
  const d = Math.sqrt(best);
  // past the cleft's lip: the hillside in front of it (rock-coloured, never walled or opened)
  if (past) { if (SEC.join || bs < 1 || d > T.hw + T.band + 2.5) return 0; TS_.s = T.L + d; TS_.d = d; TS_.hw = SEC.hw; TS_.floor = T.exitY; TS_.ceil = T.exitY + 2.5; TS_.end = true; TS_.k = 1; TS_.open = false; return 1; }
  if (d > T.reach) return 0;
  const i = Math.min(T.n - 1, Math.floor(bs * 2)), floor = T.F[i], open = bs < T.openA || bs > T.mouthS;
  // rough-hewn in the middle: the walls wander and the roof steps 2.5 / 3 m; the stair and the cleft stay true
  const rough = smooth(T.openA, T.openA + 4, bs) * smooth(T.mouthS, T.mouthS - 4, bs);
  const hw = SEC.hw + (noise(x * 0.45 - 7, z * 0.45 + 11) - 0.5) * 0.7 * rough;
  TS_.s = bs; TS_.d = d; TS_.hw = hw; TS_.floor = floor; TS_.end = false; TS_.k = 1; TS_.open = open;
  TS_.ceil = bs < T.openA - 0.5 ? SEC.top + 3 : bs > T.mouthS - 1 ? floor + 2.5 : Math.max(floor + 2, Math.min(T.C[i], floor + Math.round((SEC.h + (noise(x * 0.5 - 4, z * 0.5 + 7) - 0.5) * 0.6 * rough) * 2) / 2));
  return d < hw ? 2 : 1;
}
// the nearest tube at (x,z): the hollow first, then the closer centre-line (TN_.k says which)
function tunnelAt(x, z) {
  const a = mainAt(x, z); if (!SC) return a;
  const b = secretAt(x, z);
  if (b > a || b && b === a && TS_.d < TN_.d) { TN_.s = TS_.s; TN_.d = TS_.d; TN_.hw = TS_.hw; TN_.floor = TS_.floor; TN_.ceil = TS_.ceil; TN_.end = TS_.end; TN_.k = 1; TN_.open = TS_.open; return b; }
  return a;
}
O.tunnelAt = tunnelAt; O.tunnel = TN; O.tunnelMain = mainAt; O.secretAt = secretAt; O.secret = SC;
// the floor of the hollow under (x, z): the smugglers' tube, or the secret passage (where it breaks into the tube the tube's own floor
// rules); NaN outside both
function hollowY(x, z) {
  if (SC && secretAt(x, z) === 2 && !(SEC.join && mainAt(x, z) === 2)) return TS_.floor;
  return mainAt(x, z) === 2 ? TN_.floor : NaN;
}
const polyD = (pts, x, z, reach) => {
  let best = reach * reach;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], dx = pts[i][0] - a[0], dz = pts[i][1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1), d = (x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2; if (d < best) best = d; }
  return Math.sqrt(best);
};
// how the surface is stepped at the last sample (see stepped() below): Q = height quantum, fine = half-metre cells wanted, blk = 2 for
// the range's two-metre blocks, up = never round below the sample (the tubes' rock cover)
let Q = 0.25, fine = false, blk = 1, up = false;
// the drawn form of the island over isleShape: ledged limestone cliffs on the east coast (buttresses, sea stacks), rock pools on low
// shelves, a lowland of shallow terraces and a cone of jungle treads between basalt bands with ramps through them. Everything built or
// dug keeps the plain shape round it (strip, resort, landing, tubes).
const STACKS = ISLE.stacks || [], SHELF = ISLE.shelves || [];
function isleArt(x, z, h) {
  const e = IS.e;
  if (e > 1.18) return h;
  let k = smooth(3, 20, IS.strip) * smooth(3, 24, IS.resort) * smooth(2, 14, IS.landing);
  if (k > 0 && TN) k *= smooth(5, 14, polyD(TN.pts, x, z, 15));
  if (k > 0 && SC) k *= smooth(5, 14, polyD(SC.pts, x, z, 15));
  if (k > 0) {
    if (IS.cliff > 0) {
      const n = noise(x * 0.085 + 3, z * 0.085 - 9), e2 = e + (n - 0.5) * 0.075 + (noise(x * 0.22, z * 0.22) - 0.5) * 0.02, tall = 13 + (noise(x * 0.03, z * 0.03 + 9) - 0.5) * 5;
      const face = terr(-4 + smooth(1.05, 1.0, e2) * tall + n * 1.6, 3.4, 0.6, 0.08) - n * 1.6;
      h += IS.cliff * k * (face - (-4 + smooth(1.05, 0.99, e) * tall));
    }
    if (IS.t > 0 && IS.d > ISLE.cone.craterR + 9) {
      const n = (noise(x * 0.028 + 3, z * 0.028 - 5) - 0.5) * 7, band = k * smooth(0.34, 0.48, noise(x * 0.022 - 7, z * 0.022 + 11)) * smooth(7, 11, h) * (1 - smooth(37, 39.5, h));
      if (band > 0) h += band * (terr(h + n, 7, 0.8, 0.27) - n - h);
    }
    const low = k * smooth(2.9, 3.7, h) * (1 - smooth(8, 11, h));
    if (low > 0) h += low * 0.9 * (terr(h, 1.5, 0.72, 0.1) - h);
  }
  // low shelves of dark rock at the waterline, with pools that hold the sea
  for (const s of SHELF) {
    if (Math.abs(x - s.x) > s.rx * 1.3 || Math.abs(z - s.z) > s.rz * 1.3) continue;
    const q = Math.hypot((x - s.x) / s.rx, (z - s.z) / s.rz) + (noise(x * 0.11, z * 0.11 + 5) - 0.5) * 0.5;
    if (q < 1) { const pool = noise(x * 0.24 + 9, z * 0.24 - 3), top = -1 + 0.75 * Math.floor(noise(x * 0.09 - 5, z * 0.09) * 3.4) * 0.5; h = lerp(h, pool > 0.62 ? -2.1 : Math.max(top, Math.min(h, 0.75)), smooth(1, 0.8, q)); }
  }
  for (const s of STACKS) {
    const d = Math.hypot(x - s[0], z - s[1]); if (d > s[2] * 1.6) continue;
    const r = d / s[2] + (noise(x * 0.35 + s[0], z * 0.35) - 0.5) * 0.45, top = -4 + (s[3] + 4) * smooth(1.05, 0.62, r); if (top > h) h = terr(top + 0.6, 2.4, 0.5, 0.06) - 0.6;
  }
  return h;
}
// ---- worn paths (05-plan island.paths / key.paths): a smoothed, walkable profile cut into the slope, coloured as trodden earth
const PATHS = [], pathGrid = new Map();
let pD = Infinity, pY = 0, pHW = 0;
function pathAt(x, z) {
  pD = Infinity; const list = pathGrid.get(Math.floor(x / 16) * 1000 + Math.floor(z / 16)); if (!list) return;
  let best = Infinity;
  for (const s of list) {
    const t = clamp(((x - s.x) * s.dx + (z - s.z) * s.dz) / s.len2, 0, 1), d = (x - s.x - s.dx * t) ** 2 + (z - s.z - s.dz * t) ** 2;
    if (d < best) { best = d; pY = lerp(s.y0, s.y1, t); pHW = s.hw; }
  }
  pD = Math.sqrt(best);
}
function layPaths(specs, ground) {
  for (const spec of specs || []) {
    const pts = catmull(spec.pts, 2), n = pts.length, grade = spec.grade || 0.42;
    let y = pts.map(([x, z]) => ground(x, z));
    for (let pass = 0; pass < 3; pass++) y = y.map((_, i) => { let sum = 0, count = 0; for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) { sum += y[k]; count++; } return sum / count; });
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 1; i < n; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * grade; y[i] = clamp(y[i], y[i - 1] - l, y[i - 1] + l); }
      for (let i = n - 2; i >= 0; i--) { const l = Math.hypot(pts[i][0] - pts[i + 1][0], pts[i][1] - pts[i + 1][1]) * grade; y[i] = clamp(y[i], y[i + 1] - l, y[i + 1] + l); }
    }
    PATHS.push({ name: spec.name, pts: pts.map((p, i) => [p[0], p[1], y[i]]), hw: spec.w / 2 });
  }
}
O.paths = PATHS;
// (after every profile is laid: a path is measured on the ground without its neighbours)
function bucketPaths() {
  for (const p of PATHS) for (let i = 1; i < p.pts.length; i++) {
    const [ax, az, y0] = p.pts[i - 1], [bx, bz, y1] = p.pts[i], dx = bx - ax, dz = bz - az, segment = { x: ax, z: az, dx, dz, len2: dx * dx + dz * dz || 1, y0, y1, hw: p.hw };
    for (let ix = Math.floor((Math.min(ax, bx) - 12) / 16); ix <= Math.floor((Math.max(ax, bx) + 12) / 16); ix++) for (let iz = Math.floor((Math.min(az, bz) - 12) / 16); iz <= Math.floor((Math.max(az, bz) + 12) / 16); iz++) { const key = ix * 1000 + iz, list = pathGrid.get(key); if (list) list.push(segment); else pathGrid.set(key, [segment]); }
  }
}
function alongPath(x, z, height) {
  pathAt(x, z); const core = pHW + 0.4;
  if (pD > core + 10) return height;
  const outer = core + 1.2 + Math.min(8, Math.abs(height - pY) * 1.1);
  if (pD < outer) height = lerp(pY, height, smooth(core, outer, pD));
  if (pD < core + 0.6) Q = 0.25; if (pD < core + 1.5) blk = 1;
  return height;
}
const isleGround = (x, z) => { let height = coveH(x, z, isleArt(x, z, isleShape(x, z))); if (ST) height = streamCarve(x, z, height); return height; };
// the island's surface: the ground, its paths (never across the stream or the strip), and the rock that keeps the tubes buried
function isleH(x, z) {
  let height = isleGround(x, z); const e = IS.e;
  Q = height < 3.4 || IS.resort < 6 || IS.strip < 6 || IS.landing < 4 ? 0.25 : 0.5; blk = height < 2.4 && IS.cliff < 0.1 && e < 1.18 || IS.cliff > 0.5 && e > 0.94 && !(COVE && Math.hypot(x - COVE.x, z - COVE.z) < COVE.r + 9) || IS.t > 0.2 && height > 12 && IS.d > ISLE.cone.craterR + 8 ? 2 : 1;
  if (ST && stD <= ST.hw + 1.6) Q = 0.25; else if (IS.strip > 1) height = alongPath(x, z, height);
  if (ST && stD < ST.hw + 6) blk = 1;
  if (SC && secretAt(x, z)) { blk = 1; if (TS_.open && TS_.d < TS_.hw + SC.band + 2) fine = true; up = true; Q = 0.25; }
  const k = mainAt(x, z); if (!k) return height;
  const T = TN, s = TN_.s; blk = 1;
  if (TN_.d < TN_.hw + T.band + 3 && (TN_.end ? s > -10 && s < T.L + 4 : s < T.MZ + 3 || s > T.L - T.MZ - 3)) fine = true;
  if (!TN_.end) {
    // keep the tube buried without a protruding ridge: full cover (2.2 m of rock over the roof, so coarse hillside tiles never dip
    // through to the shell) above the hollow and 1 m either side, easing back into the natural hillside over the next 11 m
    const minCover = TN_.ceil + 2.2;
    if (height < minCover) height = lerp(height, minCover, 1 - smooth(TN_.hw + 1, TN_.hw + 12, TN_.d));
    if (TN_.d < TN_.hw + 3) { up = true; Q = 0.25; }
  } else if (s < 0 && s > -5.0) {
    // gentle entrance hollow conforming naturally to the hillside slope
    const across = Math.abs((x - T.pts[0][0]) * T.out[1] - (z - T.pts[0][1]) * T.out[0]);
    if (across < 2.5) height = lerp(T.yE, height, clamp(-s / 5.0, 0, 1));
  }
  return height;
}
// the surface the islands are drawn with: the tubes stay covered (44-island's model draws their mouths, floor and roof)
O.hNat = (x, z) => surfaceH(x, z);
// Corsair Key (05-plan world.key): a low island with one rounded hill, levelled at its airstrip
function keyE(x, z) {
  const k = P.key, dx = (x - k.cx) / k.rx, dz = (z - k.cz) / k.rz;
  return Math.hypot(dx, dz) + (noise(x * 0.02 + 40, z * 0.02 - 9) - 0.5) * 0.14 + Math.exp(-(((x - k.cx - 85) / 34) ** 2 + ((z - k.cz - 50) / 20) ** 2)) * 0.1;
}
function keyH(x, z) {
  const k = P.key; if (!k || Math.abs(x - k.cx) > k.rx * 1.4 || Math.abs(z - k.cz) > k.rz * 1.4) return -4;
  const radius = keyE(x, z); if (radius > 1.18) return -4;
  let height = -4 + smooth(1.18, 0.84, radius) * 7.5;
  const hill = k.hill, d = Math.hypot(x - hill.x, z - hill.z);
  height += Math.max(0, 1 - d / hill.r) ** 1.4 * hill.y + (noise(x * 0.05 + 3, z * 0.05) - 0.5) * 1.2 * smooth(0.95, 0.7, radius);
  const strip = k.airstrip, stripD = Math.hypot(Math.max(strip.x0 - x, 0, x - strip.x1), Math.max(Math.abs(z - strip.z) - strip.w / 2, 0));
  // the hill in stone-edged steps, a rocky north shore
  const step = smooth(3.2, 4.2, height) * smooth(4, 14, stripD);
  if (step > 0) { const n = (noise(x * 0.05 - 4, z * 0.05) - 0.5) * 2; height += step * 0.95 * (terr(height + n, 3, 0.78, 0.2) - n - height); }
  height = lerp(strip.y, height, smooth(0, 14, stripD));
  Q = height < 3.2 || stripD < 6 ? 0.25 : 0.5; blk = height < 2.4 ? 2 : 1;
  return alongPath(x, z, height);
}
{ const k = P.key; layPaths(ISLE.paths, isleGround); if (k) layPaths(k.paths, keyH); bucketPaths(); }
function raw(x, z) {
  if (z > 300) {
    const key = keyH(x, z);
    if (x < ISLE_BOX.x0 || x > ISLE_BOX.x1 || z < ISLE_BOX.z0 || z > ISLE_BOX.z1) return key;
    return Math.max(isleH(x, z), key);
  }
  const coast = O.coastZ(x), westInland = x - O.coastX(z), eastInland = O.coastX(z, true) - x, inland = Math.min(coast - z, westInland, eastInland);
  if (inland < -32) return -4;
  // one continuous field: rolling hills east of Westmoor, gentle swells under the fields, blended along a noisy seam (no straight biome edges)
  const fw = farmW(x, z);
  const hills = 2 + noise(x * 0.009 + 7, z * 0.009) * 26 + noise(x * 0.021, z * 0.021) * 7 + (noise(x * 0.0045 + 40, z * 0.0045 - 3) - 0.45) * 14;
  const farm = 0.25 + smooth(-660, -1050, x) * (5 + noise(x * 0.006, z * 0.006) * 7 + noise(x * 0.02, z * 0.02) * 2) + smooth(-680, -860, x) * (noise(x * 0.0035 + 12, z * 0.0035 + 4) - 0.5) * 8;
  let height = fw <= 0 ? hills : fw >= 1 ? farm : lerp(hills, farm, fw);
  Q = fw > 0.5 ? 0.25 : 0.5; blk = fw > 0.5 ? 1 : 2;
  if (z < -300) {
    const north = smooth(-300, -880, z), wx = x + (noise(x * 0.003 + 8, z * 0.003) - 0.5) * 95, wz = z + (noise(x * 0.003 - 17, z * 0.003 + 23) - 0.5) * 85;
    const ridge = ridges(wx * 0.006 + 14, wz * 0.006 - 12), spurs = ridges(wx * 0.017 - 2, wz * 0.011 + 5);
    height = lerp(height, 26 + north * (56 + 172 * ridge ** 1.12) + spurs * 26 * smooth(-340, -650, z), smooth(-300, -420, z));
    // the range stands in rock bands with ledges between them (gentler below the tree line), broken by gullies where the bands fade
    const crag = smooth(52, 84, height) * (1 - 0.75 * smooth(120, 165, height)) * smooth(0.3, 0.5, noise(x * 0.012 + 3, z * 0.012 - 8));
    if (crag > 0) { const n = (noise(x * 0.01 - 6, z * 0.01 + 2) - 0.5) * 14; height += crag * (terr(height + n, 13, 0.68, 0.3) - n - height); }
    const valley = Math.exp(-(((x + 40) / (105 + Math.max(0, -z - 300) * 0.09)) ** 4)) * (1 - smooth(-700, -850, z));
    height = lerp(height, 0.25 + smooth(-300, -610, z) * 25, valley);
    if (valley > 0.5) Q = 0.25; else if (z < -330 && height > 40 + noise(x * 0.03, z * 0.03) * 8) Q = 1;
  } else if (fw > 0.5) {
    farmAt(x, z); height += (1 - smooth(0.6, 1.6, fieldD)) * 0.25;
    if (laneD < 3.5) height -= (1 - smooth(2, 3.5, laneD)) * 0.35;
  }
  if (x > 610 && z > -100) {
    // flat-topped mesas in two tiers over a gravel plain
    const dry = O.dryWeight(x, z), field = noise(x * 0.014 + 64, z * 0.014 - 12) + (noise(x * 0.06, z * 0.06 + 7) - 0.5) * 0.04, mesa = smooth(0.632, 0.636, field) * 5.5 + smooth(0.72, 0.724, field) * 4;
    height = lerp(height, 9 + noise(x * 0.007 + 7, z * 0.007) * 7 + mesa, dry); if (dry > 0.5) Q = 0.25;
  }
  wet = NaN;
  for (const lake of waters) {
    if (Math.abs(x - lake.cx) > lake.rx * 1.4 || Math.abs(z - lake.cz) > lake.rz * 1.4) continue;
    const radius = waterE(x, z, lake);
    height = lerp(lake.waterY - 3 + radius * 1.4, height, smooth(0.87, 1.3, radius)); wet = lake.waterY;
    if (radius >= 1 && radius < 1.35) height = Math.max(height, lake.waterY + 0.3);
    if (radius < 1.6) Q = Math.min(Q, 0.25);
  }
  if (inland < 60) {
    // the shore curve steepens inland until it clears the land, so the coast never ends in a cliff
    const beach = x < -660, shore = -1.25 + inland * (beach ? 0.16 : 0.8) + Math.max(0, inland - 18) ** 2 * 0.03;
    // the rocky shores step down to the sea in ledges
    height = Math.min(height, Math.max(-4, beach ? shore : terr(shore + (noise(x * 0.07, z * 0.07) - 0.5) * 2.4, 2.6, 0.55, 0.14)));
    if (beach) Q = 0.25;
    if (beach && inland > 9) height += Math.sin(inland * 0.17) ** 2 * smooth(9, 20, inland) * (1 - smooth(28, 40, inland)) * 1.5;
  }
  if (z < -1350) height = lerp(height, -4, smooth(-1350, -1708, z));
  return height;
}
O.coastZ = (x) => {
  if (x < W.X0 || x > W.x1) {
    const west = x < W.X0, distance = west ? W.X0 - x : x - W.x1;
    const anchor = west && AF.land?.BEACH ? AF.land.BEACH.shore(W.X0) : 210;
    return anchor + smooth(0, 105, distance) * (Math.sin(distance * 0.012) * 24 + Math.sin(distance * 0.031 + 0.7) * 12 + (noise(distance * 0.022, west ? 81 : 93) - 0.5) * 28);
  }
  return AF.land?.BEACH && x < -239 ? AF.land.BEACH.shore(x) : 210;
};
function edge(x, z) {
  const bx = clamp(W.bx(x), 0, W.NX - 1), bz = clamp(W.bz(z), 0, W.NZ - 1), key = bx * W.NZ + bz;
  if (O.edgeReady && edges.has(key)) return edges.get(key);
  const base = W.H[key] * 0.25;
  let sum = 0, count = 0;
  for (let offset = -1; offset <= 1; offset++) {
    const ax = clamp(bx + (bz === 0 || bz === W.NZ - 1 ? offset : 0), 0, W.NX - 1);
    const az = clamp(bz + (bx === 0 || bx === W.NX - 1 ? offset : 0), 0, W.NZ - 1);
    sum += W.H[ax * W.NZ + az] * 0.25; count++;
  }
  const height = clamp(sum / count, base - 0.25, base + 0.25);
  if (O.edgeReady) edges.set(key, height);
  return height;
}
// nearest road segment (any: decks, traffic) and the ground-bearing segment (t*: bridges excluded; where the cores of several roads
// overlap the lowest surface wins, so a junction never lifts the ground through a ribbon) through a 64 m bucket grid; c* = nearest
// bridge deck. Each road contributes only its own nearest segment (R* scratch), never a neighbouring vertex of itself.
let roadD = Infinity, roadY = 0, roadS = 0, roadKind = 0, roadHW = 5, roadFlag = 0, roadDeck = false, roadRef = null, roadLift = 0;
let tD = Infinity, tY = 0, tS = 0, tKind = 0, tHW = 5, tFlag = 0, cD = Infinity, cY = 0, cHW = 0;
const RN = 48, rRoad = new Array(RN), rD = new Float64Array(RN), rY = new Float64Array(RN), rS = new Float64Array(RN), rSeg = new Array(RN), rEnd = new Uint8Array(RN);
const key64 = (x, z) => Math.floor(x / 64) * 10000 + Math.floor(z / 64);
// ribbon height on a segment at (x,z): centreline profile plus the junction cross-fall (bank, per metre to the left of travel)
const segY = (s, along, x, z) => lerp(s.y0, s.y1, along) + (s.b0 || s.b1 ? lerp(s.b0, s.b1, along) * ((z - s.z) * s.dx - (x - s.x) * s.dz) / s.length : 0);
function roadAt(x, z, brute = false) {
  roadD = tD = cD = Infinity; let nearest = Infinity, bridge = Infinity, count = 0;
  const candidates = brute ? segments : roadGrid.get(key64(x, z));
  if (!candidates) return;
  for (const segment of candidates) {
    const along = clamp(((x - segment.x) * segment.dx + (z - segment.z) * segment.dz) / segment.len2, 0, 1);
    const dx = x - segment.x - segment.dx * along, dz = z - segment.z - segment.dz * along, distance = dx * dx + dz * dz;
    if (distance < nearest) { nearest = distance; roadY = segY(segment, along, x, z); roadS = segment.acc + segment.length * along; roadKind = segment.kind; roadHW = segment.hw; roadFlag = segment.flag; roadDeck = segment.deck; roadRef = segment.road; roadLift = segment.lift; }
    if (segment.flag === 1) { if (distance < bridge) { bridge = distance; cY = lerp(segment.y0, segment.y1, along); cHW = segment.hw; } continue; }
    let slot = 0; while (slot < count && rRoad[slot] !== segment.road) slot++;
    if (slot === count) { if (count === RN) continue; rRoad[count] = segment.road; rD[count++] = Infinity; }
    if (distance < rD[slot]) { rD[slot] = distance; rY[slot] = segY(segment, along, x, z); rS[slot] = segment.acc + segment.length * along; rSeg[slot] = segment; }
  }
  let pick = -1, cover = Infinity, ground = Infinity;
  for (let slot = 0; slot < count; slot++) {
    const segment = rSeg[slot], core = segment.hw + (segment.kind === 0 ? 0.6 : 0.3), surface = rY[slot] - (segment.kind === 0 ? 0.2 : 0);
    if (rD[slot] < core * core) { if (surface < cover - 1e-9 || surface < cover + 1e-9 && rD[slot] < ground) { cover = surface; ground = rD[slot]; pick = slot; } }
    else if (cover === Infinity && rD[slot] < ground) { ground = rD[slot]; pick = slot; }
  }
  if (pick >= 0) { const segment = rSeg[pick]; tD = Math.sqrt(ground); tY = rY[pick]; tS = rS[pick]; tKind = segment.kind; tHW = segment.hw; tFlag = segment.flag; }
  for (let slot = 0; slot < count; slot++) rRoad[slot] = rSeg[slot] = null;
  roadD = Math.sqrt(nearest); cD = Math.sqrt(bridge);
}
// rivers: channel + banks carved into the terrain (after the city-edge blend), levels fall monotonically to the sea / the city falls
let rivD = Infinity, rivY = 0, rivHW = 0, riverReady = false;
function riverAt(x, z) {
  rivD = Infinity; if (!riverReady) return;
  const list = riverGrid.get(key64(x, z)); if (!list) return;
  let best = Infinity;
  for (const segment of list) {
    const along = clamp(((x - segment.x) * segment.dx + (z - segment.z) * segment.dz) / segment.len2, 0, 1);
    const dx = x - segment.x - segment.dx * along, dz = z - segment.z - segment.dz * along, distance = dx * dx + dz * dz;
    if (distance < best) { best = distance; rivY = lerp(segment.y0, segment.y1, along); rivHW = segment.hw; }
  }
  rivD = Math.sqrt(best);
}
function carve(x, z, height) {
  riverAt(x, z); if (rivD === Infinity) return height;
  if (rivD < rivHW) return Math.min(height, rivY - 0.6 - 1.4 * (1 - (rivD / rivHW) ** 2));
  const slope = Math.min(1.6, 0.45 + Math.max(0, height - rivY) * 0.02);
  let out = Math.min(height, rivY + 0.35 + (rivD - rivHW) * slope);
  if (rivD < rivHW + 2.5 && height > rivY - 0.7) out = Math.max(out, rivY + 0.35);   // (no banks out at sea)
  return out;
}
let wet = NaN;
// pads through a 64 m bucket grid (rebuilt when one was added): every height sample asks for the pads near it
const padGrid = new Map(), NONE = [];
let padsKnown = -1;
function padsNear(x, z) {
  if (padsKnown !== O.pads.length) {
    padGrid.clear(); padsKnown = O.pads.length;
    for (const pad of O.pads) for (let ix = Math.floor((pad.x - pad.rx - 17) / 64); ix <= Math.floor((pad.x + pad.rx + 17) / 64); ix++) for (let iz = Math.floor((pad.z - pad.rz - 17) / 64); iz <= Math.floor((pad.z + pad.rz + 17) / 64); iz++) {
      const key = ix * 10000 + iz, list = padGrid.get(key); if (list) list.push(pad); else padGrid.set(key, [pad]);
    }
  }
  return padGrid.get(key64(x, z)) || NONE;
}
// the smooth height field under the steps; leaves Q / fine / blk / up / wet for stepped()
function smoothH(x, z) {
  Q = 0.25; fine = false; blk = 1; up = false; wet = NaN;
  const distance = Math.hypot(Math.max(W.X0 - x, 0, x - W.x1), Math.max(W.Z0 - z, 0, z - W.z1));
  let height = raw(x, z);
  if (distance < 90) { height = lerp(edge(x, z), height, smooth(0, 90, distance)); if (distance < 30) { Q = 0.25; blk = 1; } if (distance < 4) fine = true; }
  for (const pad of padsNear(x, z)) {
    const margin = Math.max(Math.abs(x - pad.x) - pad.rx, Math.abs(z - pad.z) - pad.rz);
    if (margin < pad.bank) { height = lerp(pad.y, height, smooth(0, pad.bank, margin)); Q = 0.25; blk = 1; if (margin > -1 && margin < 1.5) fine = true; }
  }
  if (z <= 300) {
    if (riverReady) { height = carve(x, z, height); if (rivD < rivHW + 5) { Q = 0.25; blk = 1; } }
    roadAt(x, z);
    if (tD < tHW + 40) {
      // asphalt sits 0.2 m under its smooth ribbon (49-roads) with a level shoulder beside it; cuts and fills widen with their
      // depth, tunnels keep sheer walls
      const core = tHW + (tKind === 0 ? 1.1 : 0.4), outer = core + (tFlag === 2 ? 1 : Math.min(36, 2.5 + Math.abs(height - tY) * 0.9));
      if (tD < outer) height = lerp(tY - (tKind === 0 ? 0.2 : 0), height, smooth(core, outer, tD));
      if (tD < core + 1.5) { fine = true; blk = 1; Q = 0.25; } else if (tD < outer) blk = 1;
    }
    // bridges only ever cut: banks and abutments never rise through a deck
    if (cD < cHW + 40) {
      const core = cHW + 0.6, outer = core + Math.min(36, 2.5 + Math.max(0, height - cY) * 0.9);
      if (cD < outer) { height = Math.min(height, lerp(cY - 0.2, height, smooth(core, outer, cD))); blk = 1; }
      if (cD < core + 1) fine = true;
    }
  }
  return height;
}
O.smoothH = (x, z) => W.col(x, z) >= 0 ? W.H[W.col(x, z)] * 0.25 : seaFar(x, z) ? -4 : smoothH(x, z);
// ---- the stepped surface: what is drawn is what is stood on. The ground is blocks: 1 m cells (2 m slabs in the hills, on the range and the beaches, 0.5 m where a
// road, a pad's edge, the city's edge or a tunnel mouth needs them) at heights rounded to Q (0.25 m on gentle ground, 0.5 m on hills,
// 1 m on the range), each cell sampled at its centre. Never level with the water that covers or borders it.
const quant = (height, q) => {
  let h = (up ? Math.ceil(height / q - 1e-6) : Math.round(height / q)) * q;
  if (h === -1.25) h = height < -1.25 ? -1.5 : -1; else if (h === wet) h -= 0.25;
  return h;
};
let cellFine = false, cellSlab = false;
// the height of the cell of size s at its centre (x, z); cellFine = it hides detail a finer tile would show, cellSlab = a 2 m slab
function cellH(x, z, s) {
  cellSlab = false;
  if (s <= 2 && (x > -700 || z < -300 || z > 300)) {
    const h = smoothH(Math.floor(x / 2) * 2 + 1, Math.floor(z / 2) * 2 + 1);
    if (blk === 2 && !fine) { cellFine = false; cellSlab = true; return quant(h, Q); }
    if (s === 2) { cellFine = true; return quant(h, Math.max(Q, 0.5)); }
  }
  if (s > 1) {
    // far cells of the range average four samples (two on the 8 m horizon cells): single points of its sharp ridges stood up as towers
    const q = s * 0.25, far = s >= 4 && z < -300;
    let h = far ? smoothH(x - q, z - q) + smoothH(x + q, z + q) : smoothH(x, z);
    if (far) h = s >= 8 ? h / 2 : (h + smoothH(x + q, z - q) + smoothH(x - q, z + q)) / 4;
    cellFine = true; return quant(h, Math.max(Q, s > 2 ? s * 0.5 : q));
  }
  const h = smoothH(Math.floor(x) + 0.5, Math.floor(z) + 0.5);
  cellFine = fine; return quant(h, fine ? 0.25 : Q);
}
function surfaceH(x, z) {
  if (W.col(x, z) >= 0) return W.H[W.col(x, z)] * 0.25;
  if (seaFar(x, z)) return -4;
  const h = cellH(x, z, 1);
  return cellFine ? quant(smoothH(Math.floor(x * 2) / 2 + 0.25, Math.floor(z * 2) / 2 + 0.25), 0.25) : h;
}
O.h = (x, z) => {
  if (z > 300 && x > ISLE_BOX.x0 && x < ISLE_BOX.x1 && z > ISLE_BOX.z0 && z < ISLE_BOX.z1) { const y = hollowY(x, z); if (y === y) return y; }
  return surfaceH(x, z);
};
// LRU of 16 m tiles (2 KB each): 128 tiles (~180 m square) thrashed as soon as the wild herds within 260 m, the vehicles and the
// ambience all sampled the ground. A tile is only filled (1 024 heights, ~1 ms) once it has been asked for a few times; until then
// a miss samples just its own cell (the same point the tile would hold, so the answer is identical).
const TILE_CAP = AF.MOBILE ? 1024 : 2048, TILE_MISSES = 6, misses = new Map();
const cellB = (x, z) => Math.round(O.h(x, z) * 4);
// a tile's 32 x 32 half-metre heights: one sample per 2 m slab or 1 m block wherever the ground is whole
const over16 = (T, x, z) => !!T && x < T.box[2] && x + 16 > T.box[0] && z < T.box[3] && z + 16 > T.box[1];
function fillTile(tile, x0, z0) {
  const plain = !(x0 < W.x1 && x0 + 16 > W.X0 && z0 < W.z1 && z0 + 16 > W.Z0) && !(z0 > 284 && (over16(TN, x0, z0) || over16(SC, x0, z0)));
  const put = (jx, jz, n, h) => { const v = Math.round(h * 4); for (let a = jx; a < jx + n; a++) tile.fill(v, a * 32 + jz, a * 32 + jz + n); };
  for (let jx = 0; jx < 32; jx += 4) for (let jz = 0; jz < 32; jz += 4) {
    for (let q = 0; q < 4; q++) {
      const kx = jx + (q >> 1) * 2, kz = jz + (q & 1) * 2, x = x0 + kx * 0.5, z = z0 + kz * 0.5;
      if (plain && seaFar(x + 0.5, z + 0.5)) { put(kx, kz, 2, -4); continue; }
      const h = plain ? cellH(x + 0.5, z + 0.5, 1) : 0;
      if (plain && cellSlab) { put(jx, jz, 4, h); break; }
      if (plain && !cellFine) { put(kx, kz, 2, h); continue; }
      for (let p = 0; p < 4; p++) tile[(kx + (p >> 1)) * 32 + kz + (p & 1)] = cellB(x + (p >> 1) * 0.5 + 0.25, z + (p & 1) * 0.5 + 0.25);
    }
  }
}
O.hB = (bx, bz) => {
  const x = W.xOf(bx), z = W.zOf(bz), tx = Math.floor(x / 16), tz = Math.floor(z / 16), key = tx * 100000 + tz;
  const ix = clamp(Math.floor((x - tx * 16) * 2), 0, 31), iz = clamp(Math.floor((z - tz * 16) * 2), 0, 31);
  let tile = tiles.get(key);
  if (!tile) {
    const n = (misses.get(key) || 0) + 1;
    if (n < TILE_MISSES || !O.edgeReady) {
      if (O.edgeReady) { misses.set(key, n); if (misses.size > 8192) misses.clear(); }
      return cellB(tx * 16 + ix * 0.5 + 0.25, tz * 16 + iz * 0.5 + 0.25);
    }
    misses.delete(key);
    tile = new Int16Array(1024);
    fillTile(tile, tx * 16, tz * 16);
    tiles.set(key, tile); if (tiles.size > TILE_CAP) tiles.delete(tiles.keys().next().value);
  } else { tiles.delete(key); tiles.set(key, tile); }
  return tile[ix * 32 + iz];
};
O.groundY = (x, z) => O.hB(W.bx(x), W.bz(z)) * 0.25;
// frays the edge of a colour patch into clumps a couple of blocks wide (whole cells change colour, so edges stay crisp)
const fray = (x, z, step) => step > 2 ? 0 : (noise(x * 0.45 + 31, z * 0.45 - 17) - 0.5) * 1.15;
const SAND = [48, 47, 49], RANGE = [94, 93, 95], SHORE = [106, 107, 108], LAWN = [61, 62, 63, 64];
function islandColor(x, z, height, slope, step) {
  // Corsair Key: asphalt strip, sand, a grassy hill with stone edges
  const k = P.key;
  if (k && Math.abs(x - k.cx) < k.rx * 1.3 && Math.abs(z - k.cz) < k.rz * 1.3) {
    const ks = k.airstrip, f = fray(x, z, step), e = keyE(x, z), n = noise(x * 0.05 + 11, z * 0.05 - 4) + f * 0.12;
    if (x >= ks.x0 && x <= ks.x1 && Math.abs(z - ks.z) < ks.w / 2) return 34 + (Math.floor(noise(x * 0.05, z * 0.05) * 4) & 3);
    if (height < -2) return 92; if (height < -1.25) return 91; if (height < -0.6) return 50; if (height < 0.1 + f * 0.6) return 54;
    pathAt(x, z); if (pD < pHW + f * 0.7) return noise(x * 0.3, z * 0.3) > 0.55 ? 76 : 75;
    const sand = Math.max(smooth(2.9, 2.0, height), smooth(0.85, 0.9, e)) + f * 0.35;
    if (sand > 0.6) return SAND[n < 0.4 ? 0 : n < 0.7 ? 1 : 2]; if (sand > 0.42) return 59; if (sand > 0.25) return 60;
    if (slope > 1.4) return n > 0.5 ? 78 : 79;
    return LAWN[clamp(Math.floor(n * 2.6 + smooth(4, 14, height) * 1.6), 0, 3)];
  }
  // Serena Isle: asphalt strip, wet and damp sand at the waterline, pale beaches with dune grass behind them, lawns, a jungle floor up
  // the flanks, limestone and basalt ledges, volcanic soil and ash, the scoria crater, trodden paths
  const strip = ISLE.airstrip;
  if (x >= strip.x0 && x <= strip.x1 && Math.abs(z - strip.z) < strip.w / 2) return 34 + (Math.floor(noise(x * 0.05, z * 0.05) * 4) & 3);
  const pit = ISLE.pool; if (pit && Math.abs(x - pit.x) < pit.rx && Math.abs(z - pit.z) < pit.rz) return 53;
  // the tubes' open cells are drawn by their model (44-island)
  const tk = tunnelAt(x, z);
  if (tk && TN_.k === 1) { if (step <= 0.5 && TN_.open && TN_.d < TN_.hw + SC.band) return -1; }
  else {
    if (tk && !TN_.end && step <= 0.5) { const m = TN_.s < TN.MZ || TN_.s > TN.L - TN.MZ; if (tk === 2 ? m || height <= TN_.ceil + 1 : m && TN_.d < TN_.hw + TN.band) return -1; }
    if (tk && TN_.end && TN_.s < 0 && TN_.s > -8) return noise(x * 0.4, z * 0.4) > 0.5 ? 83 : 82;
  }
  const f = fray(x, z, step), fine = noise(x * 0.06 + 3, z * 0.06 - 7) + f * 0.14, wide = noise(x * 0.016 + 70, z * 0.016 - 30) + f * 0.1, C = COVE;
  if (C && x >= C.ledge.x0 && x < C.ledge.x1 && z >= C.ledge.z0 && z < C.ledge.z1) return 82;
  if (ST) {
    streamAt(x, z); const pool = Math.hypot(x - ST.pool.x, z - ST.pool.z) - ST.pool.r;
    if (stD < ST.hw + 1.6 + f && height < stY + 1.2 || pool < 1.6 + f) return Math.min(stD - ST.hw, pool) < 0 ? 43 : fine > 0.5 ? 83 : 42;
  }
  for (const s of SHELF) if (Math.hypot((x - s.x) / s.rx, (z - s.z) / s.rz) + (noise(x * 0.11, z * 0.11 + 5) - 0.5) * 0.5 < 1.04) return height < -1.25 ? 91 : height < -0.6 ? (fine > 0.5 ? 90 : 89) : fine > 0.58 ? 80 : 81;
  const e = islandE(x, z);
  if (height < -1.25) return height < -2 ? 92 : 91;
  const u = x - ISLE.cx, v = z - ISLE.cz, th = Math.atan2(v / ISLE.rz, u / ISLE.rx), cliff = smooth(-0.3, -0.12, th) * (1 - smooth(0.85, 1.05, th));
  if (cliff > 0.4 && e > 0.955 - f * 0.02 || C && Math.hypot(x - C.x, z - C.z) < C.r + 5) {
    // sea cliffs: bare ledges low down, grass on the broad upper ones
    if (height < -0.4) return 89;
    return height > 6.5 && slope < 2.2 && fine > 0.3 ? (fine > 0.6 ? 60 : 64) : fine > 0.62 ? 77 : fine > 0.36 ? 78 : 79;
  }
  if (height < -0.6) return 50;
  if (height < 0.1 + f * 0.7) return 54;
  pathAt(x, z);
  const onPath = pD < pHW - 0.1 + f * 0.8;
  const sand = height < 5.4 ? Math.max(smooth(2.7, 1.9, height), smooth(0.87, 0.93, e + (fine - 0.5) * 0.05) * smooth(5.4, 3.8, height)) + f * 0.3 : 0;
  if (sand > 0.6) return SAND[clamp(Math.floor((wide * 0.5 + fine * 0.5) * 4 - 0.6), 0, 2)];
  if (onPath) return noise(x * 0.3 + 4, z * 0.3) + f * 0.3 > 0.56 ? 76 : 75;
  if (sand > 0.42) return 59;
  if (sand > 0.24) return 60;
  const cone = ISLE.cone, d = Math.hypot(x - cone.x, z - cone.z);
  if (Math.abs(d - cone.craterR - 4) < 1.4 && Math.abs(height - RIM_Y) < 0.6) return 76;
  if (d < cone.craterR + 6.5 + fine * 4) return fine > 0.62 ? 73 : fine > 0.34 ? 72 : 74;
  if (slope > 1.7) return height > 9 ? (fine > 0.6 ? 85 : fine > 0.35 ? 82 : 83) : fine > 0.5 ? 79 : 80;
  // up the cone: jungle, then scrub, then bare soil and ash; spurs dry out first, gullies stay green
  const rib = d < cone.r ? isleRib(x, z, Math.atan2(z - cone.z, x - cone.x)) * smooth(cone.r, cone.r * 0.6, d) : 0, dry = smooth(22, 38, height + rib * 3 + (fine - 0.5) * 9) + f * 0.12;
  if (dry > 0.78) return fine > 0.66 ? 70 : fine > 0.36 ? 69 : 71;
  if (dry > 0.6) return fine > 0.5 ? 68 : 69;
  if (dry > 0.42) return fine > 0.62 ? 68 : 64;
  // lawns on the open lowland, deeper toward the hills, a dark leaf-littered floor under the jungle
  const lush = wide * 0.75 + smooth(3.5, 11, height) * 0.75 - rib * 0.05 + (fine - 0.5) * 0.3;
  if (lush > 0.98) return fine > 0.76 ? 67 : fine > 0.46 ? 65 : 66;
  return LAWN[clamp(Math.floor(lush * 4.4 - 0.4), 0, 3)];
}
function colorIndex(x, z, height = O.h(x, z), slope = 0, step = 0.5) {
  const f = fray(x, z, step);
  if (z <= 300) {
    roadAt(x, z);
    if (tKind === 0) { if (tD < tHW + 0.6) return tD > tHW - 0.5 ? 38 : 34 + (Math.floor(noise(x * 0.05, z * 0.05) * 4) & 3); if (tFlag !== 2 && tD < tHW + 1.4 + f * 0.8) return 110; }
    else if (tD < tHW + (tKind === 2 ? 0.1 : 0.2)) return tKind === 1 ? (noise(x * 0.2 + 4, z * 0.2) + f * 0.4 > 0.62 ? 110 : 12) : f > 0.12 ? 76 : 44;
    riverAt(x, z); if (rivD < rivHW + 3 + f * 1.6 && height < rivY + 1.5) return rivD < rivHW ? 43 : 42;
  }
  // (two turned octaves: plain value noise laid its lattice over the meadows)
  const patch = noise((x * 0.8 + z * 0.6) * 0.03 + 11, (z * 0.8 - x * 0.6) * 0.03 - 4) * 0.62 + noise((x * 0.6 - z * 0.8) * 0.083, (z * 0.6 + x * 0.8) * 0.083 + 9) * 0.38 + f * 0.09, tone = patch < 0.38 ? 0 : patch < 0.66 ? 1 : 2;
  if (height < -1.25 && z <= 300) return height < -2 ? 14 : 91;
  for (const pad of padsNear(x, z)) if (pad.kind === 'hamlet' && Math.abs(x - pad.x) < pad.rx && Math.abs(z - pad.z) < pad.rz) {
    if (Math.abs(x - pad.x) < 2 || Math.abs(z - pad.z) < 2) return 12;
    return O.dryWeight(x, z) > 0.5 ? [29, 30, 31][tone] : patch < 0.55 ? 23 : 15;
  } else if (pad.face && Math.abs(x - pad.x) < pad.rx && Math.abs(z - pad.z) < pad.rz) return (x - pad.x) * pad.face[0] + (z - pad.z) * pad.face[1] > -1 ? 34 + (Math.floor(noise(x * 0.05, z * 0.05) * 4) & 3) : [23, 15, 45][tone];
  else if (pad.pave && Math.abs(x - pad.x) < pad.rx && Math.abs(z - pad.z) < pad.rz) return 53;
  if (z > 300) return islandColor(x, z, height, slope, step);
  const inland = Math.min(O.coastZ(x) - z, x - O.coastX(z), O.coastX(z, true) - x);
  if (inland < 21) {
    if (x < -660) return height < -0.6 ? 50 : height < 0.1 + f * 0.6 ? 54 : [21, 4, 22][tone];
    if (height < -0.5) return 89;
    if (inland < 12 + patch * 10 || slope > 1.4) return SHORE[tone];
  }
  if (x > 610 && z > -100 && patch < O.dryWeight(x, z)) return slope > 1.6 ? [98, 99, 100][tone] : [29, 30, 31][tone];
  const zr = z + (noise(x * 0.011 + 5, z * 0.011) - 0.5) * 70;
  if (zr < -300) {
    // the range by height: woodland floor, meadow, alpine grass, rock, snow on every ledge that can hold it
    const wide = noise(x * 0.017 - 9, z * 0.017) + f * 0.05, level = height + (wide - 0.5) * 34;
    if (level > 146 && slope < 2.6 + smooth(150, 200, level) * 3) return patch > 0.36 ? 3 : 105;
    if (level > 112 || slope > 2.1 && height > 34) return RANGE[wide < 0.4 ? 0 : wide < 0.6 ? 1 : 2];
    if (level > 82) return slope > 1.3 ? RANGE[tone] : patch < 0.3 ? 102 : wide > 0.5 ? 103 : 104;
    if (slope > 1.5) return tone === 1 ? 102 : 20;
    if (height > 62) return [103, 46, 104][tone];
    if (O.jungle(x, z) > patch * 0.6 + 0.2) return [40, 41, 1][tone];
    return patch < 0.4 + smooth(40, 80, height) * 0.35 ? [1, 23, 41][tone] : [15, 45, 16][tone];
  }
  if (slope > 1.4 && height > 4) return [20, 18, 8][tone];
  if (farmW(x, z) > 0.5) {
    farmAt(x, z);
    if (laneD < 2.3) return 12;
    if (fieldD < 1.6) return 9;
    return fieldId < 0.3 ? step > 1 ? 32 : fieldRow ? 32 : 33 : fieldId < 0.58 ? step > 1 ? 5 : fieldRow ? 5 : 26 : fieldId < 0.8 ? step > 1 ? 6 : fieldRow ? 6 : 27 : [15, 45, 16][tone];
  }
  const meadow = noise((x * 0.9 + z * 0.44) * 0.012 + 31, (z * 0.9 - x * 0.44) * 0.012) * 0.75 + patch * 0.25 + f * 0.05;
  return meadow > 0.6 ? [15, 45, 16][tone] : meadow > 0.42 ? [16, 46, 23][tone] : [1, 41, 23][tone];
}
// what the ground is at (x, z): the palette index of its top (44-flora deals plants by it), the pads near it, the distance to a worn path
O.topIndex = (x, z, height) => colorIndex(x, z, height, 0, 1);
O.padsNear = padsNear;
O.pathD = (x, z) => { if (z <= 300) return Infinity; pathAt(x, z); return pD - pHW; };
O.colTop = (x, z, height, slope, step) => { const index = colorIndex(x, z, height, slope, step); return index < 0 ? 0 : pal[index]; };
O.colSide = (x, z, height = O.h(x, z)) => { const beds = BEDS[z > 300 ? 2 : O.dryWeight(x, z) > 0.5 ? 4 : height > 40 ? 3 : 5]; return pal[beds[Math.floor(height) % beds.length]]; };
O.colorAt = (x, z) => hex[Math.max(0, colorIndex(x, z, O.hNat(x, z), 0, 1))];
O.biome = (x, z) => O.h(x, z) < -1.25 ? 'sea' : z > 300 ? 'island' : z < -300 ? Math.abs(x + 40) < 110 && z > -710 ? 'valley' : O.jungle(x, z) > 0.5 ? 'jungle' : 'range' : x < -660 ? 'farmland' : O.dryWeight(x, z) > 0.5 ? 'desert' : 'forest';
O.waterY = (x, z) => {
  for (const lake of waters) if (Math.abs(x - lake.cx) <= lake.rx * 1.08 && Math.abs(z - lake.cz) <= lake.rz * 1.08 && waterE(x, z, lake) <= 1.04) return lake.waterY;
  if (z <= 300) { riverAt(x, z); if (rivD < rivHW + 0.4) return rivY; }
  else if (ST) { streamAt(x, z); if (stD < ST.hw + 0.4) return stY; if (Math.hypot(x - ST.pool.x, z - ST.pool.z) < ST.pool.r) return ST.pool.y; }
  return O.h(x, z) < -1.25 ? -1.25 : null;
};
O.forestDensity = (x, z) => {
  if (z > 300 || O.h(x, z) < 3 || O.h(x, z) > 120 || x < -660 && z > -300) return 0;
  if (O.roadDistance(x, z) < 14 || O.waterY(x, z) !== null) return 0;
  return Math.min(0.95, smooth(0.25, 0.8, noise(x * 0.015 + 30, z * 0.015)) * (1 - smooth(78, 118, O.h(x, z))) * 0.85 * (1 - O.dryWeight(x, z)) + O.jungle(x, z) * 0.55);
};
// distance past a road's edge + 5 (so a 10 m lane keeps its old meaning; trails let the trees come close)
O.roadDistance = (x, z) => { roadAt(x, z); return roadD === Infinity ? Infinity : Math.min(roadD - roadHW, tD - tHW) + 5; };
// drivable top of the ribbons / bridge decks at (x,z) (-Infinity off them). With y: the highest top at or below y + 0.35 (a
// viaduct over a lane, or the lane under it); y above a tunnel roof stands on the roof. Without y: the nearest ribbon.
O.deckY = (x, z, y) => {
  const list = roadGrid.get(key64(x, z)); if (!list) return -Infinity;
  let count = 0;
  for (const segment of list) {
    if (!segment.deck) continue;
    const along = clamp(((x - segment.x) * segment.dx + (z - segment.z) * segment.dz) / segment.len2, 0, 1), reach = segment.hw + 0.15;
    const distance = (x - segment.x - segment.dx * along) ** 2 + (z - segment.z - segment.dz * along) ** 2;
    if (distance > reach * reach) continue;
    let slot = 0; while (slot < count && rRoad[slot] !== segment.road) slot++;
    if (slot === count) { if (count === RN) continue; rRoad[count] = segment.road; rD[count++] = Infinity; }
    if (distance < rD[slot]) { rD[slot] = distance; rY[slot] = segY(segment, along, x, z) + segment.lift; rSeg[slot] = segment; rEnd[slot] = pastEnd(segment.road, x, z) ? 1 : 0; }
  }
  // ribbons end square: past a road's last vertex it only carries a car where nothing else does (junction pads)
  let best = -Infinity, near = Infinity;
  for (let pass = 0; pass < 2 && best === -Infinity; pass++) for (let slot = 0; slot < count; slot++) {
    if (rEnd[slot] !== pass) continue;
    let top = rY[slot], under = false;
    // a ribbon trimmed under an outranking one at the same level (49-roads junctions) is not a surface there
    for (let other = 0; other < count && !under; other++) under = other !== slot && !rEnd[other] && rRoad[slot].kind === 0 && rRoad[other].kind === 0 && rD[other] < (rSeg[other].hw - 0.02) ** 2 && outranks(rRoad[other], rRoad[slot]) && Math.abs(rY[other] - top) < 1.5;
    if (under) continue;
    if (y === undefined) { if (rD[slot] < near) { near = rD[slot]; best = top; } }
    else {
      if (rSeg[slot].flag === 2 && y > top + O.TUNNEL_H) top += O.TUNNEL_H + 0.6;
      if (top <= y + 0.35 && top > best) best = top;
    }
  }
  for (let slot = 0; slot < count; slot++) rRoad[slot] = rSeg[slot] = null;
  return best;
};
O.roadY = (x, z) => { roadAt(x, z); return roadD === Infinity ? O.h(x, z) : roadY + (roadDeck ? roadLift : 0); };
// ribbon top of one road (route cars keep to their own road where another passes under or over it)
O.roadYOn = (road, x, z) => {
  let best = Infinity, y = O.h(x, z);
  for (const segment of roadGrid.get(key64(x, z)) || []) {
    if (segment.road !== road) continue;
    const along = clamp(((x - segment.x) * segment.dx + (z - segment.z) * segment.dz) / segment.len2, 0, 1), distance = (x - segment.x - segment.dx * along) ** 2 + (z - segment.z - segment.dz * along) ** 2;
    if (distance < best) { best = distance; y = segY(segment, along, x, z) + (segment.deck ? segment.lift : 0); }
  }
  return y;
};
O.roadInfo = (x, z) => { roadAt(x, z); return { d: roadD, y: roadY, s: roadS, kind: roadKind, hw: roadHW, flag: roadFlag, deck: roadDeck, road: roadRef }; };
// nearest segment of any road other than `exclude`
O.otherRoad = (x, z, exclude) => {
  let best = Infinity, hit = null;
  for (const segment of roadGrid.get(key64(x, z)) || []) {
    if (segment.road === exclude) continue;
    const along = clamp(((x - segment.x) * segment.dx + (z - segment.z) * segment.dz) / segment.len2, 0, 1), distance = (x - segment.x - segment.dx * along) ** 2 + (z - segment.z - segment.dz * along) ** 2;
    if (distance < best) { best = distance; hit = segment; }
  }
  return hit ? { d: Math.sqrt(best), hw: hit.hw, road: hit.road, deck: hit.deck, flag: hit.flag } : null;
};
// junction trimming (49-roads): the asphalt road whose ribbon covers (x,z) and outranks `road` (ring > wider > listed first;
// driveways yield to everything; any = every other road), at the same level (+-1.5 m of y), or null. Ribbon ends are square.
const outranks = (other, road) => !other.driveway && (road.driveway || other.ring || !road.ring && (other.w > road.w || other.w === road.w && other.order < road.order));
O.coverAt = (x, z, road, y, any = false) => {
  for (const segment of roadGrid.get(key64(x, z)) || []) {
    const other = segment.road;
    if (other === road || other.kind !== 0 || !any && !outranks(other, road)) continue;
    const along = clamp(((x - segment.x) * segment.dx + (z - segment.z) * segment.dz) / segment.len2, 0, 1);
    const distance = (x - segment.x - segment.dx * along) ** 2 + (z - segment.z - segment.dz * along) ** 2;
    if (distance < (segment.hw - 0.02) ** 2 && Math.abs(lerp(segment.y0, segment.y1, along) - y) < 1.5 && !pastEnd(other, x, z)) return other;
  }
  return null;
};
// beyond the square end of a road's first or last vertex (the drawn ribbon stops there; only tested near those ends)
function setEnds(road) {
  const p = road.points, n = p.length, a = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) || 1, b = Math.hypot(p[n - 1][0] - p[n - 2][0], p[n - 1][1] - p[n - 2][1]) || 1;
  road.ends = [p[0][0], p[0][1], (p[1][0] - p[0][0]) / a, (p[1][1] - p[0][1]) / a, p[n - 1][0], p[n - 1][1], (p[n - 1][0] - p[n - 2][0]) / b, (p[n - 1][1] - p[n - 2][1]) / b];
}
const pastEnd = (road, x, z) => {
  const e = road.ends, r = road.w + 2;
  return (x - e[0]) ** 2 + (z - e[1]) ** 2 < r * r && (x - e[0]) * e[2] + (z - e[1]) * e[3] < 0 || (x - e[4]) ** 2 + (z - e[5]) ** 2 < r * r && (x - e[4]) * e[6] + (z - e[5]) * e[7] > 0;
};
// how high the ground of a cell of size `step` may stand under the asphalt ribbons and decks that overlap it (a coarse cell never rises
// through a road)
function ribbonCap(x, z, step) {
  let cap = Infinity; const list = roadGrid.get(key64(x, z)); if (!list) return cap;
  const reach = step * 0.71 + 0.35;
  for (const segment of list) {
    if (segment.kind !== 0 && segment.flag !== 1) continue;
    const along = clamp(((x - segment.x) * segment.dx + (z - segment.z) * segment.dz) / segment.len2, 0, 1), limit = segment.hw + reach;
    const distance = (x - segment.x - segment.dx * along) ** 2 + (z - segment.z - segment.dz * along) ** 2;
    if (distance < limit * limit) cap = Math.min(cap, segY(segment, along, x, z) - 0.1 - reach * (segment.grade + Math.max(Math.abs(segment.b0), Math.abs(segment.b1))));
  }
  return cap;
}
O.riverInfo = (x, z) => { if (z > 300) { if (ST) streamAt(x, z); else stD = Infinity; return { d: stD, y: stY, hw: ST ? ST.hw : 0 }; } riverAt(x, z); return { d: rivD, y: rivY, hw: rivHW }; };
O.fieldEdge = (x, z) => { farmAt(x, z); return fieldD; };
O.fieldMeadow = (x, z) => { farmAt(x, z); return fieldId >= 0.8; };
O.fieldWheat = (x, z) => { farmAt(x, z); return x < -660 && z > -300 && z < O.coastZ(x) - 30 && fieldId < 0.3 && fieldD > 7 && laneD > 7; };
AF.test('outland: road grid matches brute force within sixteen metres', () => {
  let checked = 0, worst = 0;
  for (const segment of segments) for (let index = 0; index < 32; index++) {
    const along = AF.hash2(index, segment.x), side = (AF.hash2(index + 73, segment.z) * 2 - 1) * 20;
    const x = segment.x + segment.dx * along - segment.dz / segment.length * side, z = segment.z + segment.dz * along + segment.dx / segment.length * side;
    roadAt(x, z, true); const exact = roadD, height = roadY, kind = roadKind, stripe = roadS;
    roadAt(x, z);
    if (exact <= 16) { checked++; worst = Math.max(worst, Math.abs(exact - roadD), Math.abs(height - roadY), Math.abs(stripe - roadS), kind === roadKind ? 0 : 1); }
    else if (roadD < 16) worst = Infinity;
  }
  return { ok: checked > 500 && worst < 0.000001, info: checked + ' samples, worst error ' + worst };
});
AF.test('outland: dry scrub blends continuously into Eastwood', () => {
  let jump = 0;
  for (let x = 600; x < 1080; x += 2) for (let z = -100; z < 250; z += 10) jump = Math.max(jump, Math.abs(O.dryWeight(x, z) - O.dryWeight(x + 0.25, z)));
  return { ok: O.biome(940, 80) === 'desert' && O.biome(700, -150) === 'forest' && jump < 0.02, info: 'maximum blend step ' + jump };
});
AF.test('outland: roads stay dry off their bridges and keep bounded grades', () => {
  let water = 0, grade = 0, checked = 0, worst = '';
  for (const road of P.roads) for (let index = 1; index < road.points.length; index++) {
    const start = road.points[index - 1], end = road.points[index], length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    if (W.col(start[0], start[1]) >= 0 || W.col(end[0], end[1]) >= 0) continue;
    const g = Math.abs(road.heights[index] - road.heights[index - 1]) / length / road.grade; if (g > grade) { grade = g; worst = road.name; }
    if (road.flags[index] || road.flags[index - 1]) continue;
    checked++; if (O.waterY((start[0] + end[0]) / 2, (start[1] + end[1]) / 2) !== null) water++;
  }
  return { ok: checked > 500 && !water && grade <= 1.02, info: checked + ' samples, wet ' + water + ', worst grade/limit ' + grade.toFixed(3) + ' (' + worst + ')' };
});
AF.test('outland: ring road loops the range with bridges, tunnels and wayside stops', () => {
  const ring = P.roads.find((road) => road.ring);
  let length = 0, bridges = 0, tunnels = 0, deckOk = true;
  for (let index = 1; index < ring.points.length; index++) length += Math.hypot(ring.points[index][0] - ring.points[index - 1][0], ring.points[index][1] - ring.points[index - 1][1]);
  for (let index = 1; index < ring.flags.length; index++) if (ring.flags[index] !== ring.flags[index - 1]) { if (ring.flags[index] === 1) bridges++; if (ring.flags[index] === 2) tunnels++; }
  for (let index = 0; index < ring.points.length; index += 7) { const [x, z] = ring.points[index], deck = O.deckY(x, z, ring.heights[index] + 0.5); if (Math.abs(deck - ring.heights[index] - ring.lift) > 0.02) deckOk = false; }
  return { ok: length > 2000 && bridges >= 2 && tunnels >= 1 && deckOk && O.wayside.length >= 6, info: Math.round(length) + ' m, ' + bridges + ' bridges, ' + tunnels + ' tunnels, ' + O.wayside.length + ' stops, deck ' + deckOk };
});
AF.test('outland: rivers run downhill to the sea or the Solace falls, bridged where roads cross', () => {
  let uphill = 0, dry = 0, unbridged = 0, ends = [];
  for (const river of O.rivers) {
    for (let index = 1; index < river.levels.length; index++) if (river.levels[index] > river.levels[index - 1] + 1e-6) uphill++;
    for (let index = 4; index < river.pts.length - 4; index += 9) { const [x, z] = river.pts[index]; if (W.col(x, z) < 0 && O.waterY(x, z) === null) dry++; }
    ends.push(river.levels[river.levels.length - 1].toFixed(1));
  }
  for (const segment of segments) if (segment.flag !== 1) { const x = segment.x + segment.dx / 2, z = segment.z + segment.dz / 2; riverAt(x, z); if (rivD < rivHW) unbridged++; }
  return { ok: O.rivers.length >= 3 && !uphill && !dry && !unbridged, info: O.rivers.length + ' rivers, ends ' + ends.join('/') + ', uphill ' + uphill + ', dry ' + dry + ', unbridged ' + unbridged };
});
AF.test('outland: south coast has coves and anchored city joins', () => {
  let lo = Infinity, hi = -Infinity;
  for (let distance = 80; distance < 550; distance += 10) { const value = O.coastZ(W.X0 - distance); lo = Math.min(lo, value); hi = Math.max(hi, value); }
  const west = Math.abs(O.coastZ(W.X0 - 0.01) - AF.land.BEACH.shore(W.X0)), east = Math.abs(O.coastZ(W.x1 + 0.01) - 210);
  return { ok: hi - lo > 35 && west < 0.01 && east < 0.01, info: 'coast range ' + (hi - lo).toFixed(1) + ', joins ' + west + '/' + east };
});
O.cacheStats = () => ({ tiles: tiles.size, bytes: tiles.size * 2048, edges: edges.size });
// ---------------------------------------------------------------- network generation (build 496): rivers, then road profiles, wayside stops
function catmull(ctrl, spacing) {
  const out = [];
  for (let index = 0; index < ctrl.length - 1; index++) {
    const p0 = ctrl[Math.max(0, index - 1)], p1 = ctrl[index], p2 = ctrl[index + 1], p3 = ctrl[Math.min(ctrl.length - 1, index + 2)];
    const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / spacing));
    for (let step = 0; step < steps; step++) {
      const t = step / steps, t2 = t * t, t3 = t2 * t, at = (axis) => 0.5 * (2 * p1[axis] + (p2[axis] - p0[axis]) * t + (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t2 + (3 * p1[axis] - p0[axis] - 3 * p2[axis] + p3[axis]) * t3);
      out.push([at(0), at(1)]);
    }
  }
  out.push([ctrl[ctrl.length - 1][0], ctrl[ctrl.length - 1][1]]);
  return out;
}
const RIVERS = [
  { name: 'Upper Solace', w: 9, endY: AF.PLAN.river.headY, pts: [[318, -905], [340, -820], [372, -735], [392, -640], [402, -560], [396, -470], [390, -440], [388, -390], [386, -330], [AF.PLAN.river.x(-300), -300]] },
  { name: 'Tamsin River', w: 10, startY: P.lake.waterY, pts: [[-112, -648], [-150, -640], [-220, -625], [-330, -600], [-450, -575], [-570, -535], [-660, -490], [-705, -455], [-735, -380], [-745, -290], [-752, -200], [-748, -110], [-742, -30], [-748, 40], [-758, 110], [-752, 190], [-750, 300]] },
  { name: 'Ochre River', w: 8, startY: waters[1].waterY, pts: [[840, -170], [846, -150], [862, -110], [892, -50], [928, 10], [938, 70], [944, 130], [948, 200], [950, 310]] },
  // a mountain stream that cascades down the range into Lake Tamsin's north shore (49-outland draws its steep reach as falls)
  { name: 'Tamsin Falls', w: 6, endY: P.lake.waterY, pts: [[-28, -822], [-40, -804], [-31, -786], [-44, -766], [-36, -746], [-46, -726], [-42, -703]] },
];
function buildRivers() {
  riverReady = false; riverSegs.length = 0; riverGrid.clear(); O.rivers.length = 0;
  for (const spec of RIVERS) {
    const pts = catmull(spec.pts, 8), raw = [];
    let level = spec.startY ?? Infinity;
    for (const [x, z] of pts) {
      let lake = false; for (const entry of waters) if (waterE(x, z, entry) < 1.25) lake = true;
      if (!lake) level = Math.min(level, O.smoothH(x, z) - 1.6);
      raw.push(Math.max(level, spec.endY ?? -1.25, -1.25));
    }
    if (spec.endY !== undefined) raw[raw.length - 1] = spec.endY;
    const levels = raw.map((value, index) => { let sum = 0, count = 0; for (let k = Math.max(0, index - 2); k <= Math.min(raw.length - 1, index + 2); k++) { sum += raw[k]; count++; } return sum / count; });
    for (let index = 1; index < levels.length; index++) levels[index] = Math.min(levels[index], levels[index - 1]);
    if (spec.endY !== undefined) levels[levels.length - 1] = Math.min(levels[levels.length - 2], spec.endY);
    const steps = cascade(pts, levels, 2), river = { name: spec.name, pts: steps.pts, levels: steps.levels, falls: steps.falls, hw: spec.w / 2 }; O.rivers.push(river);
    for (let index = 1; index < pts.length; index++) {
      const a = pts[index - 1], b = pts[index], dx = b[0] - a[0], dz = b[1] - a[1], segment = { x: a[0], z: a[1], dx, dz, len2: dx * dx + dz * dz || 1, y0: steps.bed[index][0], y1: steps.bed[index][1], hw: river.hw };
      riverSegs.push(segment); bucketRiver(segment);
    }
    const middle = pts[Math.floor(pts.length / 2)]; AF.addLabel(spec.name, middle[0], middle[1], 'place');
  }
  // Serena Isle's stream (carved by the island's own height function; 49-outland draws its water and falls with the rivers)
  if (ST) { O.rivers.push({ name: ST.name, pts: ST.pts, levels: ST.levels, falls: ST.falls, hw: ST.hw }); AF.addLabel(ST.name, ST.lip[0], ST.lip[1], 'place'); }
  riverReady = true;
}
function nearestOn(road, x, z) {
  let best = Infinity, y = 0, flag = 0, gx = 0, gz = 0;
  for (let index = 1; index < road.points.length; index++) {
    const a = road.points[index - 1], b = road.points[index], dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz || 1, t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / len2, 0, 1);
    const distance = (x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2;
    if (distance < best) { best = distance; y = lerp(road.heights[index - 1], road.heights[index], t); flag = road.flags[index - 1] === road.flags[index] ? road.flags[index] : 0; const rise = (road.heights[index] - road.heights[index - 1]) / len2, terminal = t === 0 && index === 1 || t === 1 && index === road.points.length - 1; gx = terminal ? NaN : dx * rise; gz = dz * rise; }
  }
  // gx, gz: the host's surface gradient there (its cross-section is level); NaN past the host's own end (end-to-end joins)
  return { d: Math.sqrt(best), y, flag, gx, gz };
}
// dense centreline + height profile: smoothed terrain, grade-limited, anchored to the city and to roads already profiled;
// flags 1 = bridge (over water or > 7 m above ground), 2 = tunnel (ring only, > 12 m under ground)
function profile(road, done) {
  const kind = road.kind, pts = catmull(road.ctrl, kind === 2 ? 5 : 6), n = pts.length;
  const base = new Float64Array(n), lo = new Float64Array(n).fill(-Infinity), anchor = new Float64Array(n).fill(NaN), water = new Uint8Array(n), step = new Float64Array(n), slopeX = new Float64Array(n).fill(NaN), slopeZ = new Float64Array(n);
  for (let index = 0; index < n; index++) {
    const x = pts[index][0], z = pts[index][1];
    if (index) step[index] = Math.hypot(x - pts[index - 1][0], z - pts[index - 1][1]);
    if (W.col(x, z) >= 0) { base[index] = anchor[index] = W.groundY(x, z); continue; }
    base[index] = O.smoothH(x, z);
    const gx = clamp(x, W.X0 + 0.01, W.x1 - 0.01), gz = clamp(z, W.Z0 + 0.01, W.z1 - 0.01);
    if (Math.hypot(x - gx, z - gz) < 1.5) anchor[index] = W.groundY(gx, gz);
    riverAt(x, z); if (rivD < rivHW + 5) { lo[index] = rivY + (kind === 2 ? 1.8 : 3.4); water[index] = 1; }
    for (const lake of waters) if (waterE(x, z, lake) < 1.1) { lo[index] = Math.max(lo[index], lake.waterY + 3); water[index] = 1; }
    if (base[index] < 0) { lo[index] = Math.max(lo[index], 2.5); water[index] = 1; }
    const end = index === 0 || index === n - 1, near = index <= 2 || index >= n - 3;
    // junctions: everything on an older road's carriageway, and near this road's ends the first vertex past its edge, takes the
    // older road's level, so the trimmed ribbon meets it flush
    for (const other of done) { const hit = nearestOn(other, x, z); if (hit.d < (near ? Math.max(end ? 8 : 0, other.w / 2 + 6.5) : other.w / 2 + 2) && hit.flag === 0) { anchor[index] = hit.y; const beside = pastEnd(other, x, z); slopeX[index] = beside ? NaN : hit.gx; slopeZ[index] = beside ? 0 : hit.gz; } }
  }
  const radius = road.ring ? 6 : kind === 1 ? 4 : kind === 2 ? 1 : 5;
  let current = base.map((value, index) => Math.max(value, lo[index]));
  for (let pass = 0; pass < 2; pass++) current = current.map((_, index) => { let sum = 0, count = 0; for (let k = Math.max(0, index - radius); k <= Math.min(n - 1, index + radius); k++) { sum += current[k]; count++; } return sum / count; });
  const y = current, grade = road.grade;
  for (let iteration = 0; iteration < 4; iteration++) {
    for (let index = 0; index < n; index++) y[index] = Number.isNaN(anchor[index]) ? Math.max(y[index], lo[index]) : anchor[index];
    for (let index = 1; index < n; index++) if (Number.isNaN(anchor[index])) y[index] = clamp(y[index], y[index - 1] - grade * step[index], y[index - 1] + grade * step[index]);
    for (let index = n - 2; index >= 0; index--) if (Number.isNaN(anchor[index])) y[index] = clamp(y[index], y[index + 1] - grade * step[index + 1], y[index + 1] + grade * step[index + 1]);
  }
  // round off the grade breaks the clamp leaves (a car felt each one as a bump), then re-check the limit
  for (let pass = 0; pass < 3; pass++) {
    const prev = y.slice();
    for (let index = 1; index < n - 1; index++) if (Number.isNaN(anchor[index])) y[index] = Math.max(lo[index], (prev[index - 1] + 2 * prev[index] + prev[index + 1]) / 4);
  }
  for (let index = 1; index < n; index++) if (Number.isNaN(anchor[index])) y[index] = clamp(y[index], y[index - 1] - grade * step[index], y[index - 1] + grade * step[index]);
  for (let index = n - 2; index >= 0; index--) if (Number.isNaN(anchor[index])) y[index] = clamp(y[index], y[index + 1] - grade * step[index + 1], y[index + 1] + grade * step[index + 1]);
  const raw = new Uint8Array(n), flags = new Uint8Array(n);
  for (let index = 0; index < n; index++) if (Number.isNaN(anchor[index]) || W.col(pts[index][0], pts[index][1]) < 0) {
    if (water[index] || kind !== 2 && y[index] - base[index] > 7) raw[index] = 1; else if (road.ring && base[index] - y[index] > 12) raw[index] = 2;
  }
  for (let index = 0; index < n; index++) flags[index] = raw[index] || (raw[index - 1] === 1 || raw[index + 1] === 1 ? 1 : 0);
  for (let index = 0; index < n;) { if (flags[index] !== 2) { index++; continue; } let end = index; while (end < n && flags[end] === 2) end++; if (end - index < 4) flags.fill(0, index, end); index = end; }
  for (let index = 0; index < n; index++) if (W.col(pts[index][0], pts[index][1]) >= 0) flags[index] = 0;
  // junction cross-fall: where an asphalt road takes an older road's level, its cross-section also takes that road's slope
  // (a level cross-section meeting a climbing road left a step at the seam); fades out one vertex past the junction
  const bank = new Float64Array(n);
  if (kind === 0) for (let index = 0; index < n; index++) {
    let source = index, weight = 1;
    if (Number.isNaN(slopeX[index])) { weight = 0.5; source = index > 0 && !Number.isNaN(slopeX[index - 1]) ? index - 1 : index < n - 1 && !Number.isNaN(slopeX[index + 1]) ? index + 1 : -1; }
    if (source < 0) continue;
    const before = pts[Math.max(0, index - 1)], after = pts[Math.min(n - 1, index + 1)], tx = after[0] - before[0], tz = after[1] - before[1], length = Math.hypot(tx, tz) || 1;
    bank[index] = weight * (slopeX[source] * -tz + slopeZ[source] * tx) / length;
  }
  road.points = pts; road.heights = Array.from(y); road.flags = flags; road.base = base; road.bank = Array.from(bank); setEnds(road);
}
const STOPS = [['kiosk', 'Wayside Kiosk', 7], ['houses', 'Roadside Cottages', 17], ['fuel', 'Ring Road Fuel', 14], ['supermarket', 'Ridgeway Market', 19], ['diner', 'Summit Diner', 12], ['houses', 'Pine Row', 17],
  ['mall', 'Range Shopping Centre', 26], ['motel', 'Lookout Motel', 16], ['kiosk', 'Farm Stall', 7], ['houses', 'Hilltop Homes', 17], ['diner', 'Valley View Cafe', 12], ['supermarket', 'Westmoor Co-op', 19]];
function wayside(ring, done) {
  const pts = ring.points, n = pts.length, cum = [0];
  for (let index = 1; index < n; index++) cum.push(cum[index - 1] + Math.hypot(pts[index][0] - pts[index - 1][0], pts[index][1] - pts[index - 1][1]));
  const drives = [];
  let s = 160, count = 0;
  while (s < cum[n - 1] - 120 && count < STOPS.length) {
    const [kind, name, R] = STOPS[count];
    let placed = null;
    for (let attempt = 0; attempt < 6 && !placed; attempt++) {
      const at = s + attempt * 45; let index = 1; while (index < n - 2 && cum[index] < at) index++;
      let clear = true; for (let k = Math.max(0, index - 7); k <= Math.min(n - 1, index + 7); k++) if (ring.flags[k]) clear = false;
      if (!clear) continue;
      const tx = pts[index + 1][0] - pts[index - 1][0], tz = pts[index + 1][1] - pts[index - 1][1], tl = Math.hypot(tx, tz);
      for (const side of count % 2 ? [1, -1] : [-1, 1]) {
        const nx = -tz / tl * side, nz = tx / tl * side, offset = ring.w / 2 + 5 + R * 1.42, cx = pts[index][0] + nx * offset, cz = pts[index][1] + nz * offset, y = ring.heights[index];
        if (W.col(cx, cz) >= 0 || cx < P.play.x0 + R || cx > P.play.x1 - R || cz < P.play.z0 + R) continue;
        let bad = false;
        for (const [dx, dz] of [[0, 0], [-R, -R], [R, -R], [-R, R], [R, R]]) { const h = O.h(cx + dx, cz + dz); if (O.waterY(cx + dx, cz + dz) !== null || Math.abs(h - y) > 10) bad = true; riverAt(cx + dx, cz + dz); if (rivD < rivHW + 14) bad = true; }
        for (const pad of O.pads) if (Math.abs(pad.x - cx) < pad.rx + R + 24 && Math.abs(pad.z - cz) < pad.rz + R + 24) bad = true;
        for (const other of done) if (other !== ring && nearestOn(other, cx, cz).d < R * 1.42 + other.w / 2 + 8) bad = true;
        if (bad) continue;
        const face = Math.abs(nx) > Math.abs(nz) ? [-Math.sign(nx), 0] : [0, -Math.sign(nz)];
        placed = { name, kind, x: Math.round(cx), z: Math.round(cz), rx: R, rz: R, y: Math.round(y * 4) / 4, bank: 12, props: [], face, rot: face[1] > 0 ? 0 : face[0] > 0 ? 1 : face[1] < 0 ? 2 : 3, ringS: cum[index], roadX: pts[index][0], roadZ: pts[index][1] };
        // the drive stops at the forecourt edge of the pad (bays, buildings and picnic tables stand behind it)
        const start = [pts[index][0] + nx * (ring.w / 2 - 0.5), pts[index][1] + nz * (ring.w / 2 - 0.5)], stop = [placed.x + face[0] * R, placed.z + face[1] * R];
        const rise = (ring.heights[index + 1] - ring.heights[index - 1]) / (tl * tl), dl = Math.hypot(stop[0] - start[0], stop[1] - start[1]) || 1;
        const bank = (tx * rise * -(stop[1] - start[1]) + tz * rise * (stop[0] - start[0])) / dl;
        drives.push({ name: name + ' drive', w: 6, surface: 'asphalt', kind: 0, grade: 0.1, driveway: true, ctrl: [start, stop],
          points: [0, 1, 2, 3, 4].map((k) => [lerp(start[0], stop[0], k / 4), lerp(start[1], stop[1], k / 4)]), heights: [0, 1, 2, 3, 4].map((k) => lerp(y, placed.y, k / 4)), flags: new Uint8Array(5), bank: [0, 1, 2, 3, 4].map((k) => bank * (1 - k / 4)) });
        break;
      }
    }
    if (placed) { O.wayside.push(placed); O.pads.push(placed); AF.addLabel(name, placed.x, placed.z, 'place'); AF.addLight({ x: placed.x, y: placed.y + 5, z: placed.z, color: 0xffd08a, intensity: 1, range: 14, kind: 'street' }); count++; }
    s += placed ? 230 + AF.hash2(count, 17) * 120 : 90;
  }
  return drives;
}
function register(road) {
  let acc = 0;
  road.order = P.roads.indexOf(road); road.lift = 0.05; setEnds(road);
  for (let index = 1; index < road.points.length; index++) {
    const start = road.points[index - 1], end = road.points[index], dx = end[0] - start[0], dz = end[1] - start[1], len2 = dx * dx + dz * dz || 1e-6;
    const flag = road.flags[index - 1] === road.flags[index] ? road.flags[index] : 0, length = Math.sqrt(len2);
    const segment = { x: start[0], z: start[1], dx, dz, len2, length, y0: road.heights[index - 1], y1: road.heights[index], acc, kind: road.kind, hw: road.w / 2, flag, deck: road.kind === 0 || flag === 1, road,
      lift: road.lift, grade: Math.abs(road.heights[index] - road.heights[index - 1]) / length, first: index === 1, last: index === road.points.length - 1,
      b0: road.bank ? road.bank[index - 1] : 0, b1: road.bank ? road.bank[index] : 0 };
    segments.push(segment); acc += segment.length; bucketRoad(segment);
  }
}
function bucketRoad(segment) {
  const x0 = Math.floor((Math.min(segment.x, segment.x + segment.dx) - 44) / 64), x1 = Math.floor((Math.max(segment.x, segment.x + segment.dx) + 44) / 64);
  const z0 = Math.floor((Math.min(segment.z, segment.z + segment.dz) - 44) / 64), z1 = Math.floor((Math.max(segment.z, segment.z + segment.dz) + 44) / 64);
  for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) { const key = ix * 10000 + iz; let bucket = roadGrid.get(key); if (!bucket) { bucket = []; roadGrid.set(key, bucket); } bucket.push(segment); }
}
function bucketRiver(segment) {
  const ax = segment.x, az = segment.z, bx = ax + segment.dx, bz = az + segment.dz;
  for (let ix = Math.floor((Math.min(ax, bx) - 100) / 64); ix <= Math.floor((Math.max(ax, bx) + 100) / 64); ix++) for (let iz = Math.floor((Math.min(az, bz) - 100) / 64); iz <= Math.floor((Math.max(az, bz) + 100) / 64); iz++) {
    const key = ix * 10000 + iz; let bucket = riverGrid.get(key); if (!bucket) { bucket = []; riverGrid.set(key, bucket); } bucket.push(segment);
  }
}
AF.onBuild('outland-boundary', 496, () => {
  O.edgeReady = false; tiles.clear(); edges.clear(); segments.length = 0; roadGrid.clear(); O.wayside.length = 0;
  buildRivers();
  const done = [], order = [...P.roads.filter((road) => road.ring), ...P.roads.filter((road) => !road.ring)];
  for (const road of order) {
    // forks leave the ring at the nearest at-grade point (never from a bridge or a tunnel); `joinsRing` roads end on its side (a T)
    for (const end of [0, road.ctrl.length - 1]) {
      if (!(end === 0 ? road.fork || road.kind === 2 : road.joinsRing) || !done.length) continue;
      const ring = done[0], [fx, fz] = road.ctrl[end]; let best = Infinity, at = -1;
      for (let index = 3; index < ring.points.length - 3; index++) {
        let level = true; for (let k = index - 3; k <= index + 3; k++) if (ring.flags[k]) level = false;
        const d = Math.hypot(ring.points[index][0] - fx, ring.points[index][1] - fz); if (level && d < best) { best = d; at = index; }
      }
      if (at >= 0 && best < 150) road.ctrl[end] = [ring.points[at][0], ring.points[at][1]];
    }
    profile(road, done); done.push(road);
  }
  for (const road of P.roads) register(road);
  O.edgeReady = true; tiles.clear();
});
// after the rural site pads (44-sites, 496.2): stops along the ring keep clear of them
AF.onBuild('outland-wayside', 496.25, () => {
  const drives = wayside(P.roads.find((road) => road.ring), P.roads.slice());
  for (const road of drives) { P.roads.push(road); register(road); }
  tiles.clear();
});
for (const road of P.roads) { road.ctrl = road.points.map((point) => [point[0], point[1]]); road.kind = road.surface === 'gravel' ? 1 : road.surface === 'trail' ? 2 : 0; road.grade = road.ring ? 0.07 : road.kind === 2 ? 0.3 : 0.1; road.flags = new Uint8Array(road.points.length); }
for (const entry of [['Solace Range', 220, -780], ['Park Valley', -40, -440], ['Lake Tamsin', -40, -650], ['Westmoor', -1000, -100], ['Eastwood', 800, -160], ['Serena Isle', ISLE.cx, ISLE.cz], ['Tamsin Jungle', 715, -375]]) AF.addLabel(entry[0], entry[1], entry[2]);
AF.addLabel('Mirror Lake', 828, -198);
AF.addLabel('Ochre Flats', 930, 70);
for (const road of P.roads) { const point = road.points[1]; AF.addLabel(road.name, point[0], point[1], 'street'); }

// ---------------------------------------------------------------- tile mesher (49-outland quadtree tiles): runs here and on the workers
const quadP = new Float64Array(12), quadUV = new Float64Array(8);
const setP = (a, b, c, d, e, f, g, h, i, j, k, l) => { const q = quadP; q[0] = a; q[1] = b; q[2] = c; q[3] = d; q[4] = e; q[5] = f; q[6] = g; q[7] = h; q[8] = i; q[9] = j; q[10] = k; q[11] = l; };
const setUV = (a, b, c, d, e, f, g, h) => { const q = quadUV; q[0] = a; q[1] = b; q[2] = c; q[3] = d; q[4] = e; q[5] = f; q[6] = g; q[7] = h; };
const terrainBuf = O.terrainBuf = { n: 0, p: new Float32Array(98304 * 3), uv: new Float32Array(98304 * 2), pal: new Uint16Array(98304), an: new Uint8Array(98304), idx: new Uint32Array(147456),   // (the busiest tile uses ~35 k)
  quadS(points, tex, first, second, third, fourth, color, normal, ao0, ao1, ao2, ao3) {
    const base = this.n; if (base + 4 > this.pal.length) throw new Error('outland mesh scratch capacity');
    for (let corner = 0; corner < 4; corner++) {
      const source = corner === 0 ? first : corner === 1 ? second : corner === 2 ? third : fourth, vertex = base + corner;
      for (let axis = 0; axis < 3; axis++) this.p[vertex * 3 + axis] = points[source * 3 + axis];
      this.uv[vertex * 2] = tex[source * 2]; this.uv[vertex * 2 + 1] = tex[source * 2 + 1]; this.pal[vertex] = color;
      this.an[vertex] = (corner === 0 ? ao0 : corner === 1 ? ao1 : corner === 2 ? ao2 : ao3) * 8 + normal;
    }
    const offset = base / 4 * 6, reverse = ao0 + ao2 < ao1 + ao3;
    this.idx[offset] = base + (reverse ? 1 : 0); this.idx[offset + 1] = base + (reverse ? 2 : 1); this.idx[offset + 2] = base + (reverse ? 3 : 2);
    this.idx[offset + 3] = base + (reverse ? 1 : 0); this.idx[offset + 4] = base + (reverse ? 3 : 2); this.idx[offset + 5] = base + (reverse ? 0 : 3); this.n += 4;
  },
  *geometryG() { return yield* AF.GeoBuf.prototype.geometryG.call({ n: this.n, p: this.p.subarray(0, this.n * 3), uv: this.uv.subarray(0, this.n * 2), pal: this.pal.subarray(0, this.n), an: this.an.subarray(0, this.n), idx: this.idx.subarray(0, this.n / 4 * 6) }, true); }
};
const inside = (x, z) => x >= W.X0 && x < W.x1 && z >= W.Z0 && z < W.z1;
// ---- the mesher: a tile is 64 x 64 cells of size / 64 m, exactly the stepped surface at levels 0 and 1 (and 2 where it is all 2 m slabs)
// and point samples of it beyond. Levels 0 and 1 work in blocks of two cells, split in four only where the ground is. Level tops merge greedily by height, colour and
// baked corner occlusion; sheer faces merge along their run in beds (a lip of turf, then rock strata by absolute height, so a cliff is
// a few long quads). Every tile closes its own four sides: each border face runs on down below the neighbour's ground as a skirt, so
// tiles of any two levels meet without cracks and no edge is ever bent. Faces under the sea are left out.
const GN = 68, gridH = new Float32Array(GN * GN), gridI = new Int16Array(GN * GN), gridF = new Uint8Array(GN * GN), gridS = new Float32Array(GN * GN);
const HN = 66, cellY = new Float32Array(HN * HN), cellI = new Int16Array(HN * HN), used = new Uint8Array(64 * 64), shade = new Uint8Array(64 * 64);
const SEABED = -2.6, CITY = -2, GAP = -1;
// occlusion of a top's corner: its two side neighbours and the diagonal one, by how far they rise above it
const over = (rise) => rise > 1.9 ? 2 : rise > 0.6 ? 1 : 0;
function shadeOf(H, at, row, h) {
  const w = over(H[at - 1] - h), e = over(H[at + 1] - h), n = over(H[at - row] - h), s = over(H[at + row] - h);
  const a00 = 3 - Math.min(2, w + n || (over(H[at - row - 1] - h) ? 1 : 0)), a01 = 3 - Math.min(2, w + s || (over(H[at + row - 1] - h) ? 1 : 0));
  const a11 = 3 - Math.min(2, e + s || (over(H[at + row + 1] - h) ? 1 : 0)), a10 = 3 - Math.min(2, e + n || (over(H[at - row + 1] - h) ? 1 : 0));
  return a00 | a01 << 2 | a11 << 4 | a10 << 6;
}
const LEVEL_SHADE = 0xff;
// greedy tops over n x n cells of size s: H / I with a border of `pad` cells and row length `row`; cells already in `used` are skipped
function tops(buf, x0, z0, n, s, H, I, row, pad) {
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const cell = r * n + c; if (used[cell]) continue;
    const at = (r + pad) * row + c + pad, h = H[at], color = I[at], a = shade[cell];
    const alongX = (a & 3) === (a >> 6 & 3) && (a >> 2 & 3) === (a >> 4 & 3), alongZ = (a & 3) === (a >> 2 & 3) && (a >> 6 & 3) === (a >> 4 & 3);
    const same = (k, q) => !used[k] && I[q] === color && H[q] === h && shade[k] === a;
    let run = 1, depth = 1;
    if (alongX) while (c + run < n && same(cell + run, at + run)) run++;
    if (alongZ) grow: while (r + depth < n) { for (let k = 0; k < run; k++) if (!same(cell + depth * n + k, at + depth * row + k)) break grow; depth++; }
    for (let k = 0; k < depth; k++) used.fill(1, cell + k * n, cell + k * n + run);
    const xa = x0 + c * s, za = z0 + r * s, xb = xa + run * s, zb = za + depth * s;
    setP(xa, h, za, xa, h, zb, xb, h, zb, xb, h, za); setUV(xa * 4, za * 4, xa * 4, zb * 4, xb * 4, zb * 4, xb * 4, za * 4);
    buf.quadS(quadP, quadUV, 0, 1, 2, 3, pal[color], 2, a & 3, a >> 2 & 3, a >> 4 & 3, a >> 6 & 3);
  }
}
// the pieces of one sheer face [lo, hi] under a top of palette index I, into SEG (y0, y1, colour, flags: bottom ao | top ao << 2 | riser << 4)
const SEG = new Float64Array(4 * 48), OPEN = new Float64Array(5 * 48);
let segN = 0;
const seg = (y0, y1, color, flags) => { if (y1 > y0 && segN < 48) { const o = segN++ * 4; SEG[o] = y0; SEG[o + 1] = y1; SEG[o + 2] = color; SEG[o + 3] = flags; } };
let rocky = false;   // the range's turf grows on rock, not soil
function faceOf(lo, hi, I, s) {
  const rise = hi - lo, set = rocky && SIDE_SET[I] === 0 ? 3 : SIDE_SET[I];
  const lip = SIDE_LIP[I];
  // low steps keep the top's colour (turf up to a metre, or a cell: the same slope keeps its colour at every level of detail); quarter-metre ones, and sand up to half a metre, are also lit as their top,
  // so lawns, lanes and beaches read as soft slopes
  if (rise <= Math.max(lip > 0 ? Math.max(1, s) : 0.5, s * 0.5) + 1e-6) { const flat = rise < (lip < 0 ? 0.6 : 0.3); seg(lo, hi, flat ? plain[I] : pal[I], flat ? 47 : (rise > 0.4 && s < 4 ? 2 : 3) | 12 | 16); return; }
  const beds = BEDS[set], thick = Math.max(BED_H[set], s);
  if (s > 2) { const k = Math.floor((lo + hi) / 2 / 14) % 3; seg(lo, hi, pal[lip > 0 && rise < s ? I : beds[k < 0 ? k + beds.length : k]], 13); return; }   // far off: one piece a face, in broad bands (a bed a cell read as speckle)
  let y = hi;
  if (lip > 0) { y = Math.max(lo, hi - Math.max(lip, s * 0.25)); seg(y, hi, pal[I], 15); }
  for (let first = lip > 0; y > lo + 1e-6; first = false) {
    const bed = Math.ceil(y / thick - 1e-6) - 1, y0 = segN > 40 ? lo : Math.max(lo, bed * thick), k = Math.floor(bed * thick / BED_H[set]) % beds.length;
    seg(y0, y, pal[y0 < -0.6 ? 89 : beds[k < 0 ? k + beds.length : k]], (y0 <= lo + 1e-6 ? 1 : 3) | (first ? 8 : 12)); y = y0;
  }
}
// a face on the plane of cell line `line` (dir 0 +x, 1 -x, 2 +z, 3 -z), cells a0..a1 along it
function face(buf, x0, z0, t, dir, line, a0, a1, y0, y1, color, flags) {
  const plane = (dir < 2 ? x0 : z0) + (line + (dir & 1 ? 0 : 1)) * t, base = dir < 2 ? z0 : x0, u0 = base + a0 * t, u1 = base + a1 * t;
  if (dir < 2) setP(plane, y0, u0, plane, y0, u1, plane, y1, u1, plane, y1, u0); else setP(u0, y0, plane, u1, y0, plane, u1, y1, plane, u0, y1, plane);
  setUV(u0 * 4, y0 * 4, u1 * 4, y0 * 4, u1 * 4, y1 * 4, u0 * 4, y1 * 4);
  const flip = dir === 0 || dir === 3, low = flags & 3, high = flags >> 2 & 3;
  buf.quadS(quadP, quadUV, 0, flip ? 3 : 1, 2, flip ? 1 : 3, color, flags & 32 ? 2 : (dir < 2 ? dir : dir + 2) + (flags & 16 ? 32 : 0), low, flip ? high : low, high, flip ? low : high);
}
// a skirt never hangs into a tube: over the hollow (and its walls) it ends in the metre of rock above the roof
function skirtFoot(y, foot, x, z, t) {
  if (t > 1 || z < 300 || !tunnelAt(x, z) || TN_.end || TN_.d > TN_.hw + 2) return foot;
  return Math.min(y, Math.max(foot, TN_.ceil + 1.25));   // (the shell tops out at ceil + 1; roofs step between cells)
}
// one tile { x, z, size } into O.terrainBuf; rim (512) = per side (x0, x1, z0, z1) the 64 border tops, then their skirts' feet (NaN where
// nothing is drawn). buf.fine = cells that hide detail a finer tile would show, buf.steep = share of steep cells.
O.meshTileG = function* (entry, rim) {
  const near = entry.size <= 64, level0 = entry.size <= 32, t = entry.size / 64, s = near ? t * 2 : t, n = entry.size / s, x0 = entry.x, z0 = entry.z, buf = terrainBuf;
  buf.n = 0; buf.steep = 0; buf.fine = 0; rim.fill(NaN); rocky = z0 + entry.size / 2 < -340; let city = false;
  for (let r = -2; r < n + 2; r++) {
    for (let c = -2; c < n + 2; c++) {
      const x = x0 + (c + 0.5) * s, z = z0 + (r + 0.5) * s, at = (r + 2) * GN + c + 2;
      let h = -4; gridI[at] = GAP; gridF[at] = 0;
      if (inside(x, z)) { h = W.groundY(x, z); gridI[at] = CITY; city = true; }
      else if (!seaFar(x, z)) {
        h = cellH(x, z, s); gridF[at] = (cellFine ? 1 : 0) | (cellSlab ? 2 : 0);
        if (z <= 300) { const cap = ribbonCap(x, z, s); if (h > cap) h = Math.floor(cap * 4) / 4; }
        if (!near && cellFine && h > SEABED && r >= 0 && c >= 0 && r < n && c < n) buf.fine++;
      }
      gridH[at] = h;
    }
    if ((r & 3) === 3) yield;
  }
  const wide = s < 2 ? 2 : 1; let steep = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const at = (r + 2) * GN + c + 2, h = gridH[at]; if (gridI[at] === CITY || h <= SEABED) continue;
      const slope = gridS[at] = (Math.abs(gridH[at + wide] - gridH[at - wide]) + Math.abs(gridH[at + wide * GN] - gridH[at - wide * GN])) / (2 * wide * s);
      if (slope > 0.45) steep++;
      if (near && gridF[at] & 1) continue;
      const x = x0 + (c + 0.5) * s, z = z0 + (r + 0.5) * s;
      gridI[at] = s < 2 && gridF[at] & 2 ? colorIndex(Math.floor(x / 2) * 2 + 1, Math.floor(z / 2) * 2 + 1, h, slope, 2) : colorIndex(x, z, h, slope, s);
    }
    if ((r & 7) === 7) yield;
  }
  buf.steep = steep / (n * n);
  // the face grid: the cells themselves (split blocks sampled there on levels 0 and 1), one more all round
  for (let r = -1; r <= 64; r++) {
    for (let c = -1; c <= 64; c++) {
      const at = (r + 1) * HN + c + 1, from = near ? ((r >> 1) + 2) * GN + (c >> 1) + 2 : (r + 2) * GN + c + 2;
      cellY[at] = gridH[from]; cellI[at] = gridI[from];
      if (!near || !(gridF[from] & 1)) continue;
      const x = x0 + (c + 0.5) * t, z = z0 + (r + 0.5) * t; let h = level0 ? quant(smoothH(x, z), 0.25) : cellH(x, z, 1);
      if (!level0 && cellFine && h > SEABED && r >= 0 && c >= 0 && r < 64 && c < 64) buf.fine++;
      if (z <= 300) { const cap = ribbonCap(x, z, t); if (h > cap) h = Math.floor(cap * 4) / 4; }
      cellY[at] = h; if (r >= 0 && c >= 0 && r < 64 && c < 64) cellI[at] = h <= SEABED ? GAP : colorIndex(x, z, h, gridS[from], t);
    }
    if ((r & 7) === 7) yield;
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const at = (r + 2) * GN + c + 2, cell = r * n + c, skip = gridI[at] < 0 || near && gridF[at] & 1;
    used[cell] = skip ? 1 : 0; shade[cell] = skip || s > 2 ? LEVEL_SHADE : shadeOf(gridH, at, GN, gridH[at]);
  }
  tops(buf, x0, z0, n, s, gridH, gridI, GN, 2);
  yield;
  if (near) {
    for (let r = 0; r < 64; r++) for (let c = 0; c < 64; c++) {
      const at = (r + 1) * HN + c + 1, cell = r * 64 + c, skip = cellI[at] < 0 || !(gridF[((r >> 1) + 2) * GN + (c >> 1) + 2] & 1);
      used[cell] = skip ? 1 : 0; shade[cell] = skip ? LEVEL_SHADE : shadeOf(cellY, at, HN, cellY[at]);
    }
    tops(buf, x0, z0, 64, t, cellY, cellI, HN, 1);
    yield;
  }
  const depth = 3 + 3 * t;
  for (let dir = 0; dir < 4; dir++) {
    const ahead = dir === 0 ? 1 : dir === 1 ? -1 : dir === 2 ? HN : -HN, last = dir & 1 ? 0 : 63, side = (dir ^ 1) & 1 | dir & 2;
    for (let line = 0; line < 64; line++) {
      const border = line === last; let open = 0;
      for (let along = 0; along <= 64; along++) {
        segN = 0;
        if (along < 64) {
          const at = dir < 2 ? (along + 1) * HN + line + 1 : (line + 1) * HN + along + 1, I = cellI[at], next = at + ahead;
          if (I >= 0 && cellI[next] !== CITY) {
            const h = cellY[at], lo = Math.max(-4, cellY[next]);
            if (h > lo) faceOf(lo, h, I, t);
            if (border) {
              const y = Math.min(h, lo), foot = y > SEABED ? skirtFoot(y, y - depth, x0 + (dir < 2 ? line + 0.5 : along + 0.5) * t, z0 + (dir < 2 ? along + 0.5 : line + 0.5) * t, t) : y;
              seg(foot, y, pal[I], 15 | 16); rim[side * 128 + along] = h; rim[side * 128 + 64 + along] = foot;
            }
          }
        }
        // extend the open runs that go on unchanged, close the others, open the new ones
        let kept = 0;
        for (let k = 0; k < open; k++) {
          const o = k * 5; let hit = -1;
          for (let q = 0; q < segN; q++) if (SEG[q * 4 + 3] >= 0 && SEG[q * 4] === OPEN[o] && SEG[q * 4 + 1] === OPEN[o + 1] && SEG[q * 4 + 2] === OPEN[o + 2] && SEG[q * 4 + 3] === OPEN[o + 3]) { hit = q; break; }
          if (hit < 0) { face(buf, x0, z0, t, dir, line, OPEN[o + 4], along, OPEN[o], OPEN[o + 1], OPEN[o + 2], OPEN[o + 3]); continue; }
          SEG[hit * 4 + 3] = -1; if (kept !== k) for (let q = 0; q < 5; q++) OPEN[kept * 5 + q] = OPEN[o + q]; kept++;
        }
        open = kept;
        for (let q = 0; q < segN && open < 48; q++) if (SEG[q * 4 + 3] >= 0) { const o = open++ * 5; OPEN[o] = SEG[q * 4]; OPEN[o + 1] = SEG[q * 4 + 1]; OPEN[o + 2] = SEG[q * 4 + 2]; OPEN[o + 3] = SEG[q * 4 + 3]; OPEN[o + 4] = along; }
      }
      if ((line & 15) === 15) yield;
    }
  }
  if (city) cityWalls(buf, x0, z0, t);
  return buf.n;
};
// the city emits no outer faces: both height directions belong to these walls (0.25 m columns, equal ones merged)
function cityWalls(buf, x0, z0, t) {
  const q = 0.25 / t, count = 64 / q;
  for (let dir = 0; dir < 4; dir++) for (let line = 0; line < 64; line++) {
    let from = 0, lo = 0, hi = 0, color = 0, turn = 0;
    for (let k = 0; k <= count; k++) {
      let a = 0, b = 0, c = 0, f = 0;
      if (k < count) {
        const along = Math.floor(k * q + 1e-6), at = dir < 2 ? (along + 1) * HN + line + 1 : (line + 1) * HN + along + 1, next = at + (dir === 0 ? 1 : dir === 1 ? -1 : dir === 2 ? HN : -HN);
        if (cellI[at] >= 0 && cellI[next] === CITY) {
          const plane = (dir < 2 ? x0 : z0) + (line + (dir & 1 ? 0 : 1)) * t + (dir & 1 ? -0.125 : 0.125), u = (dir < 2 ? z0 : x0) + k * 0.25 + 0.125;
          const y = dir < 2 ? W.groundY(plane, u) : W.groundY(u, plane), h = cellY[at]; a = Math.min(h, y); b = Math.max(h, y); c = pal[cellI[at]]; f = y > h ? 1 : 0;
        }
      }
      if (a === lo && b === hi && c === color && f === turn) continue;
      if (hi > lo) {
        // seen from the higher side's foot: a face of the opposite direction lies on the same plane, one line on
        if (turn) face(buf, x0, z0, t, dir ^ 1, dir & 1 ? line - 1 : line + 1, from * q, k * q, lo, hi, color, 15); else face(buf, x0, z0, t, dir, line, from * q, k * q, lo, hi, color, 15);
      }
      from = k; lo = a; hi = b; color = c; turn = f;
    }
  }
}
// worker side: a whole tile as exact-length transferable arrays (the attributes of GeoBuf.geometryG(true)) + bounds as AF.geometryBoundsG
O.meshTileArrays = (x, z, size) => {
  const rim = new Float32Array(512), gen = O.meshTileG({ x, z, size }, rim); while (!gen.next().done);
  const buf = terrainBuf, n = buf.n, p = buf.p.slice(0, n * 3), uv = buf.uv.slice(0, n * 2), ix = buf.idx.subarray(0, n / 4 * 6);
  for (let i = 0; i < uv.length; i++) uv[i] *= 0.25;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, r2 = 0;
  for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]); }
  const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5;
  for (let i = 0; i < p.length; i += 3) r2 = Math.max(r2, (p[i] - cx) ** 2 + (p[i + 1] - cy) ** 2 + (p[i + 2] - cz) ** 2);
  return { n, p, uv, pal: buf.pal.slice(0, n), an: buf.an.slice(0, n), idx: n > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), box: [x0, y0, z0, x1, y1, z1], sphere: [cx, cy, cz, Math.sqrt(r2)], rim, steep: buf.steep, fine: buf.fine };
};
// the generated network + every city-edge height for the workers (structured-clone safe: roads reduced to what the samplers read)
O.padsExport = () => O.pads.map((pad) => ({ x: pad.x, z: pad.z, rx: pad.rx, rz: pad.rz, y: pad.y, bank: pad.bank, kind: pad.kind, face: pad.face, pave: pad.pave }));
O.netExport = () => {
  for (let bx = 0; bx < W.NX; bx++) { const x = W.xOf(bx) + 0.125; edge(x, W.Z0 - 1); edge(x, W.z1 + 1); }
  for (let bz = 0; bz < W.NZ; bz++) { const z = W.zOf(bz) + 0.125; edge(W.X0 - 1, z); edge(W.x1 + 1, z); }
  const lite = new Map(), roadOf = (road) => { let v = lite.get(road); if (!v) { v = { kind: road.kind, w: road.w, ring: !!road.ring, driveway: !!road.driveway, order: road.order, ends: road.ends.slice() }; lite.set(road, v); } return v; };
  const plan = { roads: [] };
  for (const key in P) if (key !== 'roads') { try { plan[key] = structuredClone(P[key]); } catch (e) { /* functions stay main-thread only */ } }
  return { plan, segments: segments.map((s) => Object.assign({}, s, { road: roadOf(s.road) })), rivers: riverSegs.slice(), edges: new Map(edges), pads: O.padsExport(), shore: AF.land && AF.land.BEACH ? AF.land.BEACH.shore(W.X0) : 210 };
};
O.netImport = (net) => {
  segments.length = 0; roadGrid.clear(); for (const s of net.segments) { segments.push(s); bucketRoad(s); }
  riverSegs.length = 0; riverGrid.clear(); for (const s of net.rivers) { riverSegs.push(s); bucketRiver(s); }
  riverReady = true; edges.clear(); for (const [key, value] of net.edges) edges.set(key, value); O.edgeReady = true;
  O.setPads(net.pads);
};
O.setPads = (pads) => { O.pads.length = 0; for (const pad of pads) O.pads.push(pad); };
}
outlandScope(AF);
AF.outland.scopeFn = outlandScope;
} catch (e) { AF.partError('07-outland.js', e); }