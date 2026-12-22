// ================================================================ 52-planes.js
try {
// ===== 52-planes: four flyable aircraft on the Westgate apron (Cub, biplane, Gee Bee racer, twin-engine airliner), an arcade
//       flight model ('fly' mode: throttle, pitch, bank, rudder; take off, land, crash + tow back), a chase camera and a
//       circling sightseeing plane over the city  (OWNER: transport) =====
{
  const PI = Math.PI, A = AF.PLAN.west.air;
  const PL = AF.planes = { list: [], cur: null };
  const C = (h, o) => AF.col(h, Object.assign({ jitter: 0.08, edge: 0.3, rough: 0.35 }, o || {}));
  // ---------------------------------------------------------------- models (x = span, y up, z = nose forward). Returns { m, vs, prop: [x,y,z] model coords, props: n }
  const wing = (m, x0, x1, y, z0, z1, c, c2) => { for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) m.set(x, y, z, (x === x0 || x === x1 - 1) ? (c2 || c) : c); };
  const fuselage = (m, cx, cy, z0, z1, r0, r1, c, fnCol) => { for (let z = z0; z < z1; z++) { const t = (z - z0) / Math.max(1, z1 - z0 - 1), r = r0 + (r1 - r0) * t; for (let x = -Math.ceil(r); x <= Math.ceil(r); x++) for (let y = -Math.ceil(r); y <= Math.ceil(r); y++) if (x * x + y * y <= r * r + 0.5) m.set(cx + x, cy + y, z, fnCol ? fnCol(x, y, z) || c : c); } };
  const TYPES = {
    cub: { name: 'Sky Cub', vs: 1 / 8, stall: 15, vmax: 50, thrust: 9, gk: 0.4, roll: 1.9, pitch: 0.36, presp: 2.2, resp: 8, follow: 3.5, gear: 0.0,
      // first person (50-cockpit): eye, panel [top y, z], controls, throttle, half width; trim = the frame round the pilot
      P: { eye: [0.0625, 1.74, 1.3], half: 0.42, panel: [1.5, 1.88], ctl: 'stick', at: [0.0625, 0.99, 1.6], lever: [0.46, 1.32, 1.72], fwd: 0.4, up: 0.32,
        trim(k, K, c, out) { const x0 = 0.0625; for (const s of [1, -1]) out.push(AF.cockpit.post(1.5, 2.0, -0.48, [[x0 + s * 0.44, x0 + s * 0.415, 2.05, 2.075, c.paint]])); k.box(x0 - 0.44, 1.98, 1.8, x0 + 0.44, 2.005, 1.84, c.paint); k.box(x0 - 0.0125, 1.98, 1.0, x0 + 0.0125, 2.005, 1.82, c.paint); for (const s of [1, -1]) { k.box(x0 + s * 0.47, 1.42, 0.6, x0 + s * 0.41, 1.47, 1.9, K.leather); k.box(x0 + s * 0.45, 1.47, 1.2, x0 + s * 0.425, 1.98, 1.225, c.paint); } k.box(x0 - 0.44, 1.5, 2.04, x0 + 0.44, 1.525, 2.07, K.rubber); } },
      build(fp) { const m = new AF.Model(86, 22, 56), Y = C(0xf2c21b), K = C(0x1a1a1a), G = C(0xa9c9d6, { glass: true, jitter: 0, edge: 0 }), cx = 43, cy = 9;
        fuselage(m, cx, cy, 6, 44, 1.5, 4, Y, (x, y, z) => (y === 0 && z > 8) ? K : null); fuselage(m, cx, cy, 44, 52, 4, 3.2, Y);
        for (let z = 36; z < 44; z++) for (let x = -3; x <= 3; x++) m.set(cx + x, cy + 5, z, Y);                          // cabin roof
        for (let z = 37; z < 43; z++) for (let y = 1; y < 5; y++) { m.set(cx - 4, cy + y, z, G); m.set(cx + 4, cy + y, z, G); }
        m.box(cx - 3, 10, 37, cx + 4, 14, 43, 0);
        m.box(cx - 3, 11, 43, cx + 4, 14, 44, G);
        m.box(cx - 3, 12, 44, cx + 4, 14, 52, 0);
        m.box(cx - 3, 10, 42, cx + 4, 12, 43, K);
        wing(m, 0, 86, cy + 6, 34, 45, Y, K); for (const s of [-1, 1]) for (const z of [37, 42]) m.line(cx + 0.5 + s * 20, cy + 5.5, z + 0.5, cx + 0.5 + s * 4.5, cy - 3, 40.5, K);   // V struts, wing to fuselage
        wing(m, cx - 14, cx + 15, cy + 1, 3, 9, Y); for (let y = 0; y < 8; y++) for (let z = 2; z < 8 - (y >> 1); z++) m.set(cx, cy + 1 + y, z, Y);   // tail
        for (const s of [-5, 5]) { for (let y = 0; y < 8; y++) m.set(cx + s, y, 44 - (y >> 2), K); for (let z = 43; z < 47; z++) for (let y = 0; y < 3; y++) m.set(cx + s, y, z, K); }   // gear
        m.set(cx, cy - 3, 3, K); m.set(cx, cy - 4, 3, K); m.box(cx - 5, 1, 45, cx + 6, 2, 46, K);
        if (fp) { m.box(cx - 5, 14, 36, cx + 6, 16, 46, 0); m.box(cx - 4, 10, 37, cx + 5, 15, 44, 0); m.box(cx - 4, 11, 43, cx + 5, 15, 53, 0); }
        return { m, eye: [cx, 13.1, 39], prop: [cx, cy, 52.5], blade: 8, pc: K }; } },
    biplane: { name: 'Stearman Biplane', vs: 1 / 8, stall: 17, vmax: 58, thrust: 11, gk: 0.36, roll: 2.3, pitch: 0.4, presp: 2.4, resp: 9, follow: 3.5, gear: 0.0,
      P: { eye: [0.0625, 2.05, -0.36], half: 0.37, panel: [1.78, 0.2], ctl: 'stick', at: [0.0625, 1.29, -0.1], lever: [0.4, 1.62, 0.02], wood: true, fwd: 0.4, up: 0.1,
        trim(k, K, c, out) { const x0 = 0.0625; for (const s of [1, -1]) out.push(AF.cockpit.post(1.7, 1.925, -0.48, [[x0 + s * 0.24, x0 + s * 0.215, 0.5, 0.525, K.chrome]])); k.box(x0 - 0.24, 1.915, 0.39, x0 + 0.24, 1.94, 0.415, K.chrome); for (const s of [1, -1]) k.box(x0 + s * 0.42, 1.62, -0.95, x0 + s * 0.35, 1.7, 0.3, K.leather); k.box(x0 - 0.4, 1.7, 0.2, x0 + 0.4, 1.74, 0.34, K.leather); } },
      build(fp) { const m = new AF.Model(80, 28, 62), B = C(0x2d5aa8), Yw = C(0xf2c21b), S = C(0xc8ccd2, { metal: 0.8, rough: 0.3 }), K = C(0x1a1a1a), cx = 40, cy = 9;
        fuselage(m, cx, cy, 5, 50, 1.5, 4.5, B, (x, y, z) => (y > 2 && z > 20 && z < 34 && Math.abs(x) < 3) ? 0 : null); fuselage(m, cx, cy, 50, 58, 5, 5, S);
        wing(m, 0, 80, cy - 3, 38, 49, Yw, B); wing(m, 2, 78, cy + 10, 40, 51, Yw, B); m.box(cx - 6, cy + 10, 40, cx + 7, cy + 11, 44, 0);   // the upper wing sits clear of the pilot's line of sight, a cut-out over the cockpit
        for (const x of [cx - 26, cx - 12, cx + 12, cx + 26]) for (let y = cy - 2; y < cy + 10; y++) { m.set(x, y, 42, S); m.set(x, y, 47, S); }
        for (const x of [cx - 4, cx + 4]) for (const z of [45, 50]) m.box(x, cy + 3, z, x + 1, cy + 10, z + 1, S);   // cabane struts
        wing(m, cx - 13, cx + 14, cy + 1, 3, 10, Yw, B); for (let y = 0; y < 9; y++) for (let z = 2; z < 9 - (y >> 1); z++) m.set(cx, cy + 1 + y, z, B);
        for (const s of [-6, 6]) { for (let y = 0; y < 7; y++) m.set(cx + s, y, 50, K); for (let z = 48; z < 53; z++) for (let y = 0; y < 3; y++) m.set(cx + s, y, z, K); }
        for (let x = -5; x <= 5; x++) for (let y = -5; y <= 5; y++) if (x * x + y * y < 26 && (x * x + y * y > 9)) m.set(cx + x, cy + y, 57, K);   // radial cowl
        m.box(cx - 2, 11, 24, cx + 3, 15, 34, 0);
        m.box(cx - 2, 11, 33, cx + 3, 14, 34, K);
        if (fp) m.box(cx - 3, 10, 24, cx + 4, 15, 34, 0);
        return { m, eye: [cx, 16, 28], prop: [cx, cy, 59], blade: 9, pc: C(0x6a4a2a) }; } },
    racer: { name: 'Gee Bee Racer', vs: 1 / 8, stall: 24, vmax: 88, thrust: 18, gk: 0.27, roll: 3.0, pitch: 0.48, presp: 2.8, resp: 10, follow: 4.5, gear: 0.0,
      P: { eye: [0.0625, 2.46, -1.5], half: 0.36, panel: [2.17, -0.94], ctl: 'stick', at: [0.0625, 1.69, -1.24], lever: [0.38, 2.0, -1.1], fwd: 0.35, up: 0.36,
        trim(k, K, c, out) { const x0 = 0.0625; for (const s of [1, -1]) out.push(AF.cockpit.post(2.17, 2.785, -0.48, [[x0 + s * 0.34, x0 + s * 0.315, -0.78, -0.755, c.paint]])); k.box(x0 - 0.34, 2.76, -1.08, x0 + 0.34, 2.785, -1.05, c.paint); k.box(x0 - 0.0125, 2.76, -2.1, x0 + 0.0125, 2.785, -1.06, c.paint); for (const s of [1, -1]) k.box(x0 + s * 0.4, 2.08, -2.1, x0 + s * 0.34, 2.13, -0.8, K.leather); k.box(x0 - 0.36, 2.17, -0.79, x0 + 0.36, 2.195, -0.76, K.rubber); } },
      build(fp) { const m = new AF.Model(62, 26, 46), R = C(0xc8221c), Wt = C(0xf2f0e8), K = C(0x1a1a1a), G = C(0xa9c9d6, { glass: true, jitter: 0, edge: 0 }), cx = 31, cy = 10;
        fuselage(m, cx, cy, 2, 22, 1.5, 7, R, (x, y, z) => (z % 6 < 2 && y > 2) ? Wt : null); fuselage(m, cx, cy, 22, 40, 7, 6, R, (x, y) => (y < -3 ? Wt : null));
        m.box(cx - 2, 14, 8, cx + 3, 20, 16, G);
        m.box(cx - 1, 14, 9, cx + 2, 19, 15, 0);
        m.box(cx - 2, 14, 14, cx + 3, 17, 15, K);
        if (fp) { m.box(cx - 2, 14, 8, cx + 3, 21, 16, 0); m.box(cx - 2, 13, 8, cx + 3, 17, 16, 0); }
        wing(m, 0, 62, cy - 3, 24, 34, Wt, R); wing(m, cx - 11, cx + 12, cy + 1, 1, 7, Wt, R); for (let y = 0; y < 8; y++) for (let z = 1; z < 7 - (y >> 1); z++) m.set(cx, cy + 1 + y, z, R);
        for (const s of [-7, 7]) { for (let y = 0; y < 7; y++) m.set(cx + s, y, 32, K); for (let z = 30; z < 36; z++) for (let y = 0; y < 3; y++) m.set(cx + s, y, z, R); }
        const tm = AF.textModel('7', K, { pad: 0 }); for (let i = 0; i < tm.w; i++) for (let j = 0; j < tm.h; j++) if (tm.get(i, j, 0)) { m.set(cx + 7, cy - 2 + j, 26 + i, K); m.set(cx - 7, cy - 2 + j, 30 - i, K); }
        return { m, eye: [cx, 18.35, 11], prop: [cx, cy, 40.5], blade: 9, pc: K }; } },
    airliner: { name: 'Clipper Airliner', vs: 1 / 4, stall: 26, vmax: 75, thrust: 10, gk: 0.33, roll: 0.9, pitch: 0.2, presp: 1.2, resp: 3, follow: 2.2, gear: 0.0, twin: true,
      P: { eye: [0.67, 3.66, 7.15], half: 1.12, panel: [3.4, 7.72], ctl: 'yoke', at: [0.67, 3.19, 7.56], lever: [0.125, 3.18, 7.55], fwd: 0.5, up: 0.45,
        trim(k, K, c, out) { const x0 = 0.125; for (const s of [1, -1]) out.push(AF.cockpit.post(3.4, 4.02, -0.48, [[x0 + s * 1.1, x0 + s * 1.05, 7.975, 8.025, c.paint]])); out.push(AF.cockpit.post(3.4, 4.02, -0.48, [[x0 - 0.025, x0 + 0.025, 7.99, 8.015, c.paint]])); k.box(x0 - 1.1, 3.98, 7.66, x0 + 1.1, 4.06, 7.76, c.paint); k.box(x0 - 0.3, 4.0, 7.2, x0 + 0.3, 4.05, 7.68, K.black); for (let i = 0; i < 7; i++) k.box(x0 - 0.26 + i * 0.08, 3.975, 7.4, x0 - 0.235 + i * 0.08, 4, 7.45, i % 3 ? K.chrome : K.red);
          k.box(x0 - 0.12, 2.95, 7.4, x0 + 0.12, 3.16, 7.75, K.metal); for (const s of [1, -1]) k.box(x0 + s * 1.12, 3.3, 6.5, x0 + s * 1.04, 3.36, 7.8, K.padL); k.box(x0 - 1.1, 3.4, 7.99, x0 + 1.1, 3.425, 8.03, K.rubber); k.box(-0.42 - 0.17, 3.24, 7.56, -0.42 + 0.17, 3.3, 7.6, K.rimD); } },
      build(fp) { const m = new AF.Model(118, 30, 82), S = C(0xe4e8ee, { metal: 0.35, rough: 0.35 }), Bl = C(0x2d4a8a), K = C(0x1a1a1a), G = C(0x2a3440, { rough: 0.1 }), cx = 59, cy = 10;
        fuselage(m, cx, cy, 2, 72, 2, 6, S, (x, y, z) => (y === 2 && z % 3 === 0 && z > 14 && z < 64 && Math.abs(x) > 4) ? G : (y === -1 && Math.abs(x) >= 5) ? Bl : null); fuselage(m, cx, cy, 72, 80, 6, 3, S, (x, y) => (y > 2 ? G : null));
        m.box(cx - 3, 11, 68, cx + 4, 15, 74, 0);
        m.box(cx - 3, 13, 74, cx + 4, 16, 80, 0);
        m.box(cx - 3, 12, 74, cx + 4, 15, 75, C(0xa9c9d6, { glass: true, jitter: 0, edge: 0 }));
        m.box(cx - 3, 11, 73, cx + 4, 13, 74, G);
        m.box(cx, 13, 74, cx + 1, 16, 75, G);
        if (fp) { m.box(cx - 4, 11, 66, cx + 5, 16, 73, 0); m.box(cx - 7, 13, 72, cx + 8, 20, 82, 0); m.box(cx - 5, 11, 72, cx + 6, 13, 74, 0); m.box(cx - 6, 13, 69, cx + 7, 15, 73, 0); }
        wing(m, 0, 118, cy - 3, 48, 62, S, Bl); wing(m, cx - 20, cx + 21, cy + 1, 2, 10, S); for (let y = 0; y < 12; y++) for (let z = 1; z < 10 - (y >> 1); z++) m.set(cx, cy + 1 + y, z, Bl);
        for (const s of [-22, 22]) { fuselage(m, cx + s, cy - 2, 50, 66, 2.5, 3, S); for (let y = 0; y < cy - 4; y++) m.set(cx + s, y, 60, K); for (let z = 58; z < 63; z++) for (let y = 0; y < 3; y++) m.set(cx + s, y, z, K); }
        const tm = AF.textModel('SOLACE AIR', Bl, { pad: 0 }); for (let i = 0; i < tm.w; i++) for (let j = 0; j < tm.h; j++) if (tm.get(i, j, 0)) { const z = 20 + Math.round(i * 40 / tm.w); m.set(cx + 6, cy + 1 + (j >> 1), z, Bl); m.set(cx - 6, cy + 1 + (j >> 1), 80 - z, Bl); }
        return { m, eye: [cx + 2, 14, 70], prop: [cx - 22, cy - 2, 66.5], prop2: [cx + 22, cy - 2, 66.5], blade: 6, pc: K }; } },
  };
  const geoCache = {};
  // every plane flies ~15 % slower than its rated top speed (the streamers get more time ahead of it); take-off needs real speed:
  // W lifts the nose from 1.25x stall, a full-throttle roll leaves the ground by itself at 1.45x stall
  for (const T of Object.values(TYPES)) T.vmax = Math.round(T.vmax * 0.85 * 10) / 10;
  const ROTATE_K = 1.25, LIFTOFF_K = 1.45, ROLL_DRAG = 0.7;
  const planeGeo = (id) => {
    if (geoCache[id]) return geoCache[id];
    const T = TYPES[id], B = T.build();
    const geo = AF.meshModel(B.m, { vs: T.vs, anchor: [0.5, 0, 0.5] });
    const pm = new AF.Model(1, B.blade * 2 + 1, 2); pm.box(0, 0, 0, 1, B.blade * 2 + 1, 1, B.pc); pm.box(0, B.blade - 1, 0, 1, B.blade + 2, 2, C(0xc8ccd2, { metal: 0.8 }));
    const pgeo = AF.meshModel(pm, { vs: T.vs, anchor: [0.5, 0.5, 0.5] });
    const toLocal = (p) => new THREE.Vector3((p[0] - B.m.w / 2 + 0.5) * T.vs, p[1] * T.vs, (p[2] - B.m.d / 2) * T.vs);
    return (geoCache[id] = { geo, pgeo, fp: null, eye: new THREE.Vector3().fromArray(T.P.eye), props: [B.prop, B.prop2].filter(Boolean).map(toLocal), halfL: B.m.d * T.vs / 2, halfW: B.m.w * T.vs / 2, h: B.m.h * T.vs });
  };
  // the airframe from the pilot's seat (no canopy, a slim frame) with the cockpit in it: built when a plane is first flown from inside
  const PAINT = { cub: 0xf2c21b, biplane: 0x2d5aa8, racer: 0xc8221c, airliner: 0xc4c8ce };
  const fpGeo = (id) => {
    const G = planeGeo(id); if (G.fp) return G.fp; const T = TYPES[id], B = T.build(true), P = T.P;
    const geo = AF.cockpit.merge([AF.meshModel(B.m, { vs: T.vs, anchor: [0.5, 0, 0.5] }), ...AF.cockpit.planeParts(id, P, { paint: C(PAINT[id]) })]);
    const mesh = AF.modelMesh(geo); mesh.name = 'cockpit:' + id; mesh.visible = false; mesh.frustumCulled = false; AF.scene.add(mesh); mesh.rotation.order = 'YXZ';
    return (G.fp = { P, mesh });
  };
  PL.fpGeo = fpGeo;
  // inside: the cut-open airframe replaces the real one
  const showInside = (pl, on) => { const b = pl.root.children[0]; if (b) b.visible = !on; if (on) fpGeo(pl.id); const F = pl.G.fp; if (F) { F.mesh.visible = on; if (on) { F.mesh.position.copy(pl.root.position); F.mesh.quaternion.copy(pl.root.quaternion); } } pl.inside = on; };
  PL.showInside = showInside;
  class Plane extends AF.Vehicle {
    constructor(id, type, G, x, z, yaw, root, props) {
      super({ name: type.name, x, z, yaw, halfL: G.halfL, halfW: G.halfW, height: G.h });
      this.id = id; this.T = type; this.G = G; this.root = root; this.props = props;
      this.y = AF.W.groundY(x, z); this.pitch = 0; this.roll = 0; this.gam = 0;
      this.pr = 0; this.rr = 0; this.v = 0; this.throttle = 0; this.engine = false;
      this.home = { x, z, yaw }; this.onGround = true; this.spin = 0;
    }
    place() {
      this.root.position.set(this.x, this.y, this.z);
      this.root.rotation.set(-this.pitch, this.yaw, this.roll, 'YXZ');
      if (this.interact) this.sync();
    }
    bodyDist(px, pz) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), rx = px - this.x, rz = pz - this.z;
      const lx = rx * c - rz * s, lz = rx * s + rz * c;
      return Math.hypot(Math.max(0, Math.abs(lx) - Math.min(1.5, this.G.halfW)), Math.max(0, Math.abs(lz) - this.G.halfL));
    }
  }
  PL.Plane = Plane;
  AF.Plane = Plane;
  const make = (id, x, z, yaw) => {
    const T = TYPES[id], G = planeGeo(id), root = new THREE.Group();
    const body = AF.modelMesh(G.geo); root.add(body);
    const props = G.props.map((p) => { const pm = AF.modelMesh(G.pgeo); pm.position.copy(p); root.add(pm); return pm; });
    root.rotation.order = 'YXZ'; AF.scene.add(root);
    const pl = new Plane(id, T, G, x, z, yaw, root, props);
    pl.attach({ r: 2.2, lift: 1, label: 'Fly the ' + T.name, prio: 0.1,
      dist: (px, pz) => pl.bodyDist(px, pz),
      can: () => AF.mode === 'walk' && PL.cur !== pl && pl.net == null, act: () => AF.setMode('fly', { plane: pl }) });
    PL.list.push(pl); pl.place();
    return pl;
  };
  const place = (pl) => pl.place ? pl.place() : (pl.root.position.set(pl.x, pl.y, pl.z), pl.root.rotation.set(-pl.pitch, pl.yaw, pl.roll, 'YXZ'), pl.interact && pl.sync());
  PL.make = make; PL.place = (pl) => place(pl);
  // the model kit for 53-airtraffic's airframes (palette helper, fuselage / wing rasterisers, the airliner propeller)
  PL.kit = { C, fuselage, wing, propGeo: () => planeGeo('airliner').pgeo };
  // approach guidance picks the nearest of these east-west strips { x0, x1, z } (the island adds its own)
  PL.runways = [A.runway, A.runway2];

  // ---------------------------------------------------------------- the flight model
  // pitch = nose attitude, gam = flight-path angle (chases the nose: angle of attack settles quickly), v = airspeed along the path
  const FL = { init: false, orbit: 0, orbitP: 0, idle: 0, zoom: 1, yaw: 0, pit: 0, roll: 0 }, FPC = new AF.Vehicle.Chase({ lean: 0.88, tilt: -0.14, fov: 64, shadow: 90 });
  const dir = new THREE.Vector3(), fwd = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ'), tmp = new THREE.Vector3(), look = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const G0 = 9.8, BANK = 1.22, PMAX = 1.05;
  try { PL.invertPitch = localStorage.getItem('portSolace.invertPitch') === '1'; } catch (e) { PL.invertPitch = false; }
  const ground = (x, z) => { const g = AF.W.groundY(x, z); return z > 206 && g < -1 ? -1.25 : g; };
  // the flyable sky: the whole world (Serena Isle, Corsair Key, the Queen) plus 1.5 km of open sea; past it a plane heading
  // further out is swung back toward the middle of the map
  const WB = AF.PLAN.world.bounds, SKY = 1500, WC = { x: (WB.x0 + WB.x1) / 2, z: (WB.z0 + WB.z1) / 2 };
  const outside = (pl) => pl.x < WB.x0 - SKY || pl.x > WB.x1 + SKY || pl.z < WB.z0 - SKY || pl.z > WB.z1 + SKY;
  // a crash kills the pilot where it happened (a heist fails on the death); the ground crew tows the wreck back to its stand
  const crash = (pl, why) => {
    const x = pl.x, z = pl.z, yaw = pl.yaw, y = Math.max(AF.W.groundY(x, z), -0.6);
    AF.emit('toast', why + ' The ' + pl.name + ' is towed back to the apron.');
    PL.reset(pl);
    AF.setMode('walk', { x, y, z, yaw: yaw + PI / 2, snap: true });
    if (AF.health && AF.health.kill) AF.health.kill('crash');
  };
  PL.reset = (pl) => { pl.x = pl.home.x; pl.z = pl.home.z; pl.yaw = pl.home.yaw; pl.pitch = pl.roll = pl.gam = pl.pr = pl.rr = pl.v = pl.throttle = 0; pl.engine = false; pl.onGround = true; pl.y = AF.W.groundY(pl.x, pl.z); place(pl); };
  // pilot input of this frame, read by every step
  const IN = { pitch: 0, raw: 0, roll: 0, yaw: 0, brake: false };
  const PARTS = new Float64Array([0.94, 0.05, -0.94, 0.05, 0, -0.92]), PV = new THREE.Vector3();
  const hitPart = (pl, x, y, z) => { E.set(-pl.pitch, pl.yaw, pl.roll, 'YXZ'); for (let i = 0; i < 6; i += 2) { PV.set(PARTS[i] * pl.G.halfW, 1.4, PARTS[i + 1] * pl.G.halfL).applyEuler(E); if (AF.solidAt(x + PV.x, y + PV.y, z + PV.z)) return true; } return false; };
  // one step of h seconds; true = crashed (the mode has already changed)
  const stepFly = (pl, h) => {
    const T = pl.T;
    // landing flaps deploy automatically low + slow with the throttle back: stall speed -22 %, a steeper, slower approach
    const hAGL = pl.onGround ? 0 : pl.y - ground(pl.x, pl.z);
    pl.flaps = (pl.flaps || 0) + ((!pl.onGround && hAGL < 70 && pl.throttle < 0.45 ? 1 : 0) - (pl.flaps || 0)) * Math.min(1, h * 1.5);
    const vs = T.stall * (1 - 0.22 * (pl.flaps || 0)), drag = T.thrust / (T.vmax * T.vmax) * (1 + 0.6 * (pl.flaps || 0));
    if (pl.onGround) {
      const rotate = IN.pitch > 0.2 && pl.v > vs * ROTATE_K, back = !rotate && IN.raw < -0.1;
      pl.v += (pl.throttle * T.thrust * T.gk - drag * ROLL_DRAG * pl.v * Math.abs(pl.v)) * h;
      const fr = IN.brake || (back && pl.v > 0) ? 8 : pl.throttle < 0.02 && pl.v > 2 ? 2.2 : 0.5;
      pl.v = Math.sign(pl.v) * Math.max(0, Math.abs(pl.v) - fr * h);
      if (back && !IN.brake && pl.throttle < 0.01 && pl.v <= 0) pl.v = Math.max(-3, pl.v - 2.5 * h);
      pl.v = AF.clamp(pl.v, -3, T.vmax * 1.25);
      pl.yaw -= (IN.roll + IN.yaw * 0.5) * 0.9 * AF.clamp(pl.v / 5, -1, 1) / (1 + Math.max(0, pl.v) / 20) * h;
      pl.roll += -pl.roll * Math.min(1, h * 6); pl.pitch += -pl.pitch * Math.min(1, h * 5); pl.gam = pl.pr = pl.rr = 0;
      if (rotate || (pl.throttle > 0.8 && pl.v > vs * LIFTOFF_K)) { pl.onGround = false; pl.air = 0; pl.pitch = rotate ? 0.1 : 0.08; pl.pr = rotate ? T.pitch * 0.5 : 0; pl.gam = 0.05; AF.emit('toast', 'Wheels up!'); }
    } else {
      const lift = AF.clamp((pl.v - vs * 0.75) / (vs * 0.25), 0, 1), auth = 0.25 + 0.75 * AF.clamp((pl.v - vs) / vs, 0, 1);
      // pitch: rate scales with airspeed and eases in, softly limited toward +-PMAX; hands off slowly relaxes toward level
      let pr = IN.pitch * T.pitch * (IN.pitch < 0 ? Math.max(auth, 0.7) * 1.35 : auth);
      pr *= pr > 0 ? AF.clamp((PMAX - pl.pitch) / 0.7, 0, 1) : AF.clamp((PMAX + pl.pitch) / 0.7, 0, 1);
      pl.pr += (pr - pl.pr) * Math.min(1, h * T.presp);
      pl.pitch += pl.pr * h;
      // hands off: settle level under power, into a gentle glide attitude with the engine off
      if (!IN.pitch) pl.pitch += ((pl.engine ? 0 : -0.12) - pl.pitch) * (1 - Math.exp(-h * 0.5));
      // bank toward IN.roll * BANK; releasing A/D rolls the wings level
      const rr = AF.clamp((IN.roll * BANK - pl.roll) * 4, -T.roll, T.roll);
      pl.rr += (rr - pl.rr) * Math.min(1, h * T.resp);
      pl.roll = AF.clamp(pl.roll + pl.rr * h, -BANK, BANK);
      pl.gam += (pl.pitch - pl.gam) * Math.min(1, h * T.follow * lift);
      if (lift < 1) { if (pl.pitch > -0.5) pl.pitch -= (1 - lift) * 0.8 * h; pl.gam += (-0.7 - pl.gam) * (1 - lift) * Math.min(1, h * 1.5); }
      // auto-flare: unless pushing, a low approach is rounded out to a gentle sink (earlier and softer with flaps out)
      const hh = pl.y - ground(pl.x, pl.z), fH = 10 + 6 * (pl.flaps || 0);
      if (hh < fH && IN.pitch >= 0) {
        const gMin = -Math.min(0.5, (0.9 + hh * 0.45) / Math.max(pl.v, 1)), k = Math.min(1, h * 3.5);
        if (pl.gam < gMin) pl.gam += (gMin - pl.gam) * k;
        if (pl.pitch < gMin + 0.04) pl.pitch += (gMin + 0.04 - pl.pitch) * k;
      }
      pl.pitch = AF.clamp(pl.pitch, -PMAX - 0.05, PMAX + 0.05);
      // coordinated turn g*tan(bank)/v, floored so a full bank always turns >= ~27 deg/s, capped near stall
      pl.yaw -= (Math.tan(pl.roll) * AF.clamp(G0 / Math.max(pl.v, 1), 0.17, 0.3) + IN.yaw * 0.3) * h;
      // engine off: the windmilling prop adds drag, so a dead-stick plane bleeds speed unless the nose goes down
      const deadK = pl.engine ? 1 : 2.2, deadC = pl.engine ? 0 : 0.8;
      pl.v += (pl.throttle * T.thrust - drag * deadK * pl.v * pl.v - deadC - G0 * Math.sin(pl.gam) * 0.9 - 1.2 * Math.sin(pl.roll) ** 2 * pl.v / T.vmax) * h;
      pl.v = AF.clamp(pl.v, 3, T.vmax * 1.25);
    }
    const cg = Math.cos(pl.gam); dir.set(Math.sin(pl.yaw) * cg, Math.sin(pl.gam), Math.cos(pl.yaw) * cg);
    E.set(-pl.pitch, pl.yaw, 0, 'YXZ'); fwd.set(0, 0, 1).applyEuler(E);
    const vy = dir.y * pl.v, nx = pl.x + dir.x * pl.v * h, ny = pl.y + vy * h, nz = pl.z + dir.z * pl.v * h;
    const gy = ground(nx, nz) + T.gear;
    pl.air = pl.onGround ? 0 : (pl.air || 0) + h;
    // the first seconds after liftoff forgive a bounce and low clutter (edge lights, kerbs, fences)
    const early = pl.air < 4;
    if (!pl.onGround && ny <= gy) {
      const soft = vy > (early ? -8 : -7.5) && Math.abs(pl.roll) < (early ? 0.6 : 0.55) && pl.pitch > (early ? -0.4 : -0.35) && ground(nx, nz) > -0.5;
      if (!soft) { crash(pl, ground(nx, nz) < -0.5 ? 'Splash!' : 'Crunch!'); return true; }
      pl.onGround = true; pl.gam = pl.pr = pl.rr = 0; pl.flaps = 0; pl.thump = -vy;   // the nose and wings settle in the ground run
      AF.emit('toast', vy > -2.2 ? 'Butter! A perfect landing.' : vy > -4.5 ? 'Touchdown!' : 'Firm landing — but you’re down.');
    }
    // hitting a building / hill face
    if (!pl.onGround && AF.solidAt(nx + fwd.x * pl.G.halfL, ny + (early ? 2.5 : 1), nz + fwd.z * pl.G.halfL)) { crash(pl, 'Crunch!'); return true; }
    // the wing tips and the tail hit things too
    if (!early && hitPart(pl, nx, ny, nz)) { crash(pl, 'Crunch!'); return true; }
    if (pl.onGround && Math.abs(pl.v) > 1 && AF.boxBlocked(nx + fwd.x * pl.G.halfL * Math.sign(pl.v), gy + 0.3, nz + fwd.z * pl.G.halfL * Math.sign(pl.v), 0.4, 1.2)) { pl.v = 0; }
    else { pl.x = nx; pl.z = nz; pl.y = pl.onGround ? (Math.abs(gy - pl.y) < 1 ? pl.y + (gy - pl.y) * Math.min(1, h * 14) : gy) : Math.min(900, ny); }
    if (outside(pl) && Math.sin(pl.yaw) * (pl.x - WC.x) + Math.cos(pl.yaw) * (pl.z - WC.z) > 0) { pl.yaw = Math.atan2(WC.x - pl.x, WC.z - pl.z); AF.emit('toast', 'Turning back toward Port Solace.'); }
    return false;
  };
  // beside the cockpit on whichever side has room to stand, else the nearest open ground
  const OUT = { x: 0, y: 0, z: 0 };
  const beside = (pl) => {
    const c = Math.cos(pl.yaw), s = Math.sin(pl.yaw), off = Math.min(pl.G.halfW, 3) + 1.2;
    for (const k of [1, -1]) for (const l of [0, -2.5]) { const x = pl.x + c * off * k + s * l, z = pl.z - s * off * k + c * l, y = AF.surfaceBelow(x, z, pl.y + 1.2, 4); if (Number.isFinite(y) && Math.abs(y - pl.y) < 1.5 && !AF.boxBlocked(x, y + 0.05, z, 0.3, 1.7)) { OUT.x = x; OUT.y = y; OUT.z = z; return OUT; } }
    const q = AF.Vehicle.landing(pl.x, pl.z, -60, pl.y + 3, 10); if (q) { OUT.x = q.x; OUT.y = q.y; OUT.z = q.z; } else { OUT.x = pl.x + c * off; OUT.y = pl.y + 0.3; OUT.z = pl.z - s * off; } return OUT;
  };
  AF.modes.fly = {
    enter(o = {}) {
      const pl = o.plane; if (!pl) { AF.setMode('walk'); return; }
      PL.cur = pl; FL.init = false; FL.orbit = FL.orbitP = FL.idle = 0; FL.zoom = 1;
      if (AF.player) AF.player.setVisible(false);
      FPC.set({ eye: pl.T.P.eye, lean: 0.88, tilt: -0.14, fov: 64, shadow: 90 }); pl.inP = pl.inR = 0;
      AF.ui.help(AF.touch ? 'Hold [+] for throttle. Push the stick up to lift off.' : '[Space/Shift] Throttle · [W/S] Pitch · [A/D] Steer · [F1] Controls', 6500);
    },
    exit() {
      const pl = PL.cur; PL.cur = null;
      if (pl) { showInside(pl, false); for (const p of pl.props) p.visible = true; if (!pl.ghost) { pl.engine = false; pl.throttle = 0; } place(pl); }
      if (AF.player) AF.player.setVisible(true);
      AF.emit('hud', { speed: null }); AF.emit('hint', '');
    },
    update(dt) {
      const pl = PL.cur; if (!pl) return;
      const I = AF.input, m = I.mouse, T = pl.T, S = I.stick, modal = AF.ui && AF.ui.modalOpen && AF.ui.modalOpen();
      if (modal || (AF.ui && AF.ui.dialogueOpen && AF.ui.dialogueOpen())) return;
      dt = Math.min(dt, 0.05);
      if (I.hit('KeyI')) {
        PL.invertPitch = !PL.invertPitch; try { localStorage.setItem('portSolace.invertPitch', PL.invertPitch ? '1' : '0'); } catch (e) { /* storage blocked */ }
        AF.emit('toast', PL.invertPitch ? 'Inverted pitch: W nose down, S nose up.' : 'Normal pitch: W nose up, S nose down.');
      }
      const rawP = AF.clamp((I.key('KeyW') || I.key('ArrowUp') ? 1 : 0) - (I.key('KeyS') || I.key('ArrowDown') ? 1 : 0) + (S ? S.y : 0), -1, 1);
      const pitchIn = PL.invertPitch ? -rawP : rawP;
      const rollIn = AF.clamp((I.key('KeyD') || I.key('ArrowRight') ? 1 : 0) - (I.key('KeyA') || I.key('ArrowLeft') ? 1 : 0) + (S ? S.x : 0), -1, 1);
      const yawIn = (I.key('KeyE') ? 1 : 0) - (I.key('KeyQ') ? 1 : 0);
      const thrIn = AF.clamp((I.key('Space') ? 1 : 0) - (I.key('ShiftLeft') || I.key('ShiftRight') ? 1 : 0) + (I.throttle || 0), -1, 1);
      const brake = I.key('KeyX') || I.key('KeyB');
      if ((document.pointerLockElement || (AF.touch && (m.buttons & 1))) && (m.dx || m.dy)) {
        FL.orbit = (FL.orbit - m.dx * 0.006) % (PI * 2); FL.orbitP = AF.clamp(FL.orbitP + m.dy * 0.004, -0.4, 0.9); FL.idle = 0;
      } else FL.idle += dt;
      if (FL.idle > 1.5) { FL.orbit = AF.angDiff(0, FL.orbit) * Math.exp(-dt * 2); FL.orbitP *= Math.exp(-dt * 2); }
      FL.zoom = [1, 0.8, 1.6][AF.view.i];
      pl.throttle = AF.clamp(pl.throttle + thrIn * dt * 0.7, 0, 1);
      if ((pl.throttle > 0) !== pl.engine) { pl.engine = pl.throttle > 0; AF.emit('toast', pl.engine ? 'Engine running.' : 'Throttle closed \u2014 engine off.'); }
      // ---- dynamics in steps of at most 1/60 s: the same flight at any frame rate, and nothing solid is ever jumped over
      IN.pitch = pitchIn; IN.raw = rawP; IN.roll = rollIn; IN.yaw = yawIn; IN.brake = brake; pl.inP = pitchIn; pl.inR = rollIn;
      const nStep = Math.max(1, Math.ceil(dt * 60 - 0.01)); for (let i = 0; i < nStep; i++) if (stepFly(pl, dt / nStep)) return;
      const hAGL = pl.onGround ? 0 : pl.y - ground(pl.x, pl.z), vs = T.stall * (1 - 0.22 * (pl.flaps || 0)), stalled = !pl.onGround && pl.v < vs * 0.98 && hAGL > 3;
      if (AF.camfx) { if (stalled) AF.camfx.rumble('stall', 0.004 + (1 - pl.v / vs) * 0.012, 11); else if (pl.onGround && pl.v > 6) AF.camfx.rumble('taxi', AF.smooth(6, 40, pl.v) * 0.0022, 10); if (pl.thump) { AF.camfx.shake(Math.min(0.035, pl.thump * 0.006), 0.35, 8); pl.thump = 0; } AF.camfx.fov(AF.smooth(T.vmax * 0.7, T.vmax * 1.2, pl.v) * 5); }
      place(pl);
      if (pl.engine) pl.spin += dt * (8 + pl.throttle * 60);
      for (const p of pl.props) {
        // A solid blade strobes across the pilot's sight line. Keep it on exterior views.
        p.visible = pl.T.twin || !AF.view.fp();
        p.rotation.z = pl.spin;
      }
      // ---- chase camera: angles (not position) are smoothed, so it trails the flight path without lag or jitter
      if (!FL.init) { FL.yaw = pl.yaw; FL.pit = pl.gam; FL.roll = pl.roll; }
      const k = FL.init ? Math.min(1, dt * 3) : 1; FL.init = true;
      FL.yaw += AF.angDiff(FL.yaw, pl.yaw) * k; FL.pit += (pl.gam - FL.pit) * k; FL.roll += (pl.roll - FL.roll) * k;
      const back = (9 + pl.G.halfL * 1.3) * FL.zoom, a = FL.yaw + PI + FL.orbit, pit = AF.clamp(0.17 + FL.orbitP - FL.pit * 0.5, -0.35, 1.2), cy = pl.y + 1.2 + pl.G.h * 0.5;
      tmp.set(pl.x + Math.sin(a) * Math.cos(pit) * back, cy + Math.sin(pit) * back, pl.z + Math.cos(a) * Math.cos(pit) * back);
      tmp.y = Math.max(tmp.y, ground(tmp.x, tmp.z) + 1);
      const cp = Math.cos(FL.pit); look.set(pl.x + Math.sin(FL.yaw) * cp * 5, cy + Math.sin(FL.pit) * 5, pl.z + Math.cos(FL.yaw) * cp * 5);
      const cam = AF.camera;
      const inside = AF.view.fp(); if (inside !== !!pl.inside || inside) showInside(pl, inside);
      if (inside) { FPC.update(dt, pl.x, pl.y, pl.z, pl.yaw, -pl.pitch, pl.roll); look.copy(FPC.look); }
      else { FPC.lens(false); cam.position.copy(tmp); cam.up.copy(UP); cam.lookAt(look); cam.rotateZ(-FL.roll * 0.3); }
      AF.camTarget.copy(look); AF.shadowFocus.set(pl.x, 0, pl.z); AF.shadowRadius = 90;
      // approach guidance to the Westgate runway (3-degree glideslope from the nearer threshold)
      let guide = stalled ? 'STALL \u2014 nose down, add power' : '';
      if (pl.onGround && pl.throttle > 0.05 && pl.v > 2) guide = pl.v < T.stall * ROTATE_K ? 'Take-off speed ' + Math.round(T.stall * ROTATE_K * 2.237) + ' mph' : AF.touch ? 'Lift the nose' : 'Rotate! W to lift off';
      if (!pl.onGround && !stalled && hAGL < 180) {
        let RW = PL.runways[0], rd = Infinity;
        for (const rw of PL.runways) { const d = Math.hypot(Math.max(rw.x0 - pl.x, 0, pl.x - rw.x1), rw.z - pl.z); if (d < rd) { rd = d; RW = rw; } }
        const thx = Math.abs(pl.x - RW.x0) < Math.abs(pl.x - RW.x1) ? RW.x0 + 30 : RW.x1 - 30, dx2 = thx - pl.x, dz2 = RW.z - pl.z, dist = Math.hypot(dx2, dz2);
        const toward = Math.cos(AF.angDiff(pl.yaw, Math.atan2(dx2, dz2))) > 0.85;
        if (toward && dist < 1800 && Math.abs(dz2) < Math.max(40, dist * 0.25)) {
          const want = dist * 0.0524, dh = hAGL - want;
          guide = 'Runway ' + Math.round(dist) + ' m · ' + (dh > 12 ? 'high — throttle back, nose down' : dh < -10 ? 'low — add power' : 'on glideslope') + (Math.abs(dz2) > 10 ? (dz2 > 0 ? ' · steer right' : ' · steer left') : '') + (pl.flaps > 0.5 ? ' · flaps' : '');
        }
      }
      AF.emit('hud', { mode: 'fly', speed: Math.abs(pl.v) * 2.237, alt: Math.max(0, pl.y - Math.max(0, ground(pl.x, pl.z))), throttle: pl.throttle, engine: pl.engine, car: pl.name + ' · Throttle ' + Math.round(pl.throttle * 100) + '%' + (PL.invertPitch ? ' · Inverted' : '') + (guide ? ' · ' + guide : !pl.onGround && !AF.touch ? ' · F bail out' : '') });
      // ---- getting out: on the ground (nearly stopped), or bail out with a parachute from high enough
      if (I.hit('KeyF')) {
        if (pl.onGround && Math.abs(pl.v) < 4) { pl.v = 0; const o = beside(pl); AF.setMode('walk', { x: o.x, y: o.y, z: o.z, yaw: pl.yaw + PI / 2 }); }
        else if (!pl.onGround && hAGL > 35) { const sx = Math.cos(pl.yaw), sz = -Math.sin(pl.yaw); pl.ghost = true; AF.setMode('skydive', { x: pl.x + sx * (pl.G.halfW + 1.5), y: pl.y - 1, z: pl.z + sz * (pl.G.halfW + 1.5), yaw: pl.yaw, vx: dir.x * pl.v * 0.6, vz: dir.z * pl.v * 0.6, vy: Math.min(0, dir.y * pl.v) }); }
        else AF.emit('toast', pl.onGround ? 'Slow down first!' : 'Too low to jump — climb above 35 m or land.');
      }
    },
  };

  // ---------------------------------------------------------------- bail out: freefall, then a striped canopy (Space / tap CHUTE, or
  // automatically at 70 m). W/S dive + flare, A/D turn. The empty plane glides down on its own and the ground crew recovers it.
  const SK = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, chute: false, open: 0, st: { phase: 0, speed: 0, air: 1, t: 0, land: 0 }, rig: null, cam: new THREE.Vector3(), camInit: false,
    orb: 0, orbP: 0, dragT: 0, cyaw: 0, sw: 0, swv: 0 };   // look-around orbit (mouse / drag, independent of steering) + canopy swing
  const buildRig = () => {
    const g = new THREE.Group(), cv = document.createElement('canvas'); cv.width = 128; cv.height = 8;
    const c2 = cv.getContext('2d'); for (let i = 0; i < 8; i++) { c2.fillStyle = ['#d8402a', '#f4ecd8', '#2f6aa8', '#f4ecd8'][i % 4]; c2.fillRect(i * 16, 0, 16, 8); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(3.6, 24, 6, 0, PI * 2, 0, PI / 2.6), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }));
    dome.scale.set(1, 0.5, 0.62); dome.position.y = 4.6; dome.castShadow = true; g.add(dome);
    const pts = []; for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; pts.push(Math.cos(a) * 3.36, 5.25, Math.sin(a) * 2.08, 0, 1.35, 0); }
    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), new THREE.LineBasicMaterial({ color: 0x2a2a2a }));
    g.add(lines); g.visible = false; g.name = 'parachute'; AF.scene.add(g); return g;
  };
  AF.modes.skydive = {
    enter(o = {}) {
      Object.assign(SK, { x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, yaw: o.yaw || 0, chute: false, open: 0, camInit: false, orb: 0, orbP: 0, dragT: 0, cyaw: o.yaw || 0, sw: 0, swv: 0 });
      if (!SK.rig) SK.rig = buildRig();
      SK.rig.visible = false; SK.rig.scale.setScalar(0.05);
      if (AF.player) AF.player.setVisible(true);
      AF.emit('toast', AF.touch ? 'Freefall! Tap CHUTE to open the parachute.' : 'Freefall! Space opens the parachute \u2014 W/S dive or flare, A/D turn.');
    },
    exit() { if (SK.rig) SK.rig.visible = false; AF.emit('hud', { speed: null }); },
    update(dt) {
      dt = Math.min(dt, 0.05);
      const I = AF.input, S = I.stick, P = AF.player;
      const fwdIn = AF.clamp((I.key('KeyW') || I.key('ArrowUp') ? 1 : 0) - (I.key('KeyS') || I.key('ArrowDown') ? 1 : 0) + (S ? S.y : 0), -1, 1);
      const turnIn = AF.clamp((I.key('KeyD') || I.key('ArrowRight') ? 1 : 0) - (I.key('KeyA') || I.key('ArrowLeft') ? 1 : 0) + (S ? S.x : 0), -1, 1);
      const gy = Math.max(AF.W.groundY(SK.x, SK.z), SK.z > 206 ? -1.25 : -99), h = SK.y - gy;
      if (!SK.chute && (I.hit('Space') || h < 70)) {
        SK.chute = true; SK.swv += 1.4; AF.emit('toast', 'Canopy open! Steer with A/D, hold S to flare before touchdown.');
        if (AF.camfx) AF.camfx.shake(0.06, 0.8, 6);   // the jolt of the canopy biting
      }
      SK.yaw -= turnIn * (SK.chute ? 0.9 : 1.6) * dt;
      const hx = Math.sin(SK.yaw), hz = Math.cos(SK.yaw);
      if (SK.chute) {
        SK.open = Math.min(1, SK.open + dt * 1.6);
        const sink = -(fwdIn < 0 ? 2.2 : 4.6 + fwdIn * 1.5), fs = 6.5 + fwdIn * 2.5 - (fwdIn < 0 ? 3 : 0);
        SK.vy += (sink - SK.vy) * Math.min(1, dt * (1.2 + SK.open * 2));
        SK.vx += (hx * fs - SK.vx) * Math.min(1, dt * 1.2); SK.vz += (hz * fs - SK.vz) * Math.min(1, dt * 1.2);
      } else {
        SK.vy = Math.max(-52, SK.vy - 9.8 * dt - SK.vy * Math.abs(SK.vy) * 0.0036 * dt);
        const fs = 10 + fwdIn * 14;
        SK.vx += (hx * fs - SK.vx) * Math.min(1, dt * 0.6); SK.vz += (hz * fs - SK.vz) * Math.min(1, dt * 0.6);
      }
      SK.x += SK.vx * dt; SK.y += SK.vy * dt; SK.z += SK.vz * dt;
      const floor = AF.surfaceBelow(SK.x, SK.z, SK.y + 1.5, 40), land = Number.isFinite(floor) && floor > -50 ? Math.max(floor, gy) : gy;
      if (SK.y <= land + 0.02) {
        const hard = SK.vy < -9;
        AF.emit('toast', hard ? 'Oof \u2014 a rough landing, but you walk it off.' : SK.z > 206 && land < -1 ? 'Splashdown! Swim for the shore.' : 'Touchdown under canopy. Nice jump!');
        AF.setMode('walk', { x: SK.x, y: land, z: SK.z, yaw: SK.yaw }); return;
      }
      // the avatar hangs under the canopy (or spreads out in freefall); under canopy the pilot swings like a pendulum (turns + a breeze)
      if (SK.chute) { SK.swv += (-5.5 * SK.sw - 1.1 * SK.swv - turnIn * 1.6 + Math.sin(AF.clock.t * 0.9) * 0.25) * dt; SK.sw = AF.clamp(SK.sw + SK.swv * dt, -0.35, 0.35); }
      if (P && P.mesh) {
        P.mesh.position.set(SK.x, SK.y, SK.z); P.mesh.rotation.set(SK.chute ? 0 : 1.2, SK.yaw, -turnIn * 0.25 + SK.sw, 'YXZ');
        SK.st.air = 1; if (P.parts) AF.avatar.animate(P.parts, SK.st, dt, 0, false);
      }
      const R = SK.rig; R.visible = SK.chute; R.scale.setScalar(0.1 + 0.9 * SK.open); R.position.set(SK.x, SK.y, SK.z); R.rotation.set(-fwdIn * 0.12, SK.yaw, -turnIn * 0.3 + SK.sw, 'YXZ');
      // chase camera behind and above; mouse (pointer lock) / a touch drag orbits it round the jumper, independent of A/D steering,
      // and it eases back behind once you stop looking around
      const m = I.mouse, spd = Math.hypot(SK.vx, SK.vy, SK.vz);
      if ((document.pointerLockElement || (m.buttons & 1)) && (m.dx || m.dy)) {
        const o = SK.orb - m.dx * 0.006; SK.orb = Math.atan2(Math.sin(o), Math.cos(o)); SK.orbP = AF.clamp(SK.orbP + m.dy * 0.004, -0.75, 1.05); SK.dragT = 1.6;
      } else if ((SK.dragT -= dt) < 0) { const k = Math.exp(-dt * 1.6); SK.orb *= k; SK.orbP *= k; }
      SK.cyaw += AF.angDiff(SK.cyaw, SK.yaw) * (1 - Math.exp(-dt * 3));
      const a = SK.cyaw + SK.orb, el = AF.clamp((SK.chute ? 0.39 : 0.38 + AF.smooth(15, 52, spd) * 0.3) + SK.orbP, -0.4, 1.43), dist = SK.chute ? 11.9 : 8.6 + AF.smooth(15, 52, spd) * 2.5;
      look.set(SK.x, SK.y + (SK.chute ? 1.5 : 0), SK.z);
      // the boom (camera minus target) is smoothed, not the world position: no fall-speed lag, so any orbit angle stays put
      tmp.set(-Math.sin(a) * Math.cos(el) * dist, Math.sin(el) * dist, -Math.cos(a) * Math.cos(el) * dist);
      if (!SK.camInit) { SK.cam.copy(tmp); SK.camInit = true; } else SK.cam.lerp(tmp, 1 - Math.exp(-dt * (SK.dragT > 0 ? 10 : 4)));
      const cam = AF.camera; cam.position.copy(look).add(SK.cam); cam.position.y = Math.max(cam.position.y, ground(cam.position.x, cam.position.z) + 1); cam.up.copy(UP); cam.lookAt(look);
      AF.camTarget.copy(look); AF.shadowFocus.set(SK.x, 0, SK.z); AF.shadowRadius = 60;
      // feel: buffeting that builds to terminal velocity, wind streaks + a wider view in freefall; a slow sway under the canopy
      const CF = AF.camfx;
      if (CF) {
        if (!SK.chute) { const f = AF.smooth(12, 50, spd); CF.rumble('fall', 0.0015 + f * 0.0095, 6 + f * 7); CF.wind(AF.smooth(14, 46, spd)); CF.fov(f * 11); }
        else CF.rumble('canopy', 0.003 + Math.abs(SK.sw) * 0.01, 0.5);
      }
      AF.emit('hud', { mode: 'fly', speed: Math.hypot(SK.vx, SK.vy, SK.vz) * 2.237, alt: Math.max(0, h), car: AF.touch ? (SK.chute ? 'Parachute' : 'Tap the parachute to open') : SK.chute ? 'Parachute \u00b7 A/D steer \u00b7 S flare' : 'Freefall \u00b7 Space to open' });
    },
  };
  // an abandoned plane glides on, sinking, until the ground crew 'recovers' it at the apron
  AF.onTick('plane-ghosts', 441, (dt) => {
    for (const pl of PL.list) {
      if (!pl.ghost || PL.cur === pl) continue;
      pl.gam += (-0.18 - pl.gam) * Math.min(1, dt); pl.pitch = pl.gam; pl.roll *= Math.exp(-dt);
      const cg = Math.cos(pl.gam); pl.x += Math.sin(pl.yaw) * cg * pl.v * dt; pl.z += Math.cos(pl.yaw) * cg * pl.v * dt; pl.y += Math.sin(pl.gam) * pl.v * dt;
      if (pl.engine) { pl.spin += dt * 30; for (const p of pl.props) p.rotation.z = pl.spin; }
      if (pl.y <= ground(pl.x, pl.z) + 0.5 || outside(pl)) { pl.ghost = false; PL.reset(pl); }
      else place(pl);
    }
  });

  // ---------------------------------------------------------------- the apron line-up + a sightseeing Cub circling the city
  AF.onBuild('planes', 640, () => {
    // the general-aviation line-up on its stand lines (47-airfield), clear of the hangars and the jet stands, noses toward the taxiway
    const z = A.apron[1] + 20, yaw = 0;
    make('cub', -542, z, yaw); make('biplane', -514, z, yaw); make('racer', -486, z, yaw); make('airliner', -405, z + 2, yaw);
    // the sightseer: no physics, a slow lazy loop over the whole map
    const G = planeGeo('biplane'), root = new THREE.Group(), body = AF.modelMesh(G.geo), prop = AF.modelMesh(G.pgeo);
    body.castShadow = false; root.add(body); prop.position.copy(G.props[0]); root.add(prop); root.rotation.order = 'YXZ'; AF.scene.add(root);
    AF.onTick('plane-sightseer', 440, (dt, t) => {
      const a = t * 0.024, R = 330, cx = -180, cz = -20;
      const x = cx + Math.cos(a) * R * 1.3, zz = cz + Math.sin(a) * R, y = 150 + Math.sin(a * 3) * 12;
      root.position.set(x, y, zz); root.rotation.set(0, Math.atan2(-Math.sin(a) * 1.3, Math.cos(a)), -0.35, 'YXZ'); prop.rotation.z = t * 40;
    });
  });
  AF.test('planes: throttle takeoff 5-12s + no crash climbing out; W ~20-25deg in 1.75s, climbs; S descends; A turns >=90deg in 6s + auto-level; S at idle reverses', () => {
    const source = PL.list.find((plane) => plane.id === 'cub'); if (!source) return { ok: false, info: 'no cub' };
    const pl = Object.assign({}, source, { root: new THREE.Group(), props: [], interact: null });
    const I = AF.input, saveDown = new Set(I.down), savePressed = new Set(I.pressed), saveMouse = Object.assign({}, I.mouse), saveStick = I.stick, saveThrottle = I.throttle;
    const saveCur = PL.cur, saveInv = PL.invertPitch, saveSetMode = AF.setMode, saveModal = AF.ui && AF.ui.modalOpen, saveDialogue = AF.ui && AF.ui.dialogueOpen;
    const cam = AF.camera, cp = cam.position.clone(), cq = cam.quaternion.clone(), cu = cam.up.clone(), target = AF.camTarget.clone(), focus = AF.shadowFocus.clone(), radius = AF.shadowRadius;
    const saveFL = Object.assign({}, FL);
    const runway = () => { pl.x = A.runway.x0 + 20; pl.z = A.runway.z; pl.yaw = PI / 2; pl.y = AF.W.groundY(pl.x, pl.z); pl.v = pl.pitch = pl.roll = pl.gam = pl.pr = pl.rr = pl.throttle = 0; pl.engine = false; pl.onGround = true; };
    const air = () => { runway(); pl.y += 200; pl.v = pl.T.stall * 1.8; pl.throttle = 0.75; pl.engine = true; pl.onGround = false; };
    const hold = (keys, s) => { I.down.clear(); for (const key of keys) I.down.add(key); for (let f = 0; f < Math.round(s * 30); f++) AF.modes.fly.update(1 / 30); I.down.clear(); };
    let takeoff = -1, climb = 0, dive = 0, turn = 0, level = 9, back = 0, crashes = 0, p175 = 0, out = false;
    try {
      if (AF.ui) { AF.ui.modalOpen = () => false; AF.ui.dialogueOpen = () => false; }
      AF.setMode = () => { crashes++; };
      I.down.clear(); I.pressed.clear(); I.stick = null; I.throttle = 0; I.mouse.dx = I.mouse.dy = I.mouse.wheel = I.mouse.buttons = 0;
      PL.cur = pl; PL.invertPitch = false; FL.init = false; FL.zoom = 1; FL.orbit = FL.orbitP = FL.idle = 0;
      runway(); I.down.add('Space');
      for (let f = 0; f < 1200; f++) { AF.modes.fly.update(1 / 30); if (!pl.onGround) { takeoff = (f + 1) / 30; break; } }
      I.down.clear();
      if (takeoff > 0) { hold(['Space'], 5); out = !pl.onGround; }
      air(); let y0 = pl.y; hold(['KeyW'], 1.75); p175 = pl.pitch; hold(['KeyW'], 1.25); climb = pl.y - y0;
      air(); y0 = pl.y; hold(['KeyS'], 3); dive = y0 - pl.y;
      air(); const yaw0 = pl.yaw; hold(['KeyA'], 6); turn = Math.abs(pl.yaw - yaw0) * 180 / PI; hold([], 3); level = Math.abs(pl.roll);
      runway(); const x0 = pl.x, z0 = pl.z; hold(['KeyS'], 4); back = (pl.x - x0) * Math.sin(pl.yaw) + (pl.z - z0) * Math.cos(pl.yaw);
    } finally {
      I.down.clear(); for (const key of saveDown) I.down.add(key);
      I.pressed.clear(); for (const key of savePressed) I.pressed.add(key);
      Object.assign(I.mouse, saveMouse); I.stick = saveStick; I.throttle = saveThrottle;
      PL.cur = saveCur; PL.invertPitch = saveInv; AF.setMode = saveSetMode; if (AF.ui) { AF.ui.modalOpen = saveModal; AF.ui.dialogueOpen = saveDialogue; }
      cam.position.copy(cp); cam.quaternion.copy(cq); cam.up.copy(cu); AF.camTarget.copy(target); AF.shadowFocus.copy(focus); AF.shadowRadius = radius;
      Object.assign(FL, saveFL);
      AF.emit('hud', { speed: null });
    }
    return { ok: !crashes && takeoff >= 5 && takeoff <= 12 && out && p175 > 0.3 && p175 < 0.5 && climb >= 10 && dive > 0 && turn >= 90 && level < 0.05 && back < -1,
      info: `takeoff ${takeoff.toFixed(1)}s, airborne 5s later ${out}; W pitch ${(p175 * 180 / PI).toFixed(0)}deg @1.75s, +${climb.toFixed(0)} m in 3s; S -${dive.toFixed(0)} m; A turn ${turn.toFixed(0)}deg, roll after release ${level.toFixed(3)}; reverse ${back.toFixed(1)} m; crashes ${crashes}` };
  });
}

} catch (e) { AF.partError('52-planes.js', e); }
