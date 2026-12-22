// ================================================================ 73-mission.js
try {
// ===== 73-mission: the objective kit every mission shares (jobs, the gallery, the heist)  (OWNER: player) =====
// AF.mission.blip(id, { x, y, z | at() -> {x,y,z}, kind, label, primary, marker, r, on() }) -> blip; unblip(id). Blips are drawn on the
//   world map and the minimap (clamped to its rim, the primary one with a route line); a blip with `marker` gets the world marker: a
//   ground ring, a dithered light column and a bobbing chevron (one InstancedMesh, one draw for all of them, hidden while unused).
//   The primary blip also gets a distance tag on screen, or an arrow on the screen edge while it's out of view.
// AF.mission.setRoute({ x, z, label } | null) — the player's own destination from the map: it leads the way instead of the primary blip until
//   reached or cleared (AF.mission.way).
// AF.mission.objective(text, title) — one line beside the minimap: the next turn as an icon, the text ({words} in the accent), the distance.
//   bar(id, { label, value, pct, hot } | null) — timer / counter bars, top right.  shard(title, sub, kind, ms) — the big centred title (start | pass | fail | info).
// AF.mission.cut.play({ shots, pose, end, onEnd }) — a letterboxed cutscene (the shot format is documented at CUT below); Space / E /
//   Esc / click / tap skips at once. Plays on each client by itself (co-op: every player sees their own copy); never in ?test.
//   fadeUp(s): the picture comes up from black (after a cutscene or a checkpoint retry moved everything).
{
  const UI = AF.ui, root = document.getElementById('ui'), PI = Math.PI;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const M = AF.mission = { blips: new Map(), primary: null, rev: 0 };
  const css = document.createElement('style');
  css.textContent = `
  #ui #h-obj{display:none;align-items:center;gap:10px;min-height:44px;padding:8px 18px 8px 12px;border-radius:22px;background:var(--glass);font-size:15px;font-weight:600;line-height:1.3;max-width:340px} #ui #h-obj.on{display:flex}
  #ui #h-obj .oi{flex:none;color:var(--accent)} #ui #h-obj .oi .i{width:24px;height:24px} #ui #h-obj em{font-style:normal;color:var(--accent)} #ui #h-obj .ot{display:block;font-size:12px;font-weight:500;color:var(--dim)} #ui #h-obj .ot:empty{display:none}
  #ui #h-obj .om{font-weight:500;color:#dbe5eb} #ui #h-obj.brief .om{display:none}
  #ui #h-obj .og{margin-left:8px;color:#c6d5df;font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap}
  #ui #h-bars{display:flex;flex-direction:column;align-items:flex-end;gap:6px} #ui #h-bars:empty{display:none}
  #ui .tb{display:flex;align-items:center;gap:10px;height:34px;padding:0 14px;border-radius:17px;background:var(--glass)} #ui .tb small{font-size:13px;color:#c6d5df;white-space:nowrap} #ui .tb b{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
  #ui .tb .pb{width:92px;height:5px;border-radius:3px;background:var(--fill2);overflow:hidden} #ui .tb .pb i{display:block;height:100%;width:100%;border-radius:3px;background:var(--accent);transform-origin:0 50%;transition:transform .15s}
  #ui .tb.hot b{color:var(--bad)} #ui .tb.hot .pb i{background:var(--bad)} #ui .tb.ok b{color:var(--ok)} #ui .tb.ok .pb i{background:var(--ok)}
  #ui #h-shard{position:absolute;left:0;right:0;top:26%;z-index:5;padding:22px 20px 24px;text-align:center;pointer-events:none;opacity:0;transition:opacity .5s;background:linear-gradient(90deg,rgba(6,16,24,0),rgba(6,16,24,.8) 26%,rgba(6,16,24,.8) 74%,rgba(6,16,24,0))}
  #ui #h-shard.on{opacity:1} #ui #h-shard h1{margin:0;font-size:clamp(30px,5vw,56px);font-weight:750;letter-spacing:-.03em;line-height:1.05} #ui #h-shard p{margin:8px 0 0;font-size:16px;color:#dbe5eb} #ui #h-shard.pass h1{color:var(--accent)} #ui #h-shard.fail h1{color:var(--bad)}
  #ui #h-edge{position:absolute;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;pointer-events:none;display:none;will-change:transform} #ui #h-edge svg{width:100%;height:100%}
  #ui #h-edge span{position:absolute;left:50%;top:100%;transform:translateX(-50%);font-size:12px;font-weight:700;white-space:nowrap;text-shadow:var(--shade)}
  #ui #h-mdist{position:absolute;left:0;top:0;padding:4px 11px;border-radius:14px;background:var(--glass);font-size:13px;font-weight:700;pointer-events:none;display:none;white-space:nowrap;will-change:transform} #ui #h-mdist b{color:var(--accent);margin-right:6px}
  #ui #h-cut{position:absolute;inset:0;pointer-events:none;display:none;z-index:6} #ui #h-cut.on{display:block} #ui #h-cut .lb{position:absolute;left:0;right:0;height:11.5vh;background:#03080c} #ui #h-cut .t{top:0} #ui #h-cut .b{bottom:0}
  #ui #h-cut .sub{position:absolute;left:50%;bottom:calc(11.5vh + 18px);transform:translateX(-50%);width:min(760px,86vw);text-align:center;font-size:18px;line-height:1.4;text-shadow:var(--shade);opacity:0;transition:opacity .3s} #ui #h-cut .sub.on{opacity:1} #ui #h-cut .sub b{color:var(--accent);margin-right:8px}
  #ui #h-cut .sk{position:absolute;right:var(--sr);bottom:calc(11.5vh + 14px);background:rgba(8,19,28,.6)}
  #ui #h-cut .ti{position:absolute;left:calc(var(--sl) + 8px);top:calc(11.5vh + 18px);font-size:28px;font-weight:750;letter-spacing:-.02em;text-shadow:var(--shade);opacity:0;transition:opacity .8s} #ui #h-cut .ti.on{opacity:1} #ui #h-cut .ti small{display:block;font-size:14px;font-weight:500;letter-spacing:0;color:#dbe5eb;margin-top:2px}
  #ui.cine #h-dlg,#ui.cine .bubble,#ui.photo #h-shard,#ui.paused #h-shard,#ui.mapping #h-shard{display:none!important}
  #ui.touch #h-obj{font-size:14px;max-width:320px} #ui.touch .tb{height:30px;padding:0 12px} #ui.touch .tb b{font-size:14px} #ui.touch .tb .pb{width:70px}
  @media(orientation:portrait){#ui.touch #h-obj{max-width:100%} #ui #h-cut .sub{font-size:16px} #ui #h-shard{top:40%}}`;
  document.head.appendChild(css);
  const h = (tag, id, html) => { const e = document.createElement(tag); e.id = id; if (html) e.innerHTML = html; root.appendChild(e); return e; };
  const objEl = h('div', 'h-obj', '<span class="oi"></span><div><span class="ot"></span><span class="ol"></span><span class="om"></span><span class="og"></span></div>'), shardEl = h('div', 'h-shard', '<h1></h1><p></p>');
  const edgeEl = h('div', 'h-edge', '<svg viewBox="0 0 34 34"><path d="M17 4 29 28 17 22 5 28z" fill="#ffc45c" stroke="#0b1721" stroke-width="2.5" stroke-linejoin="round"/></svg><span></span>');
  const distEl = h('div', 'h-mdist', '<b></b><span></span>'), cutEl = h('div', 'h-cut', '<div class="lb t"></div><div class="lb b"></div><div class="ti"></div><div class="sub"></div>');
  UI.slots.objective.appendChild(objEl); edgeEl.className = 'hud'; distEl.className = 'hud';
  const objI = objEl.firstChild, [objT, objL, objM, objG] = objEl.lastChild.children, edgeArrow = edgeEl.firstChild, edgeTxt = edgeEl.lastChild;
  // the next turn (an icon) and the distance still to go; written only when they change
  const guideSet = (icon, dist) => { if (objI._t !== icon) { objI._t = icon; objI.innerHTML = UI.icon(icon); } if (objG.textContent !== dist) objG.textContent = dist; };
  const mark = (s) => esc(s).replace(/\{([^}]+)\}/g, '<em>$1</em>');
  // what leads the way: the player's own route from the map, else the mission's primary blip
  const lead = () => M.way || M.primary;

  // ---------------------------------------------------------------- objective line + bars + shard
  const OBJ = { text: null, title: null, shown: null, tT: 0, key: '', mT: 0 };
  const paintObj = () => {
    const t = OBJ.text || (M.way ? M.way.label : null); if (t === OBJ.shown) return; OBJ.shown = t; objEl.classList.toggle('on', !!t); if (!t) return;
    // "do this \u2014 and here is how": the how shows for a few seconds, then only the short line stays
    const i = t.indexOf(' \u2014 '), cut = i > 0 && (t.lastIndexOf('{') < i || t.indexOf('{') < i), main = cut ? t.slice(0, i) : t, more = cut ? t.slice(i) : '', key = main + more.replace(/\d+/g, '');
    objL.innerHTML = mark(main); objM.innerHTML = mark(more); if (key !== OBJ.key) { OBJ.key = key; OBJ.mT = 9; objEl.classList.remove('brief'); }
  };
  M.objective = (t, title) => {
    // the distance is the guide's to show, so a line that counts it down never repaints
    t = t ? String(t).replace(/ \u00b7 \d+ m$/, '') : null; title = title || null;
    if (title !== OBJ.title) { OBJ.title = title; objT.textContent = title || ''; OBJ.tT = title ? 4 : 0; }
    OBJ.text = t; paintObj();
  };
  M.way = null;
  M.setRoute = (p) => {
    if (M.way) M.unblip('way'); M.way = null;
    if (p) M.way = M.blip('way', { x: p.x, z: p.z, y: p.y ?? null, label: String(p.label || 'Your route'), kind: 'objective', marker: true });
    GPS.t = 0; GPS.on = false; GPS.pts.length = 0; paintObj();
  };
  const BARS = new Map(), barsEl = () => document.getElementById('h-bars');
  M.bar = (id, o) => {
    let b = BARS.get(id);
    if (!o) { if (b) { b.el.remove(); BARS.delete(id); } return; }
    if (!b) {
      const el = document.createElement('div'); el.className = 'tb'; el.innerHTML = '<small></small><b></b><div class="pb"><i></i></div>';
      const host = barsEl(); if (host) host.appendChild(el);
      b = { el, l: el.firstChild, v: el.children[1], pb: el.lastChild, k: '' }; BARS.set(id, b);
    }
    const key = (o.label || '') + '|' + (o.value ?? '') + '|' + (o.pct ?? '') + '|' + (o.hot ? 1 : o.ok ? 2 : 0);
    if (key === b.k) return; b.k = key;
    b.l.textContent = o.label || ''; b.v.textContent = o.value ?? '';
    const hasPct = o.pct != null; b.pb.style.display = hasPct ? '' : 'none'; b.v.style.display = hasPct && o.value == null ? 'none' : '';
    if (hasPct) b.pb.firstChild.style.transform = 'scaleX(' + AF.clamp(o.pct, 0, 1).toFixed(2) + ')';
    b.el.classList.toggle('hot', !!o.hot); b.el.classList.toggle('ok', !!o.ok);
  };
  M.clearBars = (prefix) => { for (const id of [...BARS.keys()]) if (!prefix || id.startsWith(prefix)) M.bar(id, null); };
  let shardT = 0;
  M.shard = (title, sub, kind = 'start', ms = 4200) => {
    if (CUT.on) return;   // a scene brings its own title
    shardEl.firstChild.textContent = title || ''; shardEl.lastChild.textContent = sub || '';
    shardEl.style.display = ''; shardEl.className = 'on ' + kind; shardT = ms / 1000;
  };
  M.time = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  // ---------------------------------------------------------------- blips
  const COL = { objective: [1, 0.74, 0.12], heist: [1, 0.62, 0.1], pet: [1, 0.45, 0.78], crew: [0.35, 0.82, 1], danger: [1, 0.3, 0.22], shop: [0.55, 0.9, 0.7] };
  const HEX = { objective: '#ffc45c', heist: '#ffc45c', pet: '#ff9fc4', crew: '#8accff', danger: '#ff8d80', shop: '#7edb9f' }, PIN = { objective: 'flag', heist: 'vault', pet: 'paw', crew: 'user', danger: 'warn', shop: 'shop' };
  M.blip = (id, o) => {
    let b = M.blips.get(id);
    if (!b) { b = { id, x: 0, y: null, z: 0, kind: 'objective', label: '', primary: false, marker: false, r: 1.6, at: null, on: null, mx: NaN, mz: NaN }; M.blips.set(id, b); }
    Object.assign(b, o);
    if (b.primary) { for (const q of M.blips.values()) if (q !== b) q.primary = false; M.primary = b; } else if (M.primary === b) M.primary = null;
    M.rev++; if (UI.map) UI.map.revision++;
    return b;
  };
  M.unblip = (id) => { const b = M.blips.get(id); if (!b) return; M.blips.delete(id); if (M.primary === b) M.primary = null; M.rev++; if (UI.map) UI.map.revision++; };
  const pos = (b) => { if (b.at) { const p = b.at(); if (p) { b.x = p.x; b.z = p.z; b.y = p.y ?? b.y; } } return b; };
  const live = (b) => !b.on || b.on();
  // the map: every blip is a pin (74 map.pin) with its label and a card; the minimap pulls the leading ones in to its rim as arrows
  const placeOf = (b) => { const p = b.place || (b.place = { cat: 'mission' }); p.icon = PIN[b.kind] || 'flag'; p.name = b.label || 'Objective'; p.what = b === M.primary && OBJ.text ? OBJ.text.replace(/[{}]/g, '') : ''; p.x = b.x; p.z = b.z; return p; };
  AF.on('ready', () => {
    const map = UI.map; if (!map) return;
    map.overlays.push((g) => {
      const L = lead(); if (L && live(L) && GPS.on) { const f = focusOf(); if (f) drawRoute(g, map.worldToScreen, f.x, f.z, HEX.objective, 5); }
      for (const b of M.blips.values()) { if (!live(b)) continue; pos(b); const p = map.worldToScreen(b.x, b.z); map.pin(g, p.x, p.y, PIN[b.kind] || 'flag', HEX[b.kind] || HEX.objective, b === L ? 16 : 13, placeOf(b)); }
    });
    map.miniOverlays.push((g, to, half) => {
      const L = lead(), R = half - 8;
      if (L && live(L) && GPS.on) { const f = focusOf(); if (f) drawRoute(g, to, f.x, f.z, HEX.objective, 3.5); }
      for (const b of M.blips.values()) {
        if (!live(b)) continue; pos(b); const p = to(b.x, b.z), dx = p.x - half, dy = p.y - half, d = Math.hypot(dx, dy), col = HEX[b.kind] || HEX.objective;
        if (d < R) { map.pin(g, p.x, p.y, half > 50 ? PIN[b.kind] || 'flag' : '', col, half > 50 ? 7.5 : 5); continue; }
        if (b !== L && b.kind !== 'heist') continue;
        g.save(); g.translate(half + dx / d * R, half + dy / d * R); g.rotate(Math.atan2(dy, dx)); g.beginPath(); g.moveTo(7, 0); g.lineTo(-5, -6); g.lineTo(-2, 0); g.lineTo(-5, 6); g.closePath(); g.lineJoin = 'round'; g.strokeStyle = '#0b1721'; g.lineWidth = 3; g.stroke(); g.fillStyle = col; g.fill(); g.restore();
      }
    });
  });

  // ---------------------------------------------------------------- the world marker: ring + light column + chevron, instanced
  const MK = { mesh: null, n: 0, max: 8, mat: null, list: [] };
  const markerGeo = () => {
    const P = [], part = [], v = [], idx = []; const S = 24;
    const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
    // ring (part 0): an annulus 0.82..1 on the ground
    for (let i = 0; i < S; i++) { const a = i / S * PI * 2; P.push(Math.cos(a) * 0.82, 0, Math.sin(a) * 0.82, Math.cos(a), 0, Math.sin(a)); part.push(0, 0); v.push(0, 0); }
    for (let i = 0; i < S; i++) { const j = (i + 1) % S; quad(i * 2, j * 2, j * 2 + 1, i * 2 + 1); }
    // column (part 1): an open cylinder, v 0 at the ground .. 1 at the top
    const c0 = P.length / 3;
    for (let i = 0; i < S; i++) { const a = i / S * PI * 2; P.push(Math.cos(a), 0, Math.sin(a), Math.cos(a), 1, Math.sin(a)); part.push(1, 1); v.push(0, 1); }
    for (let i = 0; i < S; i++) { const j = (i + 1) % S; quad(c0 + i * 2, c0 + i * 2 + 1, c0 + j * 2 + 1, c0 + j * 2); }
    // chevron (part 2): a thick downward arrow, 1 m tall
    const c1 = P.length / 3, A = [[0, 0], [0.55, 0.62], [0.24, 0.62], [0.24, 1], [-0.24, 1], [-0.24, 0.62], [-0.55, 0.62]];
    for (const z of [-0.12, 0.12]) for (const [x, y] of A) { P.push(x, y, z); part.push(2); v.push(0); }
    const n = A.length, tri = [[0, 1, 6], [2, 3, 4], [2, 4, 5]];
    for (const [a, b, c] of tri) { idx.push(c1 + a, c1 + b, c1 + c, c1 + n + a, c1 + n + c, c1 + n + b); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; quad(c1 + i, c1 + n + i, c1 + n + j, c1 + j); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1)); g.setAttribute('aV', new THREE.Float32BufferAttribute(v, 1));
    g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return g;
  };
  AF.onBuild('mission-marker', 881, () => {
    const geo = markerGeo(), iCol = new THREE.InstancedBufferAttribute(new Float32Array(MK.max * 3), 3), iP = new THREE.InstancedBufferAttribute(new Float32Array(MK.max * 4), 4);
    iCol.setUsage(THREE.DynamicDrawUsage); iP.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iCol', iCol); geo.setAttribute('iP', iP);
    MK.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } }, fog: false, side: THREE.DoubleSide,
      vertexShader: 'attribute float aPart; attribute float aV; attribute vec3 iCol; attribute vec4 iP; uniform float uTime; varying vec3 vC; varying float vA; varying float vP;\n'
        + 'void main(){ vec3 p = position; float r = iP.x;\n'
        + ' if (aPart < 0.5) { p.xz *= r; p.y = 0.05; }\n'
        + ' else if (aPart < 1.5) { p.xz *= r * 0.92; p.y *= iP.y; }\n'
        + ' else { float a = uTime * 1.6 + iP.w, c = cos(a), s = sin(a); p.xz = mat2(c, -s, s, c) * p.xz; p *= 0.5 + iP.z * 0.06; p.y += iP.z + sin(uTime * 2.4 + iP.w) * 0.16; }\n'
        + ' vC = iCol; vA = aV; vP = aPart; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0); }',
      fragmentShader: 'varying vec3 vC; varying float vA; varying float vP;\n'
        + 'void main(){ if (vP > 0.5 && vP < 1.5) { float a = (1.0 - vA) * (1.0 - vA) * 0.38; float th = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (a < th) discard; }\n'
        + ' gl_FragColor = vec4(vC * (vP > 1.5 ? 1.5 : vP > 0.5 ? 1.0 : 1.4), 1.0); }',
    });
    const mesh = MK.mesh = new THREE.InstancedMesh(geo, MK.mat, MK.max);
    mesh.name = 'mission-markers'; mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.renderOrder = 1; AF.scene.add(mesh);
    MK.iCol = iCol; MK.iP = iP;
  });
  AF.on('preloaded', () => { const m = MK.mesh; if (!m || !AF.stream.compileAhead) return; m.count = 1; m.visible = true; AF.stream.compileAhead(m).then(() => { m.visible = m.count > 0 && MK.n > 0; }); });
  const M4 = new THREE.Matrix4(), V = new THREE.Vector3();
  const markers = (t) => {
    const mesh = MK.mesh; if (!mesh) return;
    const cam = AF.camera.position; let n = 0;
    for (const b of M.blips.values()) {
      if (!b.marker || !live(b) || n >= MK.max) continue; pos(b);
      const d = Math.hypot(b.x - cam.x, b.z - cam.z); if (d > 1400) continue;
      const y = b.y ?? AF.W.groundY(b.x, b.z), r = Math.max(b.r, d * 0.0055), P = AF.player, there = AF.mode === 'walk' && P ? Math.hypot(b.x - P.x, b.z - P.z) : 99; b.in = there < r + (b.in ? 1.2 : 0.4); if (b.in) continue;   // you are standing in it
      const c = COL[b.kind] || COL.objective;
      M4.makeTranslation(b.x, y, b.z); mesh.setMatrixAt(n, M4);
      MK.iCol.array.set(c, n * 3);
      const ia = MK.iP.array, o = n * 4; ia[o] = r; ia[o + 1] = d > 160 ? 70 : d > 40 ? 26 : 9; ia[o + 2] = b.chev ?? 2.6; ia[o + 3] = n * 1.7;
      n++;
    }
    MK.n = n; mesh.count = n; mesh.visible = n > 0;
    if (n) { mesh.instanceMatrix.needsUpdate = true; MK.iCol.needsUpdate = true; MK.iP.needsUpdate = true; MK.mat.uniforms.uTime.value = t; }
  };
  // the primary blip on screen: a distance tag under it, or an arrow on the screen rim while it's out of view
  // the tag and the arrow slide off the objective chip and the thumb controls
  const TOP = !!AF.touch, K = { x: 0, y: 0 }, keepOff = (x, y) => {
    const W = innerWidth, H = innerHeight, tall = H > W, top = tall ? 196 : 128, dx = x - W + 250, dy = y - H + 230;
    if (!TOP) { if (x < 540 && y > H - 190) y = H - 190; }
    else { if ((tall || x < W * 0.55) && y < top) y = top; if (dy > 0 && (tall || dx > dy)) y = H - 230; else if (dy > 0 && dx > 0) x = W - 250; }
    K.x = x; K.y = y;
  };
  const indicator = () => {
    const b = lead(), title = UI.state && (UI.state.title || UI.state.map), cut = AF.mode === 'cutscene';
    if (!b || !live(b) || title || cut) { if (edgeEl.style.display !== 'none') edgeEl.style.display = 'none'; if (distEl.style.display !== 'none') distEl.style.display = 'none'; return; }
    pos(b);
    const f = AF.mode !== 'aerial' && UI.map && UI.map.focus ? UI.map.focus() : AF.mode === 'drive' && AF.vehicles.player ? AF.vehicles.player : AF.mode === 'fly' && AF.planes.cur ? AF.planes.cur : AF.player;
    const d = f ? Math.hypot(b.x - f.x, b.z - f.z) : 0, dt = d < 3 ? '' : d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km';
    // camera space first: its x / y give the on-screen direction even when the target is behind the camera (where a projected
    // point mirrors or blows up); in front, the projected point and the rim arrow then lie on one ray, so they meet at the rim
    const cam = AF.camera;
    V.set(b.x, (b.y ?? AF.W.groundY(b.x, b.z)) + (b.chev ?? 2.6) + 1.2, b.z).applyMatrix4(cam.matrixWorldInverse);
    const cx = V.x, cy = V.y, cz = V.z, front = cz < -0.05;
    V.applyMatrix4(cam.projectionMatrix);
    const W2 = innerWidth, H2 = innerHeight, rx = W2 / 2 - 46, ry = H2 / 2 - 56;
    const px = (V.x + 1) / 2 * W2, py = (1 - V.y) / 2 * H2, on = front && Math.abs(px - W2 / 2) < rx && Math.abs(py - H2 / 2) < ry;
    if (on) {
      if (edgeEl.style.display !== 'none') edgeEl.style.display = 'none';
      keepOff(Math.round(px), Math.max(44, Math.round(py) - 34)); const { x, y } = K, name = b.label || '';
      if (distEl.firstChild.textContent !== name) distEl.firstChild.textContent = name;
      if (distEl.lastChild.textContent !== dt) distEl.lastChild.textContent = dt;
      const tf = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-100%)'; if (distEl._t !== tf) { distEl._t = tf; distEl.style.transform = tf; }
      if (distEl.style.display !== 'block') distEl.style.display = 'block';
      return;
    }
    if (distEl.style.display !== 'none') distEl.style.display = 'none';
    // screen direction (y down); the further behind the camera, the more it leans to the bottom edge ("turn around, this way"),
    // growing from zero at the camera's side plane so the arrow never jumps
    const dx = cx, dy = -cy + Math.max(0, cz) * 1.5 + 1e-6;
    const a = Math.atan2(dy, dx), k = 1 / Math.max(Math.abs(Math.cos(a)) / rx, Math.abs(Math.sin(a)) / ry);
    keepOff(Math.round(W2 / 2 + Math.cos(a) * k), Math.round(H2 / 2 + Math.sin(a) * k)); const { x, y } = K, tf = 'translate(' + x + 'px,' + y + 'px)', rot = 'rotate(' + Math.round((a + PI / 2) * 180 / PI) + 'deg)';
    if (edgeEl._t !== tf) { edgeEl._t = tf; edgeEl.style.transform = tf; }
    if (edgeArrow._r !== rot) { edgeArrow._r = rot; edgeArrow.style.transform = rot; }
    if (edgeTxt.textContent !== dt) edgeTxt.textContent = dt;
    if (edgeEl.style.display !== 'block') edgeEl.style.display = 'block';
  };

  // ---------------------------------------------------------------- cutscenes ('cutscene' mode)
  // cut.play({ title, sub, shots, pose, end, unarmed, onEnd }). A shot:
  //   cam / look (cam2 / look2: an eased move over the shot) = [x, y, z], or fn(u 0..1, t s, out[3]) for a camera that follows something
  //   vo: a recorded line (it holds the shot until it is over) | cont: the line of the shot before runs on over this cut |
  //   hold: s: leave after exactly s seconds and let the line run on into the next (cont) shot | say: [who, text] a caption, no voice
  //   on: the subject {x, y, z, h} or { of: an actor, h } (h = height of what must stay visible, default a head): the camera is checked against walls, props
  //     and bystanders when the shot starts and swings / lifts / closes in to the nearest clear spot (fixCam)
  //   frame: [x, y] where the subject sits in the picture (-1..1; a third = 0.33) · fit: the narrowest aspect framed in full (portrait
  //     phones widen the lens down to it) · fov · who: the speaker (an AF.npc; gestures while the line runs) · plain: said in person
  //     (no radio filter) · fade: dip through black into this shot (a jump in place or time) · act(): runs once as it starts
  const CUT = M.cut = { on: false, shots: null, i: 0, t: 0, o: null, st: { phase: 0, speed: 0, air: 0, t: 0, land: 0 }, a: new THREE.Vector3(), b: new THREE.Vector3(), skipT: 0, duration: null, fixed: 0, bare: false };
  const cutSub = cutEl.querySelector('.sub'), cutSkip = UI.button('btn pe sk', 'skip', 'Skip', 'Skip'), cutTitle = cutEl.querySelector('.ti'); cutEl.appendChild(cutSkip);
  // the dip to black (location jumps, the way in and out): its own layer over the picture, under the subtitles' text
  const cutFade = document.createElement('div'); cutFade.id = 'h-cutfade'; cutFade.style.cssText = 'position:absolute;inset:0;background:#000;opacity:0;display:none;pointer-events:none;z-index:5'; root.appendChild(cutFade);
  let fadeV = 0, fadeOutT = 0;
  const fadeTo = (v) => { v = Math.round(AF.clamp(v, 0, 1) * 25) / 25; if (v === fadeV) return; fadeV = v; cutFade.style.opacity = v; cutFade.style.display = v > 0 ? 'block' : 'none'; };
  // a short fade-up from black in play (after a cutscene, a checkpoint retry): the caller has already moved everything
  M.fadeUp = (s = 0.35) => { if (AF.TEST) return; fadeOutT = s; CUT.fadeS = s; fadeTo(1); };
  cutSkip.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); CUT.skip(); });
  addEventListener('pointerdown', (e) => { if (CUT.on && e.pointerType === 'touch' && !UI.modalOpen()) CUT.skip(); });
  if (UI.onEscape) UI.onEscape(() => { if (!CUT.on) return false; CUT.skip(true); return true; });
  const ease = (k) => k * k * (3 - 2 * k), P0 = [0, 0, 0], P1 = [0, 0, 0];
  const point = (out, a, b, k, t) => {
    if (typeof a === 'function') { const q = a(k, t, P0) || P0; return out.set(q[0], q[1], q[2]); }
    b = b || a; return out.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
  };
  // subtitles: a long line is shown a sentence or two at a time, each for its share of the recording
  const LINE = { parts: [], ends: [], i: -1, t: 0, len: 0, who: '', on: false };
  const splitLine = (text) => {
    const max = innerWidth < 620 ? 62 : 92, out = [];
    for (const s of String(text).match(/[^.!?]+[.!?\u2026]*["\u201d\u2019]?\s*/g) || [String(text)]) {
      let q = s.trim(); if (!q) continue;
      while (q.length > max) {
        let cut = -1; for (const re of [/[;:,\u2014]\s/g, /\s/g]) { let m, best = 1e9; while ((m = re.exec(q))) { const at = m.index + (re.source[0] === '[' ? 1 : 0), d = Math.abs(at - Math.min(max * 0.8, q.length / 2)); if (at > 18 && at <= max && d < best) { best = d; cut = at; } } if (cut > 0) break; }
        if (cut <= 0) break;
        out.push(q.slice(0, cut).trim()); q = q.slice(cut).trim();
      }
      const last = out[out.length - 1];
      if (last && /[.!?\u2026]$/.test(last) && last.length + q.length < max) out[out.length - 1] = last + ' ' + q; else out.push(q);
    }
    return out;
  };
  const subPaint = (i) => {
    if (i === LINE.i) return; LINE.i = i;
    const text = i >= 0 ? LINE.parts[i] : ''; if (!text) { cutSub.classList.remove('on'); return; }
    cutSub.innerHTML = (LINE.who ? '<b>' + esc(LINE.who) + '</b>' : '') + esc(text); cutSub.classList.add('on');
  };
  const lineStart = (who, text, len) => {
    LINE.who = who || ''; LINE.parts = splitLine(text); LINE.ends.length = 0; LINE.i = -1; LINE.t = 0; LINE.len = len; LINE.on = LINE.parts.length > 0;
    let all = 0, n = 0; for (const p of LINE.parts) all += p.length + 6;
    for (const p of LINE.parts) { n += p.length + 6; LINE.ends.push(n / all * len); }
    subPaint(LINE.on ? 0 : -1);
  };
  const lineTick = (dt) => {
    if (!LINE.on) return; LINE.t += dt;
    if (LINE.t > LINE.len + 0.35) { LINE.on = false; subPaint(-1); return; }
    let i = 0; while (i < LINE.ends.length - 1 && LINE.t > LINE.ends[i]) i++;
    subPaint(i);
  };
  const lineStop = () => { LINE.on = false; subPaint(-1); };
  // ---- a clear camera: nothing solid between the lens and the subject, the lens itself in the open, no bystander in the way
  const FX = { a: 0, k: 1, h: 0 }, SW = [0, 0.2, -0.2, 0.42, -0.42, 0.68, -0.68, 1, -1, 1.4, -1.4, 1.9, -1.9, 2.5, -2.5, 3.1], LIFT = [0, 0.35, 0.8], CLOSE = [1, 0.8, 0.62];
  const swung = (c, s, a, k, h, out) => { const dx = (c[0] - s.x) * k, dz = (c[2] - s.z) * k, ca = Math.cos(a), sa = Math.sin(a); out[0] = s.x + dx * ca - dz * sa; out[1] = s.y + (c[1] - s.y) * k + h; out[2] = s.z + dx * sa + dz * ca; return out; };
  const inWay = (b, c, s, on) => {
    if (!b || b === on || b.hidden || (b.root && b.root.visible === false)) return false;
    const vx = s.x - c[0], vz = s.z - c[2], L2 = vx * vx + vz * vz || 1, bx = b.x - c[0], bz = b.z - c[2];
    if (Math.abs(b.y - s.y) > 3 || bx * bx + bz * bz > 400) return false;
    if (bx * bx + bz * bz < 0.5) return true;
    const u = (bx * vx + bz * vz) / L2; if (u < 0.02 || u > 0.88 || Math.hypot(b.x - s.x, b.z - s.z) < 0.35) return false;
    return Math.hypot(bx - vx * u, bz - vz * u) < 0.36 && c[1] + (s.y - c[1]) * u < b.y + 1.95;
  };
  const camClear = (c, s, sh) => {
    if (AF.boxBlocked(c[0], c[1] - 0.2, c[2], 0.2, 0.4) || !AF.segClear(c[0], c[1], c[2], s.x, s.y, s.z)) return false;
    if (sh.over) return true;
    const q = sh.on.of || sh.on; if (inWay(AF.player, c, s, q)) return false;
    for (const n of AF.npcs || []) if (inWay(n, c, s, q)) return false;
    if (AF.coop && AF.coop.players) for (const r of AF.coop.players.values()) if (r.seen && inWay(r, c, s, q)) return false;
    return true;
  };
  const SUBJ = { x: 0, y: 0, z: 0 }, C1 = [0, 0, 0], C2 = [0, 0, 0];
  const fixCam = (sh) => {
    FX.a = 0; FX.k = 1; FX.h = 0; sh.fx = null;
    if (!sh.on || typeof sh.cam === 'function') return;
    const s = SUBJ, q = sh.on.of || sh.on, c2 = sh.cam2 || null; s.x = q.x; s.y = (q.y || 0) + (sh.on.h ?? 1.55); s.z = q.z;
    if (camClear(sh.cam, s, sh) && (!c2 || camClear(c2, s, sh))) return;
    for (const h of LIFT) for (const k of CLOSE) for (const a of SW) {
      swung(sh.cam, s, a, k, h, C1); if (Math.hypot(C1[0] - s.x, C1[2] - s.z) < 0.95 && k < 1) continue;
      if (!camClear(C1, s, sh)) continue;
      let to = null; if (c2) { swung(c2, s, a, k, h, C2); to = camClear(C2, s, sh) ? C2.slice() : null; }
      sh.fx = { cam: C1.slice(), cam2: to }; CUT.fixed++; return;
    }
  };
  // speech: a small nod and a talking hand, over whatever pose the body has (runs after the NPCs' own animation)
  const gesture = () => {
    // an unarmed scene: hands empty and down, whatever stance the fists or a gun had (77 poses the arms after the mode's update)
    if (CUT.bare) { const h = AF.combat && AF.combat.held, q = AF.player.parts; if (h) h.visible = false; if (q && q.armL) { q.armL.rotation.set(0.03, 0, -0.08); q.armR.rotation.set(0.03, 0, 0.08); if (q.chest) q.chest.rotation.set(0, 0, 0); } }
    const sh = CUT.on && CUT.shots && CUT.shots[CUT.i], w = sh && (sh.who || (sh.cont && CUT.who)); if (!w || !w.parts || !LINE.on) return;
    const P = w.parts, t = LINE.t, k = Math.min(1, t * 3) * Math.min(1, Math.max(0, LINE.len - t) * 3);
    if (P.head) { P.head.rotation.x += Math.sin(t * 5.3) * 0.045 * k; P.head.rotation.z = Math.sin(t * 1.7) * 0.035 * k; }
    if (P.armR && !P.sitting) { P.armR.rotation.x -= (0.5 + 0.3 * Math.sin(t * 2.3)) * k * Math.max(0, Math.sin(t * 0.9 + 0.6)); P.armR.rotation.z += 0.12 * k; }
  };
  CUT.play = (o) => {
    if (AF.TEST || !o || !o.shots || !o.shots.length || !AF.player) { if (o && o.onEnd && !AF.TEST) o.onEnd(false); return false; }
    if (CUT.on) CUT.finish(true);
    CUT.o = o; CUT.shots = o.shots; CUT.i = 0; CUT.t = 0; CUT.duration = null; CUT.skipT = 0.35; CUT.who = null; CUT.fixed = 0;
    AF.setMode('cutscene', o);
    return true;
  };
  CUT.skip = (now) => { if (CUT.on && (now || CUT.skipT <= 0)) CUT.finish(false); };
  CUT.finish = (silent) => {
    if (!CUT.on) return;
    const o = CUT.o; CUT.on = false;
    const P = AF.player, end = (o && o.end) || { x: P.x, y: P.y, z: P.z, yaw: P.yaw };
    if (AF.mode === 'cutscene') AF.setMode('walk', { x: end.x, y: end.y, z: end.z, yaw: end.yaw ?? P.yaw, snap: true });
    if (o && o.onEnd && !silent) o.onEnd(true);
    if (!silent) M.fadeUp(0.3);
  };
  AF.modes.cutscene = {
    enter(o = {}) {
      CUT.on = true; root.classList.add('cine'); cutEl.classList.add('on'); lineStop();
      shardT = 0; shardEl.className = ''; shardEl.style.display = 'none';
      const P = AF.player;
      if (o.pose) P.teleport(o.pose.x, o.pose.y, o.pose.z, o.pose.yaw ?? P.yaw);
      P.setVisible(true); if (P.mesh) { P.mesh.position.set(P.body.x, P.body.y, P.body.z); P.mesh.rotation.set(0, P.yaw, 0); }
      // the body starts from a neutral pose (a gun stance leaves its twist in the shoulders)
      if (P.parts) for (const k of ['armL', 'armR', 'chest', 'head']) if (P.parts[k]) P.parts[k].rotation.set(0, 0, 0);
      CUT.bare = !!o.unarmed;
      AF.interactTarget = null; AF.emit('hud', { speed: null }); AF.emit('hint', '');
      cutTitle.innerHTML = o.title ? esc(o.title) + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') : ''; cutTitle.classList.toggle('on', !!o.title);
      if (AF.input.releaseLock) AF.input.releaseLock();
      fadeOutT = 0; fadeTo(1);
    },
    exit() {
      CUT.on = false; root.classList.remove('cine'); cutEl.classList.remove('on'); lineStop(); cutTitle.classList.remove('on'); fadeTo(0);
      if (CUT.bare && AF.combat && AF.combat.held) AF.combat.held.visible = true; CUT.bare = false;
      if (CUT.focus && AF.stream && AF.stream.focus === CUT.focus) AF.stream.focus = null; CUT.focus = null;
      if (AF.audio && AF.audio.stopVoice) AF.audio.stopVoice();
      CUT.o = CUT.shots = CUT.who = null;
      const cam = AF.camera;
      if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); }
      if (AF.input.requestLock) setTimeout(() => { if (AF.mode === 'walk' && !AF.ui.modalOpen()) AF.input.requestLock(); }, 0);
    },
    update(dt) {
      if (CUT.t === 0 && CUT.duration == null && dt > 0.05) dt = 0.05;   // the first frames may be long: the opening line is never eaten
      CUT.t += dt; CUT.skipT -= dt; lineTick(dt);
      const I = AF.input;
      if (CUT.skipT <= 0 && !UI.modalOpen() && (I.hit('Space') || I.hit('Enter') || I.hit('KeyE') || I.mouse.clicked)) { CUT.skip(); return; }
      let sh;
      while (CUT.on) {
        sh = CUT.shots[CUT.i]; if (!sh) { CUT.finish(false); return; }
        if (CUT.duration == null) {
          if (sh.act) { try { sh.act(); } catch (e) { console.warn('[af] cutscene act', e); } }
          if (!CUT.on || sh !== CUT.shots[CUT.i]) return;
          if (!sh.cont) {
            const line = sh.vo && AF.voLine && AF.voLine(sh.vo), len = sh.vo && AF.audio?.voice ? AF.audio.voice(sh.vo, sh.plain ? { radio: false } : undefined) : 0;
            const say = sh.say || (line && [line[1], line[2]]);
            if (say) lineStart(say[0], say[1], len > 0 ? len : Math.max(1.6, Math.min(sh.d || 3, 1.2 + say[1].length * 0.055))); else lineStop();
            CUT.who = sh.who || null;
          }
          CUT.duration = sh.hold || Math.max(sh.d || 0, LINE.on ? LINE.len - LINE.t + 0.45 : 0);
          if (CUT.i) cutTitle.classList.remove('on');
          fixCam(sh);
          // the next place streams in while this shot runs, so the cut shows it finished
          const nx = CUT.shots.slice(CUT.i + 1).find((q) => q.far); if (nx && AF.stream) { CUT.focus = nx.far; AF.stream.focus = nx.far; } else if (CUT.focus) { if (AF.stream && AF.stream.focus === CUT.focus) AF.stream.focus = null; CUT.focus = null; }
        }
        if (CUT.t < CUT.duration) break;
        CUT.t -= CUT.duration; CUT.duration = null; CUT.i++;
      }
      const u = AF.clamp(CUT.t / CUT.duration, 0, 1), k = ease(u), next = CUT.shots[CUT.i + 1], f = sh.fx;
      fadeTo(Math.max(!CUT.i || sh.fade ? 1 - CUT.t / 0.35 : 0, next && next.fade ? (CUT.t - CUT.duration) / 0.3 + 1 : 0));
      point(CUT.a, f ? f.cam : sh.cam, f ? f.cam2 || null : sh.cam2, typeof sh.cam === 'function' ? u : k, CUT.t); point(CUT.b, sh.look, sh.look2, typeof sh.look === 'function' ? u : k, CUT.t);
      // the lens: a portrait or square screen widens it until `fit` (the shot's narrowest full framing) is covered
      const cam = AF.camera, asp = cam.aspect || innerWidth / innerHeight, base = Math.tan((sh.fov || 42) * PI / 360), fit = sh.fit || 1.25;
      const th = asp < fit ? Math.min(base * fit / asp, 0.8) : base, fov = Math.atan(th) * 360 / PI;
      if (sh.frame) {
        const dx = CUT.b.x - CUT.a.x, dz = CUT.b.z - CUT.a.z, d = CUT.a.distanceTo(CUT.b), l = Math.hypot(dx, dz) || 1, off = sh.frame[0] * (asp < 1 ? 0.35 : 1) * th * asp * d;
        CUT.b.x += dz / l * off; CUT.b.z -= dx / l * off; CUT.b.y -= (sh.frame[1] || 0) * th * d;
      }
      cam.position.copy(CUT.a); cam.up.set(0, 1, 0); cam.lookAt(CUT.b); AF.camTarget.copy(CUT.b);
      if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
      AF.shadowFocus.set(CUT.b.x, 0, CUT.b.z); AF.shadowRadius = 40;
      const P = AF.player, w = sh.who || CUT.who;
      if (P.parts) {
        CUT.st.lookYaw = w ? AF.lerp(CUT.st.lookYaw || 0, AF.clamp(AF.angDiff(P.yaw, Math.atan2(w.x - P.x, w.z - P.z)), -1, 1), 1 - Math.exp(-dt * 5)) : null;
        AF.avatar.animate(P.parts, CUT.st, dt, 0, true);
      }
    },
  };
  AF.on('mode', (name) => { if (name !== 'cutscene' && CUT.on) { CUT.on = false; } if (name !== 'cutscene') { const c = AF.camera; if (c.fov !== 50 && AF.mode !== 'walk') { c.fov = 50; c.updateProjectionMatrix(); } } });

  // ---------------------------------------------------------------- GPS: the primary blip's route along the city's road graph (51 VV.graph)
  // A* over intersections (lanes A -> B, both directions where the road is two-way), recomputed only when the target or the player has
  // moved (<= 2 Hz, never per frame, reused arrays); drawn on the minimap + the map. The objective line shows its next turn and the distance.
  const GPS = M.gps = { pts: [], on: false, tx: NaN, tz: NaN, fx: NaN, fz: NaN, t: 0, line: '', d: 0 };
  let gG = null, gD = null, gF = null, gP = null, gL = null, gOpen = null;
  const nearNode = (N, x, z) => { let b = -1, bd = 1e18; for (let i = 0; i < N.length; i++) { const n = N[i], d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  const route = (fx, fz, tx, tz) => {
    const G = AF.vehicles && AF.vehicles.graph, N = G && G.nodes; GPS.pts.length = 0; GPS.names = GPS.names || []; GPS.names.length = 0;
    if (!N || N.length < 2 || Math.hypot(tx - fx, tz - fz) < 90) return false;
    if (!gG || gG.length !== N.length) { gG = new Float64Array(N.length); gF = new Float64Array(N.length); gP = new Int32Array(N.length); gL = new Array(N.length); gD = new Uint8Array(N.length); gOpen = []; }
    const s = nearNode(N, fx, fz), e = nearNode(N, tx, tz); if (s < 0 || e < 0 || s === e) return false;
    // both ends far from any road: the graph wouldn't help
    if (Math.hypot(N[s].x - fx, N[s].z - fz) > 260 && Math.hypot(N[e].x - tx, N[e].z - tz) > 260) return false;
    gG.fill(Infinity); gD.fill(0); gP.fill(-1); gOpen.length = 0;
    const id = new Map(); for (let i = 0; i < N.length; i++) id.set(N[i], i);
    const h = (i) => Math.hypot(N[i].x - N[e].x, N[i].z - N[e].z);
    gG[s] = 0; gF[s] = h(s); gOpen.push(s);
    let found = false;
    for (let guard = 0; gOpen.length && guard < 20000; guard++) {
      let bi = 0; for (let k = 1; k < gOpen.length; k++) if (gF[gOpen[k]] < gF[gOpen[bi]]) bi = k;
      const c = gOpen[bi]; gOpen[bi] = gOpen[gOpen.length - 1]; gOpen.pop();
      if (c === e) { found = true; break; }
      if (gD[c]) continue; gD[c] = 1;
      for (const lane of N[c].outL) {
        const j = id.get(lane.B); if (j == null || gD[j]) continue;
        const g = gG[c] + (lane.len || Math.hypot(lane.B.x - N[c].x, lane.B.z - N[c].z)) + 4;   // + a little per junction: fewer turns
        if (g < gG[j]) { gG[j] = g; gF[j] = g + h(j); gP[j] = c; gL[j] = lane; gOpen.push(j); }
      }
    }
    if (!found) return false;
    const rev = []; for (let i = e; i !== -1; i = gP[i]) rev.push(i);
    GPS.pts.push(fx, fz); GPS.names.push('');
    for (let k = rev.length - 1; k >= 0; k--) { const n = N[rev[k]]; GPS.pts.push(n.x, n.z); GPS.names.push(gL[rev[k]] ? gL[rev[k]].name || '' : ''); }
    GPS.pts.push(tx, tz); GPS.names.push('');
    return true;
  };
  const fmtD = (d) => (d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km');
  // the next thing to do as an icon: a turn once it is near, straight on until then, a flag where there is no road to follow
  const guidance = (f, b) => {
    const d = Math.hypot(b.x - f.x, b.z - f.z), P = GPS.pts, dist = d < 30 ? '' : fmtD(d);
    if (!GPS.on || P.length < 6) return guideSet('flag', dist);
    let acc = Math.hypot(P[2] - f.x, P[3] - f.z);
    for (let i = 2; i + 5 < P.length && acc < 90; i += 2) {
      const ax = P[i] - P[i - 2], az = P[i + 1] - P[i - 1], bx = P[i + 2] - P[i], bz = P[i + 3] - P[i + 1], la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
      const cr = (ax * bz - az * bx) / (la * lb), dot = (ax * bx + az * bz) / (la * lb);
      if (dot < 0.8) return guideSet(dot < -0.6 ? 'uturn' : cr > 0 ? 'right' : 'left', dist);   // +x east, +z south: a positive cross product is a right turn
      acc += lb;
    }
    guideSet('ahead', dist);
  };
  const focusOf = () => (AF.mode === 'drive' && AF.vehicles.player ? AF.vehicles.player : AF.mode === 'fly' && AF.planes.cur ? AF.planes.cur : AF.player);
  const gpsTick = (dt) => {
    if (OBJ.tT > 0 && (OBJ.tT -= dt) <= 0) objT.textContent = ''; if (OBJ.mT > 0 && (OBJ.mT -= dt) <= 0) objEl.classList.add('brief');
    const b = lead();
    if (!b || !live(b) || AF.mode === 'cutscene') { if (GPS.on) { GPS.on = false; GPS.pts.length = 0; if (UI.map) UI.map.revision++; } guideSet('flag', ''); return; }
    if ((GPS.t -= dt) > 0) return; GPS.t = 0.5;
    pos(b); const f = focusOf(); if (!f) return;
    if (b === M.way && Math.hypot(b.x - f.x, b.z - f.z) < 14) { M.setRoute(null); return; }   // there
    const flying = AF.mode === 'fly' || AF.mode === 'aerial' || AF.mode === 'jetski' || (f.y != null && f.y - AF.W.groundY(f.x, f.z) > 25);
    let off = true; const P = GPS.pts;
    if (GPS.on && P.length >= 4) { const ax = P[0], az = P[1], bx = P[2], bz = P[3], lx = bx - ax, lz = bz - az, l2 = lx * lx + lz * lz || 1, k = AF.clamp(((f.x - ax) * lx + (f.z - az) * lz) / l2, 0, 1); off = Math.hypot(ax + lx * k - f.x, az + lz * k - f.z) > 28 || Math.hypot(f.x - bx, f.z - bz) < 12; }
    const moved = Math.abs(b.x - GPS.tx) + Math.abs(b.z - GPS.tz) > 20;
    if (flying) { if (GPS.on) { GPS.on = false; P.length = 0; if (UI.map) UI.map.revision++; } }
    else if (moved || off || !GPS.on) {
      GPS.tx = b.x; GPS.tz = b.z; GPS.on = route(f.x, f.z, b.x, b.z); if (UI.map) UI.map.revision++;
    } else { P[0] = f.x; P[1] = f.z; }
    guidance(f, b);
  };
  // a polyline of the route through a world -> canvas mapping
  const drawRoute = (g, to, fx, fz, col, w) => {
    const P = GPS.pts; if (!GPS.on || P.length < 4) return false;
    g.strokeStyle = 'rgba(11,23,33,.8)'; g.lineWidth = w + 3; g.lineJoin = 'round'; g.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath(); let p = to(fx, fz); g.moveTo(p.x, p.y);
      for (let i = 2; i < P.length; i += 2) { p = to(P[i], P[i + 1]); g.lineTo(p.x, p.y); }
      g.stroke(); g.strokeStyle = col; g.lineWidth = w;
    }
    return true;
  };
  M.drawRoute = drawRoute;

  // ---------------------------------------------------------------- tick
  let mapT = 0;
  AF.onTick('mission', 948, (dt, t) => {
    if (shardT > 0 && (shardT -= dt) <= 0) shardEl.classList.remove('on');
    if (CUT.on) gesture(); else if (fadeOutT > 0) { fadeOutT -= dt; fadeTo(fadeOutT / (CUT.fadeS || 0.3)); }
    if (!M.blips.size) { gpsTick(dt); if (MK.mesh && MK.mesh.visible) { MK.mesh.visible = false; MK.mesh.count = 0; MK.n = 0; } if (edgeEl.style.display !== 'none' || distEl.style.display !== 'none') indicator(); return; }
    markers(t); indicator(); gpsTick(dt);
    // moving blips (a crewmate's plane, a pet store guide) redraw the minimap at 4 Hz once they've moved a metre
    if ((mapT += dt) > 0.25) { mapT = 0; for (const b of M.blips.values()) { if (!b.at) continue; pos(b); if (Math.abs(b.x - b.mx) + Math.abs(b.z - b.mz) > 1) { b.mx = b.x; b.mz = b.z; if (UI.map) UI.map.revision++; } } }
  });

  AF.test('mission: blips mark the map, the marker instances follow them, bars and objective render', () => {
    const was = new Map(M.blips), prim = M.primary;
    try {
      M.blip('t1', { x: 10, y: 0.5, z: 20, primary: true, marker: true, label: 'Test' }); M.blip('t2', { x: -40, z: 5, kind: 'heist', marker: true });
      markers(0); const n = MK.n;
      M.bar('t-bar', { label: 'Time', value: '0:30' }); M.objective('Go to {the pier}.', 'Test');
      const html = objL.innerHTML, bar = !!document.querySelector('#h-bars .tb');
      M.unblip('t1'); M.unblip('t2'); M.bar('t-bar', null); M.objective(null); markers(0);
      return { ok: n === 2 && MK.n === 0 && /<em>the pier<\/em>/.test(html) && bar && !document.querySelector('#h-bars .tb'), info: 'markers ' + n + ', objective ' + html + ', bar ' + bar };
    } finally { M.blips.clear(); for (const [k, v] of was) M.blips.set(k, v); M.primary = prim; }
  });
}
} catch (e) { AF.partError('73-mission.js', e); }
