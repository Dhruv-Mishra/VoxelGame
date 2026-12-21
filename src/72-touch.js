// ================================================================ 72-touch.js
try {
// ===== 72-touch: phone + tablet controls — a floating stick on the left (push it to the rim to run), drag-to-look on the right, pinch to
//       zoom from the sky, and ONE context cluster bottom-right: a big primary action plus up to three secondaries picked from what the
//       player is doing (fists / melee, a gun drawn: FIRE / AIM / CROUCH, driving, flying, riding, skydiving), with small utilities (camera,
//       job, bag) beside it. Weapons switch from the weapon HUD (77-combat: tap its ▸, hold it for the wheel).
//       Everything feeds AF.input, so the modes don't care.  (OWNER: player) =====
{
  if (AF.touch) {
    const I = AF.input, root = document.getElementById('ui'), cv = document.getElementById('cv');
    const st = document.createElement('style');
    st.textContent = `
      #ui .tc-stick{position:absolute;width:112px;height:112px;margin:-56px 0 0 -56px;border-radius:50%;background:var(--bg);border:1px solid var(--line);display:none;pointer-events:none;transition:border-color .15s}
      #ui .tc-stick i{position:absolute;left:50%;top:50%;width:42px;height:42px;margin:-21px 0 0 -21px;border-radius:50%;background:rgba(238,241,242,.3)}
      #ui .tc-stick.run{border-color:var(--accent)} #ui .tc-stick.run i{background:var(--accent)}
      #ui .tc-btns{position:absolute;right:max(14px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));width:150px;height:150px;pointer-events:none}
      #ui .tc-util{position:absolute;right:calc(max(14px,env(safe-area-inset-right)) + 156px);bottom:max(14px,env(safe-area-inset-bottom));display:flex;flex-direction:row-reverse;gap:6px;align-items:flex-end}
      @media(max-width:450px){#ui .tc-util{display:grid;grid-template-columns:44px 44px;direction:rtl}}
      #ui .tc{position:absolute;width:54px;height:54px;border-radius:50%;background:var(--bg);border:1px solid var(--line);color:var(--ink);display:none;flex-direction:column;align-items:center;justify-content:center;gap:1px;touch-action:none;user-select:none;-webkit-user-select:none;pointer-events:auto;transition:background .18s}
      #ui .tc svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
      #ui .tc.s0{right:0;bottom:0;width:72px;height:72px} #ui .tc.s0 svg{width:28px;height:28px}
      #ui .tc.s1{right:88px;bottom:4px} #ui .tc.s2{right:64px;bottom:64px} #ui .tc.s3{right:4px;bottom:88px}
      #ui .tc.s0,#ui .tc.s1,#ui .tc.s2,#ui .tc.s3{display:flex}
      #ui .tc.s0{background:#153d44d9;border-color:#91dfc8a8;color:#c6fff1}
      #ui .tc-util .tc{position:static;width:44px;height:44px;display:none;background:var(--hud)} #ui .tc-util .tc.u{display:flex} #ui .tc-util .tc svg{width:20px;height:20px}
      #ui .tc.on,#ui .tc:active{background:var(--accent);color:#112723}
      #ui.titling .tc-btns,#ui.titling .tc-util,#ui.titling .tc-stick,#ui.photo .tc-btns,#ui.photo .tc-util{display:none!important}
      #ui.touch .round{width:44px;height:44px;font-size:14px}
      #ui.touch #h-prompt{font-size:13px;padding:8px 12px 8px 8px}`;
    document.head.appendChild(st);
    const stick = document.createElement('div'); stick.className = 'tc-stick'; stick.innerHTML = '<i></i>'; root.appendChild(stick);
    const knob = stick.firstChild;
    const pad = document.createElement('div'); pad.className = 'tc-btns hud'; root.appendChild(pad);
    const util = document.createElement('div'); util.className = 'tc-util hud'; root.appendChild(util);
    const P = {
      up: '<path d="M12 19V5M5 12l7-7 7 7"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>', exit: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
      fist: '<path d="M7 11V7a2 2 0 0 1 4 0v3M11 10V6a2 2 0 0 1 4 0v4M15 10V8a2 2 0 0 1 4 0v5a7 7 0 0 1-7 7h-1a6 6 0 0 1-6-6v-2a2 2 0 0 1 2-2z"/>',
      aim: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', fire: '<path d="M13 3c2 7-3 7-1 11 2-1 4-3 4-5 7 10-3 15-8 11-5-4-2-10 1-12 0 2 1 3 1 3 2-3 0-5 3-8Z"/>',
      more: '<path d="M4 12h.5m7.25 0h.5m7.25 0h.5" stroke-width="4"/>',
      interact: '<path d="M8 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-12 5l-5-6a2 2 0 0 1 3-2l2 2"/>',
      cam: '<rect x="3" y="7" width="18" height="13" rx="3"/><circle cx="12" cy="13.5" r="3.5"/><path d="M9 7l1.5-3h3L15 7"/>',
      job: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V5h6v3M3 13h18"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
      walk: '<circle cx="12" cy="4.5" r="2"/><path d="M12 7v7M12 14l-3 6M12 14l3 6M8 10h8"/>', chute: '<path d="M3 11a9 7 0 0 1 18 0zM4 11l8 8 8-8M12 11v8"/>',
      bag: '<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
      crouch: '<circle cx="12" cy="6" r="2"/><path d="M11 9l-3 4 4 1-1 6M8 13l-2 5M12 14l5-1"/>',
    };
    // id: [icon, key, kind, accessible name]
    const DEF = {
      more: [P.more, '', 'menu', 'More actions'], interact: [P.interact, 'KeyE', 'tap', 'Interact'],
      hit: [P.fist, 'KeyQ', 'hold', 'Attack'], fire: [P.fire, 'KeyQ', 'hold', 'Fire'], aim: [P.aim, 'KeyZ', 'tap', 'Aim'],
      crouch: [P.crouch, 'KeyC', 'tap', 'Crouch'], jump: [P.up, 'Space', 'tap', 'Jump'], stop: [P.stop, 'KeyE', 'tap', 'Stop the needle'],
      brake: [P.stop, 'Space', 'hold', 'Brake'], exit: [P.exit, 'KeyE', 'tap', 'Get out'], fexit: [P.exit, 'KeyF', 'tap', 'Get out of the plane'],
      thrU: [P.plus, 'thr+', 'thr', 'Increase throttle'], thrD: [P.minus, 'thr-', 'thr', 'Decrease throttle'], wbrake: [P.stop, 'KeyB', 'hold', 'Wheel brakes'],
      walk: [P.walk, 'Tab', 'tap', 'Walk'], chute: [P.chute, 'Space', 'tap', 'Deploy parachute'],
      cam: [P.cam, 'KeyV', 'tap', 'Camera view'], job: [P.job, 'KeyJ', 'tap', 'Job'], bag: [P.bag, 'KeyI', 'tap', 'Bag'],
    };
    const UTIL = new Set(['more', 'cam', 'job', 'bag']), B = {};
    let expanded = false;
    const held = new Map();
    const release = id => {
      held.delete(id);
      const [, key, kind] = DEF[id];
      if (kind === 'thr') I.throttle = held.has('thrU') ? 1 : held.has('thrD') ? -1 : 0;
      else if (kind === 'hold') I.down.delete(key);
    };
    for (const id in DEF) {
      const [icon, key, kind, aria] = DEF[id];
      const b = document.createElement('button'); b.className = 'tc pe'; b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`; b.setAttribute('aria-label', aria); b.title = aria;
      (UTIL.has(id) ? util : pad).appendChild(b);
      const down = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (kind === 'menu') { expanded = !expanded; sync(); return; }
        if (kind === 'hold' || kind === 'thr') {
          if (held.has(id)) return;
          held.set(id, e.pointerId); b.setPointerCapture(e.pointerId);
        }
        if (kind === 'thr') { I.throttle = key === 'thr+' ? 1 : -1; return; }
        I.pressed.add(key); if (kind === 'hold') I.down.add(key);
        if (UTIL.has(id)) { expanded = false; sync(); }
      };
      const up = e => { if (held.get(id) === e.pointerId) release(id); };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
      B[id] = b;
    }
    // ---------------------------------------------------------------- context: which buttons the current action needs (5 Hz, DOM only on change)
    const RIDES = new Set(['row', 'ride', 'funride', 'jetski', 'carousel', 'passenger']), CAM_MODES = new Set(['walk', 'drive', 'fly', 'jetski', 'passenger']);
    const JOB_CAR = (T) => !!(T && (T.cab || T.id === 'bus' || T.kind === 'van' || T.id === 'firetruck' || T.kind === 'bike'));
    const act = [], use = [];
    const pick = () => {
      const m = AF.mode, CB = AF.combat, HUD = AF.hud, J = AF.jobs;
      act.length = 0; use.length = 0;
      // seated with a gun drawn (drive-by, 77-combat): FIRE + AIM join the vehicle's buttons
      const vgun = CB && CB.vfire && CB.vfire.can && !!CB.gun();
      if (m === 'walk') {
        const gal = CB && CB.gallery, gun = CB && (gal || CB.gun());
        if (HUD && HUD.meterOn && HUD.meterOn()) act.push('stop');
        else if (AF.player.swimming || AF.player.climbing) act.push('jump');
        else {
          const interact = !gun && !!AF.interactTarget && !held.has('hit');
          act.push(gun ? 'fire' : interact ? 'interact' : 'hit', 'jump');
          if (gun && !gal) act.push('aim');
          if (interact && expanded) act.push('hit');
          if (!gal && (gun || expanded || AF.player.crouch || AF.stealth?.zone)) act.push('crouch');
        }
      } else if (m === 'drive') { if (vgun) act.push('fire', 'brake', 'exit', 'aim'); else act.push('brake', 'exit'); }
      else if (m === 'fly') { const pl = AF.planes && AF.planes.cur; act.push('thrU', 'thrD', 'fexit'); if (pl && pl.onGround) act.push('wbrake'); }
      else if (m === 'aerial') act.push('walk');
      else if (m === 'skydive') act.push('chute');
      else if (RIDES.has(m)) { if (vgun) act.push('fire', 'exit', 'aim'); else act.push('exit'); }
      else if (vgun) act.push('fire', 'aim');
      if (CAM_MODES.has(m)) use.push('more');
      if (!expanded) return;
      if (CAM_MODES.has(m)) use.push('cam');
      if (J && (J.cur || m === 'walk' || (m === 'drive' && AF.vehicles.player && JOB_CAR(AF.vehicles.player.type)))) use.push('job');
      if (m === 'walk' && AF.inv) use.push('bag');
    };
    let key = '';
    const sync = () => {
      pick();
      const k = act.join() + '|' + use.join();
      if (k !== key) {
        key = k;
        for (const id in B) { const b = B[id], i = act.indexOf(id); if (UTIL.has(id)) b.classList.toggle('u', use.includes(id)); else b.className = 'tc pe' + (i >= 0 ? ' s' + i : ''); }
        for (const id of held.keys()) if (!act.includes(id)) release(id);
        B.more.setAttribute('aria-expanded', expanded); B.more.classList.toggle('on', expanded);
      }
      const CB = AF.combat; B.aim.classList.toggle('on', !!(CB && CB.aimToggle)); B.crouch.classList.toggle('on', !!(AF.player && AF.player.crouch));
    };
    AF.on('mode', () => { expanded = false; sync(); }); sync();
    let syncT = 0;
    AF.onTick('touch-ui', 950, (dt) => { if ((syncT += dt) >= 0.2) { syncT = 0; sync(); } });
    AF.touchUI = { sync, buttons: () => act.slice(), utils: () => use.slice() };

    // the stick (left 45% of the screen) and drag-to-look (the rest); the stick pushed to its rim runs
    const stickState = { x: 0, y: 0, run: false };
    let sId = null, sx = 0, sy = 0, lookId = null, lx = 0, ly = 0;
    const pinch = new Map();
    cv.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    cv.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      e.preventDefault();
      if (AF.ui && AF.ui.modalOpen()) return;
      if (expanded) { expanded = false; sync(); }
      cv.setPointerCapture(e.pointerId);
      const left = e.clientX < innerWidth * 0.45 && AF.mode !== 'aerial';
      if (left && sId == null) { sId = e.pointerId; sx = e.clientX; sy = e.clientY; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; stick.style.display = 'block'; knob.style.transform = ''; }
      else if (lookId == null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; I.mouse.buttons = 1; }
      else { pinch.set(e.pointerId, [e.clientX, e.clientY]); }
      if (lookId != null) pinch.set(lookId, [lx, ly]);
    }, { passive: false });
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') return;
      if (e.pointerId === sId) {
        let dx = e.clientX - sx, dy = e.clientY - sy; const d = Math.hypot(dx, dy), R = 56;
        if (d > R) { dx *= R / d; dy *= R / d; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        stickState.x = dx / R; stickState.y = -dy / R;
        const run = d > R * 0.92; if (run !== stickState.run) { stickState.run = run; stick.classList.toggle('run', run); }
        I.stick = stickState;
      } else if (pinch.size >= 2 && pinch.has(e.pointerId)) {
        const pts = [...pinch.values()], d0 = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
        pinch.set(e.pointerId, [e.clientX, e.clientY]);
        if (e.pointerId === lookId) { lx = e.clientX; ly = e.clientY; }
        const q = [...pinch.values()], d1 = Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]);
        I.mouse.wheel += (d0 - d1) * 4;
      } else if (e.pointerId === lookId) {
        I.mouse.dx += (e.clientX - lx) * 1.5; I.mouse.dy += (e.clientY - ly) * 1.5; lx = e.clientX; ly = e.clientY; I.mouse.buttons = 1;
        pinch.set(lookId, [lx, ly]);
      }
    });
    const end = (e) => {
      if (e.pointerType !== 'touch') return;
      pinch.delete(e.pointerId);
      if (e.pointerId === sId) { sId = null; stick.style.display = 'none'; stick.classList.remove('run'); stickState.x = stickState.y = 0; stickState.run = false; I.stick = stickState; }
      if (e.pointerId === lookId) { lookId = null; I.mouse.buttons = 0; }
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end); cv.addEventListener('lostpointercapture', end);
    const cancelTouches = () => {
      for (const id of held.keys()) release(id);
      pinch.clear(); sId = lookId = null; expanded = false; lastTap = 0;
      stick.style.display = 'none'; stick.classList.remove('run');
      stickState.x = stickState.y = 0; stickState.run = false;
      I.mouse.buttons = I.mouse.dx = I.mouse.dy = I.mouse.wheel = 0;
      I.pressed.clear(); sync();
    };
    addEventListener('blur', cancelTouches); addEventListener('pagehide', cancelTouches);
    addEventListener('orientationchange', cancelTouches);
    document.addEventListener('visibilitychange', () => { if (document.hidden) cancelTouches(); });
    // double tap on the sky view lands you there
    let lastTap = 0;
    cv.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch' || AF.mode !== 'aerial') return; const n = performance.now(); if (n - lastTap < 320) { const p = AF.pickWorld(e.clientX, e.clientY); if (p && AF.PL.flyDownTo) AF.PL.flyDownTo(p); } lastTap = n; });
    I.stick = stickState;

    AF.test('touch: the action cluster follows the context (fists, gun drawn)', () => {
      const CB = AF.combat, S = AF.save, was = AF.mode, slot = CB.slot, had = S.guns.revolver;
      try {
        if (AF.mode !== 'walk') AF.setMode('walk', {});
        CB.slot = 0; sync(); const fists = act[0] === (AF.interactTarget ? 'interact' : 'hit') && !act.includes('aim') && use.join() === 'more';
        S.guns.revolver = true; CB.slot = CB.owned().indexOf('revolver'); sync(); const gun = act[0] === 'fire' && act.includes('aim') && act.includes('crouch') && !act.includes('wpn');
        const max = act.length <= 4;
        return { ok: fists && gun && max && B.fire.classList.contains('s0'), info: `fists ${fists}, gun ${gun}, <=4 ${max}: ${act.join()}` };
      } finally { CB.slot = slot; if (!had) delete S.guns.revolver; if (was && was !== AF.mode) AF.setMode(was); sync(); }
    });
  }
}

} catch (e) { AF.partError('72-touch.js', e); }
