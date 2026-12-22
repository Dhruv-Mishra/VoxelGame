// ================================================================ 50-cockpit.js
try {
// ===== 50-cockpit: what a driver, rider or pilot sees in first person (AF.view.fp())
// - one shared set of moving parts for whatever the player sits in: steering wheel / handlebars / stick / yoke, two arms in the player's
//   own sleeves (the right one lifts the drawn gun, 77's drive-by), an instanced set of gauge needles, an artificial horizon, a throttle
//   lever. Hidden (no draws) in third person. Everything uses the voxel material and formats already in play: no program ever links here
// - the static part (dash, dials, pillars, header, mirror, windscreen frame) is generated once per vehicle type at 2.5 cm and merged with a
//   first-person cut of the body (no glass, thin pillars): cars draw it as one instance of the car-paint batch (50-vehicles FPB, so paint
//   and damage show on the bonnet), planes as one mesh in place of the airframe
// - CK.current() = the vehicle seen from inside right now (null in third person); CK.fit(type) = eye, dash, wheel ... in car-local metres
const VV = AF.vehicles = AF.vehicles || { cars: [], player: null, models: {}, parked: [], ai: [] };
const CK = AF.cockpit = { cur: null, spec: null };
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- the voxel kit: boxes / discs in metres at any voxel size, merged by offset
let C = null;
const cols = () => {
  if (C) return C;
  const c = (h, o) => AF.col(h, Object.assign({ jitter: 0.05, edge: 0.1, pat: 'none' }, o));
  C = {
    pad: c(0x232226, { rough: 0.85 }), padL: c(0x35333a, { rough: 0.8 }), walnut: c(0x6a4025, { rough: 0.35, jitter: 0.2 }), walnutL: c(0x8d5c36, { rough: 0.35, jitter: 0.2 }), metal: c(0x4a4e52, { rough: 0.5, metal: 0.4 }), black: c(0x141416, { rough: 0.6 }),
    chrome: c(0xd2d8de, { metal: 1, rough: 0.16, edge: 0.2 }), chromeD: c(0x858b92, { metal: 0.8, rough: 0.35 }), liner: c(0xcdc2ab, { rough: 0.95 }), rubber: c(0x17171a, { rough: 0.9 }), rim: c(0xe9dfc4, { rough: 0.3 }), rimD: c(0x1d1c1e, { rough: 0.35 }),
    dial: AF.col(0xf3ebd2, { emit: 0xffdf9c, emitK: 0.5, mode: 'night', jitter: 0, edge: 0, pat: 'none' }), ink: c(0x1b1b1d, { jitter: 0, edge: 0 }), red: c(0xb8241e, { jitter: 0, edge: 0 }),
    dialB: c(0x131518, { jitter: 0, edge: 0, rough: 0.5 }), lum: AF.col(0xe8f0e2, { emit: 0xa8ffc0, emitK: 0.8, mode: 'night', jitter: 0, edge: 0, pat: 'none' }), needle: AF.col(0xff5a28, { emit: 0xff4a18, emitK: 0.8, mode: 'always', jitter: 0, edge: 0, pat: 'none' }),
    sky: c(0x4a86c8, { jitter: 0, edge: 0 }), earth: c(0x6e4a2c, { jitter: 0, edge: 0 }), glassM: c(0x9fb2c0, { metal: 1, rough: 0.05, jitter: 0, edge: 0 }), leather: c(0x7a4a2c, { rough: 0.7 }), yellow: c(0xe8b820), white: c(0xf2efe6, { jitter: 0.02 }), green: c(0x3f7a4a), ivory: c(0xece4cf, { rough: 0.35 }),
    lampR: AF.col(0xd3261e, { emit: 0xff2010, emitK: 1.5, mode: 'always', jitter: 0, edge: 0, pat: 'none' }),
  };
  return C;
};
class Kit {
  constructor(x0, y0, z0, x1, y1, z1, vs) { this.x = Math.min(x0, x1); this.y = y0; this.z = z0; this.vs = vs; this.m = new AF.Model(Math.ceil((Math.max(x0, x1) - this.x) / vs - 1e-6), Math.ceil((y1 - y0) / vs - 1e-6), Math.ceil((z1 - z0) / vs - 1e-6)); }
  // metres -> cells, at least one cell thick on every axis
  box(x0, y0, z0, x1, y1, z1, c) {
    const V = this.vs, q = (a, b, o) => { let i = Math.round((Math.min(a, b) - o) / V), j = Math.round((Math.max(a, b) - o) / V); if (j <= i) j = i + 1; return [i, j]; };
    const X = q(x0, x1, this.x), Y = q(y0, y1, this.y), Z = q(z0, z1, this.z); this.m.box(X[0], Y[0], Z[0], X[1], Y[1], Z[1], c); return this;
  }
  // a disc facing z from z0 to z1; pick(r / R, angle) -> colour (0 = leave)
  disc(cx, cy, z0, z1, R, pick) {
    const V = this.vs, m = this.m, k0 = Math.round((z0 - this.z) / V), k1 = Math.max(k0 + 1, Math.round((z1 - this.z) / V));
    for (let i = 0; i < m.w; i++) for (let j = 0; j < m.h; j++) {
      const dx = this.x + (i + 0.5) * V - cx, dy = this.y + (j + 0.5) * V - cy, r = Math.hypot(dx, dy); if (r > R) continue;
      const c = typeof pick === 'number' ? pick : pick(r / R, Math.atan2(dx, dy)); if (!c) continue;
      for (let k = k0; k < k1; k++) m.set(i, j, k, c);
    }
    return this;
  }
  geo() { const g = AF.meshModel(this.m, { vs: this.vs, anchor: [0, 0, 0] }), p = g.attributes.position.array; for (let i = 0; i < p.length; i += 3) { p[i] += this.x; p[i + 1] += this.y; p[i + 2] += this.z; } delete g.userData.src; return g; }
}
// concatenate voxel geometries (same attribute formats)
const merge = CK.merge = (list) => {
  let n = 0, ni = 0; for (const g of list) { n += g.attributes.position.count; ni += g.index.count; }
  const pos = new Float32Array(n * 3), bu = new Int16Array(n * 2), pal = new Uint16Array(n), an = new Uint8Array(n), ix = n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let o = 0, oi = 0;
  for (const g of list) {
    const a = g.attributes, c = a.position.count, si = g.index.array; pos.set(a.position.array, o * 3); bu.set(a.aBU.array, o * 2); pal.set(a.aPal.array, o); an.set(a.aAN.array, o);
    for (let i = 0; i < si.length; i++) ix[oi + i] = si[i] + o; o += c; oi += si.length; g.dispose();
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aBU', new THREE.BufferAttribute(bu, 2)); g.setAttribute('aPal', new THREE.BufferAttribute(pal, 1)); g.setAttribute('aAN', new THREE.BufferAttribute(an, 1)); g.setIndex(new THREE.BufferAttribute(ix, 1));
  g.computeBoundingBox(); g.computeBoundingSphere(); return g;
};
// a raked post: straight boxes leaned over by dz per metre of height above y0 (a clean slope, where voxel steps would zigzag)
const post = CK.post = (y0, y1, dz, boxes) => {   // boxes: [x0, x1, z0, z1, colour] ...
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const q of boxes) { a = Math.min(a, q[0], q[1]); b = Math.max(b, q[0], q[1]); c = Math.min(c, q[2]); d = Math.max(d, q[3]); }
  const k = new Kit(a, y0, c, b, y1, d, 0.025); for (const q of boxes) k.box(q[0], y0, q[2], q[1], y1, q[3], q[4]);
  const g = k.geo(), p = g.attributes.position.array; for (let i = 0; i < p.length; i += 3) p[i + 2] += (p[i + 1] - y0) * dz; g.computeBoundingBox(); g.computeBoundingSphere(); return g;
};
// a round gauge facing the driver (-z) at (x, y, z = its face): bezel, face, ticks over 270 degrees. dark = aircraft style. The needle is
// drawn by the instanced set: value 0..1 runs clockwise from lower left to lower right (turn = a full 360 degree dial, 0 at the top)
const dialGeo = (x, y, z, r, o = {}) => {
  const K = cols(), V = o.vs || (r > 0.05 ? 0.0065 : 0.005), k = new Kit(x - r - V, y - r - V, z - V * 2, x + r + V, y + r + V, z + V, V), face = o.dark ? K.dialB : K.dial, ink = o.dark ? K.lum : K.ink, n = o.ticks || 9;
  k.disc(x, y, z - V, z + V, r, (q) => (q > 0.88 ? (o.dark ? K.metal : K.chrome) : face)); k.disc(x, y, z - V * 2, z - V, r, (q) => (q > 0.9 ? (o.dark ? K.black : K.chrome) : 0));
  if (!o.plain) k.disc(x, y, z - V, z, r, (q, a) => {   // a: 0 = up, + toward +x (the driver's left)
    if (q > 0.86 || q < 0.6) return 0; const t = o.turn ? ((-a / TAU) % 1 + 1) % 1 * n : (-a / (Math.PI * 1.5) + 0.5) * (n - 1), f = Math.abs(t - Math.round(t)); if (!o.turn && (t < -0.2 || t > n - 0.8)) return 0;
    return f < 0.16 * (n / 9) / Math.max(0.6, q) && (q > 0.72 || Math.round(t) % 2 === 0) ? (o.red && t > n - 2.4 ? K.red : ink) : 0;
  });
  return k.geo();
};

// ---------------------------------------------------------------- shared moving parts
let grp = null; const PARTS = {};
const wheelGeos = new Map();
const wheelGeo = (r, style) => {
  const key = r + style; if (wheelGeos.has(key)) return wheelGeos.get(key);
  const K = cols(), V = 0.0125, k = new Kit(-r - V * 2, -r - V * 2, -V * 2, r + V * 2, r + V * 2, V * 3, V), rim = style === 'dark' || style === 'yoke' ? K.rimD : K.rim;
  if (style === 'yoke') {   // an airliner's half wheel
    k.disc(0, 0, -V, V, r, (q, a) => (q > 0.84 && Math.abs(a) > 0.75 && Math.abs(a) < 2.5 ? rim : 0)); k.box(-r + V, -0.02, -V * 0.5, r - V, 0.02, V * 0.5, K.metal); k.box(-0.03, -0.035, -V * 2, 0.03, 0.035, V * 2, K.black);
  } else {
    k.disc(0, 0, -V, V, r, (q) => (q > 1 - 0.026 / r ? rim : 0));
    k.box(-r + V, -0.012, 0, r - V, 0.012, V, K.chrome); k.box(-0.012, -r + V, 0, 0.012, 0, V, K.chrome); k.disc(0, 0, -V * 2, V, 0.045, (q) => (q > 0.6 ? K.chrome : style === 'dark' ? K.black : K.red));
  }
  const g = k.geo(); wheelGeos.set(key, g); return g;
};
const barsGeo = (style) => {   // handlebars: 'moto' chrome, pulled back to rubber grips, levers, a speedometer pod and the headlamp's back; 'ski' a padded bar
  const key = 'bars' + style; if (wheelGeos.has(key)) return wheelGeos.get(key);
  const K = cols(), V = 0.0125, k = new Kit(-0.42, -0.2, -0.2, 0.42, 0.14, 0.24, V), ski = style === 'ski';
  for (const s of [1, -1]) {
    k.box(s * 0.05, 0, 0, s * 0.17, 0.025, 0.025, ski ? K.black : K.chrome); k.box(s * 0.16, 0.0, -0.025, s * 0.22, 0.03, 0.02, ski ? K.black : K.chrome); k.box(s * 0.2, 0.01, -0.06, s * 0.26, 0.035, -0.005, ski ? K.black : K.chrome);
    k.box(s * 0.25, 0.005, -0.075, s * 0.385, 0.04, -0.04, K.rubber); k.box(s * 0.385, 0, -0.08, s * 0.4, 0.045, -0.035, ski ? K.red : K.chrome);
    k.box(s * 0.24, 0.02, -0.03, s * 0.37, 0.03, -0.0175, K.chromeD);   // lever
    if (!ski) { k.box(s * 0.05, -0.2, 0.02, s * 0.08, 0.02, 0.05, K.chrome); k.box(s * 0.29, 0.04, -0.045, s * 0.3, 0.1, -0.035, K.chrome); }
  }
  k.box(-0.06, -0.02, -0.01, 0.06, 0.03, 0.04, ski ? K.padL : K.chromeD);
  if (ski) k.box(-0.08, 0.02, -0.02, 0.08, 0.06, 0.05, K.red);
  else k.disc(0, -0.045, 0.06, 0.2, 0.095, (q) => (q > 0.82 ? K.chrome : K.black));   // headlamp shell, seen from behind
  const list = [k.geo()];
  if (!ski) { const h = new Kit(-0.06, 0.03, 0.0, 0.06, 0.15, 0.05, V); h.disc(0, 0.09, 0.012, 0.05, 0.058, K.chromeD); list.push(h.geo(), dialGeo(0, 0.09, 0.008, 0.052, { ticks: 9 })); }
  const g = merge(list); wheelGeos.set(key, g); return g;
};
const stickGeo = () => { if (wheelGeos.has('stick')) return wheelGeos.get('stick'); const K = cols(), k = new Kit(-0.03, -0.02, -0.03, 0.03, 0.5, 0.03, 0.01); k.box(-0.01, 0, -0.01, 0.01, 0.4, 0.01, K.chromeD); k.box(-0.02, 0.36, -0.02, 0.02, 0.48, 0.02, K.rubber); k.box(-0.01, 0.48, -0.01, 0.01, 0.49, 0.01, K.red); const g = k.geo(); wheelGeos.set('stick', g); return g; };
const leverGeo = () => { if (wheelGeos.has('lever')) return wheelGeos.get('lever'); const K = cols(), k = new Kit(-0.02, 0, -0.02, 0.02, 0.17, 0.02, 0.01); k.box(-0.005, 0, -0.005, 0.005, 0.12, 0.005, K.chromeD); k.box(-0.02, 0.12, -0.02, 0.02, 0.16, 0.02, K.red); const g = k.geo(); wheelGeos.set('lever', g); return g; };
const ballGeo = () => { if (wheelGeos.has('ball')) return wheelGeos.get('ball'); const K = cols(), k = new Kit(-0.045, -0.045, 0, 0.045, 0.045, 0.005, 0.005); k.disc(0, 0, 0, 0.005, 0.043, 1); for (let i = 0; i < k.m.w; i++) for (let j = 0; j < k.m.h; j++) if (k.m.get(i, j, 0)) k.m.set(i, j, 0, j === 9 || (i > 6 && i < 11 && (j === 12 || j === 6)) ? K.white : j > 9 ? K.sky : K.earth); const g = k.geo(); wheelGeos.set('ball', g); return g; };
// a forearm in the player's own sleeve: the closed hand at the origin, the arm running up +y to the elbow (a held gun hangs off the hand
// exactly as off the avatar's arm, 77 attachHeld)
let armKey = '', armG = null;
const armGeo = () => {
  const L = AF.player && AF.player.look || {}, T = L.top || {}, st = T.style || 'tee', key = [L.skin, T.col, T.col2, st, T.sleeves].join(); if (key === armKey && armG) return armG;
  const c = (h) => AF.col(h, { jitter: 0.06, edge: 0.15, pat: 'none' }), skin = c(L.skin ?? 0xe9b48c), sh = new THREE.Color(L.skin ?? 0xe9b48c); sh.multiplyScalar(0.82); const skinS = c(sh.getHex()), top = c(T.col ?? 0xb8322c), cuff = c(T.col2 ?? T.col ?? 0xf2eee2);
  const bare = st === 'tee' || st === 'vest' || st === 'dress', k = new Kit(-0.06, -0.06, -0.06, 0.06, 0.46, 0.06, 0.0125);
  k.box(-0.0375, -0.05, -0.0375, 0.0375, 0.05, 0.0375, skin); for (let i = 0; i < 4; i++) k.box(-0.0375 + i * 0.019, -0.05, 0.03, -0.03 + i * 0.019, 0.02, 0.05, i % 2 ? skin : skinS);   // knuckles
  k.box(0.0375, -0.03, -0.02, 0.05, 0.03, 0.02, skinS); k.box(-0.03, 0.05, -0.03, 0.03, 0.12, 0.03, skin);
  if (bare) k.box(-0.035, 0.1, -0.035, 0.035, 0.46, 0.035, skin); else { k.box(-0.0425, 0.1, -0.0425, 0.0425, 0.14, 0.0425, cuff); k.box(-0.05, 0.14, -0.05, 0.05, 0.46, 0.05, top); }
  if (armG) armG.dispose(); armKey = key; armG = k.geo(); if (PARTS.armL) { PARTS.armL.geometry = armG; PARTS.armR.geometry = armG; } return armG;
};
const NMAX = 12;
AF.onBuild('cockpit', 612, () => {
  const mat = AF.mat.voxel, K = cols(), mk = (g, n) => { const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = false; m.frustumCulled = false; m.name = 'ck-' + n; m.visible = false; return m; };
  grp = new THREE.Group(); grp.name = 'cockpit'; grp.rotation.order = 'YXZ'; grp.visible = false; AF.scene.add(grp);
  const pivot = PARTS.pivot = new THREE.Group(); grp.add(pivot);
  PARTS.wheel = mk(wheelGeo(0.19, 'cream'), 'wheel'); pivot.add(PARTS.wheel);
  PARTS.armL = mk(armGeo(), 'arm'); PARTS.armR = mk(armG, 'arm'); grp.add(PARTS.armL, PARTS.armR);
  PARTS.lever = mk(leverGeo(), 'lever'); PARTS.ball = mk(ballGeo(), 'horizon'); PARTS.gun = mk(leverGeo(), 'gun'); grp.add(PARTS.lever, PARTS.ball); PARTS.armR.add(PARTS.gun); PARTS.gun.position.set(0, 0, 0.03);
  const nk = new Kit(-0.05, -0.25, -0.05, 0.05, 1, 0.05, 0.05); nk.box(-0.05, -0.2, -0.05, 0.05, 1, 0.05, K.needle);
  const N = PARTS.needles = new THREE.InstancedMesh(nk.geo(), AF.mat.voxelInst, NMAX); N.customDepthMaterial = AF.mat.depthInst; N.frustumCulled = false; N.castShadow = false; N.receiveShadow = true; N.count = 0; N.name = 'ck-needles'; N.visible = false; grp.add(N);
});
AF.on('look', () => { if (grp) armGeo(); });

// ---------------------------------------------------------------- cars, vans, trucks, the bus: the static cockpit in car-local metres
// F (from the builders in 50-vehicles): { eye:[x, y, z], x (driver's seat, + = left), hw (cabin half width), belt (window sill), hdr (header
// underside), zb / zt (windscreen base / top z), dash (dash top y), face (dash front z), open, rail (open cars: top of the windscreen frame) }
const STYLE = { sedan: 'walnut', wagon: 'walnut', stream: 'walnut', coupe: 'walnut', duesy: 'walnut', cord: 'metal', police: 'black', convertible: 'walnut', speedster: 'metal', arrow: 'metal' };
CK.carParts = (T, F, pal) => {
  const K = cols(), A = pal.a, B = pal.b || pal.a, st = STYLE[T.id] || (T.kind === 'van' || T.big ? 'paint' : 'black'), dc = st === 'walnut' ? K.walnut : st === 'metal' ? K.chromeD : st === 'black' ? K.black : A, dc2 = st === 'walnut' ? K.walnutL : st === 'paint' ? K.black : K.metal, box = !!F.box;
  const { x, hw, belt, hdr, zb, zt, dash, face } = F, e = F.eye, out = [], V = 0.025, k = new Kit(-hw - 0.05, Math.min(belt, dash) - 0.5, e[2] - 0.6, hw + 0.05, (F.open ? F.rail : hdr) + 0.125, zb + 0.15, V), IN = hw - 0.05;
  // dash: a panel under a padded lip, chrome strip, radio with a slatted speaker, glovebox
  const p0 = dash - 0.36;
  k.box(-IN, p0, face, IN, dash - 0.025, zb + 0.05, dc); k.box(-IN, dash - 0.025, face + 0.025, IN, dash, zb + 0.05, st === 'walnut' ? K.pad : K.padL); k.box(-IN, dash - 0.05, face - 0.025, IN, dash - 0.025, face + 0.05, st === 'walnut' ? K.walnutL : K.pad);
  k.box(-IN, p0 + 0.05, face - 0.025, IN, p0 + 0.075, face, K.chrome);
  const rx = Math.min(0, x - 0.36);
  k.box(rx - 0.13, dash - 0.25, face - 0.025, rx + 0.1, dash - 0.075, face, dc2); for (let i = 0; i < 5; i++) k.box(rx - 0.11 + i * 0.05, dash - 0.17, face - 0.05, rx - 0.085 + i * 0.05, dash - 0.09, face - 0.025, K.chrome);
  k.box(rx - 0.1, dash - 0.225, face - 0.05, rx + 0.075, dash - 0.2, face - 0.025, K.dial); for (const s of [-0.115, 0.09]) k.box(rx + s - 0.0125, dash - 0.225, face - 0.05, rx + s + 0.0125, dash - 0.2, face - 0.025, K.ivory);
  if (rx - 0.2 > -IN + 0.15) { const gx0 = -IN + 0.05, gx1 = rx - 0.18; k.box(gx0, dash - 0.25, face - 0.025, gx1, dash - 0.09, face, dc2); k.box((gx0 + gx1) / 2 - 0.02, dash - 0.115, face - 0.05, (gx0 + gx1) / 2 + 0.02, dash - 0.09, face - 0.025, K.chrome); }
  // the binnacle in front of the driver
  const by = dash - 0.055; k.box(x - 0.2, by - 0.1, face - 0.05, x + 0.2, by + 0.075, face + 0.1, dc2); k.box(x - 0.175, by + 0.075, face - 0.05, x + 0.175, by + 0.1, face + 0.075, dc2); k.box(x - 0.2, by + 0.0751, face - 0.075, x + 0.2, by + 0.1, face - 0.025, 0); k.box(x - 0.175, by + 0.1, face - 0.075, x + 0.175, by + 0.125, face + 0.05, K.pad);
  // steering column, handbrake / gear lever
  k.box(x - 0.025, F.wheel[1] - 0.05, F.wheel[2] + 0.02, x + 0.025, F.wheel[1], face, K.black);
  const gx = x - 0.34; k.box(gx - 0.0125, belt - 0.5, face - 0.12, gx + 0.0125, belt - 0.2, face - 0.1, K.chromeD); k.box(gx - 0.025, belt - 0.2, face - 0.135, gx + 0.025, belt - 0.15, face - 0.085, K.ivory);
  // windscreen: rubber along the base, raked pillars, header, wipers
  k.box(-hw, belt, zb - 0.025, hw, belt + 0.025, zb + 0.025, K.rubber);
  if (F.open) {
    const y1 = F.rail; for (const s of [1, -1]) k.box(s * (hw - 0.075), belt, zb - 0.025, s * (hw - 0.05), y1, zb, K.chrome); k.box(-hw + 0.05, y1 - 0.025, zb - 0.025, hw - 0.05, y1, zb, K.chrome);
  } else {
    for (const s of [1, -1]) out.push(post(belt, hdr + 0.05, (zt - zb) / (hdr - belt), [[s * hw, s * (hw - 0.05), zb - 0.05, zb + 0.025, B], [s * (hw - 0.05), s * (hw - 0.075), zb - 0.025, zb, K.rubber]]));
    k.box(-hw, hdr, zt - 0.1, hw, hdr + 0.075, zt + 0.05, B); k.box(-hw + 0.05, hdr - 0.0001, zt - 0.1, hw - 0.05, hdr + 0.025, zt, K.liner);
    if (box) k.box(-0.0125, belt, zb - 0.025, 0.0125, hdr, zb, K.black);
    for (const wx of box ? [x + 0.1, -x + 0.1] : [x + 0.05, x - 0.6]) k.box(wx - 0.3, belt + 0.03, zb + 0.03, wx + 0.02, belt + 0.05, zb + 0.05, K.black);
    // driving mirror
    const mz = zt - 0.1, my = hdr - 0.075; k.box(-0.0125, my, mz + 0.025, 0.0125, hdr, mz + 0.05, K.chrome); k.box(-0.125, my - 0.035, mz, 0.125, my + 0.035, mz + 0.03, K.black); k.box(-0.11, my - 0.025, mz - 0.025, 0.11, my + 0.025, mz, K.glassM);
  }
  // door tops + handles
  for (const s of [1, -1]) { k.box(s * (hw - 0.1), belt - 0.05, e[2] - 0.6, s * (hw - 0.02), belt + 0.0001, face, st === 'walnut' ? K.walnut : K.padL); k.box(s * (hw - 0.125), belt - 0.15, e[2] + 0.12, s * (hw - 0.1), belt - 0.125, e[2] + 0.26, K.chrome); }
  // what the job adds: a taximeter with its flag, the police radio
  if (T.cab) { k.box(rx - 0.075, dash, face + 0.02, rx + 0.075, dash + 0.1, face + 0.12, K.black); k.box(rx - 0.055, dash + 0.04, face - 0.0001, rx + 0.055, dash + 0.075, face + 0.025, K.dial); k.box(rx + 0.075, dash + 0.05, face + 0.05, rx + 0.1, dash + 0.15, face + 0.075, K.red); }
  if (T.id === 'police') { k.box(rx - 0.1, dash, face + 0.05, rx + 0.1, dash + 0.075, face + 0.17, K.metal); k.box(rx - 0.075, dash + 0.025, face + 0.025, rx - 0.05, dash + 0.05, face + 0.05, K.lampR); }
  out.push(k.geo());
  // dials: speed in the middle, fuel and temperature either side
  const gz = face - 0.055, sp = F.dials = [];
  out.push(dialGeo(x, by, gz, 0.078, { ticks: 9, red: true })); sp.push({ x, y: by, z: gz - 0.012, r: 0.06, f: 0 });
  for (const [s, f] of [[1, 1], [-1, 2]]) { out.push(dialGeo(x + s * 0.137, by - 0.015, gz, 0.045, { ticks: 5 })); sp.push({ x: x + s * 0.137, y: by - 0.015, z: gz - 0.01, r: 0.033, f }); }
  return out;
};
// the eye of any seat (80-coop indices: 0 driver, 1 front right, 2 rear left, 3 rear right; a pillion / sidecar = 1)
const EYE = [0, 0, 0];
VV.eyeOf = (car, seat = 0) => {
  const F = VV.fitOf(car.type), e = F.eye, bike = car.type.kind === 'bike'; EYE[0] = e[0]; EYE[1] = e[1]; EYE[2] = e[2];
  if (seat) { if (bike) { if (car.type.solo) { EYE[1] += 0.12; EYE[2] -= 0.55; } else { EYE[0] = -0.4; EYE[1] = 1.15; EYE[2] = 0.05; } } else { if (seat !== 2) EYE[0] = -e[0]; if (seat >= 2) EYE[2] -= car.type.big ? 1.6 : car.type.kind === 'van' ? 1.2 : 0.95; } }
  return EYE;
};
// needle values of a car: speed, fuel (it never runs dry), temperature (climbs with damage)
const carDial = (car, f) => (f === 0 ? Math.abs(car.v || 0) / (VV.physOf(car.type).top * 1.12) : f === 1 ? 0.72 + (car.pitch || 0) * 0.8 : 0.42 + (car.dmg || 0) * 0.55);

// ---------------------------------------------------------------- aircraft: panel, dials, canopy frame per type, in plane-local metres.
// P = { eye, half (cockpit half width), panel: [top y, z], ctl: 'stick' | 'yoke', at: [x, y, z] of its foot / hub, lever: [x, y, z] }
const DIALS6 = [['asi', 1, 1], ['att', 0, 1], ['alt', -1, 1], ['rpm', 1, 0], ['hdg', 0, 0], ['vsi', -1, 0]];
CK.planeParts = (id, P, tint) => {
  const K = cols(), [ex, ey, ez] = P.eye, [top, pz] = P.panel, H = P.half, V = 0.025, out = [], air = id === 'airliner', k = new Kit(-H - 0.15, top - 0.5, ez - 0.75, H + 0.15, ey + (P.up || 0.45), pz + (P.fwd || 0.5), V), face = P.wood ? K.walnut : K.black;
  k.box(-H, top - 0.4, pz, H, top - 0.025, pz + 0.05, face); k.box(-H, top - 0.025, pz - 0.05, H, top, pz + 0.12, K.pad);   // panel + glare shield
  if (!air) { k.m.set(0, 0, 0, 0); for (const s of [1, -1]) k.box(s * H, top - 0.4, pz - 0.05, s * (H - 0.06), top - 0.32, pz + 0.05, 0); }
  P.trim(k, K, tint, out);
  out.push(k.geo());
  const R = air ? 0.058 : 0.053, sx = R * 2.35, cy = top - 0.09, sp = P.dials = [], sets = air ? [ex, -ex] : [ex];
  for (const cx of sets) for (const [f, i, j] of DIALS6) {
    const x = cx + i * sx, y = cy - (1 - j) * R * 2.3, turn = f === 'alt' || f === 'hdg'; out.push(dialGeo(x, y, pz - 0.008, R, { dark: true, plain: f === 'att', turn, ticks: turn ? (f === 'alt' ? 10 : 12) : 9, red: f === 'asi' }));
    if (cx === ex) { if (f === 'att') P.ball = [x, y, pz - 0.0145]; else { sp.push({ x, y, z: pz - 0.02, r: R * 0.74, f, turn }); if (f === 'alt') sp.push({ x, y, z: pz - 0.024, r: R * 0.5, f: 'alt2', turn }); } }
  }
  { const [bx, by] = P.ball, b = new Kit(bx - 0.03, by - 0.015, pz - 0.026, bx + 0.03, by + 0.015, pz - 0.021, 0.005); b.box(bx - 0.028, by - 0.0025, pz - 0.026, bx - 0.01, by + 0.0025, pz - 0.021, K.yellow); b.box(bx + 0.01, by - 0.0025, pz - 0.026, bx + 0.028, by + 0.0025, pz - 0.021, K.yellow); b.box(bx - 0.0025, by - 0.0025, pz - 0.026, bx + 0.0025, by + 0.0025, pz - 0.021, K.yellow); out.push(b.geo()); }
  return out;
};
const planeDial = (pl, f) => {
  const T = pl.T;
  if (f === 'asi') return Math.abs(pl.v) / (T.vmax * 1.25); if (f === 'rpm') return pl.engine ? 0.12 + pl.throttle * 0.75 : 0;
  if (f === 'alt') return (pl.y * 3.281 / 1000) % 1; if (f === 'alt2') return (pl.y * 3.281 / 10000) % 1;
  if (f === 'hdg') return ((Math.PI - pl.yaw) / TAU % 1 + 1) % 1;   // north (-z) at the top
  return AF.clamp(0.5 + Math.sin(pl.gam || 0) * pl.v * 0.035, 0.05, 0.95);
};

// ---------------------------------------------------------------- per frame
const isCar = (v) => !!(v && v.type && v.type.kind);
CK.current = () => {
  if (!AF.view || !AF.view.fp() || (AF.combat && AF.combat.scoped)) return null;
  const m = AF.mode;
  if (m === 'drive') return VV.player;
  if (m === 'fly') return AF.planes && AF.planes.cur;
  if (m === 'jetski') { const J = AF.island && AF.island.jetski; return J ? J.cur : null; }
  if (m === 'passenger') { const R = AF.coop && AF.coop.ride; return R && R.veh && !(AF.PL.seat && AF.PL.seat.stand) ? R.veh : null; }
  return null;
};
const Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), M4 = new THREE.Matrix4(), M5 = new THREE.Matrix4(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(), D3 = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0), INV = new THREE.Quaternion();
const aimArm = (m, hx, hy, hz, ex, ey, ez) => { m.visible = true; m.position.set(hx, hy, hz); D3.set(hx - ex, hy - ey, hz - ez).normalize(); m.quaternion.setFromUnitVectors(DOWN, D3); };
let nN = 0;
const needle = (g, v, base) => {   // base: the pivot's matrix for a dial that turns with the handlebars
  if (nN >= NMAX) return; const a = g.turn ? v * TAU : -Math.PI * 0.75 + AF.clamp(v, -0.02, 1.02) * Math.PI * 1.5;
  E.set(0, 0, a); Q.setFromEuler(E); M4.compose(P3.set(g.x, g.y, g.z), Q, S3.set(g.r * (g.turn ? 0.11 : 0.15), g.r, 0.04)); if (base) M4.premultiply(base); PARTS.needles.setMatrixAt(nN++, M4);
};
// seconds-smoothed control deflections (wheel, stick, throttle): the hands never jump
const CT = { steer: 0, px: 0, py: 0, thr: 0, gunK: 0 };
const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-dt * k));
const hideAll = () => { if (!grp || !grp.visible) return; grp.visible = false; for (const n of ['wheel', 'armL', 'armR', 'lever', 'ball', 'gun']) PARTS[n].visible = false; PARTS.needles.visible = false; PARTS.needles.count = 0; };
CK.hide = hideAll;
const SKI_BARS = [0, 0.86, 0.44], BIKE_DIAL = { x: 0, y: 0.09, z: -0.004, r: 0.04, f: 0 };
let gunId = null;
AF.onTick('cockpit', 206, (dt) => {
  const v = CK.current(), PA = AF.planes;
  // riding along in somebody's plane: the same cut-open airframe the pilot has (52 shows the pilot's own)
  if (AF.mode === 'passenger' || CK.guest) { const g = v && AF.mode === 'passenger' && v.T && !isCar(v) ? v : null; if (CK.guest && CK.guest !== g && PA) PA.showInside(CK.guest, false); if (g) PA.showInside(g, true); CK.guest = g; }
  CK.cur = v; if (!grp || !v) { hideAll(); CK.spec = null; return; }
  const car = isCar(v), plane = !car && !!v.T, mine = AF.mode !== 'passenger', W = PARTS.wheel, PV = PARTS.pivot; if (!grp.visible) { CT.steer = CT.px = CT.py = 0; }
  grp.visible = true; nN = 0;
  let hands = 0;   // 0 none, 1 on a wheel / yoke, 2 on handlebars, 3 stick + throttle
  let r = 0.19, ex = 0, ey = 0, ez = 0, tilt = 0;
  PARTS.lever.visible = PARTS.ball.visible = false;
  if (car) {
    const F = VV.fitOf(v.type), bike = v.type.kind === 'bike', e = F.eye; ex = e[0]; ey = e[1]; ez = e[2]; CK.spec = F;
    grp.position.set(v.x, v.y + (v.bob || 0), v.z); grp.rotation.set(v.pitch || 0, v.yaw, v.roll || 0, 'YXZ');
    CT.steer = ease(CT.steer, v.steer || 0, 22, dt); PV.position.fromArray(F.wheel); W.visible = true;
    if (bike) { W.geometry = barsGeo('moto'); PV.rotation.set(0.12, CT.steer * 0.9, 0, 'YXZ'); W.rotation.set(0, 0, 0); hands = 2; PV.updateMatrix(); needle(BIKE_DIAL, carDial(v, 0), PV.matrix); }
    else { r = F.wr; tilt = F.tilt; W.geometry = wheelGeo(r, F.rim); PV.rotation.set(tilt, 0, 0); W.rotation.set(0, 0, AF.clamp(-CT.steer * 5.2, -2.4, 2.4)); hands = 1; for (const g of F.dials) needle(g, carDial(v, g.f), null); }
  } else if (plane) {
    const F = v.G.fp && v.G.fp.P; CK.spec = F; if (!F) { hideAll(); return; } ex = F.eye[0]; ey = F.eye[1]; ez = F.eye[2];
    grp.position.copy(v.root.position); grp.rotation.set(-v.pitch, v.yaw, v.roll, 'YXZ');
    CT.px = ease(CT.px, v.inR || 0, 9, dt); CT.py = ease(CT.py, v.inP || 0, 9, dt); CT.thr = ease(CT.thr, v.throttle || 0, 8, dt);
    for (const g of F.dials) needle(g, planeDial(v, g.f), null);
    const B = PARTS.ball; B.visible = true; B.position.set(F.ball[0], F.ball[1] - AF.clamp(v.pitch, -0.5, 0.5) * 0.022, F.ball[2]); B.rotation.set(0, 0, -v.roll);
    const L = PARTS.lever; L.visible = true; L.position.fromArray(F.lever); L.rotation.set(-0.5 + CT.thr * 1.0, 0, 0);
    PV.position.fromArray(F.at); W.visible = true;
    if (F.ctl === 'yoke') { r = 0.17; W.geometry = wheelGeo(r, 'yoke'); PV.position.z -= CT.py * 0.07; PV.rotation.set(0.1, 0, 0); tilt = 0.1; W.rotation.set(0, 0, CT.px * 0.9); hands = 1; } else { W.geometry = stickGeo(); W.rotation.set(0, 0, 0); PV.rotation.set(-CT.py * 0.24, 0, CT.px * 0.24, 'YXZ'); hands = 3; }
  } else {   // a jet ski
    CK.spec = null; ey = 1.24; ez = -0.22; grp.position.set(v.x, v.y, v.z); grp.rotation.set(-(v.pitch || 0), v.yaw, v.roll || 0, 'YXZ');
    CT.steer = ease(CT.steer, -(v.w || 0) * 0.5, 14, dt); PV.position.fromArray(SKI_BARS); PV.rotation.set(0.35, CT.steer, 0, 'YXZ'); W.geometry = barsGeo('ski'); W.rotation.set(0, 0, 0); W.visible = true; hands = 2;
  }
  // --- arms: only the driver's own
  const AL = PARTS.armL, AR = PARTS.armR, CB = AF.combat, VF = CB && CB.vfire, shoot = mine && VF && VF.on && ((VF.aim && VF.arc) || VF.firing);
  if (!mine) { AL.visible = AR.visible = false; }
  else if (hands === 1) {
    const th = AF.clamp(W.rotation.z, -0.6, 0.6), wx = PV.position.x, wy = PV.position.y, wz = PV.position.z, ct = Math.cos(tilt), st = Math.sin(tilt), y0 = CK.spec && CK.spec.ctl ? 0.12 : 0.62;
    for (let i = 0; i < 2; i++) { const ph = y0 + th, a = i ? Math.PI - y0 + th : ph, px = Math.cos(a) * r, py = Math.sin(a) * r; aimArm(i ? AR : AL, wx + px, wy + py * ct + 0.005, wz + py * st - 0.02, wx + (i ? -0.31 : 0.31), ey - 0.66, ez + 0.02); }
  } else if (hands === 2) {
    PV.updateMatrix();
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1; P3.set(s * 0.32, 0.03, -0.055).applyMatrix4(PV.matrix); aimArm(i ? AR : AL, P3.x, P3.y, P3.z, s * 0.36, ey - 0.46, ez - 0.02); }
  } else {
    PV.updateMatrix(); P3.set(0, 0.42, -0.01).applyMatrix4(PV.matrix); aimArm(AR, P3.x, P3.y, P3.z, ex - 0.26, ey - 0.6, ez - 0.1);
    const L = PARTS.lever; L.updateMatrix(); P3.set(0, 0.14, 0).applyMatrix4(L.matrix); aimArm(AL, P3.x, P3.y, P3.z, ex + 0.36, ey - 0.6, ez - 0.12);
  }
  // --- the right hand takes the gun (drive-by): held out along the line of fire, in view
  CT.gunK = ease(CT.gunK, shoot ? 1 : 0, 14, dt); const gun = PARTS.gun, showGun = CT.gunK > 0.35 && CB && CB.heldId && CB.heldGeo && mine;
  if (CT.gunK > 0.02 && mine && VF) {
    grp.updateMatrix(); INV.setFromEuler(grp.rotation).invert(); D3.copy(VF.dir).applyQuaternion(INV).normalize();
    const kick = (CB.recoil || 0) * 0.04, sx = -D3.z, sz = D3.x, hl = Math.hypot(sx, sz) || 1, d = 0.46 - kick, hx = ex + D3.x * d + sx / hl * 0.13, hy = ey + D3.y * d - 0.13, hz = ez + D3.z * d + sz / hl * 0.13, k = CT.gunK;
    P3.set(AF.lerp(AR.position.x, hx, k), AF.lerp(AR.position.y, hy, k), AF.lerp(AR.position.z, hz, k)); AR.position.copy(P3); Q.setFromUnitVectors(DOWN, D3); AR.quaternion.slerp(Q, k);
  }
  if (showGun && gunId !== CB.heldId) { gunId = CB.heldId; const g = CB.heldGeo(gunId); if (g) gun.geometry = g; else gunId = null; }
  gun.visible = !!showGun && !!gunId;
  const N = PARTS.needles; N.count = nN; N.visible = nN > 0; if (nN) N.instanceMatrix.needsUpdate = true;
});
AF.on('mode', () => { if (!CK.current()) hideAll(); });
} catch (e) { AF.partError('50-cockpit.js', e); }
