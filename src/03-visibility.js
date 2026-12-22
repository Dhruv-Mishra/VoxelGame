// ================================================================ 03-visibility.js
try {
// ===== 03-visibility: what the camera does not need to draw (PERF.md §5b)  (OWNER: renderer) =====
// Before every frame, for the static world (packed city meshes, outland tiles):
//   1. frustum     each mesh, and each region of a merged cluster, against its tight world-space box
//   2. direction   a packed mesh is submitted as the index ranges of the quad directions that can face the camera (up to half are gone)
//   3. occlusion   a mesh whose box was not visible in the last frames (hardware occlusion queries against the depth of the frame, read
//                  back without waiting) is skipped until a query sees it again. Boxes are inflated by the distance the camera can
//                  cover before the answer arrives, so nothing pops when you come round a corner. ?noocc turns it off.
//   4. rooms       furniture inside buildings is drawn only within AF.ROOM_LOD: further out the windows are opaque (02-shade)
// Skipped meshes are parked on layer 1 for the frame, so shadow maps and LOD code never notice.
{
  const R = AF.renderer, S = AF.scene, C = AF.cull = { on: true, occ: !AF.Q.has('noocc'), drawn: 0, frustum: 0, hidden: 0, inst: 0, tested: 0, dirs: 0 };
  AF.ROOM_LOD = AF.MOBILE ? 26 : 36; AF.mat.uniforms.uFarGlass.value = AF.ROOM_LOD;
  const gl = R.getContext(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), P = fr.planes, parked = [], pend = [], pool = [], tests = [];
  if (!gl.ANY_SAMPLES_PASSED_CONSERVATIVE) C.occ = false;
  const inFrustum = (x0, y0, z0, x1, y1, z1) => { for (let i = 0; i < 6; i++) { const p = P[i], n = p.normal; if (n.x * (n.x > 0 ? x1 : x0) + n.y * (n.y > 0 ? y1 : y0) + n.z * (n.z > 0 ? z1 : z0) + p.constant < 0) return false; } return true; };
  const boxOf = (m) => m.userData.cbox || (m.userData.cbox = m.geometry.userData.box || (m.geometry.boundingBox ? m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld) : null));
  let frame = 0, px = 0, py = 0, pz = 0, speed = 0;
  const park = (m) => { m.layers.set(1); parked.push(m); };
  // o: occlusion state, one per mesh: { q: query in flight, zero: consecutive empty answers, hid, next: frame of the next test, seen }
  const occ = (m, b, c) => {
    const o = m.userData.occ || (m.userData.occ = { m, q: null, zero: 0, hid: false, next: 0, seen: 0, at: 0 });
    if (o.seen < frame - 3) { o.hid = false; o.zero = 0; o.next = frame + 1; }   // back in view after a while: assume visible
    o.seen = frame;
    const e = 1.6 + Math.min(9, speed * 0.16);
    if (c.x > b.min.x - e && c.x < b.max.x + e && c.y > b.min.y - e && c.y < b.max.y + e && c.z > b.min.z - e && c.z < b.max.z + e) { o.hid = false; o.zero = 0; return false; }
    if (!o.q && frame >= o.next) tests.push(o);
    return o.hid;
  };
  const visit = (m, c) => {
    if (!m.visible || m.layers.mask !== 1) return;
    const D = m.userData.dirs, b = boxOf(m); if (!b) return;
    if (!inFrustum(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z)) { C.frustum++; park(m); return; }
    if (C.occ && !(D && D.length > 4) && occ(m, b, c)) { C.hidden++; park(m); return; }
    C.drawn++;
    if (!D) return;
    m._multiDrawCount = 0; const many = D.length > 1;
    for (let i = 0; i < D.length; i++) {
      const g = D[i]; if (g.off) continue;
      if (many && !inFrustum(g.x0, g.y0, g.z0, g.x1, g.y1, g.z1)) continue;
      if (g.far) { const dx = Math.max(g.x0 - c.x, 0, c.x - g.x1), dy = Math.max(g.y0 - c.y, 0, c.y - g.y1), dz = Math.max(g.z0 - c.z, 0, c.z - g.z1); if (dx * dx + dy * dy + dz * dz > AF.ROOM_LOD * AF.ROOM_LOD) continue; }
      const n = g.n, s = g.s, lo = g.lo;
      if (n[0] && c.x > lo[0]) AF.world.addRange(m, s[0], n[0]); if (n[1] && c.x < lo[1]) AF.world.addRange(m, s[1], n[1]);
      if (n[2] && c.y > lo[2]) AF.world.addRange(m, s[2], n[2]); if (n[3] && c.y < lo[3]) AF.world.addRange(m, s[3], n[3]);
      if (n[4] && c.z > lo[4]) AF.world.addRange(m, s[4], n[4]); if (n[5] && c.z < lo[5]) AF.world.addRange(m, s[5], n[5]);
    }
    if (!m._multiDrawCount) park(m);
  };
  // Instanced batches opt out of three's culling (their bounds move with their instances): keep a world box of the instance origins, renewed
  // when the matrices were written, and skip the whole batch when it is out of view. Casters near the camera stay: they may shadow the view.
  const visitInst = (o, c) => {
    if (!o.count || o.layers.mask !== 1 || o.frustumCulled || o.userData.noCull) return;
    let b = o.userData.ibox; const a = o.instanceMatrix, v = a.version;
    if (!b) b = o.userData.ibox = { v: -1, n: -1, r: 0, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0 };
    if (b.v !== v || b.n !== o.count) {
      b.v = v; b.n = o.count; const m = a.array, n = o.count * 16; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9, s2 = 0;
      for (let i = 0; i < n; i += 16) { const x = m[i + 12], y = m[i + 13], z = m[i + 14], q = Math.max(m[i] * m[i] + m[i + 1] * m[i + 1] + m[i + 2] * m[i + 2], m[i + 4] * m[i + 4] + m[i + 5] * m[i + 5] + m[i + 6] * m[i + 6], m[i + 8] * m[i + 8] + m[i + 9] * m[i + 9] + m[i + 10] * m[i + 10]); if (q < 1e-9) continue; if (q > s2) s2 = q; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); b.r = (g.boundingSphere.center.length() + g.boundingSphere.radius) * Math.sqrt(s2) + 0.5;
      if (x1 < x0) { b.r = -1; } else { const w = o.matrixWorld.elements; if (w[0] !== 1 || w[12] || w[13] || w[14] || w[5] !== 1) { b.r = 1e9; x0 = y0 = z0 = -1e9; x1 = y1 = z1 = 1e9; } b.x0 = x0; b.y0 = y0; b.z0 = z0; b.x1 = x1; b.y1 = y1; b.z1 = z1; }
    }
    const r = b.r; if (r < 0) { park(o); C.inst++; return; }
    if (inFrustum(b.x0 - r, b.y0 - r, b.z0 - r, b.x1 + r, b.y1 + r, b.z1 + r)) return;
    if (o.castShadow) { const N = AF.shadowNear, k = N.r + r; if (N.cx > b.x0 - k && N.cx < b.x1 + k && N.cz > b.z0 - k && N.cz < b.z1 + k) return; }
    park(o); C.inst++;
  };
  // returns the meshes hidden for this frame to their layer
  C.begin = (cam) => {
    frame++; const c = cam.position, dt = Math.max(AF.clock.real || 0.016, 0.004), v = Math.hypot(c.x - px, c.y - py, c.z - pz) / dt; px = c.x; py = c.y; pz = c.z;
    speed = v > 400 ? 0 : Math.max(v, speed * 0.9); if (v > 400) for (const m of AF.world.group.children) if (m.userData.occ) m.userData.occ.seen = 0;   // a cut: forget what was hidden
    C.drawn = C.frustum = C.hidden = C.inst = 0; tests.length = 0;
    cam.updateMatrixWorld(); fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    collect();
    if (AF.world.group) { const L = AF.world.group.children; for (let i = 0; i < L.length; i++) if (L[i].name !== 'water') visit(L[i], c); }
    const O = outland(); if (O) { const L = O.children; for (let i = 0; i < L.length; i++) if (L[i].isMesh) visit(L[i], c); }
    const I = AF.CULL.inst; for (let i = 0; i < I.length; i++) if (I[i].visible) visitInst(I[i], c);
  };
  C.end = () => { for (let i = 0; i < parked.length; i++) parked[i].layers.set(0); parked.length = 0; };
  let og = null; const outland = () => og || (og = S.children.find((o) => o.name === 'outland'));

  // ------------------------------------------------------------ queries: boxes against the depth of the frame being drawn
  const collect = () => {
    for (let i = pend.length - 1; i >= 0; i--) {
      const o = pend[i], late = frame - o.at > 90; if (!late && !gl.getQueryParameter(o.q, gl.QUERY_RESULT_AVAILABLE)) continue;
      const any = late || gl.getQueryParameter(o.q, gl.QUERY_RESULT); pool.push(o.q); o.q = null; pend[i] = pend[pend.length - 1]; pend.pop();
      if (any) { o.zero = 0; o.hid = false; o.next = frame + 7 + (o.at & 3); } else { o.zero++; o.hid = o.zero > 1; o.next = frame; }
    }
  };
  const boxG = new THREE.BoxGeometry(1, 1, 1), boxM = new THREE.ShaderMaterial({ vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }', colorWrite: false, depthWrite: false, side: THREE.DoubleSide }), box = new THREE.Mesh(boxG, boxM);
  box.matrixAutoUpdate = false;
  // the last opaque object of the frame: when three reaches it, every occluder is in the depth buffer and nothing transparent is
  // (it shares the box geometry, which is how that gets uploaded, scaled to nothing)
  const probe = new THREE.Mesh(boxG, boxM); probe.scale.setScalar(0); probe.updateMatrix();
  probe.name = 'occlusion-probe'; probe.frustumCulled = false; probe.renderOrder = 9000; probe.matrixAutoUpdate = false; S.add(probe);
  probe.onAfterRender = (r, scene, cam) => {
    if (!C.occ || scene !== S || !tests.length || AF.stream.loading > 0) return;
    const e = 1.2 + Math.min(8, speed * 0.14), max = AF.MOBILE ? 24 : 48; let n = 0;
    tests.sort(byNext);
    for (const o of tests) {
      if (n >= max) break; const b = boxOf(o.m), q = pool.pop() || gl.createQuery();
      box.matrixWorld.makeScale(b.max.x - b.min.x + e * 2, b.max.y - b.min.y + e, b.max.z - b.min.z + e * 2).setPosition((b.min.x + b.max.x) / 2, (b.min.y + b.max.y + e) / 2 - e * 0.25, (b.min.z + b.max.z) / 2);
      box.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, box.matrixWorld);
      gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, q); r.renderBufferDirect(cam, S, boxG, boxM, box, null); gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      o.q = q; o.at = frame; pend.push(o); n++;
    }
    C.tested = n;
  };
  const byNext = (a, b) => a.next - b.next;
  AF.test('culling: every skipped mesh returns to its layer, directions are split', () => {
    const cam = AF.camera; C.begin(cam); const n = parked.length; C.end();
    const L = AF.world.group.children, bad = L.filter((m) => m.layers.mask !== 1 && m.name !== 'water' && m.visible).length, packed = L.filter((m) => m.userData.dirs).length;
    return { ok: bad === 0 && packed > 20 && n > 0, info: packed + ' packed meshes, ' + n + ' skipped (' + C.frustum + ' outside, ' + C.hidden + ' hidden), ' + bad + ' left parked' };
  });
}
} catch (e) { AF.partError('03-visibility.js', e); }
