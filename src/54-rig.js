// ================================================================ 54-rig.js
try {
// ===== 54-rig: AF.rig — one articulated voxel body for everybody: the player, friends, residents, the crowd, path walkers, guards =====
// A person is ONE mesh. Every vertex knows its bone; the vertex shader poses it from 21 joint angles an instance carries, so a look
// costs one draw however many people wear it, knees / elbows / ankles bend as mitred joints of the same box (no gaps, no z-fighting,
// no extra caps) and a skirt follows the thighs. Far people share a few palette-driven bodies (any look, one draw per body shape).
//   RIG.geo(parts, M)      rest-pose geometry (feet at y 0, facing +z; the character's left = +x) with the rig attribute
//   RIG.metrics(...)       joint heights; RIG.batch(geo, o) an instanced batch; class RIG.Fig one person (pose P, metrics M, looks)
//   RIG.gait / idle / arm / hold / ...   pose writers (plain numbers into fig.P, nothing allocated)
//   fig.draw(cam)          picks the LOD (exact look / mid / far body) and queues the instance + its shadow; 'rig-flush' uploads
//   RIG.hand(fig, side, m) the hand's world matrix; RIG.prop(id, m) queues a held prop
// The rig program is compiled with the scene at preload (the batches exist from the build stage on): nothing links in play.
{
  const PI = Math.PI, TAU = PI * 2;
  const RIG = AF.rig = { batches: [], stats: { people: 0, draws: 0, tris: 0, exact: 0, props: 0 }, K: 1 };
  // pose: thigh / knee (fwd = - / flex = +), arm x (fwd = -), abduction z, twist about the limb, elbow (flex = -), torso x y z, hip offset
  // (m), head x y, ankle (toe down = +), leg spread
  const THL = 0, KNL = 1, THR = 2, KNR = 3, ALX = 4, ALZ = 5, ALT = 6, ELL = 7, ARX = 8, ARZ = 9, ART = 10, ELR = 11, TX = 12, TY = 13, TZ = 14, HY = 15, HX = 16, HD = 17, FTL = 18, FTR = 19, SPR = 20;
  const NP = 21, STRIDE = 36, ANK = 0.125;
  RIG.J = { THL, KNL, THR, KNR, ALX, ALZ, ALT, ELL, ARX, ARZ, ART, ELR, TX, TY, TZ, HY, HX, HD, FTL, FTR, SPR }; RIG.NP = NP; RIG.STRIDE = STRIDE;
  const clamp = AF.clamp, lerp = AF.lerp;
  const damp = RIG.damp = (v, to, r, dt) => v + (to - v) * (1 - Math.exp(-dt * r));

  // ---------------------------------------------------------------- shader: bones 0 torso, 1 head, 2 / 3 arm L / R, 4 / 5 leg L / R, 8 skirt, 9 rigid
  const HEAD = `
    attribute vec4 aRig; attribute vec4 rgR0; attribute vec4 rgR1; attribute vec4 rgA; attribute vec4 rgB; attribute vec4 rgC; attribute vec4 rgD; attribute vec4 rgE;
    vec3 rgP; vec3 rgN;
    void rgX(float a){ float c = cos(a), s = sin(a); rgP.yz = vec2(c * rgP.y - s * rgP.z, s * rgP.y + c * rgP.z); rgN.yz = vec2(c * rgN.y - s * rgN.z, s * rgN.y + c * rgN.z); }
    void rgY(float a){ float c = cos(a), s = sin(a); rgP.xz = vec2(c * rgP.x + s * rgP.z, -s * rgP.x + c * rgP.z); rgN.xz = vec2(c * rgN.x + s * rgN.z, -s * rgN.x + c * rgN.z); }
    void rgZ(float a){ float c = cos(a), s = sin(a); rgP.xy = vec2(c * rgP.x - s * rgP.y, s * rgP.x + c * rgP.y); rgN.xy = vec2(c * rgN.x - s * rgN.y, s * rgN.x + c * rgN.y); }
    // how much of a hinge at height j a rest vertex takes: all of it below, half on the ring (a mitre), none above
    float rgW(float y, float j){ return y < j - 0.004 ? 1.0 : y > j + 0.004 ? 0.0 : 0.5; }
    void rgHinge(float y, float j, float a){
      float w = rgW(y, j); if (w == 0.0) return;
      rgP.y -= j; if (w == 0.5) rgP.z *= min(1.45, 1.0 / max(0.4, cos(a * 0.5)));
      rgX(a * w); rgP.y += j;
    }
    void rgRun(vec3 n){
      rgP = position; rgN = n;
      float b = floor(aRig.x + 0.001), hip = (aRig.x - b) * 4.0, y0 = position.y, hy = floor(rgD.w) * 0.001 - 2.0, spr = fract(rgD.w) - 0.5;
      if (b < 8.5) {
        if (b > 3.5) {
          bool R = b > 4.5 && b < 5.5; vec2 th = R ? rgA.zw : rgA.xy; float a = th.x, sp = R ? -spr : spr;
          if (b > 7.5) { a = position.z > 0.0 ? min(rgA.x, rgA.z) : max(0.0, max(rgA.x, rgA.z)); sp = 0.0; }
          else { rgHinge(y0, ${ANK.toFixed(4)}, R ? rgE.w : rgE.z); rgHinge(y0, aRig.y, th.y); }
          rgP -= vec3(aRig.w, aRig.z, 0.0); rgZ(sp); rgX(a); rgP += vec3(aRig.w, aRig.z, 0.0);
          if (b > 7.5) { rgP.y -= hip; rgZ(rgD.z * 0.5); rgP.y += hip; }
        } else {
          if (b > 1.5) {
            vec4 q = b < 2.5 ? rgB : rgC;
            rgHinge(y0, aRig.y, q.w); rgP -= vec3(aRig.w, aRig.z, 0.0); rgY(q.z); rgZ(q.y); rgX(q.x); rgP += vec3(aRig.w, aRig.z, 0.0);
          } else if (b > 0.5) { rgP.y -= aRig.z; rgY(rgE.y); rgX(rgE.x); rgP.y += aRig.z; }
          rgP.y -= hip; rgZ(rgD.z); rgY(rgD.y); rgX(rgD.x); rgP.y += hip;
        }
        rgP.y += hy;
      }
      rgP *= rgR1.x; rgP.x *= rgR1.y;
      rgZ(rgR1.w); rgX(rgR1.z); rgY(rgR0.w); rgP += rgR0.xyz;
    }
  `;
  // slots: aPal -1..-8 reads the instance palette (skin, top, bottom, hair | shoe, accent, hat, dark top)
  const PALH = `
    attribute vec4 rgF; attribute vec4 rgG; float rgPal;
    float rgSlot(){ float k = -aPal; return k < 0.5 ? aPal : k < 1.5 ? rgF.x : k < 2.5 ? rgF.y : k < 3.5 ? rgF.z : k < 4.5 ? rgF.w : k < 5.5 ? rgG.x : k < 6.5 ? rgG.y : k < 7.5 ? rgG.z : rgG.w; }
    #define aPal rgPal
  `;
  let mat = null, depth = null;
  const materials = () => {
    if (mat) return;
    mat = RIG.mat = AF.mat.patchVoxel(AF.mat.voxelInst.clone(), 'rig');
    const base = mat.onBeforeCompile, AT = '#include <defaultnormal_vertex>';   // right before it the rest normal is known and nothing has used it
    mat.onBeforeCompile = (sh, r) => {
      base(sh, r);
      let v = sh.vertexShader;
      v = v.replace('void main() {', HEAD + PALH + 'void main() {\n rgPal = rgSlot();');
      if (!v.includes(AT) || !v.includes('#include <begin_vertex>')) AF.warnOnce('rig shader', new Error('voxel vertex program changed: the rig hooks are missing'));
      sh.vertexShader = v.replace(AT, ' rgRun(objectNormal); objectNormal = rgN;\n' + AT).replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = rgP;');
    };
    mat.customProgramCacheKey = () => 'af-rig';
    depth = RIG.depth = AF.mat.depthInst.clone();
    depth.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('void main() {', HEAD + 'void main() {\n rgRun(vec3(0.0, 1.0, 0.0));').replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = rgP;'); };
    depth.customProgramCacheKey = () => 'af-rig-depth';
  };
  // layer RIG.SHADE is seen by the sun's shadow pass only: the shared shadow bodies, and the player's own body in first person
  RIG.SHADE = 2;
  { const SM = AF.renderer.shadowMap, base = SM.render; SM.render = (lights, scene, camera) => { const m = camera.layers.mask; camera.layers.enable(RIG.SHADE); try { return base.call(SM, lights, scene, camera); } finally { camera.layers.mask = m; } }; }
  // the environment reflections reach the shared voxel materials at runtime (03): this one follows them
  const syncEnv = () => {
    const s = AF.mat.voxelInst; if (!mat || !s) return;
    if (mat.envMap !== s.envMap) { const was = !!mat.envMap; mat.envMap = s.envMap; if (was !== !!s.envMap) mat.needsUpdate = true; }
    mat.envMapIntensity = s.envMapIntensity;
  };

  // ---------------------------------------------------------------- metrics + geometry
  // o (metres, rest pose): hip, knee, hipX, sh (shoulder height), shX, elbow, hand (bottom of the hand), neck, top (crown)
  RIG.metrics = (o) => Object.assign({ L1: o.hip - o.knee, L2: o.knee - ANK, U1: o.sh - o.elbow, U2: o.elbow - o.hand - 0.05, L: o.hip - ANK, k: (o.hip - ANK) / 0.625 }, o);
  // a body plan of 55-people (voxels of 1/16 m)
  RIG.planMetrics = (B) => {
    const V = 1 / 16, hip = B.lh * V, sh = hip + B.th * V;
    return RIG.metrics({ hip, knee: Math.max(3, Math.round((B.lh + 2) / 2 - 0.5)) * V, hipX: (B.lw / 2 + 0.5) * V, sh, shX: (B.tw / 2 + B.aw / 2) * V, elbow: sh - B.ah * V + Math.round(B.ah * 0.45) * V, hand: sh - B.ah * V, neck: sh, top: sh + 0.5 });
  };
  const BONE = { torso: 0, head: 1, armL: 2, armR: 3, legL: 4, legR: 5, rigid: 9 };
  // parts: [{ g: voxel geometry, at: [x, y, z], bone }]. Limb quads are cut at their joints; torso vertices under the hip become the skirt
  RIG.geo = (parts, M) => {
    const pos = [], bu = [], pal = [], an = [], rig = [], idx = [];
    const quad = (P, B, A, c, flip) => {
      const b = pos.length / 3; for (let i = 0; i < 4; i++) { pos.push(P[i][0], P[i][1], P[i][2]); bu.push(B[i][0], B[i][1]); pal.push(c); an.push(A[i]); }
      if (flip) idx.push(b + 1, b + 2, b + 3, b + 1, b + 3, b); else idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      return b;
    };
    for (const pt of parts) {
      const g = pt.g, pa = g.attributes.position.array, ba = g.attributes.aBU.array, ca = g.attributes.aPal.array, na = g.attributes.aAN.array, ix = g.index.array, n = pa.length / 12, [ox, oy, oz] = pt.at || [0, 0, 0], bone = BONE[pt.bone];
      const cuts = bone === 2 || bone === 3 ? [M.elbow] : bone === 4 || bone === 5 ? [ANK, M.knee] : bone === 0 && pt.skirt ? [M.hip] : null, v0 = pos.length / 3;
      for (let q = 0; q < n; q++) {
        const P = [], B = [], A = []; for (let i = 0; i < 4; i++) { const v = q * 4 + i; P.push([pa[v * 3] + ox, pa[v * 3 + 1] + oy, pa[v * 3 + 2] + oz]); B.push([ba[v * 2], ba[v * 2 + 1]]); A.push(na[v]); }
        const flip = ix[q * 6] !== q * 4, c = ca[q * 4]; let rest = [P, B];
        if (cuts) for (const y of cuts) {
          const [Q, U] = rest, lo = Math.min(Q[0][1], Q[1][1], Q[2][1], Q[3][1]), hi = Math.max(Q[0][1], Q[1][1], Q[2][1], Q[3][1]);
          if (!(lo < y - 1e-4 && hi > y + 1e-4)) continue;
          // the part below y goes out now, the part above goes on to the next cut
          const D = [[], []], T = [[], []];
          for (let i = 0; i < 4; i++) {
            const p = Q[i], other = [Q[(i + 1) & 3], Q[(i + 3) & 3]].findIndex((w) => Math.abs(w[1] - p[1]) > 1e-5 && Math.abs(w[0] - p[0]) + Math.abs(w[2] - p[2]) < 1e-5), j = other === 0 ? (i + 1) & 3 : (i + 3) & 3, w = Q[j];
            const u = (y - p[1]) / (w[1] - p[1]), mid = [p[0], y, p[2]], mb = [U[i][0] + (U[j][0] - U[i][0]) * u, U[i][1] + (U[j][1] - U[i][1]) * u];
            if (p[1] < y) { D[0].push(p); D[1].push(U[i]); T[0].push(mid); T[1].push(mb); } else { D[0].push(mid); D[1].push(mb); T[0].push(p); T[1].push(U[i]); }
          }
          quad(D[0], D[1], A, c, flip); rest = T;
        }
        quad(rest[0], rest[1], A, c, flip);
      }
      for (let v = v0; v < pos.length / 3; v++) {
        const y = pos[v * 3 + 1]; let b = bone, j = 0, p = M.hip, x = 0, q = 0;
        if (b === 0 && pt.skirt && y < M.hip - 0.004) b = 8; else if (b === 1) p = M.neck; else if (b === 2 || b === 3) { j = M.elbow; p = M.sh; x = b === 2 ? M.shX : -M.shX; } else if (b === 4 || b === 5) { j = M.knee; x = b === 4 ? M.hipX : -M.hipX; }
        // shins and forearms taper a little: folded back against the thigh / upper arm their sides never share a plane
        if (j && y < j) { const e = b < 4 ? M.hand : ANK; q = y > e ? (j - y) / (j - e) : b < 4 ? 1 : y / ANK; pos[v * 3] = x + (pos[v * 3] - x) * (1 - 0.07 * q); }
        rig.push(b + M.hip * 0.25, j, p, x);
      }
    }
    const geo = new THREE.BufferGeometry(), F = Float32Array;
    geo.setAttribute('position', new THREE.BufferAttribute(new F(pos), 3)); geo.setAttribute('aBU', new THREE.BufferAttribute(new F(bu), 2)); geo.setAttribute('aPal', new THREE.BufferAttribute(new F(pal), 1));
    geo.setAttribute('aAN', new THREE.BufferAttribute(new F(an), 1)); geo.setAttribute('aRig', new THREE.BufferAttribute(new F(rig), 4)); geo.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.5); geo.boundingBox = new THREE.Box3(new THREE.Vector3(-1.3, -0.4, -1.3), new THREE.Vector3(1.3, 2.4, 1.3));
    return geo;
  };

  // ---------------------------------------------------------------- batches: one interleaved instance buffer (root 8, pose 20, palette 8) per body
  const ATTR = [['rgR0', 0], ['rgR1', 4], ['rgA', 8], ['rgB', 12], ['rgC', 16], ['rgD', 20], ['rgE', 24], ['rgF', 28], ['rgG', 32]];
  const instGeo = (geo) => { const g = new THREE.InstancedBufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox; return g; };
  const bindInst = (g, cap) => {
    const ib = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STRIDE), STRIDE, 1); ib.setUsage(THREE.DynamicDrawUsage);
    for (const [k, o] of ATTR) g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, 4, o));
    delete g._maxInstanceCount; return ib;
  };
  class Batch {
    constructor(geo, o = {}) {
      materials();
      this.geo = instGeo(geo); this.cap = o.cap || 8; this.ib = bindInst(this.geo, this.cap); this.n = 0; this.was = 0; this.tris = geo.index.count / 3;
      const m = this.mesh = new THREE.Mesh(this.geo, mat); m.customDepthMaterial = depth; m.name = 'rig-' + (o.name || 'body'); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false;
      m.receiveShadow = true; m.castShadow = !!o.shadow; if (o.shadow) m.layers.set(RIG.SHADE);
      this.geo.instanceCount = 0; AF.scene.add(m); RIG.batches.push(this);
    }
    grow() {
      const old = this.ib.array; this.geo.dispose(); this.cap *= 2; this.ib = bindInst(this.geo, this.cap); this.ib.array.set(old);
    }
    push(A) { if (this.n >= this.cap) this.grow(); this.ib.array.set(A, this.n++ * STRIDE); }
    dispose() { const i = RIG.batches.indexOf(this); if (i >= 0) RIG.batches.splice(i, 1); AF.scene.remove(this.mesh); this.geo.dispose(); }
  }
  RIG.Batch = Batch; RIG.batch = (geo, o) => new Batch(geo, o);
  // one person of their own (the player, friends, title): a mesh placed by its parent, its pose in a one-instance buffer
  RIG.solo = (geo) => {
    materials(); const g = instGeo(geo), ib = bindInst(g, 1), a = ib.array; g.instanceCount = 1; a[4] = a[5] = 1; a[23] = 2000.5;
    const mesh = new THREE.Mesh(g, mat); mesh.customDepthMaterial = depth; return { mesh, array: a, dirty: () => { ib.needsUpdate = true; } };
  };
  AF.onTick('rig-flush', 889, () => {
    const S = RIG.stats; S.people = S.draws = S.tris = S.exact = 0; syncEnv();
    for (const b of RIG.batches) {
      const n = b.n; b.was = n; b.n = 0;
      if (n) { const ib = b.ib; ib.clearUpdateRanges(); ib.addUpdateRange(0, n * STRIDE); ib.needsUpdate = true; b.geo.instanceCount = n; S.draws++; S.tris += n * b.tris; if (!b.mesh.castShadow) S.people += n; if (b.exact) S.exact++; }
      const v = n > 0; if (b.mesh.visible !== v) b.mesh.visible = v;
    }
    let props = 0; for (const p of PROPS.values()) { const m = p.mesh, n = p.n; p.n = 0; if (m.count !== n || n) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; props++; } } }
    S.props = props;
    const c = AF.camera; RIG.K = Math.min(1, Math.tan(c.fov * PI / 360) / 0.55);   // a scope brings far people closer: distances shrink with the zoom
  });

  // ---------------------------------------------------------------- shared bodies: mid (faces, hats, shoes) and far (boxes), coloured per instance
  // slot voxels 1..8 are written straight into a model and become palette slots -1..-8
  const slots = (g) => { const a = g.attributes.aPal.array, f = new Float32Array(a.length); for (let i = 0; i < a.length; i++) f[i] = a[i] <= 8 ? -a[i] : a[i]; g.setAttribute('aPal', new THREE.BufferAttribute(f, 1)); return g; };
  const SK = 1, TP = 2, BT = 3, HR = 4, SH = 5, AC = 6, HT = 7, TD = 8, V16 = 1 / 16;
  const MAN = { lh: 11, th: 9, tw: 8, td: 4, aw: 2, ah: 9, lw: 3, ld: 4 };
  const BM = RIG.BODY = RIG.planMetrics(MAN);
  const body = (kind, far) => {
    const B = MAN, skirt = kind === 'skirt', hat = kind === 'hat', M = AF.Model, eye = far ? 0 : AF.col(0x1f1a17, { jitter: 0, edge: 0 }), white = far ? 0 : AF.col(0xf3f0e6, { jitter: 0.05, edge: 0.1 }), sk = skirt ? 7 : 0, parts = [];
    const add = (m, anchor, at, bone, sf) => parts.push({ g: slots(AF.meshModel(m, { vs: V16, anchor, flat: true })), at, bone, skirt: sf });
    const t = new M(12, B.th + sk, B.td + 4); t.box(2, sk, 2, 10, sk + B.th, 2 + B.td, TP);
    if (!far) { t.box(5, sk + 5, 5, 7, sk + 9, 6, white); t.box(2, sk, 2, 10, sk + 1, 6, skirt ? BT : TD); t.set(5, sk + 5, 5, AC); t.set(6, sk + 5, 5, AC); t.set(5, sk + 6, 5, AC); t.set(6, sk + 6, 5, AC); }
    if (skirt) { t.box(2, 3, 2, 10, 7, 6, BT); t.box(1, 0, 1, 11, 3, 7, BT); }
    add(t, [0.5, sk / (B.th + sk), 0.5], [0, BM.hip, 0], 'torso', skirt);
    const h = new M(14, 13, 14); h.box(3, 0, 3, 11, 8, 11, SK);
    if (skirt) { h.box(3, 0, 2, 11, 9, 4, HR); h.box(2, 1, 3, 3, 8, 9, HR); h.box(11, 1, 3, 12, 8, 9, HR); h.box(3, 7, 3, 11, 9, 11, HR); }
    else { h.box(3, 3, 3, 11, 8, 4, HR); h.box(3, 7, 3, 11, hat ? 8 : 9, 11, HR); if (!far) { h.box(3, 5, 4, 4, 7, 7, HR); h.box(10, 5, 4, 11, 7, 7, HR); } }
    if (hat) { h.box(1, 8, 1, 13, 9, 13, HT); h.box(3, 9, 3, 11, 12, 11, HT); if (!far) h.box(3, 9, 3, 11, 10, 11, AC); }
    if (!far) { h.set(5, 3, 10, eye); h.set(8, 3, 10, eye); h.box(6, 2, 11, 8, 3, 12, SK); }
    add(h, [0.5, 0, 0.5], [0, BM.neck, 0], 'head');
    const a = new M(B.aw, B.ah, 3); a.box(0, 2, 0, B.aw, B.ah, 3, TP); a.box(0, 0, 0, B.aw, 2, 3, SK);
    add(a, [0.5, 1, 0.5], [BM.shX, BM.sh, 0], 'armL'); add(a, [0.5, 1, 0.5], [-BM.shX, BM.sh, 0], 'armR');
    const l = new M(B.lw, B.lh, B.ld + 1); l.box(0, 2, 0, B.lw, B.lh, B.ld, skirt ? SK : BT); l.box(0, 0, 0, B.lw, 2, B.ld + 1, SH);
    add(l, [0.5, 1, 0.4], [BM.hipX, BM.hip, 0], 'legL'); add(l, [0.5, 1, 0.4], [-BM.hipX, BM.hip, 0], 'legR');
    return RIG.geo(parts, BM);
  };
  const KINDS = ['pants', 'hat', 'skirt'], SHARED = {};
  AF.onBuild('rig', 640, () => {
    for (const k of KINDS) { const mid = body(k, false), far = body(k, true); SHARED[k] = { mid: new Batch(mid, { cap: 64, name: 'mid-' + k }), far: new Batch(far, { cap: 128, name: 'far-' + k }), sh: new Batch(far, { cap: 64, name: 'shadow-' + k, shadow: true }) }; }
    RIG.shared = SHARED;
  });
  const shade = RIG.shade = (hex, f) => { const c = (s) => Math.min(255, Math.round(((hex >> s) & 255) * f)); return (c(16) << 16) | (c(8) << 8) | c(0); };
  const col = (h, j = 0.1, e = 0.12) => AF.col(h, { jitter: j, edge: e });
  // instance palette of a look (55-people or 70-player looks)
  const palOf = (L, out) => {
    const top = L.top?.col ?? 0x3f7f7c, bot = L.skirt?.col ?? L.bottom?.col ?? 0x45464b;
    out[0] = col(L.skin ?? 0xefc19f); out[1] = col(top); out[2] = col(bot); out[3] = col(L.hair ?? 0x3f2a1c);
    out[4] = col(L.shoes ?? L.shoe ?? 0x2a2320); out[5] = col(L.top?.tie ?? L.top?.col2 ?? shade(top, 0.6)); out[6] = col(L.hatCol ?? L.hair ?? 0x3f2a1c); out[7] = col(shade(top, 0.62));
  };

  // ---------------------------------------------------------------- exact looks: built on demand in idle time, bounded (least recently seen go)
  // RIG.look(key, build) -> { batch, wanted }: build() returns the geometry; a figure asks for it when someone comes close
  const LOOKS = new Map(), WANT = [];
  const lookCap = () => (AF.MOBILE ? 60 : 160);
  RIG.look = (key, build, o = {}) => { let L = LOOKS.get(key); if (!L) LOOKS.set(key, L = { key, build, batch: null, queued: false, t: -1e9, keep: !!o.keep }); if (o.keep) L.keep = true; return L; };
  const make = (L) => { L.queued = false; if (L.batch) return; const b = new Batch(L.build(), { cap: 4, name: 'look' }); b.exact = true; L.batch = b; };
  RIG.makeLook = make;
  const want = (L) => { L.t = AF.clock.t; if (!L.batch && !L.queued) { L.queued = true; WANT.push(L); } };
  AF.onIdle('rig-looks', () => {
    if (!WANT.length) return false;
    make(WANT.shift());
    let n = 0; for (const L of LOOKS.values()) if (L.batch && !L.keep) n++;
    while (n > lookCap()) { let old = null; for (const L of LOOKS.values()) if (L.batch && !L.keep && !L.batch.was && (!old || L.t < old.t)) old = L; if (!old) break; old.batch.dispose(); old.batch = null; n--; }
    return WANT.length > 0;
  });
  RIG.lookStats = () => { let n = 0; for (const L of LOOKS.values()) if (L.batch) n++; return { looks: LOOKS.size, built: n, waiting: WANT.length }; };

  // ---------------------------------------------------------------- one person
  const LOD = RIG.LOD = { exact: AF.MOBILE ? 13 : 24, mid: AF.MOBILE ? 34 : 60, shadow: AF.MOBILE ? 22 : 38, maxExact: AF.MOBILE ? 10 : 26 };
  // RIG.outfit(look, M, L, kind): colours + metrics + the RIG.look entry of the exact geometry (null = only the shared bodies)
  RIG.outfit = (look, M, L, kind) => { const o = { M: M || BM, L: L || null, kind: kind || (look.skirt && !look.skirt.open ? 'skirt' : look.hat && look.hat !== 'bow' && look.hat !== 'scarf' ? 'hat' : 'pants'), pal: new Float32Array(8) }; palOf(look, o.pal); return o; };
  class Fig {
    constructor(look, M, L, kind) {
      this.A = new Float32Array(STRIDE); this.P = new Float32Array(NP); this.wear(look && look.pal ? look : RIG.outfit(look, M, L, kind));
      this.x = this.y = this.z = this.yaw = 0; this.s = this.w = 1; this.pitch = this.roll = 0; this.d2 = 0; this.lod = 0; this.gun = 0; this.gunY = 0; this.acc = 0; this.noShadow = false;
      this.lx = NaN; this.lz = 0; this.lyaw = 0; this.v = 0; this.k = 0; this.cyc = 0; this.turn = 0; this.dir = 1; this.aim = 0; this.g = 0; this.gid = null; this.crouch = 0; this.lean = 0;
    }
    // walk cycle from the distance this person really moved since the last call (a schedule, a shove, a chase: feet always match), then
    // the locomotion / idle pose. dt = the time since that call; id = variety
    step(dt, t, id, arms = 1) {
      const dx = this.x - this.lx, dz = this.z - this.lz; let d = Math.hypot(dx, dz); if (!(d < 4)) d = 0;
      const yaw = this.yaw, s = this.s * (this.M.L / BM.L) || 1, v = d / Math.max(dt, 1e-3) / s, f = d > 1e-4 ? (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d : 1, first = this.lx !== this.lx;
      this.v = first ? v : damp(this.v, Math.min(v, 11), 9, dt); this.dir = damp(this.dir, f < -0.3 ? -1 : 1, 10, dt); this.k = damp(this.k, v > 0.1 ? 1 : 0, 8, dt);
      this.turn = damp(this.turn, clamp(AF.angDiff(this.lyaw, yaw) / Math.max(dt, 1e-3), -5, 5), 6, dt); if (first) { this.turn = 0; this.k = v > 0.1 ? 1 : 0; }
      this.lx = this.x; this.lz = this.z; this.lyaw = yaw; this.cyc = (this.cyc + d / s * RIG.cpm(this.v, BM)) % 1;
      O.ph = this.cyc; O.v = Math.max(0.3, this.v) * (this.dir < 0 ? -1 : 1); O.k = this.k * Math.min(1, this.v * 1.6 + 0.25) * Math.abs(this.dir); O.side = 1 - Math.abs(f); O.crouch = this.crouch; O.t = t; O.id = id; O.arms = arms; O.lean = this.lean; O.turn = this.turn; O.stiff = 0;
      RIG.gait(this.P, this.M, O); O.arms = 1; O.lean = 0; O.crouch = 0; O.side = 0; O.turn = 0;
    }
    // ease a standing gesture in and out (RIG.gesture ids; null = none)
    act(id, dt, t, who) { if (id && this.gid !== id && this.g < 0.05) this.gid = id; this.g = damp(this.g, id && this.gid === id ? 1 : 0, 5, dt); if (this.g > 0.01 && this.gid) RIG.gesture[this.gid](this.P, this.M, t, this.g, who); }
    wear(o) { if (this.fit === o) return; this.fit = o; this.M = o.M; this.look = o.L; this.kind = o.kind; this.A.set(o.pal, 28); }
    // distance LOD for this frame; true when the pose should be recomputed (near: every frame, far: 10 Hz, very far: 5 Hz)
    lodAt(cam, dt) {
      const dx = this.x - cam.x, dy = this.y - cam.y, dz = this.z - cam.z, k = RIG.K; this.d2 = (dx * dx + dy * dy + dz * dz) * k * k;
      this.acc += dt; const iv = this.d2 < 2500 ? 0 : this.d2 < 10000 ? 0.1 : 0.2;
      if (this.acc < iv) return 0; const t = this.acc; this.acc = 0; return t || 1e-6;
    }
    draw() {
      const A = this.A, P = this.P, M = this.M, d2 = this.d2, S = SHARED[this.kind]; if (!S) return;
      if (d2 < 2) { const c = AF.camera.position, dx = this.x - c.x, dz = this.z - c.z, n = RIG.near; if (dx * dx + dz * dz < n * n && c.y > this.y - 0.4 && c.y < this.y + 2.3) return; }
      let b = null, scale = this.s;
      if (this.look && d2 < (this.lod ? LOD.exact * LOD.exact * 1.2 : LOD.exact * LOD.exact)) {
        const L = this.look; want(L);
        if (L.batch && (L.batch.n || L.batch.was || RIG.stats.exact + exactN < LOD.maxExact)) { b = L.batch; if (!b.n && !b.was) exactN++; }
      }
      this.lod = b ? 1 : 0;
      A[0] = this.x; A[1] = this.y; A[2] = this.z; A[3] = this.yaw; A[4] = scale; A[5] = this.w; A[6] = this.pitch; A[7] = this.roll;
      for (let i = 0; i < 20; i++) A[8 + i] = P[i];
      const sp = clamp(P[SPR] + 0.5, 0.002, 0.998), hy = P[HY];
      if (b) { A[23] = Math.floor((hy + 2) * 1000 + 0.5) + sp; b.push(A); }
      // the shared bodies have the man's proportions: a shorter plan scales
      const near = d2 < LOD.shadow * LOD.shadow && !this.noShadow;
      if (!b || near) {
        const k = M.top / BM.top; A[4] = scale * k; A[23] = Math.floor((hy / k + 2) * 1000 + 0.5) + sp;
        if (!b) (d2 < LOD.mid * LOD.mid ? S.mid : S.far).push(A);
        if (near) S.sh.push(A);
      }
    }
  }
  RIG.Fig = Fig; RIG.near = 1.0;
  let exactN = 0;
  AF.onTick('rig-begin', 2, () => { exactN = 0; });

  // ---------------------------------------------------------------- gait: feet planted by two-bone IK
  // Speed sets the stance length, the duty factor (share of the cycle a foot is down) and so the cadence; during its stance a foot moves
  // back exactly as fast as the body moves on. ph = cycles (1 = left + right step); RIG.cpm(v, M) = cycles per metre, so a schedule can
  // take its phase from the distance walked.
  const duty = (v) => clamp(0.645 - 0.062 * v, 0.26, 0.62), stance = (v, L) => L * clamp(0.62 + 0.24 * v, 0.62, 1.5);
  RIG.cpm = (v, M) => { v = Math.max(0.25, v); return duty(v) / stance(v, M.L); };
  const leg = (P, i, M, z, y, foot) => {   // ankle target from the hip: z forward, y (negative) down; foot = wanted sole pitch (toe down +)
    const a = M.L1, b = M.L2; let d = Math.hypot(z, y); const mx = (a + b) * 0.9985; if (d > mx) d = mx; if (d < Math.abs(a - b) + 0.02) d = Math.abs(a - b) + 0.02;
    const al = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), kn = PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)), th = -(Math.atan2(z, -y) + al);
    P[i] = th; P[i + 1] = kn; P[i === THL ? FTL : FTR] = clamp(foot - th - kn, -1.1, 1.2);
  };
  RIG.leg = leg;
  const FT = { z: 0, y: 0, a: 0 };
  const footAt = (u, D, Ls, run, L) => {
    u -= Math.floor(u);
    if (u < D) {
      const s = u / D; FT.z = Ls * (0.5 - s) + 0.03 * L; FT.y = 0; FT.a = s < 0.2 ? -0.34 * (1 - s / 0.2) * (1 - 0.7 * run) : 0;
      if (s > 0.58) { const h = (s - 0.58) / 0.42; FT.a = 0.95 * h * h; FT.y = 0.11 * h * h; }
    } else {
      const s = (u - D) / (1 - D), e = s * s * (3 - 2 * s), k = e + (s - e) * 0.25;
      FT.z = Ls * (k - 0.5) + 0.03 * L; FT.y = 0.11 * (1 - s) * (1 - s) + (0.075 + 0.3 * run) * L * 1.5 * Math.sin(PI * Math.pow(s, 0.75)); FT.a = lerp(0.95, -0.34 * (1 - 0.7 * run), Math.min(1, s * 1.25)) + run * 0.5 * Math.sin(PI * s);
    }
  };
  // writes the whole body. o: ph, v (m/s along the heading, < 0 backwards), k (0 idle .. 1 full stride), side (-1..1 strafe), crouch 0..1,
  // t (clock), id (idle variety), arms (0 = leave them to a hold), lean (rad), turn (rad/s)
  const O = RIG.O = { ph: 0, v: 0, k: 1, side: 0, crouch: 0, t: 0, id: 0, arms: 1, lean: 0, turn: 0, stiff: 0 };
  RIG.gait = (P, M, o) => {
    const v = Math.abs(o.v), k = o.k, L = M.L, run = AF.smooth(2.6, 5, v), D = duty(v), Ls = stance(v, L) * (0.35 + 0.65 * k) * (1 - 0.2 * o.crouch), t = o.t, id = o.id, cr = o.crouch, dir = o.v < 0 ? -1 : 1;
    const ph = o.ph * TAU, idle = 1 - k;
    // the hip: low enough for the stance leg to reach, up over the planted foot when walking, up in the flight when running
    const reach = Ls * 0.42, drop = L - Math.sqrt(Math.max(0.01, L * L - reach * reach)), bob = Math.cos(2 * (ph - PI * D));
    const sway = Math.sin(t * 0.55 + id * 1.7), br = Math.sin(t * 1.9 + id);
    let hy = -drop * 0.85 * k + bob * (run > 0 ? lerp(0.016, -0.045, run) : 0.016) * k * M.k - 0.012 * idle + br * 0.004 * idle;
    hy -= cr * L * 0.37; P[HY] = hy;
    const base = -(L + hy), walk = k > 0.001;
    for (let s = 0; s < 2; s++) {
      const i = s ? THR : THL, sg = s ? -1 : 1;
      // standing: weight on one leg, the other a little forward and bent; crouched: one foot well ahead
      let z = (sg * (0.035 + 0.02 * sway) + cr * sg * 0.16) * idle, y = base, a = 0;
      if (walk) { footAt(o.ph * dir + s * 0.5, D, Ls, run, L); z += FT.z * k * dir + cr * sg * 0.04 * k; y += FT.y * k * (1 - 0.35 * cr); a = FT.a * k * (dir < 0 ? 0.3 : 1); }
      leg(P, i, M, z, y, a);
    }
    P[SPR] = 0.035 * idle + 0.06 * cr + 0.16 * Math.abs(o.side) * Math.abs(Math.sin(ph)) * k;
    // the trunk: counter-rotation, a small roll over the planted leg, lean with speed and into turns
    const c = Math.cos(ph), sn = Math.sin(ph), sw = k * dir;
    P[TX] = (0.02 + 0.03 * v * 0.4) * k * (dir < 0 ? -0.6 : 1) + 0.11 * run * k + o.lean + cr * 0.5 + br * 0.012 * idle;
    P[TY] = c * (0.05 + 0.1 * run) * sw; P[TZ] = -sn * 0.018 * k + sway * 0.022 * idle + clamp(-o.turn * v * 0.018, -0.2, 0.2);
    P[HX] = -P[TX] * 0.75 + Math.sin(t * 0.7 + id) * 0.03 * idle; P[HD] = -P[TY] * 0.8;
    if (!o.arms) return;
    const st = o.stiff, sA = (0.32 + 0.1 * Math.min(2.6, v) + 0.32 * run) * k * (1 - 0.75 * st), el = lerp(0.16 + 0.12 * k, 1.35, run * k) + cr * 0.35;
    P[ALX] = c * sA * dir - 0.1 * run * k - cr * 0.35 + br * 0.012 * idle; P[ARX] = -c * sA * dir - 0.1 * run * k - cr * 0.35 + br * 0.012 * idle;
    P[ALZ] = 0.075 + 0.02 * br * idle + 0.05 * run * k; P[ARZ] = -P[ALZ]; P[ALT] = 0.25 * run * k; P[ART] = -P[ALT];
    // the arm coming forward bends more
    P[ELL] = -el - Math.max(0, -c * dir) * sA * 0.45; P[ELR] = -el - Math.max(0, c * dir) * sA * 0.45;
  };

  // ---------------------------------------------------------------- arms: a hand to a point of the (unleaned) torso space, elbow toward a pole
  RIG.arm = (P, M, right, x, y, z, px, py, pz) => {
    const U1 = M.U1, U2 = M.U2; let dx = x - (right ? -M.shX : M.shX), dy = y - M.sh, dz = z, d = Math.hypot(dx, dy, dz) || 1e-4;
    const mx = (U1 + U2) * 0.998, mn = Math.abs(U1 - U2) + 0.06, D = clamp(d, mn, mx); dx /= d; dy /= d; dz /= d; d = D;
    const a = (U1 * U1 - U2 * U2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, U1 * U1 - a * a)), k = px * dx + py * dy + pz * dz;
    px -= k * dx; py -= k * dy; pz -= k * dz; let l = Math.hypot(px, py, pz); if (l < 1e-4) { px = right ? -1 : 1; py = 0; pz = 0; l = 1; } px /= l; py /= l; pz /= l;
    const ux = (dx * a + px * h) / U1, uy = (dy * a + py * h) / U1, uz = (dz * a + pz * h) / U1, fx = (dx * d - ux * U1) / U2, fy = (dy * d - uy * U1) / U2, fz = (dz * d - uz * U1) / U2;
    const cf = clamp(ux * fx + uy * fy + uz * fz, -1, 1), el = Math.acos(cf);
    let zx = fx - ux * cf, zy = fy - uy * cf, zz = fz - uz * cf; l = Math.hypot(zx, zy, zz); if (l < 1e-4) { zx = -px; zy = -py; zz = -pz; l = Math.hypot(zx, zy, zz) || 1; } zx /= l; zy /= l; zz /= l;
    const yx = -ux, yy = -uy, yz = -uz, xx = yy * zz - yz * zy, xz = yx * zy - yy * zx, i = right ? ARX : ALX;
    const az = Math.asin(clamp(-yx, -1, 1));
    if (Math.abs(yx) < 0.99999) { P[i] = Math.atan2(yz, yy); P[i + 2] = Math.atan2(zx, xx); } else { P[i] = Math.atan2(-zy, zz); P[i + 2] = 0; }
    P[i + 1] = az; P[i + 3] = -el; void xz;
  };
  // blend the arms (8 angles) of pose P toward Q
  const wrapTo = (a, b, k) => a + AF.angDiff(a, b) * k;
  RIG.blendArms = (P, Q, k) => { if (k <= 0) return; for (let i = ALX; i <= ELR; i++) P[i] = wrapTo(P[i], Q[i], k); };
  RIG.blend = (P, Q, k) => { if (k <= 0) return; for (let i = 0; i < NP; i++) P[i] = i === HY || i === SPR ? P[i] + (Q[i] - P[i]) * k : wrapTo(P[i], Q[i], k); };
  RIG.copy = (P, Q) => { for (let i = 0; i < NP; i++) P[i] = Q[i]; };

  // ---------------------------------------------------------------- weapon holds. Grip (right hand) and support (left hand along the barrel) in
  // torso space; units: x of the shoulder width, y / z of the arm length. [gx, gy, gz, pitch (down +), yaw (to the left +), along, left dx, left dy, torso twist, torso lean]
  const H2 = {
    pistol: { aim: [-0.05, -0.1, 0.84, 0, 0, 0, 0.1, -0.06, 0, 0.04], carry: [-0.35, -0.62, 0.5, 0.72, 0.3, 0, 0.12, -0.03, 0.03, 0], run: [-1.02, -0.62, 0.34, 0.5, 0.1, -9, 0, 0, 0, 0] },
    smg: { aim: [-0.52, -0.2, 0.42, 0, 0, 0.33, 0.02, -0.05, -0.38, 0.07], carry: [-0.72, -0.58, 0.36, 0.55, 0.6, 0.33, 0.02, -0.04, -0.12, 0.02], run: [-0.7, -0.52, 0.36, -0.5, 0.95, 0.33, 0, -0.03, 0, 0] },
    rifle: { aim: [-0.55, -0.16, 0.36, 0, 0, 0.42, 0.03, -0.04, -0.42, 0.07], carry: [-0.75, -0.6, 0.34, 0.5, 0.62, 0.42, 0.02, -0.03, -0.12, 0.02], run: [-0.7, -0.52, 0.34, -0.55, 0.95, 0.42, 0, -0.03, 0, 0] },
    lmg: { aim: [-0.72, -0.62, 0.34, 0, 0, 0.42, 0.02, 0.02, -0.3, 0.1], carry: [-0.8, -0.76, 0.3, 0.3, 0.45, 0.42, 0.02, 0.02, -0.15, 0.03], run: [-0.75, -0.62, 0.34, -0.35, 0.8, 0.42, 0, 0, 0, 0.05] },
    launcher: { aim: [-0.7, 0.02, 0.4, 0, 0, 0.3, 0.16, -0.12, -0.16, 0.05], carry: [-0.75, -0.35, 0.4, -0.35, 0.35, 0.3, 0.14, -0.06, -0.05, 0.02], run: [-0.75, -0.3, 0.4, -0.6, 0.5, 0.3, 0.12, -0.04, 0, 0] },
    // hands of the unarmed: the boxer's guard
    guard: { aim: [-0.3, -0.12, 0.5, 0, 0, -8, 0.42, 0.02, 0.12, 0.1], carry: [-0.3, -0.12, 0.5, 0, 0, -8, 0.42, 0.02, 0.12, 0.1], run: [-0.3, -0.12, 0.5, 0, 0, -8, 0.42, 0.02, 0.12, 0.1] },
  };
  H2.shotgun = H2.rifle; RIG.HOLDS = H2;
  const HC = new Float32Array(10), Q0 = new Float32Array(NP);
  // reload: the support hand goes to the magazine, down to the belt, back up, a slap: [u, along (of the hold's), dy, dz]
  const RLK = [[0, 1, 0, 0], [0.16, 0.35, -0.1, -0.02], [0.4, -0.2, -0.62, -0.1], [0.66, 0.35, -0.1, -0.02], [0.78, 0.4, -0.02, 0.02], [0.88, 0.35, -0.1, 0], [1, 1, 0, 0]];
  // h: { cls, aim, run, rk (reload blend), ru (reload 0..1), pitch (look, up +), rec (recoil 0..1), w (overall weight), sway }
  const HO = RIG.H = { cls: 'rifle', aim: 0, run: 0, rk: 0, ru: 0, pitch: 0, rec: 0, w: 1, sway: 0 };
  RIG.hold = (f, h) => {
    const P = f.P, M = f.M, S = H2[h.cls] || H2.rifle, w = h.w; if (!(w > 0.002)) return;
    const a = h.aim * (1 - 0.6 * h.rk), r = h.run * (1 - a); for (let i = 0; i < 10; i++) HC[i] = lerp(lerp(S.carry[i], S.run[i], r), S.aim[i], a);
    if (S.run[5] < -5 && r > 0.5) HC[5] = -9; else if (S.run[5] < -5) HC[5] = S.aim[5];
    const U = M.U1 + M.U2, X = M.shX;
    // the trunk takes the hold's twist (a rifle stance) and a third of the look pitch
    P[TY] = lerp(P[TY], P[TY] * 0.3 + HC[8], w); P[TX] += HC[9] * w - h.pitch * 0.3 * a * w - h.rec * 0.05 * w;
    const pit = lerp(HC[3], -h.pitch, a) - P[TX] * a - h.rec * (h.cls === 'pistol' ? 0.42 : 0.12) - 0.35 * h.rk, yaw = HC[4] - P[TY] * a;
    // aiming up / down swings the grip about the shoulders
    const lp = h.pitch * 0.7 * a, gz0 = HC[2] * U - h.rec * 0.06, gy0 = HC[1] * U + h.sway, cp = Math.cos(lp), sp = Math.sin(lp);
    const gx = HC[0] * X, gy = M.sh + gy0 * cp + gz0 * sp + 0.06 * h.rk * U, gz = gz0 * cp - gy0 * sp;
    RIG.copy(Q0, P);
    const px = h.cls === 'pistol' ? 0.28 : 0.5;
    RIG.arm(Q0, M, true, gx, gy, gz, -px, -0.9, -0.25);
    f.gun = pit; f.gunY = yaw;
    // the barrel's direction: pitch about x then yaw about y
    const dy = -Math.sin(pit), dh = Math.cos(pit), bx = Math.sin(yaw) * dh, bz = Math.cos(yaw) * dh;
    if (HC[5] > -5) {
      let al = HC[5], oy = HC[7], oz = 0;
      if (h.rk > 0.01) { const u = h.ru; let i = 1; while (i < RLK.length - 1 && RLK[i][0] < u) i++; const A = RLK[i - 1], B = RLK[i], e0 = clamp((u - A[0]) / (B[0] - A[0]), 0, 1), e = e0 * e0 * (3 - 2 * e0); al = lerp(al, al * lerp(A[1], B[1], e), h.rk); oy = lerp(oy, oy + lerp(A[2], B[2], e) * U, h.rk); oz = lerp(0, lerp(A[3], B[3], e) * U, h.rk); }
      RIG.arm(Q0, M, false, gx + bx * al + HC[6] * X, gy + dy * al + oy, gz + bz * al + oz, px + 0.2, -0.75, -0.1);
    } else if (HC[5] < -7 && HC[5] > -8.5) RIG.arm(Q0, M, false, HC[6] * X, M.sh + HC[7] * U, HC[2] * U * 1.12, 0.6, -0.8, -0.1);
    RIG.blendArms(P, Q0, w);
    if (a > 0) { P[HX] = lerp(P[HX], -h.pitch * 0.55 - P[TX], a * w); P[HD] = lerp(P[HD], -P[TY] * 0.92, a * w); if (h.cls === 'rifle' || h.cls === 'shotgun' || h.cls === 'smg') { P[HX] += 0.06 * a * w; } }
  };

  // ---------------------------------------------------------------- special poses (whole body), written straight into P
  const seat = (P, M, h) => {   // the thighs slope so the soles reach the floor h below the hips, shins upright
    const a = Math.acos(clamp(((h ?? M.knee) - M.knee) / M.L1, -0.25, 0.75)); P[THL] = P[THR] = -a; P[KNL] = P[KNR] = a; P[FTL] = P[FTR] = 0; P[SPR] = 0.05;
  };
  RIG.sit = (P, M, t, id, o, h) => {
    P.fill(0); seat(P, M, h); const br = Math.sin(t * 1.6 + id), look = Math.sin(t * 0.31 + id * 2.1), sh = Math.sin(t * 0.13 + id * 5) > 0.55 ? 1 : 0;
    P[TX] = -0.04 + br * 0.012; P[TZ] = Math.sin(t * 0.21 + id) * 0.03; P[HD] = look * 0.6; P[HX] = 0.05 + Math.max(0, -look) * 0.15;
    P[ALX] = -0.62; P[ARX] = -0.62 + br * 0.01; P[ALZ] = 0.1; P[ARZ] = -0.1; P[ELL] = -0.75; P[ELR] = -0.75; P[ALT] = -0.35; P[ART] = 0.35;
    if (id * 7 % 3 < 1) { P[KNR] -= 0.45; P[FTR] = 0.3; }              // one foot out
    if (o && o.typing) { P[ALX] = P[ARX] = -0.7; P[ELL] = -0.95 + Math.sin(t * 13) * 0.06; P[ELR] = -0.95 - Math.sin(t * 13 + 1) * 0.06; P[HX] = 0.12; P[HD] = look * 0.15; }
    else if (sh && !(o && o.still)) { P[ARX] = -0.95; P[ELR] = -1.6 + Math.sin(t * 2.2 + id) * 0.18; P[ART] = 0.2; }   // talking with a hand
  };
  RIG.ride = (P, M, t) => { P.fill(0); P[THL] = P[THR] = -1.15; P[KNL] = P[KNR] = 1.35; P[SPR] = 0.36; P[TX] = 0.36; P[HX] = -0.25; P[HY] = -M.L * 0.42; P[ALX] = P[ARX] = -1.25 + Math.sin(t * 7) * 0.02; P[ALZ] = 0.12; P[ARZ] = -0.12; P[ELL] = P[ELR] = -0.35; };
  RIG.dance = (P, M, t, id) => {
    P.fill(0); const b = t * 6.2 + id * 1.3, s = Math.sin(b), c = Math.cos(b), h = Math.sin(b * 0.5), up = id % 3;
    const hy = -0.045 - 0.05 * Math.abs(s); P[HY] = hy; const y = -(M.L + hy);
    leg(P, THL, M, 0.05 * h + 0.03, y + Math.max(0, h) * 0.1, Math.max(0, h) * 0.5); leg(P, THR, M, -0.05 * h, y + Math.max(0, -h) * 0.1, Math.max(0, -h) * 0.5);
    P[SPR] = 0.1; P[TY] = h * 0.35; P[TZ] = h * 0.1; P[TX] = 0.04 + 0.03 * s; P[HX] = 0.08 * c; P[HD] = -h * 0.2;
    if (up === 0) { P[ALX] = -2.5 + s * 0.25; P[ARX] = -2.5 - s * 0.25; P[ALZ] = 0.35; P[ARZ] = -0.35; P[ELL] = P[ELR] = -0.7; }
    else if (up === 1) { P[ALX] = -0.75 + s * 0.35; P[ARX] = -0.75 - s * 0.35; P[ALZ] = 0.4; P[ARZ] = -0.4; P[ELL] = P[ELR] = -1.5; }
    else { P[ARX] = -2.7 + s * 0.15; P[ARZ] = -0.25; P[ELR] = -0.4; P[ALX] = -0.5; P[ALZ] = 0.5; P[ELL] = -1.4; }
  };
  // standing gestures layered over an idle: k 0..1. Everyone's are phase-shifted by id
  RIG.gesture = {
    phone: (P, M, t, k) => { RIG.copy(Q0, P); RIG.arm(Q0, M, false, 0.06, M.sh - 0.13, 0.3, 0.5, -0.85, -0.1); Q0[ELR] = -0.3; RIG.blendArms(P, Q0, k); P[HX] = lerp(P[HX], 0.4, k); P[HD] = lerp(P[HD], 0.08 + Math.sin(t * 0.5) * 0.05, k); },
    talk: (P, M, t, k, id) => { const g = Math.sin(t * 2.4 + id * 1.7), g2 = Math.sin(t * 1.5 + id * 2.9); P[ARX] = lerp(P[ARX], -0.55 - Math.max(0, g) * 0.45, k); P[ELR] = lerp(P[ELR], -1.35 - Math.max(0, g) * 0.35, k); P[ARZ] = lerp(P[ARZ], -0.18 - Math.max(0, g2) * 0.2, k); if (g2 > 0.2) { P[ALX] = lerp(P[ALX], -0.4 - g2 * 0.3, k); P[ELL] = lerp(P[ELL], -1.2, k); } P[HX] += Math.sin(t * 3.1 + id) * 0.05 * k; P[TY] += g2 * 0.05 * k; },
    tell: (P, M, t, k, id) => { const g = Math.max(0, Math.sin(t * 2.1 + id * 1.7)), n = Math.sin(t * 1.3 + id * 2.9); P[ARX] = lerp(P[ARX], -0.3 - g * 0.22, k); P[ELR] = lerp(P[ELR], -1.05 - g * 0.3, k); P[ARZ] = lerp(P[ARZ], -0.12 - Math.max(0, n) * 0.18, k); P[HX] += Math.sin(t * 5.3) * 0.04 * k; P[HD] += Math.sin(t * 1.7) * 0.05 * k; },   // on camera: hands stay below the chin
    listen: (P, M, t, k, id) => { P[HX] += Math.max(0, Math.sin(t * 2.1 + id)) * 0.09 * k; P[ALX] = lerp(P[ALX], -0.5, k); P[ELL] = lerp(P[ELL], -1.75, k); P[ALT] = lerp(P[ALT], -0.9, k); P[ARX] = lerp(P[ARX], -0.45, k); P[ELR] = lerp(P[ELR], -1.65, k); P[ART] = lerp(P[ART], 0.95, k); },   // arms folded
    wave: (P, M, t, k) => { P[ARX] = lerp(P[ARX], -2.5, k); P[ARZ] = lerp(P[ARZ], -0.35, k); P[ELR] = lerp(P[ELR], -0.55 + Math.sin(t * 11) * 0.38, k); P[ART] = lerp(P[ART], -1.4, k); },
    look: (P, M, t, k, id) => { P[HD] += Math.sin(t * 0.6 + id) * 0.7 * k; P[TY] += Math.sin(t * 0.6 + id) * 0.12 * k; P[HX] -= 0.08 * k; },
    work: (P, M, t, k, id) => { const s = Math.sin(t * 2.6 + id); RIG.copy(Q0, P); RIG.arm(Q0, M, true, -0.12 + s * 0.07, M.sh - 0.24, 0.36 + s * 0.04, -0.7, -0.7, -0.2); RIG.arm(Q0, M, false, 0.13 - s * 0.05, M.sh - 0.25, 0.34 - s * 0.04, 0.7, -0.7, -0.2); RIG.blendArms(P, Q0, k); P[TX] += 0.1 * k; P[HX] = lerp(P[HX], 0.22, k); },
    marshal: (P, M, t, k) => { const s = Math.sin(t * 3); P[ALX] = lerp(P[ALX], -1.9 + s * 0.45, k); P[ARX] = lerp(P[ARX], -1.9 + s * 0.45, k); P[ALZ] = lerp(P[ALZ], 0.45, k); P[ARZ] = lerp(P[ARZ], -0.45, k); P[ELL] = lerp(P[ELL], -0.25 - Math.max(0, s) * 0.6, k); P[ELR] = lerp(P[ELR], -0.25 - Math.max(0, s) * 0.6, k); },
    cower: (P, M, t, k) => { const q = Math.sin(t * 17) * 0.02, hy = lerp(P[HY], -M.L * 0.45, k); P[HY] = hy; leg(P, THL, M, 0.12 * k, -(M.L + hy), 0); leg(P, THR, M, -0.1 * k, -(M.L + hy), 0); P[TX] = lerp(P[TX], 0.62 + q, k); P[HX] = lerp(P[HX], 0.3, k); P[ALX] = lerp(P[ALX], -2.5, k); P[ARX] = lerp(P[ARX], -2.5, k); P[ELL] = lerp(P[ELL], -2.0, k); P[ELR] = lerp(P[ELR], -2.0, k); P[ALZ] = lerp(P[ALZ], -0.25, k); P[ARZ] = lerp(P[ARZ], 0.25, k); },
    startle: (P, M, t, k) => { P[TX] -= 0.2 * k; P[ALX] = lerp(P[ALX], -0.95, k); P[ARX] = lerp(P[ARX], -0.95, k); P[ALZ] = lerp(P[ALZ], 0.5, k); P[ARZ] = lerp(P[ARZ], -0.5, k); P[ELL] = lerp(P[ELL], -1.5, k); P[ELR] = lerp(P[ELR], -1.5, k); P[HX] -= 0.12 * k; },
    point: (P, M, t, k) => { P[ARX] = lerp(P[ARX], -1.5, k); P[ARZ] = lerp(P[ARZ], -0.05, k); P[ELR] = lerp(P[ELR], -0.08, k); },
    torch: (P, M, t, k) => { RIG.copy(Q0, P); RIG.arm(Q0, M, false, 0.16, M.sh - 0.14, 0.44, 0.8, -0.6, -0.1); for (let i = ALX; i <= ELL; i++) P[i] = wrapTo(P[i], Q0[i], k); },
    hands: (P, M, t, k) => { P[ALX] = lerp(P[ALX], 0.32, k); P[ARX] = lerp(P[ARX], 0.32, k); P[ALZ] = lerp(P[ALZ], 0.16, k); P[ARZ] = lerp(P[ARZ], -0.16, k); P[ELL] = lerp(P[ELL], -0.7, k); P[ELR] = lerp(P[ELR], -0.7, k); P[ALT] = lerp(P[ALT], -1.25, k); P[ART] = lerp(P[ART], 1.25, k); },   // clasped behind the back
  };
  // a body going down / lying: u 0..1 of the fall, id picks how the limbs land; prone = on the face. The caller tips the root
  RIG.fall = (P, M, u, id, prone) => {
    const e = AF.smooth(0.15, 1, u), b = Math.sin(Math.min(1, u * 1.6) * PI), h = (id * 0.618) % 1, h2 = (id * 0.381 + 0.3) % 1, bend = (0.25 + 0.75 * h) * e, f = prone ? -1 : 1;
    P[THL] = -0.55 * b - 0.5 * bend * f * h2; P[KNL] = 0.9 * b + 1.1 * bend; P[THR] = -0.35 * b - 0.12 * e; P[KNR] = 0.6 * b + 0.25 * e * h2; P[FTL] = P[FTR] = 0.5 * e; P[SPR] = 0.13 * e;
    P[ALX] = lerp(-1.1 * b, prone ? -2.4 : -0.35 - h, e); P[ALZ] = lerp(0.5 * b, 0.55 + 0.6 * h2, e); P[ELL] = -0.5 * b - (prone ? 1.1 : 0.5) * e; P[ALT] = 0;
    P[ARX] = lerp(-0.8 * b, prone ? -0.4 - h2 : 0.2 - h2 * 1.6, e); P[ARZ] = -lerp(0.4 * b, 0.5 + 0.7 * h, e); P[ELR] = -0.4 * b - 0.75 * e * h; P[ART] = 0;
    P[TX] = lerp(prone ? 0.1 : -0.25, 0, e) * b; P[TY] = (h - 0.5) * 0.35 * e; P[TZ] = (h2 - 0.5) * 0.2 * e; P[HX] = lerp(prone ? 0.2 : -0.35, prone ? -0.15 : 0.1, e); P[HD] = (h2 - 0.5) * 1.7 * e; P[HY] = 0;
  };

  // ---------------------------------------------------------------- where a hand is (the shader's chain on the CPU) + held props
  const MA = new THREE.Matrix4(), MB = new THREE.Matrix4(), EU = new THREE.Euler(), E2 = new THREE.Euler();
  const chain = (out, x, y, z, rx, ry, rz, order) => { MB.makeRotationFromEuler(EU.set(rx, ry, rz, order)); MB.elements[12] = x; MB.elements[13] = y; MB.elements[14] = z; out.multiply(MB); };
  // torso-space transform of a hand (relative to the hips' rest position): used by the avatar's gun node
  RIG.handLocal = (P, M, right, out) => {
    const i = right ? ARX : ALX; out.identity();
    chain(out, right ? -M.shX : M.shX, M.sh - M.hip, 0, P[i], P[i + 2], P[i + 1], 'XZY');
    chain(out, 0, M.elbow - M.sh, 0, P[i + 3], 0, 0, 'XYZ'); MB.makeTranslation(0, M.hand + 0.05 - M.elbow, 0); out.multiply(MB); return out;
  };
  // world matrix of a hand. aim = true: the gun's own direction (fig.gun / gunY) instead of the forearm's
  RIG.hand = (f, right, out, aim) => {
    const P = f.P, M = f.M, s = f.s; out.makeRotationFromEuler(E2.set(f.pitch, f.yaw, f.roll, 'YXZ')); out.scale(SV.set(s * f.w, s, s)); out.setPosition(f.x, f.y, f.z);
    chain(out, 0, M.hip + P[HY], 0, P[TX], P[TY], P[TZ], 'XYZ'); RIG.handLocal(P, M, right, MA);
    if (aim) { const e = MA.elements, x = e[12], y = e[13], z = e[14]; MA.makeRotationFromEuler(E2.set(f.gun - PI / 2, f.gunY, 0, 'YXZ')); MA.setPosition(x, y, z); }
    return out.multiply(MA);
  };
  const SV = new THREE.Vector3(1, 1, 1);
  const PROPS = new Map();
  RIG.addProp = (id, geo, cap = 40) => {
    if (PROPS.has(id)) return PROPS.get(id);
    const m = new THREE.InstancedMesh(geo, AF.mat.voxelInst, cap); m.customDepthMaterial = AF.mat.depthInst; m.name = 'rig-prop-' + id; m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); AF.scene.add(m);
    const p = { mesh: m, n: 0, cap, tris: geo.index.count / 3 }; PROPS.set(id, p); return p;
  };
  RIG.hasProp = (id) => PROPS.has(id);
  RIG.prop = (id, m) => { const p = PROPS.get(id); if (!p || p.n >= p.cap) return; m.toArray(p.mesh.instanceMatrix.array, p.n++ * 16); };
  RIG.props = PROPS;

  AF.test('rig: every person is one draw; a stance foot stays where it was planted; joints cut without gaps', () => {
    const M = BM, P = new Float32Array(NP), o = Object.assign({}, O), J = RIG.J; let slip = 0, n = 0, worst = '';
    // forward kinematics of the left ankle in root space
    const ankle = () => { const a = P[J.THL], k = a + P[J.KNL]; return M.hip + P[J.HY] - Math.cos(a) * M.L1 - Math.cos(k) * M.L2; }, fwd = () => { const a = P[J.THL], k = a + P[J.KNL]; return -Math.sin(a) * M.L1 - Math.sin(k) * M.L2; };
    for (const v of [1.1, 2.4, 5.8]) {
      const c = RIG.cpm(v, M), D = duty(v), dt = 1 / 60; let z0 = null, d = 0;
      for (let i = 0; i < 240; i++) {
        d += v * dt; o.v = v; o.k = 1; o.ph = d * c; RIG.gait(P, M, o); const u = o.ph % 1, w = d + fwd();
        if (u > 0.08 * D && u < 0.55 * D) { if (z0 != null) { const e = Math.abs(w - z0) / dt / v; slip += e; n++; if (e > 0.2 && !worst) worst = v + ' m/s at ' + (u / D).toFixed(2) + ': ' + e.toFixed(2); } z0 = w; } else z0 = null;
      }
    }
    void ankle; slip /= n;
    const g = SHARED.pants.mid.geo, rigs = g.attributes.aRig.array, pos = g.attributes.position.array; let rings = 0; for (let i = 0; i < pos.length / 3; i++) if (Math.floor(rigs[i * 4] + 0.001) === 4 && Math.abs(pos[i * 3 + 1] - M.knee) < 1e-4) rings++;
    const tris = KINDS.map((k) => SHARED[k].mid.tris + '/' + SHARED[k].far.tris).join(' ');
    return { ok: slip < 0.06 && rings >= 16 && g.index.count / 3 < 260, info: `foot slip ${(slip * 100).toFixed(1)} % of the speed${worst ? ' (worst ' + worst + ')' : ''}, knee ring ${rings} vertices, mid/far triangles ${tris}` };
  });
}
} catch (e) { AF.partError('54-rig.js', e); }
