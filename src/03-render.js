// ================================================================ 03-render.js
try {
// ===== 03-render: renderer, scene, camera, baseline lights, loop, debug handle  (OWNER: coordinator) =====
{
  const cv = document.getElementById('cv');
  // phones keep MSAA: resolving on tile-based GPUs is nearly free and it beats rendering more pixels (PERF.md §6). With the lite
  // upscaler (61-post) the MSAA lives in its render target, so the 2x canvas skips a second, full-size multisampled framebuffer.
  const liteAA = AF.MOBILE && !AF.SHOT && !AF.Q.has('noupscale') && !AF.Q.has('nopost');
  const R = AF.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: !liteAA, preserveDrawingBuffer: AF.SHOT || AF.TEST, powerPreference: AF.MOBILE ? 'default' : 'high-performance' });
  // Safari runs WebGL in its GPU process: each program-log query is a synchronous round trip
  R.debug.checkShaderErrors = !AF.IOS || AF.TEST || AF.DBG;
  // base pixel ratio in CSS px: the menu's Resolution (AF.GFX.res 0.75/0.9/1) or the tier default (Low 0.8 · Laptop/Balanced 1 · High 1.25),
  // never above devicePixelRatio. Below 1 the browser upscales the canvas (soft + shimmering edges), so Balanced renders at 1 CSS px.
  // ?shot renders at 1 (or ?dpr=N)
  // Use the last committed viewport for the entire frame. Safari can change innerHeight
  // many times before the debounced resize, even while the old canvas is still in use.
  let viewportW = innerWidth || 1280, viewportH = innerHeight || 720;
  const mobileLimit = (pixels) => Math.min(2, Math.sqrt(pixels / (viewportW * viewportH)), 4096 / Math.max(viewportW, viewportH));
  AF.basePR = () => {
    const dpr = devicePixelRatio || 1, G = AF.GFX;
    if (AF.SHOT) return AF.clamp(+AF.Q.get('dpr') || 1, 0.5, 3);
    // G.resH = device pixels on the short side (phones) / tall (desktops), never above the display
    if (G.resH > 0) return AF.clamp(G.resH / (AF.MOBILE ? Math.min(viewportW, viewportH) : viewportH), 0.3, AF.MOBILE ? Math.min(dpr, mobileLimit(1024 * 1024)) : Math.max(1, dpr));
    if (AF.MOBILE) return Math.min(dpr, 1);
    return Math.min(dpr, G.res > 0 ? G.res : G.tier === 'low' ? 0.8 : G.tier === 'high' ? 1 : 1.25);
  };
  R.setPixelRatio(AF.basePR());
  // The scene renders at AF.renderPR() = the base resolution x the dynamic scale AF.drs.k. The targets are allocated once at the base size;
  // k only moves a viewport inside them (61-post), so it can follow the load every half second without a hitch. The canvas keeps the display's
  // resolution (<= 2x CSS px; phones <= 2x the base) and the last pass upscales + sharpens. Size changes go through AF.applyPR().
  AF.upscaleOn = false;
  AF.drs = { k: 1, min: AF.MOBILE ? 0.7 : 0.6, on: !AF.SHOT && !AF.TEST && !AF.Q.has('nodrs'), gpu: 0, cpu: 0 };
  AF.renderPR = () => AF.basePR() * AF.drs.k;
  AF.outputPR = () => { const r = AF.basePR(), d = Math.min(devicePixelRatio || 1, 2); return AF.upscaleOn ? Math.max(r, AF.MOBILE ? Math.min(d, r * 2, mobileLimit(1920 * 1080)) : d) : r; };
  AF.applyPR = () => AF.resize();
  R.outputColorSpace = THREE.SRGBColorSpace;
  R.toneMapping = THREE.CustomToneMapping;   // afTone (02-shade): one curve on every device
  R.toneMappingExposure = 1.0;
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFShadowMap;
  // shadow quality: off / low (half-size maps) / high (tier default). 03-shadow owns the maps
  AF.shadowQ = (() => {
    const SQ = ['off', 'low', 'high'], q = AF.Q.get('shadows'); if (SQ.includes(q)) return q;
    if (!AF.TEST && !AF.SHOT) try { const v = localStorage.getItem('portSolace.shadows'); if (SQ.includes(v)) return v; } catch (e) {}
    return 'high';
  })();
  AF.maxAniso = R.capabilities.getMaxAnisotropy();

  const S = AF.scene = new THREE.Scene();
  S.background = new THREE.Color(0x9cc4e4);
  S.fog = new THREE.Fog(0xbcd3e0, 120, 620);
  const cam = AF.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.08, 2500);
  cam.position.set(-160, 120, 220); cam.lookAt(0, 0, 0);
  S.add(cam);

  // Baseline lights — the atmosphere part (60-atmos.js) takes these over (AF.sun, AF.hemi, AF.amb) and drives them.
  const sun = AF.sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
  sun.position.set(120, 180, 80); sun.castShadow = AF.shadowQ !== 'off';
  sun.shadow.mapSize.set(AF.MOBILE ? 1024 : 4096, AF.MOBILE ? 1024 : 4096);
  const sc = sun.shadow.camera; sc.left = -140; sc.right = 140; sc.top = 140; sc.bottom = -140; sc.near = 1; sc.far = 900;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
  S.add(sun); S.add(sun.target);
  AF.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x6b5a3e, 1.1); S.add(AF.hemi);
  AF.amb = new THREE.AmbientLight(0xffffff, 0.35); S.add(AF.amb);
  // shadow focus: parts set AF.shadowFocus (Vector3) + AF.shadowRadius; 03-shadow aims the moving-caster map with them
  AF.shadowFocus = new THREE.Vector3(); AF.shadowRadius = 140; AF.camTarget = new THREE.Vector3();

  // dynamic near plane (PERF.md §3, locked): 24-bit depth precision is ~ d^2 / (near * 2^24), so a fixed 0.08 m near plane
  // z-fights from ~150 m on Windows (ANGLE / D3D11). On foot / driving 0.1 m; from the air it grows with altitude and the
  // distance to the followed target (plane, orbit centre) up to 6 m.
  const HIGH_MODES = new Set(['fly', 'skydive', 'aerial', 'cine', 'probe', 'ferry-ride', 'photo']);
  AF.onTick('cam-near', 886, () => {
    let n = 0.1;
    if (HIGH_MODES.has(AF.mode) && !(AF.mode === 'fly' && AF.view.fp())) {
      const cp = cam.position; let gy = 0; try { gy = AF.W ? Math.max(0, (AF.W.col(cp.x, cp.z) < 0 && AF.outland ? AF.outland.h(cp.x, cp.z) : AF.W.groundY(cp.x, cp.z)) || 0) : 0; } catch (e) { gy = 0; }
      const alt = cp.y - gy, dT = cp.distanceTo(AF.camTarget);
      n = AF.clamp(Math.min(alt * 0.04, dT > 0.5 ? dT * 0.15 : 6), 0.1, 6);
    }
    if (Math.abs(cam.near - n) > cam.near * 0.04) { cam.near = n; cam.updateProjectionMatrix(); }
  });

  // fallback time-of-day (the atmosphere part replaces AF.timeTick)
  AF.timeTick = (dt) => {
    const T = AF.time; T.hours = T.at();
    const a = (T.hours - 6) / 12 * Math.PI; // 6h sunrise, 18h sunset
    T.sunDir.set(Math.cos(a) * 0.8, Math.max(0.05, Math.sin(a)), 0.45).normalize();
    T.night = AF.smooth(0.15, -0.1, Math.sin(a));
  };
  AF.onTick('time', 5, (dt) => { AF.timeTick(dt); AF.mat.uniforms.uNight.value = AF.time.night; });

  // fallback camera when no mode is active (tests / shots): AF.camPose(pos, target)
  AF.camPose = (px, py, pz, tx, ty, tz) => { cam.position.set(px, py, pz); AF.camTarget.set(tx, ty, tz); cam.lookAt(AF.camTarget); AF.shadowFocus.set(tx, 0, tz); };

  // resize
  AF.resize = () => {
    const w = AF.SHOT ? (+AF.Q.get('w') || 1280) : (innerWidth || 1280), h = AF.SHOT ? (+AF.Q.get('h') || 720) : (innerHeight || 720);
    viewportW = w; viewportH = h;
    const pr = AF.outputPR();
    if (cv.width !== Math.floor(w * pr) || cv.height !== Math.floor(h * pr) || R.getPixelRatio() !== pr) R.setDrawingBufferSize(w, h, pr);
    cam.aspect = w / h; cam.updateProjectionMatrix();
    AF.emit('resize', w, h);
  };
  // phones: Safari's toolbar slides and the keyboard fire bursts of resize events, and each one reallocates the canvas + targets
  let resizeT = 0;
  const queueResize = () => { clearTimeout(resizeT); resizeT = setTimeout(AF.resize, 180); };
  addEventListener('resize', AF.MOBILE ? queueResize : AF.resize);
  if (AF.MOBILE) addEventListener('orientationchange', queueResize);
  AF.resize();

  // render: post part may replace AF.renderFrame
  AF.renderFrame = () => R.render(S, cam);

  const uploadScene = new THREE.Scene(), uploadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2);
  const uploadMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
  const uploadMesh = new THREE.Mesh(new THREE.BufferGeometry(), uploadMaterial);
  uploadMesh.frustumCulled = false; uploadScene.add(uploadMesh);
  uploadCamera.position.set(0, 100000, 0); uploadCamera.lookAt(0, 100000, -1);
  let uploadTarget = null, uploadHead = 0;
  AF.onTick('static-uploads', 875, () => {
    const queue = AF.staticUploadQueue;
    if (!AF.ready || !queue || uploadHead >= queue.length) return;
    if (!uploadTarget) uploadTarget = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
    const previousTarget = R.getRenderTarget(), previousShadow = R.shadowMap.enabled;
    const started = performance.now(); let bytes = 0, count = 0;
    try {
      R.shadowMap.enabled = false; R.setRenderTarget(uploadTarget);
      while (uploadHead < queue.length && count < 8 && bytes < 8 * 1048576 && performance.now() - started < 4) {
        const geo = queue[uploadHead]; queue[uploadHead++] = null;
        if (geo.userData.memDisposed || !geo.attributes.position.array) continue;
        if (geo.userData.packed) bytes += geo.userData.bytes;
        else { for (const attribute of Object.values(geo.attributes)) if (attribute.array) bytes += attribute.array.byteLength; if (geo.index && geo.index.array) bytes += geo.index.array.byteLength; }
        uploadMesh.geometry = geo;
        // Three uploads the entire buffer even for one triangle. Don't transform an
        // entire off-screen neighbourhood just to make the buffer resident.
        const countBefore = geo.drawRange.count;
        geo.drawRange.count = 3;
        try { R.render(uploadScene, uploadCamera); } finally { geo.drawRange.count = countBefore; }
        count++;
      }
    } finally {
      R.setRenderTarget(previousTarget); R.shadowMap.enabled = previousShadow;
    }
    if (uploadHead >= queue.length) {
      queue.length = 0; uploadHead = 0;
      uploadMesh.geometry = null; uploadTarget.dispose(); uploadTarget = null;
    }
  });

  // loop
  let last = performance.now(), fpsAcc = 0, fpsN = 0;
  AF.fps = 60;
  AF.paused = false;
  let graphicsReset = false;
  const graphicsNotice = () => {
    if (document.getElementById('af-graphics-reset')) return;
    const notice = document.createElement('button');
    notice.id = 'af-graphics-reset';
    notice.textContent = 'Graphics were reset by the device \u2014 tap to reload';
    notice.style.cssText = 'position:fixed;left:12px;right:12px;bottom:20px;z-index:2147483647;padding:16px;background:#20252a;color:#fff;border:1px solid #fff;border-radius:4px;font:16px sans-serif;white-space:normal';
    notice.addEventListener('click', () => location.reload());
    document.body.appendChild(notice);
  };
  // iOS drops WebGL contexts and whole pages while the app is in the background. The world cannot be re-uploaded (its CPU copies are
  // released), so the page reloads itself and the player continues where they stood: a small note in sessionStorage, good for 20 minutes.
  const BACK = 'portSolace.back';
  AF.comeBack = {
    note(force) { try { const P = AF.player, q = P && isFinite(P.x) ? P : null; if (!q || !AF.ready || AF.TEST || AF.mode === 'cine' || (!force && !document.hidden)) return; sessionStorage.setItem(BACK, JSON.stringify({ t: Date.now(), x: +q.x.toFixed(2), y: +(q.y + 0.1).toFixed(2), z: +q.z.toFixed(2), yaw: +(q.yaw || 0).toFixed(2), who: AF.playerId || (AF.ui && AF.ui.state && AF.ui.state.pick) || null, hours: +AF.time.hours.toFixed(2), auto: !!force })); } catch (e) { /* storage blocked */ } },
    take() { try { const v = JSON.parse(sessionStorage.getItem(BACK) || 'null'); sessionStorage.removeItem(BACK); return v && v.auto && Date.now() - v.t < 1.2e6 && isFinite(v.x + v.y + v.z) ? v : null; } catch (e) { return null; } },
  };
  const recover = () => {
    let n = 0; try { n = +sessionStorage.getItem('portSolace.resets') || 0; sessionStorage.setItem('portSolace.resets', String(n + 1)); } catch (e) { n = 9; }
    AF.comeBack.note(true); if (n >= 2) { graphicsNotice(); return; }      // a device that keeps failing gets the button, not a loop
    if (!document.hidden) location.reload(); else document.addEventListener('visibilitychange', () => { if (!document.hidden) location.reload(); }, { once: true });
  };
  cv.addEventListener('webglcontextlost', (event) => {
    event.preventDefault(); if (graphicsReset) return; AF.contextLost = true; graphicsReset = true; AF.paused = true; AF.emit('graphics-lost'); recover();
  });
  setTimeout(() => { try { if (!graphicsReset) sessionStorage.removeItem('portSolace.resets'); } catch (e) { /* storage blocked */ } }, 180000);
  // near sun shadows re-render every frame on High, every 2nd on Balanced, every 3rd on Standard + Low (the map stays consistent in between)
  R.shadowMap.autoUpdate = false;
  const lastSF = { x: 0, z: 0 };
  const drawWorld = () => { AF.cull.begin(cam); try { AF.renderFrame(); } finally { AF.cull.end(); } };   // 03-visibility
  // world matrices once per frame, before the scene renders, for visible subtrees only (PERF.md §3): three's own pass also walked
  // every hidden pool / template / far avatar (~4 700 objects recomposed each render, ~1 ms on a fast desktop, 4 ms on a laptop).
  // A hidden subtree is marked stale when its parent moved and catches up the frame it is shown. Objects whose matrixWorld is read
  // while hidden (park pose batches) set userData.liveMatrix. Direct obj.updateMatrixWorld() calls keep three's semantics.
  S.matrixWorldAutoUpdate = false;
  const O3 = THREE.Object3D.prototype.updateMatrixWorld;
  // dirty check (Perf_skill "static transforms"): an auto-updating object whose position / quaternion / scale did not change since
  // the last frame keeps its local matrix, and — unless its parent moved — its world matrix and its whole subtree are left alone. Only
  // ~a tenth of the ~4 800 auto-matrix objects move in a given frame (walkers, cars, rides, the player); the rest were recomposed and
  // re-multiplied every frame. AF.perfStats.upd = ms spent here (accumulated; harnesses reset it), .skip = the check on (default).
  const PS = AF.perfStats = { upd: 0, skip: true, composed: 0 };
  const same = (o) => {
    const p = o.position, q = o.quaternion, s = o.scale; let c = o._trs;
    if (c === undefined) c = o._trs = new Float64Array(10).fill(NaN);
    if (c[0] === p.x && c[1] === p.y && c[2] === p.z && c[3] === q._x && c[4] === q._y && c[5] === q._z && c[6] === q._w && c[7] === s.x && c[8] === s.y && c[9] === s.z) return true;
    c[0] = p.x; c[1] = p.y; c[2] = p.z; c[3] = q._x; c[4] = q._y; c[5] = q._z; c[6] = q._w; c[7] = s.x; c[8] = s.y; c[9] = s.z;
    return false;
  };
  const updWorld = (o, force) => {
    if (o.matrixAutoUpdate && !(PS.skip && same(o))) { o.updateMatrix(); PS.composed++; }
    if (o.matrixWorldNeedsUpdate || force) {
      if (o.parent === null) o.matrixWorld.copy(o.matrix); else o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
      o.matrixWorldNeedsUpdate = false; force = true;
    }
    const ch = o.children;
    for (let i = 0, n = ch.length; i < n; i++) {
      const c = ch[i];
      if (!c.visible && !c.userData.liveMatrix) { if (force) c.matrixWorldNeedsUpdate = true; continue; }
      if (c.matrixWorldAutoUpdate !== true && !force) continue;
      if (c.updateMatrixWorld !== O3) c.updateMatrixWorld(force); else updWorld(c, force);
    }
  };
  AF.updateWorld = () => updWorld(S, false);
  const frame = (rdt) => {
    if (graphicsReset) return;
    // AF.timeScale 0 freezes the world (photo mode); AF.clock.real keeps the wall-clock step for cameras
    const dt = rdt * AF.timeScale, CK = AF.clock;
    CK.real = rdt; CK.dt = dt; CK.t += dt; CK.frame++;
    // world time (01-core): wall clock on the host's timeline; frozen with the world, dt-stepped for deterministic harnesses
    if (dt > 0) CK.w = AF.TEST || AF.SHOT || CK.stepping ? CK.w + dt : AF.wnow();
    for (const h of AF.hooks.tick) {
      try { h.fn(dt, CK.w); }
      catch (e) { if (h.errs++ < 3) console.error('[af] tick ' + h.name + ' threw:', e); if (AF.MOBILE) AF.reportError(e); if (h.errs === 3) AF.errors.push({ part: 'tick:' + h.name, msg: String(e && e.stack || e) }); }
    }
    // near map refresh in Hz, not frames: at the 30 fps cap High + Balanced refresh every frame, Standard + Low every 2nd
    const base = AF.GFX.tier === 'ultra' ? 1 : AF.GFX.tier === 'high' && !AF.GFX.lite && AF.shadowQ !== 'low' ? 2 : 3;
    const every = AF.SHOT || AF.TEST ? 1 : (AF.frameStats && AF.frameStats.capped && AF.fpsCap <= 30 ? Math.ceil(base / 2) : base) * (AF.shadowNear.k > 0.8 ? 2 : 1);
    // a moving subject (car, plane, runner) must never see its own stale shadow: that lag read as jitter on phones
    const sf = AF.shadowFocus, moved = Math.abs(sf.x - lastSF.x) + Math.abs(sf.z - lastSF.z) > 0.05 && AF.mode !== 'aerial' && AF.mode !== 'cine';
    lastSF.x = sf.x; lastSF.z = sf.z;
    if (AF.shadowQ !== 'off' && (moved || AF.clock.frame % every === 0 || AF.shadowDirty)) { R.shadowMap.needsUpdate = true; AF.shadowDirty = false; }
    // behind the loader veil (AF.stream settle) only every 6th frame renders (keeps uploads incremental); the rest goes to streaming.
    // AF.stream.hold: nothing renders while the driver links programs in parallel (01-stream warm)
    const veiled = AF.stream.hold > 0 || (AF.stream.settling && AF.clock.frame % 6 !== 0);
    if (!veiled) try { const t0 = performance.now(); updWorld(S, false); PS.upd += performance.now() - t0; drawWorld(); if (AF.afterFrame) AF.afterFrame(); } catch (e) { AF.warnOnce('render threw', e); if (AF.MOBILE) AF.reportError(e); }
    AF.input.endFrame();
  };
  AF.frame = frame;
  AF.timeScale = 1;
  let lastTick = 0, slot = 0, rafEma = 16.7, rafLast = 0;
  // idle work (PERF.md §2): rAF slots skipped by the fps cap run AF.onIdle hooks (streaming, far builds) for ~60 % of a display
  // interval; 60/Max also gets a token fallback every second frame if no skipped slot ran
  const FS = AF.frameStats = { idleT: -1, idleMs: 0, capped: false, fallback: 0, idleRuns: 0, maxIdleMs: 0 };
  let idleCursor = 0, idleFrame = -1;
  const runIdle = (budget = Math.min(AF.MOBILE ? 4 : 6, rafEma * 0.6)) => {
    const L = AF.hooks.idle; if (!L.length) return;
    const t0 = performance.now(), end = t0 + budget;
    // 1 ms turns round-robin until the slot is used up or no hook has work left (4 passes left most of a slot idle
    // whenever only the streamer was busy)
    for (let pass = 0; pass < 16 && performance.now() < end - 0.2; pass++) {
      let busy = false;
      for (let index = 0; index < L.length; index++) {
        const left = end - performance.now(); if (left < 0.2) break;
        const h = L[idleCursor++ % L.length];
        try { if (h.fn(Math.min(left, 1))) busy = true; }
        catch (e) { if (h.errs++ < 3) console.error('[af] idle ' + h.name + ' threw:', e); }
      }
      if (!busy) break;
    }
    idleFrame = AF.clock.frame; FS.idleRuns++; FS.idleT = AF.clock.t; FS.idleMs = performance.now() - t0; FS.maxIdleMs = Math.max(FS.maxIdleMs, FS.idleMs);
  };
  // FRAME GENERATION (61-post generate): a refresh the cap skips shows the last frame reprojected to where the camera is by now
  const FG = AF.frameGen = { on: !AF.Q.has('nogen'), ok: true, shown: 0 };
  // ---- load governor: GPU ms (timer query, else a fence polled from timeouts) and CPU ms of a frame, sampled every few frames. The
  // resolution scale follows the GPU; on 'auto' the frame cap follows both (AF.gfx.quality)
  const D = AF.drs, gl0 = R.getContext(), TQ = gl0.getExtension('EXT_disjoint_timer_query_webgl2'); let tq = null, tqT = 0, dT = 0, hot = 0, cool = 0, cpu0 = 0, sampleN = 0;
  const gpuSample = (ms) => { if (ms > 0 && ms < 200) D.gpu = D.gpu ? D.gpu + (ms - D.gpu) * 0.25 : ms; };
  const gpuBegin = () => { cpu0 = performance.now(); if (!D.on || tq || ++sampleN % 5) return; if (TQ) { tq = gl0.createQuery(); gl0.beginQuery(TQ.TIME_ELAPSED_EXT, tq); } else if (gl0.fenceSync) tq = 1; };
  const gpuEnd = () => {
    D.cpu += (performance.now() - cpu0 - D.cpu) * 0.1; if (!tq || !D.on) return;
    if (TQ) { if (tqT) return; gl0.endQuery(TQ.TIME_ELAPSED_EXT); tqT = performance.now(); const poll = () => { if (AF.contextLost) return; const done = gl0.getQueryParameter(tq, gl0.QUERY_RESULT_AVAILABLE); if (!done && performance.now() - tqT < 400) { setTimeout(poll, 12); return; } if (done && !gl0.getParameter(TQ.GPU_DISJOINT_EXT)) gpuSample(gl0.getQueryParameter(tq, gl0.QUERY_RESULT) / 1e6); gl0.deleteQuery(tq); tq = null; tqT = 0; }; setTimeout(poll, 12); return; }
    if (tq !== 1) return; const f = gl0.fenceSync(gl0.SYNC_GPU_COMMANDS_COMPLETE, 0), t0 = performance.now(); gl0.flush(); tq = f;
    const poll = () => { if (AF.contextLost) return; if (gl0.getSyncParameter(f, gl0.SYNC_STATUS) !== gl0.SIGNALED && performance.now() - t0 < 200) { setTimeout(poll, 2); return; } gpuSample(performance.now() - t0); gl0.deleteSync(f); tq = null; }; setTimeout(poll, 2);
  };
  const govern = (dt) => {
    if (!D.on || (dT += dt) < 0.5) return; dT = 0; if (AF.stream.loading || AF.stream.traveling || !D.gpu) return;
    const iv = AF.fpsCap > 0 ? 1000 / AF.fpsCap : Math.max(rafEma, 6.9), room = iv * (AF.fpsCap === 30 && FG.on ? 0.55 : 0.82);      // a generated frame needs its share too
    if (D.gpu > room && D.k > D.min) D.k = Math.max(D.min, D.k - (D.gpu > room * 1.3 ? 0.12 : 0.06)); else if (D.gpu < room * 0.68 && D.k < 1) D.k = Math.min(1, D.k + 0.04);
    if (AF.gfx.quality !== 'auto') return;
    // auto: earn 60 fps, fall back to 30 + generated frames when it cannot be held (once a minute at most)
    const busy = Math.max(D.gpu, D.cpu);
    if (AF.fpsCap === 30) { cool = busy < 9.5 && D.k > 0.95 && rafEma < 18 ? cool + 0.5 : 0; if (cool > 6 && !(AF.gfx.demoted > 1)) { cool = 0; AF.fpsCap = 60; } }
    else if (AF.fpsCap === 60) { hot = busy > 15.5 || (AF.fps < 50 && rafEma < 18 && busy > 11) ? hot + 0.5 : Math.max(0, hot - 0.25); if (hot > 3) { hot = 0; AF.gfx.demoted = (AF.gfx.demoted || 0) + 1; AF.fpsCap = 30; } }
  };
  const loop = (now) => {
    requestAnimationFrame(loop);
    if (rafLast) rafEma += (Math.min(50, now - rafLast) - rafEma) * 0.05; rafLast = now;
    if (!AF.ready || AF.paused || graphicsReset || (AF.MOBILE && document.hidden)) { last = now; slot = now; return; }
    const cap = AF.SHOT || AF.TEST ? 0 : AF.fpsCap; FS.capped = cap > 0;
    if (cap > 0) {
      const iv = 1000 / cap;
      if (now - slot < iv - Math.min(4, rafEma * 0.4)) { if (FG.on && FG.ok && now - last < iv * 1.5) FG.shown += AF.post.generate((now - last) / iv) ? 1 : 0; runIdle(); return; }
      slot = now - slot > iv * 2 ? now : slot + iv;
    }
    const dt = Math.min(0.1, (now - last) / 1000); last = now; lastTick = now;
    fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { AF.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
    gpuBegin(); frame(dt); gpuEnd(); govern(dt);
    if (!AF.SHOT && !AF.TEST && AF.clock.frame - idleFrame >= 2) { runIdle(AF.MOBILE ? 1 : 1.5); FS.fallback++; }
  };
  requestAnimationFrame(loop);
  // hidden-tab pump (the Claude browser pane never fires rAF). Only runs while hidden.
  if (!AF.MOBILE) {
    const MC = new MessageChannel(); let pumping = false;
    MC.port1.onmessage = () => {
      if (!document.hidden || AF.SHOT) { pumping = false; return; }
      const n = performance.now();
      if (AF.ready && !AF.paused && n - lastTick > 17) { const dt = Math.min(0.1, (n - lastTick) / 1000); lastTick = n; last = n; frame(dt); if (!AF.TEST && AF.clock.frame - idleFrame >= 2) { runIdle(1.5); FS.fallback++; } }
      MC.port2.postMessage(0);
    };
    const kick = () => { if (document.hidden && !pumping && !AF.SHOT) { pumping = true; MC.port2.postMessage(0); } };
    document.addEventListener('visibilitychange', kick); kick();
  }
  // deterministic stepping for tests / headless shots
  AF.step = (n = 1, dt = 1 / 60) => { const was = AF.paused, ws = AF.clock.stepping; AF.paused = true; AF.clock.stepping = true; try { for (let i = 0; i < n; i++) frame(dt); } finally { AF.paused = was; AF.clock.stepping = ws; } return AF.clock.frame; };
  AF.pause = () => { AF.paused = true; };
  AF.resume = () => { AF.paused = graphicsReset; };
  AF.capture = () => { updWorld(S, false); AF.renderFrame(); return cv.toDataURL('image/png'); };

  // yield between boot stages (setTimeout is clamped to 1 s in hidden tabs)
  AF.yield = () => new Promise((res) => { if (document.hidden) { const mc = new MessageChannel(); mc.port1.onmessage = () => res(); mc.port2.postMessage(0); } else setTimeout(res, 0); });

  window.__af = AF;
}

// ---------------------------------------------------------------- dynamic small-object distance cull (coordinator)
// Small moving meshes (people parts, animals, car bodies, props) beyond AF.CULL.dist are moved to layer 31 (not rendered by
// the camera or the shadow map); beyond AF.CULL.shadow they stop casting shadows. Owners' own .visible toggles still work.
{
  AF.CULL = { dist: 150, shadow: 40, radius: 3.5, list: [], inst: [], frame: 0, stats: { managed: 0, culled: 0, noShadow: 0, emptyInst: 0 } };
  const C = AF.CULL, v = new THREE.Vector3();
  if (AF.MOBILE) { C.dist = 75; C.shadow = 25; }
  const skipNames = new Set(['world', 'outland', 'sky', 'clouds', 'land-horizon']);
  // the scene is walked a slice of objects a frame into the next pair of lists (one walk of ~9 000 objects was a hitch every 90 frames)
  let cur = 0, seen = 0, nl = [], ni = [];
  const note = (o) => {
    seen++;
    if (o.isInstancedMesh && AF.mat.splitInstanced) AF.mat.splitInstanced(o);
    if (o.isInstancedMesh && (o.layers.mask === 1 || o.userData.afEmpty)) { ni.push(o); return; }
    if (!(o.isMesh) || o.isInstancedMesh || o.frustumCulled === false || !o.geometry) return;
    if (o.geometry.userData.positionScale) o.geometry = AF.unpackProp(o.geometry);   // a packed prop source drawn directly
    const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    const s = o.matrixWorld.elements; const sc = Math.max(Math.hypot(s[0], s[1], s[2]), Math.hypot(s[8], s[9], s[10]));
    if (!g.boundingSphere || g.boundingSphere.radius * sc > C.radius) return;
    if (o.userData.afCast === undefined) o.userData.afCast = o.castShadow;
    nl.push(o);
  };
  const collect = (max) => {
    const ch = AF.scene.children; seen = 0;
    while (cur < ch.length && seen < max) { const top = ch[cur++]; if (!skipNames.has(top.name) && !top.isLight && !top.isCamera) top.traverse(note); }
    if (cur < ch.length) return;
    const l = C.list, i = C.inst; C.list = nl; C.inst = ni; nl = l; ni = i; nl.length = ni.length = 0; cur = 0; C.stats.managed = C.list.length;
  };
  // plain voxel-material meshes never displace vertices, so their bounding spheres are exact: parts that opted out of frustum
  // culling (static signs, clocks, swinging props, far ships) get it back. Instanced/points/lines keep their own flags.
  const recull = () => {
    let n = 0;
    for (const top of AF.scene.children) {
      if (!top.isMesh || top.isInstancedMesh || top.frustumCulled || top.material !== AF.mat.voxel || !top.geometry || !top.geometry.attributes.position) continue;
      const g = top.geometry; if (!g.boundingSphere && g.attributes.position.array) g.computeBoundingSphere();
      if (!g.boundingSphere || !isFinite(g.boundingSphere.radius)) continue;
      top.frustumCulled = true; n++;
    }
    C.stats.recull = n;
  };
  let reculled = false;
  AF.onTick('dyn-cull-ready', 884, () => { if (AF.ready && !reculled) { reculled = true; recull(); } });
  AF.onTick('dyn-cull', 885, () => {
    if (!AF.ready) return;
    collect(C.frame++ && !AF.TEST ? 140 : 1e9);
    const cp = AF.camera.position; let culled = 0, ns = 0;
    const L = C.list, n = L.length, part = AF.TEST ? 3 : 5, k = C.frame % part;
    for (let i = k; i < n; i += part) {
      const o = L[i]; v.setFromMatrixPosition(o.matrixWorld);
      const d = v.distanceTo(cp);
      if (d > C.dist) { if (!o.userData.afCulled) { o.userData.afCulled = true; o.layers.set(31); } culled++; }
      else if (o.userData.afCulled) { o.userData.afCulled = false; o.layers.set(0); }
      const cast = o.userData.afCast && d < C.shadow;
      if (o.castShadow !== cast) o.castShadow = cast;
      if (!cast) ns++;
    }
    C.stats.culled = culled * part; C.stats.noShadow = ns * part;
    // empty instanced meshes still cost a draw (and a shadow draw) each: park them on layer 31 until they hold instances
    let empty = 0;
    for (const o of C.inst) {
      const e = o.count === 0;
      if (e !== !!o.userData.afEmpty) { o.userData.afEmpty = e; if (e) o.layers.set(31); else o.layers.set(0); }
      if (e) empty++;
    }
    C.stats.emptyInst = empty;
  });
  // instanced buffers are sized for the worst case (117 k slots, ~5 k used): upload only the live [0, count) slice
  AF.onTick('inst-ranges', 895, () => {
    for (const o of C.inst) {
      const a = o.instanceMatrix, c = o.instanceColor;
      if (a.version !== o.userData.afMV) {
        o.userData.afMV = a.version; a.clearUpdateRanges();
        if (o.count < a.count) a.addUpdateRange(0, Math.max(1, o.count) * 16);
      }
      if (c && c.version !== o.userData.afCV) {
        o.userData.afCV = c.version; c.clearUpdateRanges();
        if (o.count < c.count) c.addUpdateRange(0, Math.max(1, o.count) * 3);
      }
    }
  });
}

// ================================================================ R1: GFX tiers, far shadow cascade, environment reflections, surfaces
{
  const R = AF.renderer, S = AF.scene, cam = AF.camera, G = AF.GFX, U = AF.mat.uniforms;
  AF.gfx = AF.gfx || {};
  AF.gfx.halfFloatTargets = R.capabilities.isWebGL2 ? R.extensions.has('EXT_color_buffer_float') : R.extensions.has('EXT_color_buffer_half_float') && R.extensions.has('OES_texture_half_float') && R.extensions.has('OES_texture_half_float_linear');
  AF.gfx.depthTextures = R.capabilities.isWebGL2 || R.extensions.has('WEBGL_depth_texture');
  // ---------------------------------------------------------------- tier auto-pick (ultra on capable GPUs; low on software / integrated)
  {
    let gpu = '';
    try { const gl = R.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (e) {}
    AF.gfx.gpu = gpu;
    if (!G.forced) {
      // Laptop ('lite') by default on desktop GPUs; phones, tablets and software renderers on Low. Balanced ('high') and High
      // ('ultra') are opt-in from the menu.
      let t = 'lite';
      const saved = (() => { try { return localStorage.getItem('portSolace.gfx'); } catch (e) { return null; } })();
      AF.gfx.integrated = (/intel/i.test(gpu) && !/\barc\b/i.test(gpu)) || /radeon(\(tm\))? (vega \d+ )?graphics|radeon(\(tm\))? \d{3}m\b|apple gpu/i.test(gpu);
      if (AF.gfx.integrated) t = 'lite';
      if (AF.MOBILE || /swiftshader|llvmpipe|software|mali|adreno|powervr/i.test(gpu) || !R.capabilities.isWebGL2 || R.capabilities.maxTextureSize < 8192) t = 'low';
      if (saved && ['low', 'lite', 'high', 'ultra'].includes(saved)) { t = saved; G.auto = false; }
      G.tier = t === 'lite' ? 'high' : t; G.lite = t === 'lite';
    }
  }
  if (AF.MOBILE) { G.tier = 'low'; G.cinema = false; G.auto = false; }
  // per-tier settings. shadow = [near px, near m, far px, far m, moving px, moving m] (03-shadow), lights = lamps lit per pixel indoors,
  // ao = AO taps (0 off), rays = sun shafts.
  // THE LOD TABLE (every system reads AF.LOD, filled from here): regLod/farLod = metres to the 0.5 m coarse / 1 m far region copies,
  // lod = near props, propCull = far props hidden beyond, outland = quadtree split distance per tile size, flora = [mid, near, far]
  // tree LOD distances. Loading runs AF.LOD.prefetch (01-stream) farther out than these display ranges.
  const TIER = {
    ultra: { shadow: [2048, 48, 2048, 300, 2048, 30], msaa: 4, ao: 10, rays: 1, lights: 4, pat: 1, win: 1, regLod: 230, farLod: 420, lod: 110, propCull: 420, outland: 1.7, flora: [120, 320, 900] },
    high: { shadow: [2048, 46, 2048, 240, 1024, 24], msaa: 2, ao: 6, rays: 1, lights: 4, pat: 1, win: 1, regLod: 150, farLod: 300, lod: 76, propCull: 280, outland: 1.35, flora: [90, 240, 760] },
    lite: { shadow: [1536, 42, 1536, 200, 1024, 20], msaa: 0, ao: 0, rays: 0, lights: 3, pat: 1, win: 1, regLod: 118, farLod: 240, lod: 60, propCull: 220, outland: 1.05, flora: [70, 190, 640] },
    low: { shadow: [1024, 36, 1024, 170, 512, 14], msaa: 0, ao: 0, rays: 0, lights: 2, pat: 1, win: 1, regLod: 92, farLod: 190, lod: 46, propCull: 170, outland: 0.85, flora: [48, 140, 460] },
    cinema: { shadow: [4096, 60, 4096, 380, 2048, 34], msaa: 4, ao: 12, rays: 1, lights: 4, pat: 1, win: 1, regLod: 550, farLod: 825, lod: 400, propCull: 2000, outland: 2.5, flora: [225, 600, 1400] },
  };
  AF.gfx.TIER = TIER;
  const mobileTier = { ...TIER.low, shadow: [1024, 34, 1024, 160, 512, 12], win: 1, regLod: 80, farLod: 165, lod: 40, propCull: 150, outland: 0.8, flora: [40, 120, 420] };
  if (AF.MOBILE) TIER.low = mobileTier;
  const cur = AF.gfx.tierCfg = () => AF.MOBILE ? mobileTier : G.cinema ? TIER.cinema : G.lite && G.tier === 'high' ? TIER.lite : (TIER[G.tier] || TIER.ultra);
  const texSeen = new WeakSet();
  const sharpenTextures = () => {     // anisotropic filtering on every mip-mapped texture in the scene (signs, decals, sky cards)
    if (AF.MOBILE) return;
    const a = G.cinema ? AF.maxAniso : Math.min(4, AF.maxAniso);
    AF.scene.traverse((o) => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : null; if (!mats) return;
      for (const m of mats) for (const k of ['map', 'emissiveMap', 'alphaMap']) {
        const t = m[k]; if (!t || !t.isTexture || t.isDataTexture || t.minFilter === THREE.NearestFilter || texSeen.has(t) && t.anisotropy === a) continue;
        texSeen.add(t); if (t.anisotropy !== a) { t.anisotropy = a; t.needsUpdate = true; }
      }
    });
  };
  AF.gfx.sharpenTextures = sharpenTextures;
  const applyTier = () => {
    if (AF.MOBILE) { G.tier = 'low'; G.cinema = false; G.auto = false; }
    const T = cur(), view = AF.lodScale || 1;
    AF.LOD_DIST = (T.lod || 110) * view;
    AF.REGION_LOD = (T.regLod || 130) * view;
    AF.FAR_LOD = (T.farLod || 1e9) * view;
    AF.PROP_CULL = (T.propCull || 900) * view;
    const fl = T.flora, near = Math.min(800, fl[1] * view);
    Object.assign(AF.LOD, { view, props: AF.LOD_DIST, region: AF.REGION_LOD, far: AF.FAR_LOD, cull: AF.PROP_CULL, outland: T.outland * view, floraMid: Math.min(near - 30, fl[0] * view), floraNear: near, floraFar: Math.min(1600, fl[2] * view), prefetch: AF.stream.PREFETCH });
    if (AF.atmos && AF.atmos.setLights) AF.atmos.setLights(T.lights);
    AF.shadowDirty = true;
    if (AF.ready) AF.applyPR(); else R.setPixelRatio(AF.outputPR());
    if (AF.ready) { try { sharpenTextures(); } catch (e) { AF.warnOnce('aniso', e); } }
    U.uPatK.value = T.pat; U.uWinK.value = T.win;
    if (AF.shadow) AF.shadow.apply();
  };
  G.onChange(applyTier);
  // view distance (menu slider, 0.6..2.5 desktop / 1.5 phones): scales region, cluster, prop, outland and flora LOD ranges together
  AF.gfx.setView = (s) => {
    AF.lodScale = AF.clamp(+s || 1, 0.6, AF.MOBILE ? 1.5 : 2.5);
    try { localStorage.setItem('portSolace.lod', String(AF.lodScale)); } catch (e) {}
    applyTier(); if (AF.flora && AF.flora.refresh) AF.flora.refresh();
  };
  AF.gfx.setResH = (h) => {
    G.resH = Math.max(0, Math.round(+h || 0));
    try { localStorage.setItem('portSolace.resH', String(G.resH)); } catch (e) {}
    AF.applyPR();
  };
  // ---------------------------------------------------------------- quality: the one graphics setting (menu)
  // 'auto' picks a tier from the GPU, lets the governor (loop) move the resolution scale and earn 60 fps; the others pin a preset.
  // The finer switches (tier, resolution, view distance, shadows, cap) stay available to harnesses through localStorage / AF.gfx.
  {
    const LS = (k) => { try { return localStorage.getItem('portSolace.' + k); } catch (e) { return null; } };
    const dpr = devicePixelRatio || 1, weak = AF.gfx.integrated || /mali|adreno [1-5]|powervr|swiftshader|software|llvmpipe/i.test(AF.gfx.gpu || '');
    const Q = AF.MOBILE ? {
      auto: { resH: weak ? 480 : 600, fps: 30, lod: 1 }, performance: { resH: 432, fps: 30, lod: 0.8 }, balanced: { resH: 600, fps: 30, lod: 1 }, quality: { resH: 720, fps: 60, lod: 1.25 },
    } : {
      auto: { tier: weak ? 'lite' : 'high', resH: weak ? 720 : 1080, fps: 60, lod: 1 }, performance: { tier: 'low', resH: 720, fps: 60, lod: 0.85 }, balanced: { tier: 'high', resH: 1080, fps: 60, lod: 1 }, quality: { tier: 'ultra', resH: Math.min(1440, Math.round((innerHeight || 1080) * dpr)), fps: 0, lod: 1.15 },
    };
    AF.gfx.presets = Q;
    AF.gfx.setQuality = (q, boot) => {
      if (!Q[q]) q = 'auto'; const p = Q[q]; AF.gfx.quality = q; AF.gfx.demoted = 0;
      if (!boot) { try { localStorage.setItem('portSolace.quality', q); for (const k of ['gfx', 'resH', 'lod', 'fps']) localStorage.removeItem('portSolace.' + k); } catch (e) { /* storage blocked */ } }
      const pin = (k) => (boot ? LS(k) : null);      // explicit developer overrides win at boot
      if (pin('fps') === null) AF.fpsCap = p.fps; if (pin('resH') === null) G.resH = p.resH; if (pin('lod') === null) AF.lodScale = p.lod; AF.drs.k = 1;
      const go = () => { if (p.tier && !G.forced && pin('gfx') === null) G.set(p.tier, 'quality ' + q); applyTier(); if (AF.ready) AF.applyPR(); if (AF.flora && AF.flora.refresh) AF.flora.refresh(); };
      if (boot || !AF.ready || AF.TEST) go(); else AF.stream.regfx(go);
    };
    G.auto = false;
    if (!AF.TEST && !AF.SHOT) AF.gfx.setQuality(LS('quality') || 'auto', true); else AF.gfx.quality = 'fixed';
  }

  applyTier();
  AF.gfx.setShadows = (q) => {
    if (!['off', 'low', 'high'].includes(q) || q === AF.shadowQ) return;
    AF.shadowQ = q; try { localStorage.setItem('portSolace.shadows', q); } catch (e) {}
    applyTier();
  };
  AF.on('ready', () => { try { sharpenTextures(); } catch (e) { AF.warnOnce('aniso', e); } });

  // ---------------------------------------------------------------- per-frame uniforms for the voxel shader
  // engine R2: drifting cloud shadows (AF.cloudShadow.k 0..1 = how much direct sun a cloud blocks; 0 disables; ?noclouds)
  const CS = AF.cloudShadow = { k: AF.Q.has('noclouds') ? 0 : 0.42, speed: 5.5, scale: 1 / 210 };
  AF.onTick('r1-uniforms', 6, (dt) => {
    U.uAfTime.value = AF.clock.t;
    U.uDayK.value = 1 - (AF.time.night || 0) * 0.85;
    const w = AF.wind, sp = CS.speed * CS.scale * dt * (w && w.base != null ? 0.6 + w.base : 1);
    U.uCloudOff.value.x -= (w ? w.x : 0.34) * sp; U.uCloudOff.value.y -= (w ? w.z : -0.94) * sp;
    U.uCloudK.value = CS.k * (1 - (AF.time.night || 0)); U.uCloudScale.value = CS.scale;
    U.uSunW.value.copy(AF.time.sunDir);
  });
  // ---------------------------------------------------------------- auto surfaces for v1 content (patterns, metals, windows)
  AF.onBuild('r1-auto-surfaces', 499, () => {
    const n = AF.PAL.autoSurfaces ? AF.PAL.autoSurfaces() : 0;
    AF.PAL.dirty = true;
    console.log('[af] r1 auto surfaces: ' + n + ' palette entries, tier ' + G.tier + ', gpu ' + (AF.gfx.gpu || '?'));
  });
  // expose for tests / debugging
  AF.gfx.stats = () => ({ tier: G.name, lod: AF.LOD_DIST, pr: R.getPixelRatio(), render: R.domElement.width + 'x' + R.domElement.height, res: G.res, quality: AF.gfx.quality, scale: AF.drs.k, gpuMs: +AF.drs.gpu.toFixed(1), cpuMs: +AF.drs.cpu.toFixed(1), generated: AF.frameGen.shown, shadow: AF.shadow && { near: AF.shadow.near.size, far: AF.shadow.far.size, renders: AF.shadow.renders }, cull: { drawn: AF.cull.drawn, outside: AF.cull.frustum, hidden: AF.cull.hidden }, farLod: AF.world.farStats, autoSurf: AF.PAL.autoCount });
  AF.test('renderer: fps cap, idle streaming and dynamic near plane stay wired (PERF.md)', () => {
    const near = AF.hooks.tick.some((x) => x.name === 'cam-near'), idle = AF.hooks.idle.some((x) => x.name === 'region-stream');
    return { ok: near && idle && [0, 30, 60].includes(AF.fpsCap) && AF.camera.near >= 0.1 - 1e-6, info: 'cap ' + AF.fpsCap + ', near ' + AF.camera.near.toFixed(2) + ', idle hooks ' + AF.hooks.idle.length };
  });
  AF.test('renderer: laptop profile + resolution setting', () => {
    if (AF.MOBILE) return { ok: true, info: 'mobile profile' };
    const was = G.name, wasAuto = G.auto, wasRes = G.res;
    G.set('lite'); AF.renderFrame();
    const P = AF.post, lite = G.tier === 'high' && cur() === TIER.lite && AF.FAR_LOD === TIER.lite.farLod && (!P.enabled || P.sceneRT.samples === 0);
    const prLite = AF.renderPR();
    G.res = 0.75; const pr75 = AF.renderPR();
    G.res = wasRes; G.set(was); G.auto = wasAuto; AF.applyPR();
    const near = (a, b) => Math.abs(a - b) < 1e-3;
    const ok = lite && near(prLite, Math.min(devicePixelRatio || 1, 1)) && near(pr75, Math.min(devicePixelRatio || 1, 0.75)) && G.name === was;
    return { ok, info: 'lite ' + lite + ', pr ' + prLite + ' / 75% ' + pr75 + ', back to ' + G.name + ', gpu integrated ' + !!AF.gfx.integrated };
  });
  AF.test('renderer: mobile GPU budgets stay bounded', () => {
    if (!AF.MOBILE) return { ok: true, info: 'desktop profile' };
    const cfg = cur(), context = R.getContext().getContextAttributes();
    // the canvas may be up to 2x the render (PERF.md §3); one shadowed sun, two cached maps, no HDR chain, few per-pixel lamps
    const ok = R.getPixelRatio() <= Math.min(devicePixelRatio || 1, 2) + 1e-3 && AF.renderPR() <= R.getPixelRatio() + 1e-3 && sunSize() <= 512 && AF.shadow.near.size <= 1024 && AF.shadow.far.size <= 1024 && !G.cinema && G.tier === 'low' && cfg.lights <= 2 && AF.LOD_DIST === mobileTier.lod * AF.lodScale && AF.REGION_LOD === mobileTier.regLod * AF.lodScale && AF.LOD.outland === mobileTier.outland * AF.lodScale;
    return { ok, info: 'pr ' + R.getPixelRatio() + ' (render ' + AF.renderPR().toFixed(2) + '), msaa ' + context.antialias + ', moving shadows ' + sunSize() + ' px, static ' + AF.shadow.near.size + ' + ' + AF.shadow.far.size + ' px, ' + cfg.lights + ' lamps' };
  });
  function sunSize() { return AF.sun.shadow.mapSize.x; }
}

// ---------------------------------------------------------------- engine v2: indoor AO crease + contact shadows under props
// AF.contact = { k, margin, count, ms, mesh } — soft blob shadows (35-40 %, 0.28 m falloff) under every floor-standing
// placeStatic prop that has a ceiling/roof overhead (furniture, counters, shelves, pianos…). One merged decal mesh, built at 505.
// Opt a prop out with geo.userData.noContact = true; ?nocontact disables. Keeps scene alpha (god-ray sky mask) untouched.
{
  const aoOut = [0.42, 0.62, 0.82, 1.0], aoIn = [0.30, 0.50, 0.76, 1.0];
  AF.onTick('engine-ao-indoor', 893, () => {
    const u = AF.mat && AF.mat.uniforms && AF.mat.uniforms.uAO; if (!u) return;
    const k = Math.min(1, Math.max(0, (AF.atmos && AF.atmos.indoor) || 0));
    u.value.set(aoOut[0] + (aoIn[0] - aoOut[0]) * k, aoOut[1] + (aoIn[1] - aoOut[1]) * k, aoOut[2] + (aoIn[2] - aoOut[2]) * k, 1);
  });
  const C = AF.contact = { k: 0.4, margin: 0.28, count: 0, ms: 0, mesh: null };
  AF.onBuild('engine-contact-shadows', 505, () => {
    if (AF.Q.has('nocontact') || !AF.world || !AF.world.props || !AF.W) return;
    const t0 = performance.now(), W = AF.W, OP = AF.PAL.opaque;
    const roofAt = (x, y0, z) => { const bx = W.bx(x), bz = W.bz(z); for (let by = W.by(y0), e = Math.min(W.NY - 1, W.by(y0 + 9)); by <= e; by++) { const c = W.get(bx, by, bz); if (c && OP[c]) return true; } return false; };
    const P = [], L = [], I = []; let n = 0;
    for (const pr of AF.world.props) {
      const g = pr.geo; if (!g || !g.attributes || !g.attributes.position || (g.userData && g.userData.noContact)) continue;
      const bb = g.boundingBox || (g.computeBoundingBox(), g.boundingBox); if (!bb || !isFinite(bb.min.x)) continue;
      let x0 = bb.min.x, z0 = bb.min.z, x1 = bb.max.x, z1 = bb.max.z;
      const r = pr.rot | 0;
      if (r === 1) { const a = x0, b = x1; x0 = z0; x1 = z1; z0 = -b; z1 = -a; }
      else if (r === 2) { const a = x0, b = z0; x0 = -x1; x1 = -a; z0 = -z1; z1 = -b; }
      else if (r === 3) { const a = x0, b = x1; x0 = -z1; x1 = -z0; z0 = a; z1 = b; }
      const w = x1 - x0, d = z1 - z0, h = bb.max.y - bb.min.y;
      if (w < 0.2 || d < 0.2 || w * d > 24 || w > 9 || d > 9 || h < 0.3) continue;
      const cx = pr.x + (x0 + x1) / 2, cz = pr.z + (z0 + z1) / 2, baseY = pr.y + bb.min.y;
      if (!roofAt(cx, baseY + h + 0.3, cz)) continue;
      const fl = AF.surfaceBelow(cx, cz, baseY + 0.26, 1.0);
      if (!(fl > -50) || Math.abs(fl - baseY) > 0.26) continue;
      const hw = w / 2, hd = d / 2, m = C.margin, y = fl + 0.012;
      P.push(cx - hw - m, y, cz - hd - m, cx + hw + m, y, cz - hd - m, cx + hw + m, y, cz + hd + m, cx - hw - m, y, cz + hd + m);
      L.push(-hw - m, -hd - m, hw, hd, hw + m, -hd - m, hw, hd, hw + m, hd + m, hw, hd, -hw - m, hd + m, hw, hd);
      I.push(n, n + 2, n + 1, n, n + 3, n + 2); n += 4;
    }
    C.count = n / 4;
    if (n) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      geo.setAttribute('aLoc', new THREE.Float32BufferAttribute(L, 4));
      geo.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1));
      geo.computeBoundingSphere();
      const mat = new THREE.ShaderMaterial({
        uniforms: { uK: { value: C.k }, uM: { value: C.margin } },
        vertexShader: 'attribute vec4 aLoc; varying vec4 vLoc; void main() { vLoc = aLoc; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform float uK; uniform float uM; varying vec4 vLoc; void main() { vec2 q = abs(vLoc.xy) - vLoc.zw; float o = length(max(q, 0.0)); float a = uK * (1.0 - smoothstep(0.0, uM, o)); if (a < 0.004) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }',
        transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, forceSinglePass: true, fog: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      });
      const mesh = C.mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'contact-shadows'; mesh.renderOrder = 1; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      AF.scene.add(mesh);
      AF.onTick('engine-contact-k', 894, () => { mat.uniforms.uK.value = C.k; mat.uniforms.uM.value = C.margin; mesh.visible = C.k > 0 && !(AF.GFX && AF.GFX.tier === 'low' && C.lowOff); });
    }
    C.ms = Math.round(performance.now() - t0);
    console.log('[af] contact shadows:', C.count, 'props in', C.ms, 'ms (of', AF.world.props.length, 'props)');
  });
}

} catch (e) { AF.partError('03-render.js', e); }

