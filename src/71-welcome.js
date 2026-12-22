// ================================================================ 71-welcome.js
try {
// ===== 71-welcome: the title (pick a friend, Play) and the character studio, both around one live 3D character  (OWNER: ui) =====
// The character is a small studio scene drawn by the main renderer into its own target (tone-mapped like the phone path, 61-post) and laid
// over the finished frame, so there is never a second WebGL context. The same scene renders every portrait and garment thumbnail:
// UI.face(look, crop = 'head') -> <span class="face">, crops: head | body | legs | feet | full; one a frame, cached.
// UI.start() · UI.go(id) · UI.pick() · UI.roster() · UI.showTitle()
{
  const UI = AF.ui, S = UI.state, root = document.getElementById('ui'), { el, svg, button, add, store } = UI, CC = AF.friends;
  const css = `
  #ui #t-title{position:absolute;inset:0;overflow:hidden;pointer-events:auto;touch-action:none;background:linear-gradient(90deg,rgba(6,16,24,.82),rgba(6,16,24,.34) 34%,rgba(6,16,24,0) 52%),linear-gradient(180deg,rgba(6,16,24,.5),rgba(6,16,24,0) 22%,rgba(6,16,24,0) 62%,rgba(6,16,24,.88))}
  #ui #t-title .fade{position:absolute;inset:0;background:var(--bg);opacity:0;pointer-events:none;transition:opacity .5s ease}
  #ui #t-title.out{pointer-events:none;background:none} #ui #t-title.out>:not(.fade){visibility:hidden}
  #ui #t-title .stage{position:absolute;left:32%;right:4%;top:0;bottom:0;cursor:grab;touch-action:none} #ui #t-title .stage:active{cursor:grabbing}
  #ui #t-title header{position:absolute;left:var(--sl);right:var(--sr);top:var(--st);display:flex;align-items:center;justify-content:space-between;pointer-events:none} #ui #t-title header>*{pointer-events:auto}
  #ui #t-title .wm{width:clamp(150px,19vw,236px);margin-left:4px;pointer-events:none}
  #ui #t-title .who{position:absolute;left:calc(var(--sl) + 4px);top:50%;transform:translateY(-58%);width:min(40%,520px);pointer-events:none}
  #ui #t-title .n{display:flex;align-items:center;gap:14px;font-size:clamp(40px,8vw,104px);font-weight:750;letter-spacing:-.035em;line-height:1;overflow-wrap:anywhere} #ui #t-title .tg{margin:8px 0 0 3px;font-size:clamp(15px,1.6vw,20px);color:#dbe5eb;text-shadow:var(--shade)} #ui #t-title .edit{pointer-events:auto}
  #ui #t-title .foot{position:absolute;left:var(--sl);right:var(--sr);bottom:var(--sb);display:flex;align-items:center;justify-content:space-between;gap:20px}
  #ui #t-title .cast{display:flex;gap:8px;min-width:0;margin:-4px;padding:4px;scrollbar-width:none;touch-action:pan-x} #ui #t-title .cast::-webkit-scrollbar{display:none}
  #ui #t-title .cast button{flex:none;width:68px;height:68px;border-radius:20px;background:rgba(18,38,52,.78);overflow:hidden;opacity:.82} #ui #t-title .cast .face{width:100%;height:100%;border-radius:0;background:none}
  #ui #t-title .cast button.on{opacity:1;background:#3b6176;box-shadow:0 0 0 3px var(--accent)} #ui #t-title .cast .new{display:grid;place-items:center}
  #ui #t-title .go{min-width:164px;min-height:60px;border-radius:30px;font-size:19px;font-weight:700} #ui #t-title .go .i{fill:currentColor}
  #ui #t-title .studio{position:absolute;right:var(--sr);top:var(--st);bottom:var(--sb);width:min(400px,46%);display:flex;flex-direction:column;gap:12px;padding:16px;border-radius:var(--r3);background:rgba(11,25,36,.94)}
  #ui #t-title .r1,#ui #t-title .r2{display:flex;gap:8px;flex:none} #ui #t-title .r1 input{flex:1;font-weight:600} #ui #t-title .r2 .btn{flex:1} #ui #t-title .r1 input:user-invalid{border-color:var(--bad)}
  #ui #t-title .tabs{display:flex;flex:none;padding:3px;border-radius:25px;background:var(--fill)} #ui #t-title .tabs button{display:grid;place-items:center;flex:1;height:44px;border-radius:22px;color:var(--dim)} #ui #t-title .tabs button[aria-selected=true]{background:var(--ink);color:#0f1d28}
  #ui #t-title .opts{flex:1;min-height:0;margin:-4px;padding:4px} #ui #t-title .ths{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:8px} #ui #t-title .ths+.sws,#ui #t-title .sws+.ths{margin-top:16px}
  #ui #t-title .ths button{aspect-ratio:1;border-radius:var(--r2);background:var(--fill);overflow:hidden} #ui #t-title .ths .face{width:100%;height:100%;border-radius:0;background:none} #ui #t-title [aria-pressed=true]{box-shadow:0 0 0 3px var(--accent)}
  #ui #t-title .sws{display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:6px 0} #ui #t-title .sws button{justify-self:center;width:44px;height:44px;border:4px solid transparent;border-radius:50%;background-clip:padding-box} #ui #t-title .sws [aria-pressed=true]{border-color:var(--accent);box-shadow:inset 0 0 0 3px #10212e}
  #ui #t-title.make{background:linear-gradient(180deg,rgba(6,16,24,.3),rgba(6,16,24,0) 30%,rgba(6,16,24,0) 60%,rgba(6,16,24,.6))}
  #ui #t-title.make .who,#ui #t-title.make .foot,#ui #t-title.make header{display:none} #ui #t-title.make .stage{left:2%;right:min(424px,48%);bottom:0}
  @media(orientation:portrait){
    #ui #t-title{background:linear-gradient(180deg,rgba(6,16,24,.62),rgba(6,16,24,0) 18%,rgba(6,16,24,0) 48%,rgba(6,16,24,.92) 80%)}
    #ui #t-title .stage{left:0;right:0;top:calc(var(--st) + 34px);bottom:300px} #ui #t-title .who{top:auto;bottom:calc(var(--sb) + 178px);transform:none;width:auto;right:var(--sr)} #ui #t-title .n{font-size:clamp(40px,13vw,80px)}
    #ui #t-title .foot{flex-direction:column;align-items:stretch;gap:18px} #ui #t-title .cast{margin:-4px calc(-1*var(--sr)) -4px calc(-1*var(--sl));padding:4px var(--sr) 4px var(--sl)} #ui #t-title .go{min-height:58px}
    #ui #t-title .studio{left:0;right:0;top:auto;bottom:0;width:auto;height:min(54%,460px);padding:16px var(--sr) var(--sb) var(--sl);border-radius:var(--r3) var(--r3) 0 0} #ui #t-title.make .stage{left:0;right:0;top:calc(var(--st) + 52px);bottom:min(54%,460px)}
    #ui #t-title .studio .r1{position:fixed;left:var(--sl);right:var(--sr);top:var(--st)} #ui #t-title .studio .r1>*{background:rgba(11,25,36,.9)}
  }
  @media(max-height:520px) and (orientation:landscape){
    #ui #t-title .stage{left:30%;right:2%;bottom:0} #ui #t-title .cast button{width:56px;height:56px;border-radius:17px} #ui #t-title .go{min-width:132px;min-height:52px} #ui #t-title .n{font-size:min(17vh,64px)} #ui #t-title .who{transform:translateY(-66%)}
    #ui #t-title .studio{gap:8px;padding:12px;width:min(440px,54%)} #ui #t-title.make .stage{right:min(464px,56%);top:4px}
  }`;
  document.head.append(el('style', '', css));

  // ------------------------------------------------------------------ the studio scene
  const PV = { scene: null, cam: null, disc: null, P: null, look: null, st: { phase: 0, speed: 0, air: 0, t: 0, land: 0 }, yaw: 0.3, spin: 0, drag: null, pop: 1, aspect: 0, rect: null, canvasRect: null, size: new THREE.Vector2(), rt: null, blit: null, y: 1.02, d: 4.7, ty: 1.02, td: 4.7 };
  const CROP = { full: [1.02, 4.7], head: [1.56, 2.35], body: [1.14, 2.9], legs: [0.52, 2.9], feet: [0.26, 2.3] };
  const target = (w, h, name) => {
    const gl2 = AF.renderer.capabilities.isWebGL2, t = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, samples: gl2 ? 4 : 0 });
    t.texture.colorSpace = THREE.SRGBColorSpace; if (gl2) t.texture.internalFormat = 'RGBA8'; t.texture.name = name; t.isXRRenderTarget = true; return t;
  };
  const init = () => {
    if (PV.scene) return;
    const sc = PV.scene = new THREE.Scene(), light = (c, k, x, y, z) => { const l = new THREE.DirectionalLight(c, k); l.position.set(x, y, z); sc.add(l); };
    sc.add(new THREE.HemisphereLight(0xfff3e0, 0x2c4356, 1.7)); light(0xffeccd, 2.7, 2.4, 3.6, 3.6); light(0x8fc8ff, 2, -3, 2.6, -3);
    PV.disc = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.07, 12), new THREE.MeshStandardMaterial({ color: 0x16303f, roughness: 0.5, metalness: 0.2 })); PV.disc.position.y = -0.036; sc.add(PV.disc);
    PV.cam = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  };
  const aim = (y, d) => { PV.cam.position.set(0, y + 0.12, d); PV.cam.lookAt(0, y, 0); };
  // the voxel shader (02-shade) ignores scene lights and reads the shared world uniforms: swap in the studio's own sun and ambient, no
  // shadows, lamps, clouds or night, for the length of a draw (harmless where those uniforms don't exist)
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z), v4 = () => new THREE.Vector4(0, 0, 0, 0), RIG = {
    uSunW: v3(0.43, 0.58, 0.69), uSunC: new THREE.Color(1.35, 1.2, 1.02), uAmb: [v3(0.62, 0.58, 0.54), v3(0.46, 0.6, 0.78), v3(0.85, 0.84, 0.8), v3(0.24, 0.27, 0.32), v3(0.6, 0.58, 0.56), v3(0.4, 0.55, 0.74)],
    uIndoor: v4(), uShB0: v4(), uShB1: v4(), uShBD: v4(), uLGB: v4(), uPLN: 0, uCloudK: 0, uNight: 0 }, HELD = {};
  const rig = (on) => { const U = AF.mat.uniforms; if (!U || !U.uAmb) return false; for (const k in RIG) if (U[k]) { if (on) { HELD[k] = U[k].value; U[k].value = RIG[k]; } else U[k].value = HELD[k]; } return true; };
  // run fn with the renderer in studio state, then put everything back
  const studio = (fn) => {
    const R = AF.renderer, rt = R.getRenderTarget(), sc = R.getScissorTest(), ac = R.autoClear, tm = R.toneMapping, ex = R.toneMappingExposure, ca = R.getClearAlpha();
    try { R.setScissorTest(false); R.autoClear = false; R.setClearAlpha(0); if (rig(true)) R.toneMappingExposure = 0.85; else { R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.15; } fn(R); }
    finally { rig(false); R.setScissorTest(sc); R.autoClear = ac; R.setClearAlpha(ca); R.toneMapping = tm; R.toneMappingExposure = ex; R.setRenderTarget(rt); }
  };

  // ------------------------------------------------------------------ portraits + thumbnails
  const N = 144, FACE = { cache: new Map(), queue: [], rt: null, px: null, cv: null };
  const paintFace = (img, look, crop = 'head') => {
    const key = crop + JSON.stringify(look); img._face = key;
    const hit = FACE.cache.get(key); if (hit) { if (img.src !== hit) img.src = hit; } else FACE.queue.push({ img, key, look: JSON.parse(JSON.stringify(look)), crop });
  };
  UI.face = (look, crop) => { const img = el('img'); img.alt = ''; img.draggable = false; paintFace(img, look, crop); return el('span', 'face', img); };
  const renderFace = (q) => {
    init();
    if (!FACE.rt) { FACE.rt = target(N, N, 'af.face'); FACE.px = new Uint8Array(N * N * 4); FACE.cv = document.createElement('canvas'); FACE.cv.width = FACE.cv.height = N; }
    const P = AF.avatar.build(q.look), [y, d] = CROP[q.crop], cam = PV.cam;
    P.root.scale.setScalar(1); P.root.rotation.y = q.crop === 'head' ? 0.42 : 0.3; AF.avatar.animate(P, { phase: 0, speed: 0, air: 0, t: 0, land: 0 }, 0.016, 0, true);
    if (PV.P) PV.P.root.visible = false; PV.disc.visible = false; PV.scene.add(P.root); cam.aspect = 1; cam.fov = 22; cam.updateProjectionMatrix(); aim(y, d);
    try {
      studio((R) => { R.setRenderTarget(FACE.rt); R.clear(true, true, false); R.render(PV.scene, cam); R.readRenderTargetPixels(FACE.rt, 0, 0, N, N, FACE.px); });
      const g = FACE.cv.getContext('2d'), im = g.createImageData(N, N), row = N * 4;
      for (let i = 0; i < N; i++) im.data.set(FACE.px.subarray(i * row, i * row + row), (N - 1 - i) * row);
      g.putImageData(im, 0, 0); if (FACE.cache.size > 160) FACE.cache.delete(FACE.cache.keys().next().value); FACE.cache.set(q.key, FACE.cv.toDataURL());
    } finally { PV.scene.remove(P.root); AF.avatar.release(P); if (PV.P) PV.P.root.visible = true; PV.disc.visible = true; cam.fov = 28; PV.aspect = 0; }
  };
  const faceStep = () => {
    let q; do q = FACE.queue.shift(); while (q && q.img._face !== q.key);
    if (!q) return;
    try { if (!FACE.cache.has(q.key)) renderFace(q); q.img.src = FACE.cache.get(q.key); } catch (e) { AF.warnOnce('portrait', e); FACE.queue.length = 0; }
  };

  // ------------------------------------------------------------------ DOM
  const nameEl = el('span'), tagEl = el('div', 'tg'), edit = button('ibtn glass edit', 'edit', 'Edit character'), cast = el('div', 'cast scroll'), go = button('btn primary go', 'play', '', 'Play'), stage = el('div', 'stage'), fade = el('div', 'fade'), head = el('header');
  head.innerHTML = '<svg class="wm" viewBox="0 0 243 26" role="img" aria-label="Port Solace"><use href="#wordmark"/></svg>';
  const title = add('div', 't-title', '', [stage, head, el('div', 'who', [el('div', 'n', [nameEl, edit]), tagEl]), el('div', 'foot', [cast, go]), fade]);
  title.setAttribute('role', 'dialog'); title.setAttribute('aria-label', 'Choose your character'); UI.slots.title = head;
  const roster = UI.roster = () => CC.cast.slice().sort((a, b) => a.name.localeCompare(b.name)).concat(CC.custom.filter((c) => c.name));
  const lookOf = (c) => AF.save.looks[c.id] || c.look;
  let draft = null;

  // ------------------------------------------------------------------ the live character
  const measure = () => { PV.rect = stage.getBoundingClientRect(); PV.canvasRect = AF.renderer.domElement.getBoundingClientRect(); };
  addEventListener('resize', measure);
  { const ro = new ResizeObserver(measure); ro.observe(stage); ro.observe(AF.renderer.domElement); }
  stage.addEventListener('pointerdown', (e) => { PV.drag = { x: e.clientX, yaw: PV.yaw, id: e.pointerId }; PV.spin = 0; try { stage.setPointerCapture(e.pointerId); } catch (er) { /* synthetic */ } });
  stage.addEventListener('pointermove', (e) => { const D = PV.drag; if (!D || D.id !== e.pointerId) return; const y = D.yaw + (e.clientX - D.x) * 0.011; PV.spin = AF.clamp((y - PV.yaw) * 30, -12, 12); PV.yaw = y; });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(t, () => { PV.drag = null; });
  const present = (look) => {
    PV.look = look; if (!AF.avatar) return; init();
    if (PV.P) { PV.scene.remove(PV.P.root); AF.avatar.release(PV.P); }
    PV.P = AF.avatar.build(look); PV.P.h0 = PV.P.root.scale.x; PV.scene.add(PV.P.root); PV.pop = draft ? 0.7 : 0;
  };
  AF.onTick('ui-preview', 946, (dt) => {
    if (!S.title) return;
    const I = AF.input;
    if (!draft && !UI.typing()) { if (I.hit('ArrowRight') || I.hit('KeyD')) step(1); if (I.hit('ArrowLeft') || I.hit('KeyA')) step(-1); }
    if (!PV.P && PV.look) present(PV.look);
    if (!PV.P) return;
    // let go and the turn runs out, then the character eases back to face you
    if (!PV.drag) { PV.yaw += PV.spin * dt; PV.spin *= Math.exp(-dt * 3); if (!draft && Math.abs(PV.spin) < 0.4) PV.yaw += AF.angDiff(PV.yaw, Math.sin(PV.st.t * 0.4) * 0.35) * Math.min(1, dt * 0.8); }
    PV.pop = Math.min(1, PV.pop + dt * 4);
    PV.P.root.scale.setScalar(PV.P.h0 * (0.92 + 0.08 * (1 - (1 - PV.pop) ** 3))); PV.P.root.rotation.y = PV.yaw;
    const k = 1 - Math.exp(-dt * 6); PV.y += (PV.ty - PV.y) * k; PV.d += (PV.td - PV.d) * k;
    AF.avatar.animate(PV.P, PV.st, Math.min(dt, 0.05), 0, true);
  });
  const overlay = () => {
    const quad = (fs, u) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 1, 0, 1, 1, 0, -1, -1, 0, 1, -1, 0]), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 2)); g.setIndex([0, 2, 1, 2, 3, 1]);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: fs })); m.frustumCulled = false; return m;
    };
    // the harbour steps back behind the character: a navy veil, thinnest in a pool of light around them
    const veil = quad('varying vec2 vUv; uniform vec2 uC; uniform float uA; void main(){ vec2 d = (vUv - uC) * vec2(uA, 1.0); float a = mix(0.22, 0.66, smoothstep(0.1, 0.95, length(d))); gl_FragColor = vec4(vec3(0.03, 0.075, 0.115) * a, a); }', { uC: { value: new THREE.Vector2(0.5, 0.5) }, uA: { value: 1 } });
    const fig = quad('varying vec2 vUv; uniform sampler2D tMap; void main(){ gl_FragColor = texture2D(tMap, vUv); }', { tMap: { value: null } });
    const sc = new THREE.Scene(); fig.renderOrder = 1; sc.add(veil, fig);
    return { sc, cam: new THREE.Camera(), pos: fig.geometry.attributes.position, fig: fig.material.uniforms, veil: veil.material.uniforms };
  };
  AF.afterFrame = () => {
    if (FACE.queue.length && AF.avatar) faceStep();
    if (!S.title || !PV.P) return;
    if (!PV.rect) measure();
    const R = AF.renderer, cr = PV.canvasRect, r = PV.rect, Z = PV.size; R.getSize(Z);
    const k = Z.x / (cr.width || 1), w = r.width * k, h = r.height * k; if (w < 2 || h < 2) return;
    const x = (r.left - cr.left) * k, y = (r.top - cr.top) * k, pr = R.getPixelRatio(), W = Math.max(1, Math.round(w * pr)), H = Math.max(1, Math.round(h * pr));
    if (PV.aspect !== w / h) { PV.aspect = PV.cam.aspect = w / h; PV.cam.updateProjectionMatrix(); }
    if (!PV.rt) PV.rt = target(W, H, 'af.title.preview'); else if (PV.rt.width !== W || PV.rt.height !== H) PV.rt.setSize(W, H);
    aim(PV.y, PV.d * Math.max(1, 0.62 / PV.aspect));   // a narrow stage backs off so the shoulders always fit
    const B = PV.blit || (PV.blit = overlay()), X0 = x / Z.x * 2 - 1, X1 = (x + w) / Z.x * 2 - 1, Y0 = 1 - y / Z.y * 2, Y1 = 1 - (y + h) / Z.y * 2, p = B.pos.array;
    if (p[0] !== X0 || p[1] !== Y0 || p[3] !== X1 || p[7] !== Y1) { p[0] = p[6] = X0; p[3] = p[9] = X1; p[1] = p[4] = Y0; p[7] = p[10] = Y1; B.pos.needsUpdate = true; }
    B.fig.tMap.value = PV.rt.texture; B.veil.uC.value.set((X0 + X1) / 4 + 0.5, (Y0 + Y1) / 4 + 0.52); B.veil.uA.value = Z.x / Z.y;
    studio(() => { R.setRenderTarget(PV.rt); R.clear(true, true, false); R.render(PV.scene, PV.cam); R.setRenderTarget(null); R.render(B.sc, B.cam); });
    if (AF.post) AF.post.valid = false;   // a generated in-between frame (61-post) would show the harbour without the character
  };
  const dismiss = () => {
    if (PV.rt) { PV.rt.dispose(); PV.rt = null; }
    if (PV.P) { PV.scene.remove(PV.P.root); AF.avatar.release(PV.P); PV.P = null; }
    if (PV.blit) PV.blit.fig.tMap.value = null;
  };

  // ------------------------------------------------------------------ choosing
  const select = (id) => {
    const c = CC.byId[id]; if (!c?.name || draft) return;
    S.pick = id; nameEl.textContent = c.name; tagEl.textContent = c.custom ? 'Your character' : c.tag; edit.classList.toggle('hide', !c.custom);
    for (const b of cast.children) {
      const on = b.dataset.id === id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      if (on && cast.scrollWidth > cast.clientWidth) { const x = b.offsetLeft - cast.offsetLeft; if (x < cast.scrollLeft + 70 || x > cast.scrollLeft + cast.clientWidth - 150) cast.scrollTo({ left: x - cast.clientWidth / 2 + 34, behavior: 'smooth' }); }
    }
    PV.yaw = -0.5; PV.spin = 0; present(lookOf(c));
    const h = CC.homeOf(id); if (h) { HOME.x = h.spawn.x; HOME.z = h.spawn.z; }
  };
  const step = (d) => { const R = roster(); if (R.length) select(R[(Math.max(0, R.findIndex((c) => c.id === S.pick)) + d + R.length) % R.length].id); };
  const free = () => CC.custom.find((c) => !c.name);
  const build = (id) => {
    const R = roster();
    cast.replaceChildren(...R.map((c) => { const b = button('', '', c.name, UI.face(lookOf(c))); b.dataset.id = c.id; return b; }), free() ? button('new', 'plus', 'Create a character') : '');
    const last = store('friend'); select(id || (R.some((c) => c.id === last) ? last : R[0].id));
  };
  cast.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { if (b.dataset.id) select(b.dataset.id); else openStudio(free()); } });

  // ------------------------------------------------------------------ the studio: icon tabs, a rendered thumbnail for every style, a swatch for
  // every colour, a die for all of it. Rows: 'th' pick one, 'tg' toggles, 'sw' colours: [kind, values, on(look, v), set(look, v), crop, labels]
  const SKIN = [0x603929, 0x7d4a2c, 0x925735, 0xc68a5e, 0xd9a07a, 0xe9b48c, 0xf3c6a2, 0xffd8b6], HAIR = [0x191416, 0x3a2418, 0x6b4226, 0xb05530, 0xe8bc74, 0xdcdde1, 0x6753ad, 0x2f7f86, 0xd0567f];
  const CLOTH = [0x1d1d20, 0x4a4e56, 0xf2eee2, 0x213348, 0x2f5a9a, 0x3aa0ff, 0x20867c, 0x2f7a4a, 0xefb349, 0xf7931a, 0xbd423f, 0xff5fae, 0x9773c6, 0x8a5a36];
  const HAIRS = ['short', 'fade', 'spiky', 'messy', 'long', 'wavy', 'bun', 'pony'], TOPS = ['tee', 'hoodie', 'cardigan', 'shirt', 'vest', 'dress'], LEGS = ['jeans', 'joggers', 'shorts', 'skirt'], EXTRAS = ['cap', 'straw', 'glasses', 'headphones', 'chain', 'bow', 'guitar'];
  // a hat, one accessory and glasses combine; tapping one again takes it off
  const slotOf = (v) => (v === 'cap' || v === 'straw' ? 'hat' : v === 'glasses' ? 'glasses' : 'extra'), worn = (L, v) => (v === 'glasses' ? L.glasses != null : L[slotOf(v)] === v);
  const wear = (L, v) => { const s = slotOf(v); if (worn(L, v)) { delete L[s]; return; } L[s] = s === 'glasses' ? 0x2a2a2e : v; if (s === 'hat') L.hatCol = v === 'straw' ? 0xe8c86a : L.top.col; };
  const TABS = {
    skin: { icon: 'user', name: 'Skin', cam: 'head', rows: [['sw', SKIN, (L, v) => L.skin === v, (L, v) => { L.skin = v; }], ['th', [false, true], (L, v) => !!L.female === v, (L, v) => { if (v) L.female = true; else delete L.female; }, 'body', ['Broad build', 'Slim build']]] },
    hair: { icon: 'scissors', name: 'Hair', cam: 'head', rows: [['th', HAIRS, (L, v) => (L.hairStyle || 'short') === v, (L, v) => { L.hairStyle = v; }, 'head'], ['sw', HAIR, (L, v) => L.hair === v, (L, v) => { L.hair = v; if (L.beard != null) L.beard = v; }], ['tg', ['beard'], (L) => L.beard != null, (L) => { if (L.beard != null) delete L.beard; else L.beard = L.hair; }, 'head']] },
    top: { icon: 'shirt', name: 'Top', cam: 'body', rows: [['th', TOPS, (L, v) => L.top.style === v, (L, v) => { L.top.style = v; }, 'body'], ['sw', CLOTH, (L, v) => L.top.col === v, (L, v) => { L.top.col = v; }]] },
    bottom: { icon: 'trousers', name: 'Bottoms', cam: 'legs', rows: [['th', LEGS, (L, v) => L.bottom.style === v, (L, v) => { L.bottom.style = v; }, 'legs'], ['sw', CLOTH, (L, v) => L.bottom.col === v, (L, v) => { L.bottom.col = v; }]] },
    shoes: { icon: 'shoe', name: 'Shoes', cam: 'feet', rows: [['sw', CLOTH, (L, v) => L.shoe === v, (L, v) => { L.shoe = v; }]] },
    extra: { icon: 'hat', name: 'Accessories', cam: 'full', rows: [['tg', EXTRAS, worn, wear, 'head']] },
  };
  const form = el('form', 'studio hide'), nameIn = el('input'), dice = button('ibtn', 'dice', 'Surprise me'), tabs = el('div', 'tabs'), opts = el('div', 'opts scroll'), cancel = button('btn', '', '', 'Cancel'), save = button('btn primary', 'check', '', 'Save');
  Object.assign(nameIn, { placeholder: 'Name', maxLength: 14, required: true, autocomplete: 'off', spellcheck: false, enterKeyHint: 'done' }); nameIn.setAttribute('aria-label', 'Character name'); save.type = 'submit'; tabs.setAttribute('role', 'tablist');
  for (const k in TABS) { const b = button('', TABS[k].icon, TABS[k].name); b.setAttribute('role', 'tab'); b.dataset.k = k; tabs.append(b); }
  form.append(el('div', 'r1', [nameIn, dice]), tabs, opts, el('div', 'r2', [cancel, save])); title.insertBefore(form, fade);
  // marks what is on; every thumbnail shows the current look with that one thing changed
  const paint = () => {
    for (const b of opts.querySelectorAll('button')) {
      const { row, v } = b._o, on = row[2](draft.look, v); b.setAttribute('aria-pressed', on);
      if (row[0] === 'sw') continue;
      const L = JSON.parse(JSON.stringify(draft.look)); if (row[0] === 'th' || !on) row[3](L, v); paintFace(b._img, L, v === 'chain' || v === 'guitar' ? 'body' : row[4]);
    }
  };
  const openTab = (k) => {
    for (const b of tabs.children) b.setAttribute('aria-selected', b.dataset.k === k);
    [PV.ty, PV.td] = CROP[TABS[k].cam]; if (TABS[k].cam !== 'full') PV.td *= 1.3;
    opts.replaceChildren(...TABS[k].rows.map((row) => el('div', row[0] === 'sw' ? 'sws' : 'ths', row[1].map((v, i) => {
      const b = button('', '', row[5] ? row[5][i] : row[0] === 'sw' ? TABS[k].name + ' colour ' + (i + 1) : v); b._o = { row, v };
      if (row[0] === 'sw') b.style.backgroundColor = '#' + v.toString(16).padStart(6, '0'); else { b._img = el('img'); b._img.alt = ''; b.append(el('span', 'face', b._img)); }
      return b;
    }))));
    opts.scrollTop = 0; paint();
  };
  const openStudio = (slot) => {
    if (!slot) return;
    const src = CC.byId[S.pick]; draft = { slot, look: AF.net.cleanLook(slot.name ? slot.look : src.look, src.look) };
    title.classList.add('make'); form.classList.remove('hide'); nameIn.value = slot.name; nameIn.setCustomValidity(''); PV.yaw = 0.25; PV.spin = 0; openTab('skin'); present(draft.look);
  };
  const closeStudio = (id) => { draft = null; title.classList.remove('make'); form.classList.add('hide'); [PV.ty, PV.td] = CROP.full; nameIn.blur(); build(id); };
  const any = (a) => a[(Math.random() * a.length) | 0];
  const shuffle = () => {
    const L = draft.look, f = Math.random() < 0.5; for (const k of ['female', 'beard', 'hat', 'extra', 'glasses', 'bangs']) delete L[k]; if (f) L.female = true;
    Object.assign(L, { skin: any(SKIN), hair: any(HAIR), hairStyle: any(f ? HAIRS.slice(4) : HAIRS.slice(0, 4)), height: 0.94 + Math.random() * 0.12, shoe: any(CLOTH), top: { style: any(f ? TOPS : TOPS.slice(0, 5)), col: any(CLOTH), col2: any(CLOTH) }, bottom: { style: any(f ? LEGS : LEGS.slice(0, 3)), col: any(CLOTH) } });
    if (!f && Math.random() < 0.3) L.beard = L.hair;
    for (const v of EXTRAS) if (Math.random() < 0.16 && L[slotOf(v)] == null) wear(L, v);
  };
  edit.addEventListener('click', () => openStudio(CC.byId[S.pick]));
  tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) openTab(b.dataset.k); });
  opts.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { b._o.row[3](draft.look, b._o.v); present(draft.look); paint(); } });
  dice.addEventListener('click', () => { shuffle(); present(draft.look); paint(); PV.spin = 5; });
  cancel.addEventListener('click', () => closeStudio(S.pick));
  nameIn.addEventListener('input', () => nameIn.setCustomValidity(''));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = nameIn.value.trim(), { slot, look } = draft;
    if (!CC.validName(name) || roster().some((c) => c !== slot && c.name.toLowerCase() === name.toLowerCase())) { nameIn.setCustomValidity('Pick a unique name that starts with a letter or number.'); nameIn.reportValidity(); return; }
    slot.name = name; slot.look = look; AF.save.custom ??= {}; AF.save.custom[slot.id] = { name, look }; delete AF.save.looks[slot.id];
    if (!AF.saveNow()) UI.notify({ text: 'Storage is blocked, so this character lasts until you close the page.', kind: 'warn' });
    closeStudio(slot.id);
  });
  UI.onEscape(() => { if (!S.title || !draft) return false; closeStudio(S.pick); return true; });

  // ------------------------------------------------------------------ playing
  const start = UI.start = () => {
    if (!AF.ready || !S.pick || !S.title || draft) return;
    S.title = false; root.classList.remove('titling');
    // a navy veil over the cut, lifting once the first frame at home is up
    fade.style.transition = 'none'; fade.style.opacity = 1; title.classList.add('out');
    requestAnimationFrame(() => requestAnimationFrame(() => { fade.style.transition = ''; fade.style.opacity = 0; })); setTimeout(() => { if (!S.title) title.style.display = 'none'; }, 900);
    dismiss(); if (AF.touch) UI.fullscreen();
    AF.input.requestLock(); CC.play(S.pick);
    if (!store('hello')) { store('hello', '1'); if (AF.touch) UI.notify({ icon: 'look', text: 'Drag the right side to look around' }, 6000); else UI.help('[E] Use  [M] Map  [Esc] Menu', 7000); }
  };
  go.addEventListener('click', start);
  UI.pick = () => S.pick;
  UI.go = (id) => { if (id) select(id); start(); };
  addEventListener('keydown', (e) => { if (S.title && (e.code === 'Enter' || e.code === 'Space') && !e.repeat && !/INPUT|BUTTON/.test(e.target.tagName) && !root.querySelector('.sheet.open')) start(); });
  UI.showTitle = () => { S.title = true; root.classList.add('titling'); title.style.display = ''; title.classList.remove('out'); build(S.pick); AF.input.releaseLock(); UI.toggleMenu(false); UI.closeDialogue(); AF.setMode('cine'); };
  root.classList.add('titling');
  AF.onBuild('ui', 830, () => build());

  // ---- behind the character: one slow drift across the harbour, never a cut. Once the view is built the streamers work on the chosen
  // friend's street (AF.stream.focus), so pressing Play lands on finished ground
  const HOME = { x: 0, z: 0 };
  {
    const A = [-150, 13, 330], B = [-40, 10, 352], LA = [40, 26, 0], LB = [70, 24, 0], p = new THREE.Vector3(), q = new THREE.Vector3(); let t = 0, since = 0;
    const mix = (v, a, b, k) => v.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
    AF.modes.cine = {
      enter() { since = 0; }, exit() { if (AF.stream.focus === HOME) AF.stream.focus = null; },
      update(dt) {
        t += Math.min(dt, 0.1); const k = 0.5 - 0.5 * Math.cos(t * Math.PI / 60), cam = AF.camera; mix(p, A, B, k); mix(q, LA, LB, k);
        cam.position.copy(p); cam.up.set(0, 1, 0); cam.lookAt(q); AF.camTarget.copy(q); AF.shadowFocus.set(q.x, 0, q.z); AF.shadowRadius = 90;
        if (AF.preloaded && !AF.stream.loading && (since += dt) > 1.5) AF.stream.focus = HOME;
      },
    };
    AF.onTick('title-cine', 149, () => { if (S.title && AF.ready && !AF.TEST && !AF.SHOT && (!AF.mode || AF.mode === 'aerial')) AF.setMode('cine'); });
  }

  AF.test('ui: title preview uses the main renderer', () => {
    const extra = title.querySelectorAll('canvas').length, has = !!(PV.P && PV.P.root.parent === PV.scene);
    if (S.title && has) { measure(); AF.afterFrame(); }
    const pr = AF.renderer.getPixelRatio(), r = PV.rect, rt = PV.rt;
    // a portrait is lit by the studio, whatever the hour outside
    renderFace({ key: 'test', look: AF.friends.cast[0].look, crop: 'head' }); FACE.cache.delete('test'); let lum = 0, n = 0; for (let i = 0; i < FACE.px.length; i += 4) if (FACE.px[i + 3] > 200) { lum += FACE.px[i] + FACE.px[i + 1] + FACE.px[i + 2]; n++; } lum /= n * 3 || 1;
    const sized = !S.title || !has || !r || r.width < 2 || !!(rt && Math.abs(rt.width - r.width * pr) <= 1 && Math.abs(rt.height - r.height * pr) <= 1);
    return { ok: extra === 0 && (!S.title || has) && sized && lum > 60, info: 'portrait brightness ' + lum.toFixed(0) + ', stage canvases ' + extra + ', title ' + (S.title ? 'open, avatar ' + has + ', target ' + (rt ? rt.width + 'x' + rt.height + ' @' + pr.toFixed(2) : 'none') : 'closed') };
  });
  AF.test('ui: the studio saves a custom character into its slot and one quality preset drives the graphics', () => {
    const slot = free(), was = S.pick, open = S.title, q0 = store('quality'), set0 = AF.gfx.setQuality; if (!slot) return { ok: true, info: 'every slot taken' };
    const submit = (v) => { nameIn.setCustomValidity(''); nameIn.value = v; form.dispatchEvent(new Event('submit', { cancelable: true })); };
    let got = '', saved = false, bad = false;
    try {
      S.title = true; openStudio(slot); shuffle(); submit('<b>x'); bad = !slot.name && !!draft;
      submit('Zed'); saved = slot.name === 'Zed' && AF.save.custom[slot.id].look.top.style === slot.look.top.style && !!AF.net.cleanLook(slot.look, null) && S.pick === slot.id;
      AF.gfx.setQuality = (q) => { got = q; }; UI.setQuality('balanced');
    } finally {
      if (set0) AF.gfx.setQuality = set0; else delete AF.gfx.setQuality; store('quality', q0); if (draft) closeStudio(was);
      slot.name = ''; if (AF.save.custom) delete AF.save.custom[slot.id]; AF.saveNow(); build(was); S.title = open; if (!open) dismiss();
    }
    return { ok: saved && bad && got === 'balanced', info: `saved ${saved}, bad name refused ${bad}, preset ${got}` };
  });
}
} catch (e) { AF.partError('71-welcome.js', e); }
