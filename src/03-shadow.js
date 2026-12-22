// ================================================================ 03-shadow.js
try {
// ===== 03-shadow: sun shadows (PERF.md §3)  (OWNER: renderer) =====
// The static world (city regions, outland, forests) is prerendered into two cached depth maps around the viewer: a sharp NEAR one and a
// wide FAR one. A map is only redrawn when the viewer leaves its middle, the sun has turned, or the world's level of detail changed inside
// it, and then a slice of casters per frame into a back buffer that is swapped in when complete: no shadow spike, and an ordinary frame draws
// no static caster at all. Everything that moves (people, vehicles, animals) is drawn every frame into a small third map (three's own
// sun shadow, given only the moving part of the scene). 02-shade samples all three with hardware PCF.
{
  const R = AF.renderer, S = AF.scene, cam = AF.camera, U = AF.mat.uniforms, MB = AF.MOBILE;
  const SH = AF.shadow = { renders: 0, slices: 0, tris: 0, ver: 0, on: AF.shadowQ !== 'off', near: null, far: null };
  // something static changed shape inside the maps (LOD swap, streamed region, removed prop): redraw soon
  SH.touch = () => { SH.ver++; };
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  // position only: the packed regions, instanced trees and merged tiles all share it
  const depthMat = new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: `void main() { vec4 p = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      gl_Position = projectionMatrix * modelViewMatrix * p; }`, fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }', colorWrite: false });
  SH.depthMat = depthMat;
  const pass = new THREE.Scene(); pass.overrideMaterial = depthMat; pass.matrixWorldAutoUpdate = false;
  const mkRT = (size, name) => {
    const rt = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: true });
    const d = rt.depthTexture = new THREE.DepthTexture(size, size, MB ? THREE.UnsignedShortType : THREE.UnsignedIntType);
    d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; rt.texture.name = d.name = name;
    return rt;
  };
  // scene children that never move: prerendered with the city instead of drawn into the moving map (parts may also set userData.afStatic)
  const STATIC = new Set(['outland', 'flora', 'liner', 'outland-roads', 'outland-road-decks', 'farm-crops']);
  const isStatic = (o) => o.userData.afStatic || STATIC.has(o.name);
  const lx = new THREE.Vector3(), ly = new THREE.Vector3(), lz = new THREE.Vector3(), fw = new THREE.Vector3(), clear = new THREE.Color();
  class Cascade {
    constructor(i) { this.i = i; this.name = i ? 'far' : 'near'; this.size = 0; this.front = this.back = null; this.R = 0; this.dir = new THREE.Vector3(0, -1, 0); this.cx = 1e9; this.cz = 1e9; this.ver = -1; this.t = 0; this.job = null; this.valid = false;
      this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 900); this.cam.layers.enable(1); this.fr = new THREE.Frustum(); this.vp = new THREE.Matrix4(); this.list = []; }
    resize(size) {
      if (size === this.size) return;
      for (const rt of [this.front, this.back]) if (rt) { rt.depthTexture.dispose(); rt.dispose(); }
      this.size = size; this.front = this.back = null; this.job = null; this.valid = false; this.publish();
      if (size) { this.front = mkRT(size, 'af.shadow.' + this.name); this.back = mkRT(size, 'af.shadow.' + this.name + '.b'); }
    }
    publish() {
      const B = this.i ? U.uShB1.value : U.uShB0.value, on = this.valid && SH.on;
      B.w = on ? 1 : 0; if (!on) return;
      (this.i ? U.uSh1 : U.uSh0).value = this.front.depthTexture; (this.i ? U.uShM1 : U.uShM0).value.multiplyMatrices(bias, this.vpF || this.vp);
      const texel = 2 * this.RF / this.size; B.x = Math.max(0.05, texel * 0.9); B.y = 0.00025; B.z = 1 / this.size;
    }
    // light-space box around (cx, cz): the near / far planes hug what can cast into it, so 16-bit depth stays fine enough
    aim(cx, cz, rad, d) {
      const c = this.cam; this.cx = cx; this.cz = cz; this.R = rad; this.dir.copy(d);
      c.left = -rad; c.right = rad; c.top = rad; c.bottom = -rad; const reach = 190 / Math.max(d.y, 0.3) + rad; c.near = 1; c.far = reach + rad + 90; c.updateProjectionMatrix();
      const gy = AF.outland && AF.W.col(cx, cz) < 0 ? Math.max(0, AF.outland.h(cx, cz)) : 0;
      lz.copy(d); lx.set(0, 1, 0).cross(lz).normalize(); ly.copy(lz).cross(lx);
      const texel = 2 * rad / this.size, px = Math.round((cx * lx.x + gy * lx.y + cz * lx.z) / texel) * texel, py = Math.round((cx * ly.x + gy * ly.y + cz * ly.z) / texel) * texel, pz = cx * lz.x + gy * lz.y + cz * lz.z;
      c.position.set(lx.x * px + ly.x * py + lz.x * pz, lx.y * px + ly.y * py + lz.y * pz, lx.z * px + ly.z * py + lz.z * pz);
      c.up.set(0, 1, 0); const tx = c.position.x, ty = c.position.y, tz = c.position.z; c.position.addScaledVector(d, reach); c.lookAt(tx, ty, tz); c.updateMatrixWorld(true);
      this.fr.setFromProjectionMatrix(this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    }
    gather() {
      const L = this.list; L.length = 0;
      const add = (m) => { L.push(m); };
      const wg = AF.world.group, glass = AF.mat.glass;
      if (wg) for (const m of wg.children) { if (!m.visible || !(m.layers.mask & 1) || !m.castShadow || m.material === glass || m.name === 'water') continue; const b = m.geometry.userData.box || m.geometry.boundingBox; if (b && this.fr.intersectsBox(b)) add(m); }
      for (const top of S.children) {
        if (!top.visible || !isStatic(top) || top.name === 'farm-crops') continue;
        if (top.isMesh) { if (top.count !== 0 && (this.i || top.castShadow)) add(top); continue; }   // the near map takes real casters, the far one every silhouette
        for (const m of top.children) if (m.visible && m.isMesh && (this.i || m.castShadow) && m.material !== glass && !m.material.transparent && (m.isInstancedMesh ? m.count > 0 : m.geometry.boundingSphere && this.fr.intersectsObject(m))) add(m);
      }
    }
    // draw up to `budget` triangles of the pending job; true when the map was swapped in
    step(budget) {
      const J = this.job; if (!J) return false;
      const ch = pass.children; ch.length = 0; let tris = 0;
      const away = AF.world.dirRanges;
      while (J.i < this.list.length && tris < budget && ch.length < 90) {
        const m = this.list[J.i++]; if (!m.parent) continue;
        if (away && m.userData.dirs) tris += away(m, this.dir); else { const g = m.geometry; tris += (g.index ? Math.min(g.index.count, g.drawRange.count) : 0) / 3 * (m.isInstancedMesh ? m.count : 1); }
        ch.push(m);
      }
      const prevRT = R.getRenderTarget(), ac = R.autoClear, sm = R.shadowMap.enabled, pa = R.getClearAlpha(); R.getClearColor(clear);
      try {
        R.shadowMap.enabled = false; R.autoClear = false; R.setRenderTarget(this.back);
        if (!J.cleared) { J.cleared = true; R.clear(true, true, false); }
        if (ch.length) R.render(pass, this.cam);
      } finally {
        if (away) for (const m of ch) if (m.userData.dirs) AF.world.dirRestore(m);
        ch.length = 0; R.setRenderTarget(prevRT); R.setClearColor(clear, pa); R.autoClear = ac; R.shadowMap.enabled = sm;
      }
      SH.slices++; SH.tris += tris;
      if (J.i < this.list.length) return false;
      const f = this.front; this.front = this.back; this.back = f; this.job = null; this.valid = true; this.RF = this.R; (this.vpF || (this.vpF = new THREE.Matrix4())).copy(this.vp);
      this.list.length = 0; SH.renders++; this.publish(); return true;
    }
    want(cx, cz, rad, d, now, all) {
      if (!this.size || this.job) return !!this.job;
      const off = Math.max(Math.abs(cx - this.cx), Math.abs(cz - this.cz)) > rad * 0.24, zoom = Math.abs(rad - this.R) > rad * 0.15, turn = this.dir.dot(d) < (this.i ? 0.9999925 : 0.9999978), stale = this.ver !== SH.ver && now - this.t > (this.i ? 1.2 : 0.35);
      if (!(all || off || zoom || turn || stale)) return false;
      this.aim(cx, cz, rad, d); this.gather(); this.ver = SH.ver; this.t = now; this.job = { i: 0, cleared: false }; return true;
    }
  }
  const near = SH.near = new Cascade(0), far = SH.far = new Cascade(1);
  // sizes and radii per tier (03 TIER.shadow): [near px, near m, far px, far m, moving px, moving m]
  SH.apply = () => {
    const q = AF.shadowQ, T = AF.gfx.tierCfg().shadow || [1024, 40, 1024, 170, 512, 14]; SH.on = q !== 'off'; SH.cfg = T;
    const k = q === 'low' ? 0.5 : 1;
    near.resize(SH.on ? T[0] * k : 0); far.resize(SH.on ? T[2] * k : 0); far.ver = near.ver = -1;
    const sun = AF.sun, ms = T[4] * k; sun.castShadow = SH.on;
    if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { if (sun.shadow.map.depthTexture) sun.shadow.map.depthTexture.dispose(); sun.shadow.map.dispose(); sun.shadow.map = null; } }
    U.uShBD.value.w = 0; near.publish(); far.publish();
  };
  const centre = (rad, lead, out) => {
    const cp = cam.position; cam.getWorldDirection(fw); fw.y = 0; const l = fw.length(); const k = l > 1e-3 ? lead * rad / l : 0;
    out.x = cp.x + fw.x * k; out.z = cp.z + fw.z * k; return out;
  };
  const P = { x: 0, z: 0 };
  const altOf = () => { const cp = cam.position; let gy = 0; try { gy = AF.W ? Math.max(0, AF.W.groundY(cp.x, cp.z) || 0) : 0; } catch (e) { gy = 0; } return cp.y - gy; };
  AF.onTick('static-shadows', 891, () => {
    if (!SH.on || !AF.ready || !near.size) return;
    const T = SH.cfg, d = AF.time.sunDir, now = AF.clock.t, k = AF.smooth(14, 90, altOf()), sync = AF.SHOT || AF.TEST, veil = AF.stream.loading > 0;
    const rn = Math.round(AF.lerp(T[1], T[1] * 3.2, k) / 8) * 8, rf = Math.round(AF.lerp(T[3], T[3] * 2.2, k) / 32) * 32;
    centre(rn, 0.42, P); near.want(P.x, P.z, rn, d, now, !near.valid && !near.job);
    centre(rf, 0.4, P); far.want(P.x, P.z, rf, d, now, !far.valid && !far.job);
    // one cascade advances a frame, the near one first; behind a veil (and for shots) they finish on the spot
    const b = sync || veil ? 1e9 : MB ? 160e3 : 420e3;
    if (near.job) near.step(b); if (far.job && (sync || veil || !near.job)) far.step(b);
  });

  // ------------------------------------------------------------ the moving casters: three's sun shadow over the dynamic part of the scene
  const sun = AF.sun, sc = sun.shadow.camera, dyn = new THREE.Object3D(); dyn.matrixWorldAutoUpdate = false; let dynT = -1;
  const SKIP = new Set(['sky', 'clouds', 'land-horizon']);
  const collectDyn = () => { const c = dyn.children; c.length = 0; for (const o of S.children) if (!o.isLight && !o.isCamera && o !== AF.world.group && !isStatic(o) && !SKIP.has(o.name)) c.push(o); };
  const smRender = R.shadowMap.render.bind(R.shadowMap);
  R.shadowMap.render = (lights, scene, camera) => {
    if (scene !== S) return smRender(lights, scene, camera);
    if (!R.shadowMap.needsUpdate) return;
    if (AF.clock.t - dynT > 0.5 || AF.clock.t < dynT || AF.SHOT) { dynT = AF.clock.t; collectDyn(); }
    smRender(lights, dyn, camera);
    const map = sun.shadow.map; if (!map || !map.depthTexture) return;
    U.uShD.value = map.depthTexture; U.uShMD.value.copy(sun.shadow.matrix);
    const B = U.uShBD.value, px = sun.shadow.mapSize.x; B.x = Math.max(0.02, 2 * AF.shadowNear.r / px * 0.8); B.y = 0.0004; B.z = 1 / px; B.w = SH.on ? 1 : 0;
  };
  // both depth programs of the cached maps (plain + instanced), linked behind the veil; the next moving-caster pass sees the warm-up's proxies
  SH.warm = () => {
    dynT = -1; if (SH.warmed || !near.back) return; SH.warmed = true;
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), a = new THREE.Mesh(g, depthMat), b = new THREE.InstancedMesh(g, depthMat, 1), prev = R.getRenderTarget(), ac = R.autoClear, en = R.shadowMap.enabled;
    a.frustumCulled = b.frustumCulled = false; pass.children.length = 0; pass.children.push(a, b); R.shadowMap.enabled = false; R.autoClear = false;
    try { R.setRenderTarget(near.back); R.render(pass, near.cam); } finally { pass.children.length = 0; R.setRenderTarget(prev); R.autoClear = ac; R.shadowMap.enabled = en; b.dispose(); g.dispose(); if (near.job) near.job = null; near.ver = -1; }
  };
  // the moving map hugs the subject; texel-snapped in light space so nothing shimmers
  AF.shadowNear = { r: 24, cx: 0, cz: 0, k: 0 };
  AF.onTick('shadow-follow', 890, () => {
    if (!SH.on || !SH.cfg) return;
    const d = AF.time.sunDir, cp = cam.position, k = AF.smooth(12, 60, altOf()), F = AF.shadowFocus;
    let r = Math.round(AF.lerp(SH.cfg[5], Math.min(AF.shadowRadius, SH.cfg[5] * 3), k) / 2) * 2;
    centre(r, 0.55, P);
    const nearFocus = Math.hypot(F.x - cp.x, F.z - cp.z) < r * 1.6 || k > 0.5;
    const fx = nearFocus ? AF.lerp((P.x + F.x) / 2, F.x, k) : P.x, fz = nearFocus ? AF.lerp((P.z + F.z) / 2, F.z, k) : P.z, fy = nearFocus ? F.y || 0 : Math.max(0, cp.y - 2);
    AF.shadowNear.r = r; AF.shadowNear.cx = fx; AF.shadowNear.cz = fz; AF.shadowNear.k = k;
    if (sc.right !== r) { sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = 260 + r; sc.updateProjectionMatrix(); }
    const texel = 2 * r / sun.shadow.mapSize.x;
    lz.copy(d).normalize(); lx.set(0, 1, 0).cross(lz); if (lx.lengthSq() < 1e-6) lx.set(1, 0, 0); lx.normalize(); ly.copy(lz).cross(lx);
    const px = Math.round((fx * lx.x + fy * lx.y + fz * lx.z) / texel) * texel, py = Math.round((fx * ly.x + fy * ly.y + fz * ly.z) / texel) * texel, pz = fx * lz.x + fy * lz.y + fz * lz.z;
    sun.target.position.set(lx.x * px + ly.x * py + lz.x * pz, lx.y * px + ly.y * py + lz.y * pz, lx.z * px + ly.z * py + lz.z * pz);
    sun.position.copy(sun.target.position).addScaledVector(d, 160);
  });

  SH.apply();
  AF.test('shadows: static maps are cached, moving casters have their own small map', () => {
    if (AF.shadowQ === 'off') return { ok: true, info: 'off' };
    AF.step(2); const n = SH.renders; AF.step(3); const again = SH.renders - n;
    const casters = dyn.children.includes(AF.world.group);
    return { ok: near.valid && far.valid && again === 0 && !casters && U.uShB0.value.w === 1 && U.uShB1.value.w === 1, info: near.size + ' px / ' + near.R + ' m, ' + far.size + ' px / ' + far.R + ' m, moving ' + sun.shadow.mapSize.x + ' px / ' + AF.shadowNear.r + ' m, redraws while still ' + again };
  });
}
} catch (e) { AF.partError('03-shadow.js', e); }
