// ================================================================ 72-touch.js
try {
// ===== 72-touch: phone + tablet controls  (OWNER: ui) =====
// Left thumb: a stick that appears where it lands (push past the rim to run). Right thumb: one big button that always does what fits the
//   moment, at most two small ones beside it, everything else behind the dots; the free area is the look pad (and holding FIRE looks too).
//   In a plane the big button's place is taken by the throttle slider. Pinch zooms from the sky.
// Everything feeds AF.input (keys, stick, mouse deltas), so the modes don't care. AF.touchUI { sync(), buttons(), utils() }.
{
  if (AF.touch) {
    const UI = AF.ui, I = AF.input, root = document.getElementById('ui'), cv = document.getElementById('cv'), { el, add, button, icon } = UI;
    document.head.append(el('style', '', `
      #ui .stk{position:absolute;left:0;top:0;width:116px;height:116px;margin:-58px 0 0 -58px;border-radius:50%;background:rgba(8,19,28,.34);box-shadow:inset 0 0 0 2px rgba(244,247,248,.34);opacity:0;pointer-events:none;will-change:transform}
      #ui .stk i{position:absolute;left:33px;top:33px;width:50px;height:50px;border-radius:50%;background:rgba(244,247,248,.72);will-change:transform} #ui .stk.on{opacity:1} #ui .stk.run{box-shadow:inset 0 0 0 3px var(--accent)} #ui .stk.run i{background:var(--accent)}
      #ui .stk.rest{opacity:.55;transition:opacity .3s}
      #ui .tc{position:absolute;right:var(--sr);bottom:var(--sb);width:0;height:0}
      #ui .tc button{position:absolute;display:none;place-items:center;border-radius:50%;background:rgba(8,19,28,.62);color:var(--ink);pointer-events:auto;touch-action:none} #ui .tc button.v{display:grid} #ui .tc .i{pointer-events:none}
      #ui .tc .b0{right:0;bottom:0;width:80px;height:80px;background:rgba(244,247,248,.9);color:#0f1d28} #ui .tc .b0 .i{width:34px;height:34px}
      #ui .tc .b1{right:94px;bottom:0;width:58px;height:58px} #ui .tc .b2{right:76px;bottom:76px;width:58px;height:58px} #ui .tc .b1 .i,#ui .tc .b2 .i{width:26px;height:26px}
      #ui .tc .mo{right:16px;bottom:98px;width:48px;height:48px} #ui .tc .tr{width:56px;height:56px;bottom:0}
      #ui .tc button.on{background:var(--accent);color:var(--on-accent)} #ui .tc button.dn{transform:scale(.93)}
      #ui .tc.open .b0,#ui .tc.open .b1,#ui .tc.open .b2,#ui .tc.open .thr{display:none} #ui .tc:not(.open) .tr{display:none}
      #ui .thr{position:absolute;right:0;bottom:0;width:60px;height:200px;border-radius:30px;background:rgba(8,19,28,.62);overflow:hidden;display:none;pointer-events:auto;touch-action:none} #ui .fly .thr{display:block}
      #ui .thr i{position:absolute;inset:0;background:var(--accent);transform-origin:50% 100%;transform:scaleY(0)} #ui .thr .i{position:absolute;left:19px;bottom:16px;color:var(--ink);mix-blend-mode:difference}
      #ui .fly .b1{right:74px} #ui .fly .b2{right:74px;bottom:70px} #ui .fly .mo{right:142px;bottom:5px}
      #ui.talking .stk.rest,#ui.nostick .stk.rest{opacity:0}
      #ui.titling .stk,#ui.photo .stk,#ui.modal .stk,#ui.paused .stk,#ui.mapping .stk,#ui.cine .stk,#ui.talking .tc{display:none}`));

    // ---------------------------------------------------------------- actions: id -> [icon, key, how (tap | hold | aim = hold + look), name]
    const ACT = {
      use: ['hand', 'KeyE', 'tap', 'Interact'], jump: ['jump', 'Space', 'tap', 'Jump'], hit: ['hit', 'KeyQ', 'hold', 'Attack'], fire: ['fire', 'KeyQ', 'aim', 'Fire'], aim: ['aim', 'KeyZ', 'tap', 'Aim'], reload: ['reload', 'KeyR', 'tap', 'Reload'],
      crouch: ['crouch', 'KeyC', 'tap', 'Crouch'], stop: ['hand', 'KeyE', 'tap', 'Stop the needle'], brake: ['brake', 'Space', 'hold', 'Brake'], exit: ['exit', 'KeyE', 'tap', 'Get out'], horn: ['horn', 'KeyH', 'tap', 'Horn'], boost: ['travel', 'ShiftLeft', 'hold', 'Burst'],
      fexit: ['exit', 'KeyF', 'tap', 'Get out'], bail: ['chute', 'KeyF', 'tap', 'Bail out'], wbrake: ['brake', 'KeyB', 'hold', 'Wheel brakes'], walk: ['walk', 'Tab', 'tap', 'Walk'], chute: ['chute', 'Space', 'tap', 'Open the parachute'], skip: ['skip', 'Space', 'tap', 'Skip'],
      cam: ['view', 'KeyV', 'tap', 'Camera'], job: ['job', 'KeyJ', 'tap', 'Job'], bag: ['bag', 'KeyI', 'tap', 'Bag'],
    };
    const RIDES = new Set(['row', 'ride', 'funride', 'carousel', 'passenger']), CAMS = new Set(['walk', 'drive', 'fly', 'jetski', 'passenger']);
    const jobCar = (T) => !!T && (T.cab || T.id === 'bus' || T.kind === 'van' || T.id === 'firetruck' || T.kind === 'bike');
    let act = [], tray = [], open = false, fightT = -99, stillT = 0;
    AF.on('hurt', (n, src) => { if (src !== 'fall' && src !== 'crash') fightT = AF.clock.t; });
    // is a fight likely: only then may the big button punch, so a stray tap in the street never starts one
    const threat = (CB) => CB.stars > 0 || CB.engaged > 0 || !!(AF.stealth && AF.stealth.zone) || AF.clock.t - fightT < 8;
    const pick = () => {
      const m = AF.mode, CB = AF.combat, P = AF.player, V = AF.vehicles && AF.vehicles.player; act = []; tray = [];
      if (!CB || !P) return;
      const vgun = !!(CB.vfire && CB.vfire.can && CB.gun());
      if (m === 'walk') {
        const gal = CB.gallery, g = CB.gun(), it = !!AF.interactTarget, W = g && CB.GUNS[g];
        if (AF.hud.meterOn && AF.hud.meterOn()) act.push('stop');
        else if (P.swimming || P.climbing) act.push('jump');
        else if (gal) act.push('fire');
        else if (g) act.push('fire', 'aim', it ? 'use' : CB.magOf(g) < W.mag * 0.34 && CB.resOf(g) > 0 ? 'reload' : AF.stealth && AF.stealth.zone ? 'crouch' : 'jump');
        else if (threat(CB)) act.push(it ? 'use' : 'hit', it ? 'hit' : 'jump', 'crouch');
        else { act.push(it ? 'use' : 'jump'); if (it) act.push('jump'); if (P.crouch) act.push('crouch'); }
        if (!gal && act[0] !== 'stop') { for (const a of ['cam', 'bag', 'job', g ? 'reload' : 'hit', 'crouch']) if (!act.includes(a) && (a !== 'crouch' || !P.swimming)) tray.push(a); }
      } else if (m === 'drive') {
        // a gun out: the third button brakes while you roll and lets you out once you have stopped
        if (vgun) act.push('fire', 'aim', stillT > 0.6 ? 'exit' : 'brake'); else act.push('brake', 'exit', 'horn');
        tray.push('cam'); for (const a of ['exit', 'horn']) if (!act.includes(a)) tray.push(a); if (V && jobCar(V.type)) tray.push('job');
      } else if (m === 'fly') { const pl = AF.planes && AF.planes.cur; act.push('', pl && pl.onGround ? 'fexit' : 'bail', pl && pl.onGround ? 'wbrake' : ''); tray.push('cam'); }
      else if (m === 'aerial') act.push('walk');
      else if (m === 'skydive') act.push('chute');
      else if (m === 'jetski') { if (vgun) act.push('fire', 'aim', 'exit'); else act.push('boost', 'exit'); tray.push('cam'); }
      else if (m === 'ferry-ride' || m === 'tender') act.push('exit', 'skip');
      else if (RIDES.has(m)) { if (vgun) act.push('fire', 'aim', 'exit'); else act.push('exit'); }
      if (CAMS.has(m) && !tray.length) tray.push('cam');
    };

    // ---------------------------------------------------------------- the cluster: three buttons, the dots, the tray, the throttle
    const pad = add('div', '', 'tc hud'), held = new Map();
    const release = (b) => { const id = held.get(b); if (!id) return; held.delete(b); b.classList.remove('dn'); let used = false; for (const o of held.values()) if (ACT[o][1] === ACT[id][1]) used = true; if (!used) I.down.delete(ACT[id][1]); };
    const releaseAll = () => { for (const b of [...held.keys()]) release(b); };
    const make = (cls) => {
      const b = button(cls); b._id = ''; pad.append(b);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation(); const id = b._id; if (!id || held.has(b)) return;
        const [, key, how] = ACT[id]; b._pid = e.pointerId; b._x = e.clientX; b._y = e.clientY; try { b.setPointerCapture(e.pointerId); } catch (er) { /* synthetic */ }
        held.set(b, id); b.classList.add('dn'); I.pressed.add(key); if (how !== 'tap') I.down.add(key);
        if (id === 'hit') fightT = AF.clock.t;
        if (cls === 'tr') { open = false; sync(); }
      });
      b.addEventListener('pointermove', (e) => { if (b._pid !== e.pointerId || !held.has(b) || ACT[held.get(b)][2] !== 'aim') return; look(e.clientX - b._x, e.clientY - b._y); b._x = e.clientX; b._y = e.clientY; });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, (e) => { if (b._pid === e.pointerId) { release(b); I.mouse.buttons = lookId == null ? 0 : 1; sync(); } });
      return b;
    };
    const B = [make('b0'), make('b1'), make('b2')], TR = [0, 66, 132, 198, 264].map((x) => { const b = make('tr'); b.style.right = x + 'px'; return b; });
    const dots = button('mo', 'more', 'More actions'); pad.append(dots);
    dots.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); open = !open; releaseAll(); sync(); });
    const thr = el('div', 'thr', [el('i')]), fill = thr.firstChild, TH = { pid: null, want: null, v: -1 }; thr.insertAdjacentHTML('beforeend', icon('plane')); thr.setAttribute('role', 'slider'); thr.setAttribute('aria-label', 'Throttle'); pad.append(thr);
    const setThr = (e) => { const r = thr.getBoundingClientRect(), v = (r.bottom - 14 - e.clientY) / (r.height - 28); TH.want = v < 0.05 ? 0 : v > 0.95 ? 1 : v; };
    thr.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); TH.pid = e.pointerId; try { thr.setPointerCapture(e.pointerId); } catch (er) { /* synthetic */ } setThr(e); });
    thr.addEventListener('pointermove', (e) => { if (e.pointerId === TH.pid) setThr(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) thr.addEventListener(t, (e) => { if (e.pointerId === TH.pid) TH.pid = null; });
    const put = (b, id) => {
      const name = id === 'use' && AF.interactTarget ? UI.interact(AF.interactTarget).icon : id ? ACT[id][0] : '';
      if (b._id !== id || b._ic !== name) { b._id = id; b._ic = name; b.classList.toggle('v', !!id); if (id) { b.innerHTML = icon(name); b.setAttribute('aria-label', ACT[id][3]); } }
      const on = id === 'aim' ? !!AF.combat.aimToggle : id === 'crouch' ? !!AF.player.crouch : id === 'job' && !!(AF.jobs && AF.jobs.cur); if (b._on !== on) { b._on = on; b.classList.toggle('on', on); }
    };
    const sync = () => {
      pick();
      for (const [b, id] of held) if (!act.includes(id) && !tray.includes(id)) release(b);
      for (let i = 0; i < 3; i++) if (!held.has(B[i])) put(B[i], act[i] || '');   // a held button keeps its meaning until you let go
      for (let i = 0; i < TR.length; i++) if (!held.has(TR[i])) put(TR[i], tray[i] || '');
      if (!tray.length) open = false;
      dots.classList.toggle('v', tray.length > 0); pad.classList.toggle('open', open); pad.classList.toggle('fly', AF.mode === 'fly');
      if (dots._o !== open) { dots._o = open; dots.innerHTML = icon(open ? 'close' : 'more'); dots.setAttribute('aria-expanded', open); }
    };
    AF.on('mode', (m) => { root.classList.toggle('nostick', m === 'cctv' || m === 'ferry-ride' || m === 'tender' || m === 'aerial' || m === 'dead'); open = false; TH.want = null; TH.pid = null; I.throttle = 0; sync(); });
    let syncT = 0;
    AF.onTick('touch-ui', 952, (dt) => {
      const V = AF.mode === 'drive' && AF.vehicles.player; stillT = V && Math.abs(V.v) < 0.8 ? stillT + dt : 0;
      if ((syncT += dt) >= 0.1) { syncT = 0; sync(); }
    });
    // the slider asks for a setting; the plane's own lever (0.7 of its travel a second, 52-planes) follows it exactly
    AF.onTick('touch-throttle', 140, (dt) => {
      const pl = AF.mode === 'fly' && AF.planes.cur; if (!pl) return;
      if (TH.want != null) { const d = TH.want - pl.throttle; I.throttle = AF.clamp(d / Math.max(1e-3, Math.min(dt, 0.05) * 0.7), -1, 1); if (Math.abs(d) < 1e-3 && TH.pid == null) { TH.want = null; I.throttle = 0; } }
      const v = Math.round((TH.pid != null ? TH.want : pl.throttle) * 100) / 100; if (v !== TH.v) { TH.v = v; fill.style.transform = 'scaleY(' + v + ')'; thr.setAttribute('aria-valuenow', Math.round(v * 100)); }
    });
    AF.touchUI = { sync, buttons: () => act.filter(Boolean), utils: () => tray.slice() };

    // ---------------------------------------------------------------- the stick (left 45 % of the screen) and the look pad (the rest)
    const stick = add('div', '', 'stk', el('i')), knob = stick.firstChild, R = 58, ST = { x: 0, y: 0, run: false };
    let sId = null, sx = 0, sy = 0, lookId = null, lx = 0, ly = 0, lastTap = 0, used = false;
    const pinch = new Map();
    // a swipe across half the screen turns you about 130 degrees at the default look speed; quick flicks reach further
    const look = (dx, dy) => { const k = 2 * (1 + Math.min(0.9, Math.hypot(dx, dy) / 40)); I.mouse.dx += dx * k; I.mouse.dy += dy * k * 0.85; I.mouse.buttons = 1; };
    const place = (x, y) => { stick.style.transform = 'translate(' + x + 'px,' + y + 'px)'; };
    const rest = () => { if (used) return; stick.classList.add('rest'); place(Math.max(92, innerWidth * 0.13), innerHeight - 96); };
    rest(); addEventListener('resize', rest);
    cv.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    cv.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      e.preventDefault(); if (UI.modalOpen()) return;
      if (open) { open = false; sync(); }
      try { cv.setPointerCapture(e.pointerId); } catch (er) { /* synthetic */ }
      if (sId == null && e.clientX < innerWidth * 0.45 && AF.mode !== 'aerial') { sId = e.pointerId; sx = e.clientX; sy = e.clientY; used = true; knob.style.transform = ''; place(sx, sy); stick.classList.remove('rest'); stick.classList.add('on'); }
      else if (lookId == null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; I.mouse.buttons = 1; }
      else pinch.set(e.pointerId, [e.clientX, e.clientY]);
      if (lookId != null) pinch.set(lookId, [lx, ly]);
    }, { passive: false });
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') return;
      if (e.pointerId === sId) {
        let dx = e.clientX - sx, dy = e.clientY - sy; const d = Math.hypot(dx, dy);
        if (d > R * 1.35) { const k = 1 - R * 1.35 / d; sx += dx * k; sy += dy * k; place(sx, sy); }   // the base trails a thumb that wanders off
        if (d > R) { dx *= R / d; dy *= R / d; }
        knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
        const dead = d < 7; ST.x = dead ? 0 : dx / R; ST.y = dead ? 0 : -dy / R;
        const run = d > R * 0.94; if (run !== ST.run) { ST.run = run; stick.classList.toggle('run', run); }
      } else if (pinch.size >= 2 && pinch.has(e.pointerId)) {
        const pts = [...pinch.values()], d0 = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]); pinch.set(e.pointerId, [e.clientX, e.clientY]);
        if (e.pointerId === lookId) { lx = e.clientX; ly = e.clientY; }
        const q = [...pinch.values()]; I.mouse.wheel += (d0 - Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1])) * 4;
      } else if (e.pointerId === lookId) { look(e.clientX - lx, e.clientY - ly); lx = e.clientX; ly = e.clientY; pinch.set(lookId, [lx, ly]); }
    });
    const dropStick = () => { sId = null; stick.classList.remove('on', 'run'); ST.x = ST.y = 0; ST.run = false; };
    const end = (e) => {
      if (e.pointerType !== 'touch') return;
      pinch.delete(e.pointerId);
      if (e.pointerId === sId) dropStick();
      if (e.pointerId === lookId) { lookId = null; I.mouse.buttons = 0; }
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(t, end);
    // a double tap on the sky view lands you there
    cv.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch' || AF.mode !== 'aerial') return; const n = performance.now(); if (n - lastTap < 320) { const p = AF.pickWorld(e.clientX, e.clientY); if (p && AF.PL.flyDownTo) AF.PL.flyDownTo(p); } lastTap = n; });
    // every held input lets go on an interruption, a rotation or a lost graphics context
    const letGo = () => { releaseAll(); pinch.clear(); dropStick(); lookId = null; open = false; lastTap = 0; TH.pid = TH.want = null; I.throttle = 0; I.mouse.buttons = I.mouse.dx = I.mouse.dy = I.mouse.wheel = 0; I.pressed.clear(); I.down.clear(); sync(); };
    for (const t of ['blur', 'pagehide', 'orientationchange']) addEventListener(t, letGo);
    cv.addEventListener('webglcontextlost', letGo); document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
    I.stick = ST; sync();

    AF.test('touch: one big button follows the moment, at most two beside it, held inputs let go', () => {
      const CB = AF.combat, S = AF.save, was = AF.mode, slot = CB.slot, had = S.guns.revolver, it = AF.interactTarget, ft = fightT, stars = CB.stars, ev = (t) => new PointerEvent(t, { pointerId: 77, bubbles: true, pointerType: 'touch' });
      try {
        if (AF.mode !== 'walk') AF.setMode('walk', {});
        CB.slot = 0; fightT = -99; CB.stars = 0; AF.interactTarget = null; sync(); const calm = act[0] === 'jump' && !act.includes('hit') && tray.includes('hit');
        AF.interactTarget = { label: 'Talk to Mabel' }; sync(); const near = act[0] === 'use' && B[0]._ic === 'talk';
        AF.interactTarget = null; fightT = AF.clock.t; sync(); const fight = act[0] === 'hit'; B[0].dispatchEvent(ev('pointerdown')); const down = I.down.has('KeyQ'); letGo(); const up = !I.down.has('KeyQ') && !held.size;
        S.guns.revolver = true; CB.slot = CB.owned().indexOf('revolver'); sync(); const gun = act[0] === 'fire' && act[1] === 'aim' && act.length <= 3;
        return { ok: calm && near && fight && down && up && gun, info: `calm ${calm}, talk ${near}, fight ${fight}, hold ${down}/${up}, gun ${gun}: ${act.join()} + ${tray.join()}` };
      } finally { CB.slot = slot; if (!had) delete S.guns.revolver; AF.interactTarget = it; fightT = ft; CB.stars = stars; if (was && was !== AF.mode) AF.setMode(was); sync(); }
    });
  }
}

} catch (e) { AF.partError('72-touch.js', e); }
