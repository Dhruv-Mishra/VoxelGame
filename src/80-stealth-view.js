// ================================================================ 80-stealth-view.js
try {
// ===== 80-stealth-view: what the player sees of 80-stealth: the sight fans on the ground and the awareness marks over heads (OWNER: game) =====
// FAN: one soft wedge per guard, clipped by the walls it really looks at. Every guard keeps a ring of 96 eye-height wall distances in WORLD
//   directions (so turning never re-shuffles them); a few of the oldest inside his field of view are re-measured each frame, and the drawn
//   depths ease toward them: the wedge breathes with doors and corners, it never jumps or flickers. A crisp rim marks how far he sees, a
//   fill sweeps out from him toward you as he notices you (calm -> amber -> red). Laid on the ground he stands on (terrain, stairs, decks).
//   Only the guards who matter are strong: near, facing you or already suspicious; the rest are faint; at most FAN.max. Where two overlap
//   the more important one covers the other (each lies a few mm higher and writes depth). One draw, one material, compiled at 'preloaded'.
// MARK: AF.alertMark.set(id, x, y, z, level 0..1, state 1 | 2, camera?, pin to the screen edge?) / clear(id) / clearAll(): one pooled DOM icon whose shape fills
//   with the level (state 2 = alerted); pinned to the screen edge with a pointer when it is off screen.
{
  const PI = Math.PI, TAU = PI * 2;

  // ---------------------------------------------------------------- marks
  const css = document.createElement('style');
  css.textContent = `#alert-marks{position:fixed;inset:0;pointer-events:none;z-index:6;overflow:hidden}
#alert-marks .am{--c:#ffc83d;position:absolute;left:0;top:0;width:26px;height:30px;margin:-24px 0 0 -13px;display:none;will-change:transform}
#alert-marks .am svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 1px 2px rgba(0,0,0,.65))}
#alert-marks .am .bk{fill:rgba(12,15,20,.66);stroke:rgba(255,255,255,.5);stroke-width:1.2}
#alert-marks .am .fl{fill:var(--c);transform-box:fill-box;transform-origin:50% 100%;transform:scaleY(var(--p,0));transition:transform .12s linear}
#alert-marks .am .ey{fill:none;stroke:#fff;stroke-width:1.7;stroke-linejoin:round} #alert-marks .am .pu{fill:#fff} #alert-marks .am .ex{fill:#fff;display:none}
#alert-marks .am.cam{--c:#ff9a4a}
#alert-marks .am.al{--c:#e8323a;animation:am-pop .28s cubic-bezier(.2,1.9,.5,1)} #alert-marks .am.al .bk{stroke:#fff;stroke-width:1.6}
#alert-marks .am.al .ey,#alert-marks .am.al .pu{display:none} #alert-marks .am.al .ex{display:block}
#alert-marks .am.edge{width:22px;height:25px;margin:-12px 0 0 -11px}
#alert-marks .am.edge::after{content:'';position:absolute;left:50%;top:50%;width:0;height:0;margin:-24px 0 0 -5px;border:5px solid transparent;border-bottom:8px solid var(--c);transform-origin:5px 24px;transform:rotate(var(--r,0rad))}
@keyframes am-pop{from{scale:.5}to{scale:1}}
@media (prefers-reduced-motion:reduce){#alert-marks .am.al{animation:none}}`;
  document.head.appendChild(css);
  const layer = document.createElement('div'); layer.id = 'alert-marks'; document.body.appendChild(layer);
  const MKS = new Map(), V3 = new THREE.Vector3();
  let clipN = 0;
  const icon = () => {   // a pin: an eye on it while he is only curious, a bolt of an exclamation once he knows
    const id = 'amc' + clipN++, d = 'M13 1.2C6.6 1.2 2 5.9 2 11.9c0 6.6 6.3 9.6 11 16.6 4.7-7 11-10 11-16.6C24 5.9 19.4 1.2 13 1.2z';
    return `<svg viewBox="0 0 26 30" aria-hidden="true"><clipPath id="${id}"><path d="${d}"/></clipPath><path class="bk" d="${d}"/><g clip-path="url(#${id})"><rect class="fl" x="1" y="1" width="24" height="28"/></g><path class="ey" d="M6.4 12.2C8.2 9.6 10.4 8.3 13 8.3s4.8 1.3 6.6 3.9c-1.8 2.6-4 3.9-6.6 3.9s-4.8-1.3-6.6-3.9z"/><circle class="pu" cx="13" cy="12.2" r="1.9"/><path class="ex" d="M11.3 5.6h3.4l-.6 8.2h-2.2zM11.4 15.4h3.2v3h-3.2z"/></svg>`;
  };
  const AM = AF.alertMark = {
    set(id, x, y, z, lv, st, cam, pin = true) {
      let m = MKS.get(id);
      if (!m) { const el = document.createElement('div'); el.className = 'am'; el.innerHTML = icon(); layer.appendChild(el); m = { el, x: 0, y: 0, z: 0, lv: -1, st: -1, cam: false, edge: false, t: 0, shown: false }; MKS.set(id, m); }
      m.x = x; m.y = y; m.z = z; m.t = AF.clock.t; m.pin = pin;
      const l = Math.round(AF.clamp(lv, 0, 1) * 40) / 40;
      if (l !== m.lv) { m.lv = l; m.el.style.setProperty('--p', l); }
      if (st !== m.st || !!cam !== m.cam) { m.st = st; m.cam = !!cam; m.el.classList.toggle('al', st === 2); m.el.classList.toggle('cam', !!cam && st !== 2); }
    },
    clear(id) { const m = MKS.get(id); if (m && m.shown) { m.el.style.display = 'none'; m.shown = false; } if (m) m.st = 0; },
    clearAll() { for (const id of MKS.keys()) AM.clear(id); },
  };
  AF.onTick('alert-marks', 952, () => {
    if (!MKS.size) return;
    const cam = AF.camera, W = innerWidth, Hh = innerHeight, now = AF.clock.t;
    for (const m of MKS.values()) {
      const vis = m.st > 0 && now - m.t < 0.4;
      if (!vis) { if (m.shown) { m.el.style.display = 'none'; m.shown = false; } continue; }
      V3.set(m.x, m.y, m.z).project(cam);
      let sx = (V3.x * 0.5 + 0.5) * W, sy = (-V3.y * 0.5 + 0.5) * Hh;
      const behind = V3.z > 1, off = behind || sx < 20 || sx > W - 20 || sy < 24 || sy > Hh - 20;
      if (off && !m.pin) { if (m.shown) { m.el.style.display = 'none'; m.shown = false; } continue; }
      if (off) {
        // pin to the edge, pointing at it: a marker on the border shows where the threat is
        let dx = sx - W / 2, dy = sy - Hh / 2; if (behind) { dx = -dx; dy = -dy; if (Math.abs(dy) < 1) dy = Hh; }
        const k = Math.min((W / 2 - 34) / Math.max(1e-3, Math.abs(dx)), (Hh / 2 - 34) / Math.max(1e-3, Math.abs(dy)));
        sx = W / 2 + dx * k; sy = Hh / 2 + dy * k;
        m.el.style.setProperty('--r', Math.atan2(dx, -dy).toFixed(2) + 'rad');
      }
      if (off !== m.edge) { m.edge = off; m.el.classList.toggle('edge', off); }
      m.el.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)';
      if (!m.shown) { m.el.style.display = 'block'; m.shown = true; }
    }
  });

  // ---------------------------------------------------------------- fans
  const FAN = AF.sightFan = { max: AF.MOBILE ? 7 : 10, mesh: null, ready: false, shown: 0, rays: 0 };
  const BINS = 96, BIN = TAU / BINS, NA = AF.MOBILE ? 25 : 31, RAD = AF.MOBILE ? [0, 0.12, 0.28, 0.48, 0.72, 1] : [0, 0.09, 0.2, 0.34, 0.52, 0.74, 1], NR = RAD.length, NV = NA * NR, ST = 12;   // position 3 | r01, to the rim, to the side, to the sweep | rgb, alpha | pull
  let buf = null, ib = null;
  const build = () => {
    if (FAN.mesh) return FAN.mesh;
    const geo = new THREE.BufferGeometry(), idx = [];
    buf = new Float32Array(FAN.max * NV * ST); ib = new THREE.InterleavedBuffer(buf, ST); ib.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); geo.setAttribute('aD', new THREE.InterleavedBufferAttribute(ib, 4, 3)); geo.setAttribute('aC', new THREE.InterleavedBufferAttribute(ib, 4, 7)); geo.setAttribute('aB', new THREE.InterleavedBufferAttribute(ib, 1, 11));
    for (let g = 0; g < FAN.max; g++) for (let i = 0; i < NA - 1; i++) for (let j = 0; j < NR - 1; j++) { const a = g * NV + i * NR + j, b = a + NR; idx.push(a, a + 1, b + 1, a, b + 1, b); }
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1)); geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uL: { value: 1 } }, transparent: true, depthWrite: true, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false,
      // aB pulls a point a little toward the eye along its own view ray (same place on screen): rough ground never pokes through the wedge
      vertexShader: 'attribute vec4 aD; attribute vec4 aC; attribute float aB; varying vec4 vD; varying vec4 vC;\nvoid main(){ vD = aD; vC = aC; vec4 p = modelViewMatrix * vec4(position, 1.0); float l = length(p.xyz); p.xyz *= 1.0 - min(aB, l * 0.3) / max(l, 0.1); gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform float uL; varying vec4 vD; varying vec4 vC;
        void main(){
          float w = max(fwidth(vD.y), 1e-4), ws = max(fwidth(vD.z), 1e-4), wf = max(fwidth(vD.w), 1e-4), r = vD.x;
          // the rim: a crisp line a few centimetres wide (never thinner than a pixel and a half); the two sides thinner and fading out
          float rim = 1.0 - smoothstep(0.06, 0.06 + 1.4 * w, vD.y), sd = (1.0 - smoothstep(0.025, 0.025 + 1.3 * ws, vD.z)) * (1.0 - 0.7 * r);
          float fill = 0.075 + 0.2 * (1.0 - r) * (1.0 - r), glow = 0.13 * exp(-vD.y * 2.6);
          // the sweep: everything he has already "filled", with a bright front running toward you
          float in1 = smoothstep(-wf, wf, vD.w), front = (1.0 - smoothstep(0.05, 0.05 + 1.5 * wf, abs(vD.w))) * step(0.02, vD.w + 0.2);
          float a = (fill + glow + in1 * 0.26) * smoothstep(0.0, 0.1, r);
          a = max(a, max(rim * 0.95, sd * 0.5)); a = max(a, front * 0.75);
          a *= vC.a * 0.92; if (a < 0.012) discard;
          gl_FragColor = vec4(mix(vC.rgb, vec3(1.0), max(rim * 0.22, front * 0.35)) * uL, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const m = FAN.mesh = new THREE.Mesh(geo, mat); m.name = 'guard-sight'; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.visible = false; m.renderOrder = 1; m.matrixAutoUpdate = false; AF.scene.add(m);
    return m;
  };
  AF.on('preloaded', () => {
    const m = build(); if (!AF.stream || !AF.stream.compileAhead) { FAN.ready = true; return; }
    m.visible = true; try { AF.stream.compileAhead(m).then(() => { m.visible = false; FAN.ready = true; }); } catch (e) { AF.warnOnce('sight fan', e); }
  });

  // floor heights under the fans, cached in a small hash of 0.5 m cells per storey (levels and decks don't move)
  const HK = new Int32Array(8192).fill(-1), HV = new Float32Array(8192);
  const floorAt = (x, z, y) => {
    const ix = Math.floor(x * 2), iz = Math.floor(z * 2), iy = Math.floor((y + 0.3) * 0.5) & 63, k = ((ix * 73856093) ^ (iz * 19349663) ^ (iy * 83492791)) | 0, s = k & 8191, key = k === -1 ? 0 : k;
    if (HK[s] !== key) { HK[s] = key; HV[s] = AF.surfaceBelow(ix * 0.5 + 0.25, iz * 0.5 + 0.25, y + 0.9, 2.4); }
    return HV[s];
  };
  // per guard: ring[BINS] measured, cur[BINS] eased, when[BINS]; a = shown strength
  const ringOf = (g) => g.fan || (g.fan = { ring: new Float32Array(BINS).fill(-1), cur: new Float32Array(BINS), when: new Float32Array(BINS).fill(-9), a: 0, lv: 0, sw: 0, rank: 0, x: 0, z: 0, r: 0, see: true, seeT: Math.random(), hot: 0, floor: null, bumps: 0, rough: false });
  FAN.ringOf = ringOf;
  const mod = (i) => ((i % BINS) + BINS) % BINS;
  // how far along (dx, dz) the floor he stands on goes on: a parapet, a stage edge or a stairwell ends the wedge (d = the wall distance)
  const edge = (F, x, y, z, dx, dz, d) => {
    let h = y; for (let s = 1; s < d; s += 0.9) { const f = floorAt(x + dx * s, z + dz * s, h); if (!Number.isFinite(f) || h - f > 1.1) return Math.max(0.4, s - 0.55); if (f - h < 0.35) { if (Math.abs(f - h) > 0.04 && s < 6) F.bumps++; h = f; } }
    return d;
  };
  const look = (g, F, x, y, z, a, r) => { const dx = Math.sin(a), dz = Math.cos(a), d = Math.min(r, AF.rayHit(x, y, z, dx, 0, dz, 0, r)); return F.floor == null ? d : edge(F, x, F.floor, z, dx, dz, d); };
  // re-measure up to n of the oldest directions inside the field of view (all of them the first time)
  const measure = FAN.measure = (g, F, x, y, z, yaw, half, r, n, t) => {
    const i0 = Math.floor((yaw - half) / BIN) - 1, cnt = Math.min(BINS, Math.ceil(half * 2 / BIN) + 3), moved = Math.hypot(x - F.x, z - F.z) > 1.5 || r !== F.r; let done = 0;
    if (moved) { F.x = x; F.z = z; F.r = r; }
    for (let q = 0; q < cnt; q++) if (F.ring[mod(i0 + q)] < 0) { const i = mod(i0 + q), a = i * BIN; F.ring[i] = look(g, F, x, y, z, a, r); F.cur[i] = F.ring[i]; F.when[i] = t; done++; }
    for (; done < n; done++) {
      let best = -1, old = t - 0.09; for (let q = 0; q < cnt; q++) { const i = mod(i0 + q); if (F.when[i] < old) { old = F.when[i]; best = i; } }
      if (best < 0) break; const a = best * BIN; F.ring[best] = look(g, F, x, y, z, a, r); F.when[best] = t;
    }
    FAN.rays += done; return done;
  };
  // clipped sight distance at world angle a (eased, interpolated between the measured directions)
  const depthAt = FAN.depthAt = (F, a) => { const u = a / BIN, i = Math.floor(u), k = u - i, p = F.cur[mod(i)], q = F.cur[mod(i + 1)]; return Math.abs(p - q) > 1.6 ? (k < 0.5 ? p : q) : p + (q - p) * k; };
  const COL = [[0.16, 0.66, 0.78], [1.0, 0.62, 0.08], [1.0, 0.1, 0.07]], LIST = [];
  const byRank = (p, q) => q.fan.rank - p.fan.rank;
  AF.onTick('sight-fan', 431, (dt) => {
    const S = AF.stealth, z = S && S.zone, m = FAN.mesh; FAN.rays = 0; if (!m || !FAN.ready) return;
    const cut = AF.mission && AF.mission.cut && AF.mission.cut.on; LIST.length = 0;
    if (z && !cut) {
      const cam = AF.camera.position, pl = AF.player, scoped = !!(AF.combat && AF.combat.scoped), far = scoped ? 230 : 70, cctv = AF.mode === 'cctv', px = cctv ? cam.x : pl.x, pz = cctv ? cam.z : pl.z, py = cctv ? cam.y - 3 : pl.y;
      for (const g of z.guards) {
        if (!g.a || !g.path) { if (g.fan) g.fan.a = 0; continue; }
        const F = ringOf(g), c = g.a.ctl || g.a, off = g.down || !g.path.enabled, dx = c.x - px, dz = c.z - pz, d = Math.hypot(dx, dz), r = off ? 1 : S.sightRange(g, z);
        // is this one worth showing? within reach, on this storey or in plain view, and more so the more he could see you soon
        if ((F.seeT -= dt) <= 0) { F.seeT = 0.4 + (g.i % 5) * 0.04; F.see = Math.abs(c.y - py) < 2.6 || (Math.hypot(c.x - cam.x, c.z - cam.z) < far + r && AF.segClear(cam.x, cam.y, cam.z, c.x, c.y + 1.9, c.z)); }
        let want = 0;
        if (!off && F.see && d < far + r) {
          const facing = -(dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / (d || 1), near = 1 - AF.smooth(r * 0.8, r + (scoped ? 220 : 26), d), aware = Math.max(g.lv, g.st === 'alert' || g.st === 'combat' ? 1 : g.st === 'patrol' ? 0 : 0.5);
          want = Math.min(1, near * (0.42 + 0.34 * AF.smooth(-0.25, 0.7, facing) + (d < r * 1.3 ? 0.24 : 0)) + aware * 0.6);
          if (g.st === 'combat') want *= S.lostYou(g) ? 0.5 : 0.22;   // once they shoot the wedge says nothing new; while they search it does
          if (want < 0.05) want = 0;
        }
        F.want = want; F.rank = want + F.a * 0.25; if (want > 0 || F.a > 0.01) LIST.push(g);
      }
      if (LIST.length > 1) LIST.sort(byRank);
    }
    let n = 0; const t = AF.clock.t, day = AF.time ? AF.time.day ?? 1 : 1; m.material.uniforms.uL.value = 0.4 + 0.42 * day;
    const budget = AF.MOBILE ? 22 : 48; let left = budget;
    for (let k = 0; k < LIST.length; k++) {
      const g = LIST[k], F = g.fan, c = g.a.ctl || g.a, tgt = k < FAN.max ? F.want : 0; F.a += (tgt - F.a) * (1 - Math.exp(-dt * (tgt > F.a ? 6 : 9)));
      if (F.a < 0.01 || n >= FAN.max) continue;
      const S2 = AF.stealth, r = S2.sightRange(g, z), half = Math.acos(AF.clamp(g.torch ? Math.max(g.fov, g.torch.cone ?? 0.8) : g.fov, -1, 1)), eye = g.torch ? g.torch.eye ?? g.eye : g.eye; if (!(r > 0.5 && half > 0)) continue;
      F.floor = Math.abs(AF.W.groundY(c.x, c.z) - c.y) < 0.13 ? null : c.y; F.bumps = 0;
      const m0 = measure(g, F, c.x, c.y + eye, c.z, c.yaw, half, r, Math.min(left, Math.max(3, Math.ceil(budget / Math.min(LIST.length, FAN.max)))), t); left = Math.max(0, left - m0); if (F.floor != null && m0) F.rough = F.bumps > m0 * 1.2 || (F.rough && F.bumps > m0 * 0.4);
      const e = 1 - Math.exp(-dt * 11); for (let i = 0; i < BINS; i++) if (F.ring[i] >= 0) F.cur[i] += (F.ring[i] - F.cur[i]) * e;
      // awareness: colour and the sweep ease, the front reaches the player as the meter fills
      const hot = g.st === 'alert' || g.st === 'combat' || z.alarm, lv = hot ? 1 : g.lv; F.lv += (lv - F.lv) * (1 - Math.exp(-dt * 8)); F.hot += ((hot ? 1 : 0) - F.hot) * (1 - Math.exp(-dt * 9));
      const q = g.spotT > 0 || g.see ? Math.hypot(g.tgt.x - c.x, g.tgt.z - c.z) : r, sweep = F.lv > 0.03 && g.st !== 'combat' ? F.lv * Math.min(r, Math.max(2, q)) * (hot ? 1.4 : 1) : -1; F.sw += (sweep - F.sw) * (1 - Math.exp(-dt * 10));
      const u = AF.smooth(0.03, 0.4, F.lv), A0 = COL[0], A1 = COL[1], A2 = COL[2], pulse = F.hot > 0.5 ? 0.9 + 0.1 * Math.sin(t * 9) : 1, al = F.a * pulse;
      const cr = AF.lerp(AF.lerp(A0[0], A1[0], u), A2[0], F.hot), cg = AF.lerp(AF.lerp(A0[1], A1[1], u), A2[1], F.hot), cb = AF.lerp(AF.lerp(A0[2], A1[2], u), A2[2], F.hot);
      // the ground: open terrain follows the height map, everything else the floor under each point (never up onto a table or a crate)
      const lift = 0.035 + (FAN.max - n) * 0.006, gy = AF.W.groundY(c.x, c.z), open = Math.abs(gy - c.y) < 0.13, pull = open ? (AF.W.col(c.x, c.z) < 0 ? 0.34 : 0.12) : F.rough ? 0.34 : 0.05; let o = n * NV * ST;
      for (let i = 0; i < NA; i++) {
        const f = i / (NA - 1) * 2 - 1, a = c.yaw + half * f, sx = Math.sin(a), sz = Math.cos(a), dd = Math.max(0.3, depthAt(F, a) - 0.02), side = Math.sin(Math.min(PI / 2, half * (1 - Math.abs(f)))); let hy = c.y;
        for (let j = 0; j < NR; j++) {
          const s = 0.3 + (dd - 0.3) * RAD[j], x = c.x + sx * s, zz = c.z + sz * s;
          if (j) { const h = open ? AF.W.groundY(x, zz) : floorAt(x, zz, hy); if (Number.isFinite(h) && h - hy < 0.12 + 0.3 * (dd * (RAD[j] - RAD[j - 1])) && hy - h < 0.3 + 0.8 * (dd * (RAD[j] - RAD[j - 1]))) hy = h; }
          buf[o] = x; buf[o + 1] = hy + lift; buf[o + 2] = zz; buf[o + 3] = s / r; buf[o + 4] = dd - s + (dd < r - 0.25 ? 0.03 : 0); buf[o + 5] = side * s; buf[o + 6] = F.sw - s; buf[o + 7] = cr; buf[o + 8] = cg; buf[o + 9] = cb; buf[o + 10] = al; buf[o + 11] = pull * Math.min(1, s * 0.5); o += ST;
        }
      }
      n++;
    }
    FAN.shown = n;
    if (n) { ib.clearUpdateRanges(); ib.addUpdateRange(0, n * NV * ST); ib.needsUpdate = true; }
    m.geometry.setDrawRange(0, n * (NA - 1) * (NR - 1) * 6); const v = n > 0; if (m.visible !== v) m.visible = v;
  });

  AF.test('stealth: the sight fan stops at walls, keeps its shape while the guard turns, and eases to changes', () => {
    const ray = AF.rayHit, g = { i: 0 }, F = ringOf(g), r = 12, half = 1.2;
    try {
      // a wall 5 m ahead (z = 5), open to the sides
      AF.rayHit = (x, y, z, dx, dy, dz, t0, t1) => (dz > 1e-6 ? Math.min(t1, 5 / dz) : t1);
      measure(g, F, 0, 1.6, 0, 0, half, r, 0, 10);
      const ahead = Math.abs(depthAt(F, 0) - 5) < 0.02, side = Math.abs(depthAt(F, 0.9) - Math.min(r, 5 / Math.cos(0.9))) < 0.35;
      const before = depthAt(F, 0.3); measure(g, F, 0, 1.6, 0, 0.35, half, r, 8, 10.02); const steady = Math.abs(depthAt(F, 0.3) - before) < 1e-6;
      AF.rayHit = (x, y, z, dx, dy, dz, t0, t1) => t1;   // a door opens: measured at once, drawn only as it eases
      measure(g, F, 0, 1.6, 0, 0, half, r, 999, 11); const eased = Math.abs(depthAt(F, 0) - 5) < 0.02 && F.ring[0] === r;
      return { ok: ahead && side && steady && eased, info: `wall ${ahead}, slant ${side}, turning ${steady}, eased ${eased}` };
    } finally { AF.rayHit = ray; }
  });
}
} catch (e) { AF.partError('80-stealth-view.js', e); }
