// ================================================================ 81-heist.js
try {
// ===== 81-heist: THE HARBOUR TRUST JOB — a co-op story mission for a crew of two to four, across the whole map  (OWNER: game) =====
// Vera Lark (the Blue Heron) plans it; Kit Morrow, a Harbour Trust clerk hiding on Serena Isle, holds one vault key; Mr Prescott (the
// bank's manager, a gambler on the Solace Queen) carries the second; Silas Crane runs the Queen's casino and Corsair Key; the Moretti
// family wants it all. The whole crew plays every step together (no role split); the Kestrel tablet (T) is everyone's after the hack.
// One night, 20:36 to first light (the clock is held per step, ST.time):
//   0   The pitch: Vera drives the crew out to her desert depot (cutscene) -> the map room -> the briefing (cutscene): who has the keys,
//       who takes the money, who comes after you
//   I   Papers: pick the night grille at Kovac's tailor, sneak past the watchmen, pilot uniforms off the rail -> pilot licences
//       from Ezra Quill (stamp minigame) -> the Westgate crew gate -> a plane -> 3 km south to Serena Isle
//   II  Serena Isle: Kit (cutscene) -> follow Kit to the hotel's back room, a bookcase door, the secret passage under the island -> the
//       Moretti smugglers' tunnel (stealth) -> the arms cache (lockpick): silenced pistols + a drill -> the sea cave -> Moretti's men in the
//       cove -> jet skis 1.5 km to the Solace Queen
//   III The Queen: knock out a waiter + a dealer for their uniforms -> the salon -> the sting: the dealer deals Prescott a
//       rotten hand while the waiter serves his drink and lifts the key -> Silas (cutscene) -> his launch runs the crew ashore
//   IV  Firepower first (23:00): a car east to the army stash on the Ochre Flats (cutscene), sneak in, drive a car up to the crate ->
//       west to the drop outside Southfield Farm (cutscene) -> on foot into Moretti's yard, into the armoured car: the yard opens fire and
//       a dozen limousines, roadblocks and then helicopters come after it (miniguns; no police) -> the last helicopter
//       down -> Dusty's Respray on the desert road (cutscene) -> park it on Charter Street (cutscene). Midnight: the roof watch, up City Hall's
//       service ladder with a silenced sniper rifle, three shifts of guards on the bank's roof (a patrol finding a body ends it) -> a plane
//       from Westgate, a skydive onto the zoo's Great Banyan, snipe the paths from the treehouse, Kestrel's guards to the lion house, the
//       den, the bunker, the Kestrel terminal -> the drain stair to Westgate -> a plane, a skydive onto the bank's steel sky deck -> the
//       guards the rifle couldn't see, the stair down to the roof door (tablet) -> the back offices + hall past guards and cameras, keys
//       under a time-lock override, the laser grid, the drill, four bags. Seen at the zoo or on the roof: five stars.
//   V   Getaway: the fire exit -> the armoured car -> strike jets on the crew's tail: the seeker launcher + bazooka from the boot bring
//       them down (the car soaks the cannon and missiles) -> the police + a roadblock -> Westgate -> 3 km to Corsair Key
//   VI  Corsair Key: the hangar -> the betrayal (cutscene) -> an all-out gunfight with Silas's own LMG -> first light (cutscene)
// No teleports: every move is the player's own, a cutscene, or a restore. A crew of two is needed to start (or the solo flag); every
// two-person moment has a solo way through. The host owns the step index and the checkpoint ('heist' {op:'st'}); each client checks its
// own player and reports 'done'.
// STATE. Everything a step needs follows from its index and the facts (H.got): restore(snapshot) rebuilds the world from them and is
// the one way back in — a retry, a skip, "Continue the job" after a reload, a crewmate joining late or coming back. Every step is a
// checkpoint: H.CP is the snapshot taken as it began (plus what was earned since), mirrored compactly to AF.save.heist (saveCp).
{
  const PI = Math.PI, VV = AF.vehicles, N = AF.net, UI = AF.ui, MI = AF.mission, S = AF.stealth, HB = AF.heistBank, HS = AF.heistSets, HC = AF.heistCuts;
  const CB = () => AF.combat, LN = () => AF.liner;
  const A = HS ? HS.at : {};
  const sfx = (id, o) => { if (AF.audio) AF.audio.play(id, o); };
  const note = (text, kind = 'mission') => AF.emit('toast', { text, kind });
  // where this player really is: the plane / car / seat they're in (the avatar mesh isn't moved while piloting a plane)
  const me = () => {
    const m = AF.mode;
    if (m === 'fly' && AF.planes && AF.planes.cur) return AF.planes.cur;
    if (m === 'drive' && VV && VV.player) return VV.player;
    if (m === 'passenger') { const v = rideVeh(); if (v) return v; }
    return m === 'walk' || m === 'cutscene' || m === 'cctv' || !AF.player.mesh ? AF.player : AF.player.mesh.position;
  };
  const dist = (a, b) => (a && b ? Math.hypot(a.x - b.x, a.z - b.z) : 1e9);
  const online = () => !!N && N.role !== 'off';
  const host = () => !online() || N.role === 'host';
  const crewN = () => (online() ? 1 + N.peers.size : 1);
  const mySlot = () => (online() ? Math.max(0, N.me) : 0);
  const send = (m, to) => { if (online()) N.send('heist', m, to); };
  // Retries can re-enter the same step: a step ID alone cannot identify a stale callback. Timers belong to an attempt and go with it.
  let attempt = 0; const TIMERS = new Set();
  const current = fn => {
    const id = attempt;
    return value => { if (attempt === id) fn(value); };
  };
  const later = (fn, ms) => { const run = current(fn), h = setTimeout(() => { TIMERS.delete(h); run(); }, ms); TIMERS.add(h); return h; };
  const clearTimers = () => { for (const h of TIMERS) clearTimeout(h); TIMERS.clear(); };
  const play = (kind, o, done) => AF.minigame.play(kind, o).then(current(done));
  const NEED = 2, GRIP = 8, LOCK = 25;
  const H = AF.heist = { on: false, i: -1, cp: 0, CP: null, t: 0, flag: {}, got: {}, wear: null, wears: [], took: {}, tookBy: {}, anger: 0, angerN: 0, strikes: 0, tray: false,
    lifting: false, dealing: false, drilling: false, lockT: 0, grip: [0, 0], bags: [false, false, false, false], failing: false, sentFor: -1, cutting: false, cutAfter: null, moving: false, grace: 0,
    after: null, afterT: 0, roadblock: null, car: null, goonsN: 0, waves: 0, bosses: [], pay: 40000, runs: 0, need: NEED, solo: false, hud: { title: 'The Harbour Trust Job', line: '', t: null, pay: null } };
  H.votes = new Set(); H.said = new Set(); H.mg = {};
  AF.noTravel = () => H.on;
  // the lion house's old hatch only works on the night's den steps (it stays shut otherwise)
  if (AF.den) AF.den.hatchInteract = () => is('den') || is('bunker');
  // Westgate's crew gate (47): while the job is on, it opens for the crew once the gate guard has cleared their papers
  if (AF.airside) { const prev = AF.airside.ok; AF.airside.ok = () => (H.on ? !!H.got.cleared : prev()); }
  const LOOKS = (HS && HS.looks) || {};
  { const prev = UI.lookOf; UI.lookOf = (name) => LOOKS[String(name).split(' ')[0].toLowerCase()] || (prev ? prev(name) : null); }

  // ---------------------------------------------------------------- voices: ONE story line at a time
  // NPC lines spoken in place and Vera's radio calls share a single queue, so nobody ever talks over anybody: a speaker's next line
  // waits for the last, and a radio call waits for whoever is talking in the room plus a beat (Vera phones in after the scene, never
  // over it). In-person lines go ahead of queued radio calls (an urgent call goes first); a cutscene holds the queue (it plays its own
  // lines); an in-person line that waited too long (the moment has passed) is dropped. Guard barks (80-stealth) are not story lines.
  // lines that waited too long or whose step has passed are dropped (they would describe something already done).
  const VO = (id) => (AF.voLine ? AF.voLine(id) : null);
  const RQ = []; let talkEnd = -1e9, personEnd = -1e9, cutT = -1e9;
  const SAY_GAP = 0.3, RADIO_GAP = 1.2, STALE = 12, RADIO_STALE = 40, URGENT_STALE = 10, CUT_GAP = 1.0;
  const queue = (q) => {
    if (RQ.some((o) => o.id === q.id)) return;
    q.step = H.i;
    let i = 0;
    if (q.urgent) { while (i < RQ.length && RQ[i].urgent) i++; }
    else if (q.who) { while (i < RQ.length && (RQ[i].urgent || RQ[i].who)) i++; }
    else i = RQ.length;
    RQ.splice(i, 0, q);
  };
  const radio = (id, first, when) => { if (VO(id)) queue({ id, who: null, urgent: !!first, t: AF.clock.t, when: when || null }); };
  const speak = (id, who, dur) => { if (VO(id) && who) queue({ id, who, dur, urgent: false, t: AF.clock.t }); };
  const voiceNow = () => {
    const now = AF.clock.t;
    if (MI.cut.on) { cutT = now; return; }
    if (!RQ.length || now < talkEnd || now < cutT + CUT_GAP) return;
    if (!RQ[0].who && now < personEnd + RADIO_GAP) return;
    const q = RQ.shift(), L = VO(q.id); if (!L) return;
    // a conditional line is checked when it would play, not when it was queued (Vera never says "clean" after the alarm went up)
    if (q.when && !q.when()) return;
    // the moment has passed: two steps on, or waiting far too long
    if (H.on && q.step >= 0 && H.i - q.step > 1) return;
    if (!q.who && now - q.t > (q.urgent ? URGENT_STALE : RADIO_STALE)) return;
    if (q.who) {
      if (now - q.t > STALE) return;
      const w = q.who, len = (AF.audio && AF.audio.voice ? AF.audio.voice(q.id, { x: w.x, y: w.y + 1.6, z: w.z }) : 0) || Math.max(2.2, L[2].length * 0.065);
      AF.emit('bubble', { who: w, name: L[1], text: L[2], dur: q.dur || Math.max(2.4, len + 0.4) });
      talkEnd = personEnd = now + len; talkEnd += SAY_GAP;
    } else {
      const len = (AF.audio && AF.audio.voice ? AF.audio.voice(q.id, { radio: true }) : 0) || Math.max(2.2, L[2].length * 0.065);
      talkEnd = now + len + 0.4;
      AF.emit('toast', { title: L[1], text: L[2], kind: 'radio', look: UI.lookOf(L[1]) });
    }
  };
  const hushVoices = () => { RQ.length = 0; talkEnd = personEnd = -1e9; if (AF.audio && AF.audio.stopVoice) AF.audio.stopVoice(); };
  const talking = () => RQ.length > 0 || AF.clock.t < talkEnd;
  H.radio = radio; H.speak = speak;

  // ---------------------------------------------------------------- places + checks
  const SC = { x: 0, y: 0, z: 0 }, V3 = new THREE.Vector3();
  const isPlane = (v) => !!v && !!AF.planes && AF.planes.list.includes(v);
  const rideVeh = () => (AF.mode === 'passenger' && AF.coop && AF.coop.ride ? AF.coop.ride.veh : null);
  const flying = () => AF.mode === 'fly' || isPlane(rideVeh());
  const inCar = () => AF.mode === 'drive' || (AF.mode === 'passenger' && !!rideVeh() && !isPlane(rideVeh()));
  // the vehicle I sit in (driving or riding along), planes excluded; the heist's armoured car is H.car (every client spawns its own copy
  // at the same spot, so co-op matches them by netKey) — sitting in some other car never counts as being in it
  const curCar = () => { const v = AF.mode === 'drive' ? VV.player : rideVeh(); return v && !isPlane(v) ? v : null; };
  const anyCar = () => !!curCar();
  const inHeistCar = () => { const v = curCar(); return !!v && (v === H.car || !!v.armor || !!(v.type && v.type.id === 'armored')); };
  const landed = () => { const pl = AF.mode === 'fly' && AF.planes.cur; return !!pl && pl.onGround && Math.abs(pl.v) < 8; };
  const near = (p, r, dy = 2.6) => { const q = AF.player; return AF.mode === 'walk' && !!p && Math.hypot(q.x - p.x, q.z - p.z) < r && Math.abs(q.y - (p.y ?? q.y)) < dy; };
  const inEll = (E) => { const p = me(); return !!E && ((p.x - E.cx) / E.rx) ** 2 + ((p.z - E.cz) / E.rz) ** 2 < 1.1; };
  const onIsland = () => inEll(AF.PLAN.world.island);
  const onKey = () => inEll(AF.PLAN.world.key);
  const onQueen = () => AF.mode === 'walk' && !!LN() && LN().where(AF.player.x, AF.player.y, AF.player.z) !== '';
  const inStair = () => { const p = AF.player; return AF.mode === 'walk' && p.x > 44.7 && p.x < 49.3 && p.z > -112.8 && p.z < -105.2 && p.y < 13.9; };
  const inBank = () => { const p = AF.player; return AF.mode === 'walk' && p.x > 10.5 && p.x < 49.6 && p.z > -137.5 && p.z < -105 && p.y < 13.9; };
  const inVaultFar = () => { const p = AF.player; return AF.mode === 'walk' && p.x > 47.35 && p.x < 49.4 && p.z > -132 && p.z < -118 && p.y < 4; };
  // City Hall's roof (the sniper's vantage across Grand Avenue), the bank's outdoor levels (podium roof, sky deck, ring, terrace, stair)
  const onCityRoof = () => { const p = AF.player; return AF.mode === 'walk' && p.y > 18.5 && p.x > -40 && p.x < -15 && p.z > -136 && p.z < -96; };
  const onBankTop = () => { const p = AF.player; return AF.mode === 'walk' && p.y > 13.5 && p.x > 9 && p.x < 51 && p.z > -148 && p.z < -103; };
  // a jump counts once the player came down by parachute (skydive -> walk) inside r of the target
  const jumpedTo = (at, r) => !!H.flag.chuted && AF.mode === 'walk' && !!at && dist(AF.player, at) < r;
  const up = (L) => { let n = 0; for (const g of L) if (!g.down) n++; return n; };
  const vantageLeft = () => (HB && HB.roofGuards ? up(HB.roofGuards(true)) : 0);
  const roofLeft = () => (HB && HB.roofGuards ? up(HB.roofGuards(false)) : 0);
  const zooSnipeLeft = () => { let n = 0; for (const g of HS.zooG || []) if (g.vantage && !g.down) n++; return n; };
  // ---- sniper shifts (the roof watch, the zoo paths): a shift's guards walk out once the last shift is down and someone in the crew
  // stands on the next perch; the host moves the shift on ('lv'), the guards' deaths reach everyone through 80-stealth's 'gs'
  const SN = { zoo: 1, roof: 1, said: {} };
  const NONE = [];
  let zooShift = null;
  const LV = {
    zoo: { step: 'zoosnipe', pre: 'zoojump', spots: () => [A.lookout, A.figSpot, A.deckSpot], guards: () => zooShift || (HS.zooG ? (zooShift = HS.zooG.filter((g) => g.level > 0)) : NONE), shows: () => H.scene === 'zoo', near: 3.5,
      where: ['{treehouse lookout}', '{Fig\u2019s deck}', '{big deck\u2019s south side}'], who: 'Kestrel guards' },
    roof: { step: 'snipe', pre: 'vantage', spots: () => [HB.spots.vantage, HB.spots.vantage2, HB.spots.vantage3], guards: () => (HB && HB.roofGuards ? HB.roofGuards(true) : NONE), shows: () => !!(HB && HB.roofOn), near: 5,
      where: ['{middle of the roof edge}', '{south corner} of the roof', '{north end} of the roof'], who: 'roof watch' },
  };
  const lvMax = (k) => { let m = 1; for (const g of LV[k].guards()) if (g.level > m) m = g.level; return m; };
  const lvLeft = (k) => { let c = 0; for (const g of LV[k].guards()) if (g.level === SN[k] && !g.down) c++; return c; };
  const lvWait = (k) => lvLeft(k) === 0 && SN[k] < lvMax(k);
  const lvSpot = (k) => LV[k].spots()[lvWait(k) ? SN[k] : SN[k] - 1];
  const onPerch = (p, s, r) => !!p && !!s && Math.hypot(p.x - s.x, p.z - s.z) < r && Math.abs(p.y - s.y) < 2.5;
  const atPerch = (k) => AF.mode === 'walk' && onPerch(AF.player, LV[k].spots()[SN[k] - 1], LV[k].near + 4);
  const crewOn = (s, r) => {
    if (AF.mode === 'walk' && onPerch(AF.player, s, r)) return true;
    if (online() && AF.coop && AF.coop.players) for (const q of AF.coop.players.values()) if (q && q.seen && !q.dead && onPerch(q, s, r)) return true;
    return false;
  };
  const snipeTag = (k) => (lvWait(k) || !atPerch(k) ? 'Perch' : 'Guard');
  const snipeLine = (k) => { const L = LV[k], n = lvWait(k) ? SN[k] : SN[k] - 1; return lvWait(k) || !atPerch(k) ? 'Move to the ' + L.where[n] : 'Snipe the {' + L.who + '} \u2014 ' + lvLeft(k) + ' left'; };
  const snipeMark = (k) => (lvWait(k) || !atPerch(k) ? lvSpot(k) : nextGuard(LV[k].guards(), SN[k]));
  const lvSet = (k, n, remote) => {
    if (!LV[k] || n === SN[k]) return; SN[k] = n; if (!remote) send({ op: 'lv', k, n });
    sfx('ui_alert'); cpTouch();
  };
  const lvTick = () => {
    for (const k in LV) {
      const L = LV[k], gate = H.on && (is(L.step) || is(L.pre)), show = L.shows();
      for (const g of L.guards()) {
        const off = gate && g.level > SN[k], p = g.path; g.off = off; if (!p) continue;
        if (off) { if (p.enabled) p.enabled = false; } else if (show && !p.enabled) p.enabled = true;
      }
      if (!is(L.step) || H.failing || lvLeft(k) > 0 || SN[k] >= lvMax(k)) continue;
      const key = k + SN[k]; if (!SN.said[key]) { SN.said[key] = true; radio(SN[k] + 1 >= lvMax(k) ? 'vera.lv3' : 'vera.lv2', true); }
      if (host() && crewOn(L.spots()[SN[k]], L.near)) lvSet(k, SN[k] + 1);
    }
  };
  const nextGuard = (list, level) => { let best = null, bd = 1e9; const p = me(); for (const g of list) if (g && !g.down && g.a && (level == null || g.level === level)) { const d = dist(p, g.a); if (d < bd) { bd = d; best = g.a; } } if (!best) return null; SC.x = best.x; SC.y = best.y; SC.z = best.z; return SC; };
  const free = (x, z, yTop, depth) => HS.free(x, z, yTop, depth);
  const kerbAt = (x, z, along = 0) => {
    const nr = AF.PLAN.nearestRoad(x, z), R = nr && nr.road; if (!R) return null;
    const dx = R.b[0] - R.a[0], dz = R.b[1] - R.a[1], L = Math.hypot(dx, dz) || 1, t = AF.clamp(nr.t + along / L, 0, 1);
    const cx = R.a[0] + dx * t, cz = R.a[1] + dz * t; let nx = -dz / L, nz = dx / L; if ((x - cx) * nx + (z - cz) * nz < 0) { nx = -nx; nz = -nz; }
    const o = R.w / 2 - 1.8, kx = cx + nx * o, kz = cz + nz * o;
    return { x: kx, z: kz, y: AF.W.groundY(kx, kz), yaw: Math.atan2(dx, dz), nx, nz, cx, cz, road: R };
  };
  const rel = (o, yaw, fwd, right, up) => [o.x + Math.sin(yaw) * fwd - Math.cos(yaw) * right, o.y + up, o.z + Math.cos(yaw) * fwd + Math.sin(yaw) * right];
  const head = (n, up = 1.55) => [n.x, n.y + up, n.z];
  const spotFor = (at, k = mySlot()) => {
    if (!at || !k) return at;
    const yaw = at.yaw || 0, side = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.3, p = free(at.x - Math.cos(yaw) * side, at.z + Math.sin(yaw) * side, at.y + 2, 4);
    return { x: p.x, y: p.y, z: p.z, yaw };
  };
  const planeAt = () => { for (const pl of A.planes || []) if (pl !== AF.planes.cur && pl.net == null && !pl.ghost && pl.onGround) { SC.x = pl.x; SC.y = pl.y; SC.z = pl.z; return SC; } return A.plane; };
  const resetPlanes = () => { for (const pl of A.planes || []) if (pl !== AF.planes.cur && pl.net == null && !pl.ghost && Math.hypot(pl.x - pl.home.x, pl.z - pl.home.z) > 3) AF.planes.reset(pl); };
  const leaveFlight = () => { const pl = AF.planes && AF.planes.cur; if (AF.mode === 'fly' && pl && !pl.onGround) pl.ghost = true; };
  const place = (s) => AF.setMode('walk', { x: s.x, y: s.y, z: s.z, yaw: s.yaw || 0, snap: true });
  // Moving the crew (a restore, the way out of a cutscene — never a step transition): at once, under a short dip to black; the travel
  // veil only when the place still has to stream in. The clock of the step waits for the veil, and nobody sees the crew for a moment.
  const GRACE = 4;
  const goTo = (at, label, seat) => {
    if (!at) return;
    if (AF.mode === 'cctv' && AF.cctv) AF.cctv.close();
    const s = spotFor(at), c = AF.camera.position, far = Math.hypot(c.x - s.x, c.z - s.z) > 160;
    leaveFlight();
    if (AF.health.dead) { AF.health.dead = false; AF.health.v = AF.health.max; }
    place(s); if (seat) seat();
    H.grace = GRACE;
    if (far && !AF.TEST && AF.stream && AF.stream.travel && !AF.stream.traveling) {
      H.moving = true; MI.fadeUp(9);
      const done = current(() => { H.moving = false; H.grace = GRACE; MI.fadeUp(0.3); });
      AF.stream.travel({ label, go: () => {} }).then(done, done);
    } else MI.fadeUp(0.35);
  };
  // a passenger seat in whatever \`driver\` is driving (their snapshot has to arrive first)
  const rideAlong = (driver, tries = 40) => {
    if (AF.mode !== 'walk' || !AF.coop || !AF.coop.freeSeat) return;
    const lists = [VV && VV.cars, AF.planes && AF.planes.list, AF.island && AF.island.jetski && AF.island.jetski.skis];
    for (const L of lists) if (L) for (const v of L) if (v.net === driver && v.active !== false && AF.coop.freeSeat(v) > 0) { AF.setMode('passenger', { veh: v }); return; }
    if (tries > 0) later(() => rideAlong(driver, tries - 1), 250);
  };

  // ---------------------------------------------------------------- cutscenes (staging + cameras: 81-heist-cuts): every client plays its own copy
  // A scene belongs to its step: when the step moves on (the crew has seen it, the host skipped) a copy still running ends at once, and
  // cutAfter() leaves the world as the scene would have, whether it was watched, skipped or never shown (?test).
  const closeCut = () => { if (!H.cutting) return; H.cutting = false; const f = H.cutAfter; H.cutAfter = null; if (f) f(); };
  const endCut = () => { if (MI.cut.on) MI.cut.finish(true); closeCut(); };
  const cutscene = (name, after) => {
    H.cutting = true; H.cutAfter = after || null;
    const fin = current(() => { if (!H.cutting) return; closeCut(); H.flag.cut = true; });
    if (AF.TEST || !HC) { fin(); return; }
    let c = null; try { c = HC.make(name, CK); } catch (e) { AF.warnOnce('heist cutscene ' + name, e); }
    if (!c) { fin(); return; }
    c.onEnd = fin;
    leaveFlight(); if (AF.mode === 'cctv' && AF.cctv) AF.cctv.close();
    if (AF.mode === 'drive' && VV && VV.exitCar) VV.exitCar();
    if (AF.audio && AF.audio.voicePreload) AF.audio.voicePreload(c.shots.map((sh) => sh.vo).filter(Boolean));
    hushVoices();
    // a crewmate who isn't there yet joins the others behind the veil first
    const at = c.pose || me(), cam = AF.camera.position;
    if (AF.stream && AF.stream.travel && !AF.stream.traveling && Math.hypot(cam.x - at.x, cam.z - at.z) > 260) {
      H.moving = true; const go = current(() => { H.moving = false; if (!MI.cut.play(c)) fin(); });
      AF.stream.travel({ label: c.title, go: () => { if (c.pose) place(c.pose); } }).then(go, go);
    } else if (!MI.cut.play(c)) fin();
  };
  const cutDone = () => !!H.flag.cut;
  // ---- the depot (AF.hideout, 44-hideout) and Vera's car
  const HO = () => (AF.hideout && AF.hideout.door && AF.hideout.table ? AF.hideout : null);
  // a story car that is no longer needed: gone (soft: left to the forget policy while somebody can see it, or sits in it)
  const dropCar = (c, soft) => { if (!c) return null; c.mission = false; c.temp = true; c.chaser = null; if (!c.player && VV.removeCar && !(soft && Math.hypot(c.x - AF.camera.position.x, c.z - AF.camera.position.z) < 160)) VV.removeCar(c); return null; };
  const carTo = (c, x, y, z, yaw) => { c.x = x; if (y != null) c.y = y; c.z = z; c.yaw = yaw; c.v = c.vx = c.vz = 0; c.pitch = c.roll = 0; VV.placeMesh(c); if (c.interact) c.sync(); return c; };
  const veraCar = (x, y, z, yaw) => {
    if (!VV || !VV.makeCar) return null;
    if (!H.vcar || H.vcar.dead || H.vcar.active === false) { try { const car = VV.makeCar('duesy', 2, x, z, yaw, { y }); car.temp = false; car.parked = true; car.mission = true; H.vcar = car; } catch (e) { AF.warnOnce('heist vera car', e); return null; } }
    return H.vcar.player || H.vcar.net != null ? H.vcar : carTo(H.vcar, x, y, z, yaw);
  };
  // Vera stands at the depot's map table while the job is on (at the Blue Heron otherwise)
  const veraTo = (p) => { const n = H.vera; if (!n || !p) return n; n.x = p.x; n.y = p.y; n.z = p.z; n.yaw = n.yaw0 = p.yaw || 0; n.root.position.set(p.x, p.y, p.z); n.root.rotation.y = n.yaw; if (n.interact) { n.interact.x = p.x; n.interact.y = p.y + 1; n.interact.z = p.z; } return n; };
  const veraHome = () => { if (H.vera) { AF.npc.setHidden(H.vera, false); H.vera.greetT = H.on ? Infinity : -99; } return veraTo({ x: A.vera.x, y: A.vera.y, z: A.vera.z, yaw: A.veraYaw }); };
  const depotSet = () => { const ho = HO(); if (!ho) return; if (H.vera) { AF.npc.setHidden(H.vera, false); H.vera.greetT = Infinity; } veraTo(ho.vera); const c = H.vcar; if (!c || c.dead || c.active === false || (!c.player && c.net == null && dist(c, ho.park) > 60)) veraCar(ho.park.x, ho.park.y, ho.park.z, ho.park.yaw || 0); };
  // a car on rails for a camera: run = { pts, s: seconds, ease: 1 = pulls away from standing }; the pose is a function of the time alone
  const CR = { x: 0, y: 0, z: 0, yaw: 0 };
  const carOn = (run, t) => {
    const c = H.vcar; if (!c || c.dead) return null;
    if (!run.len) { run.len = [0]; for (let i = 1; i < run.pts.length; i++) run.len.push(run.len[i - 1] + Math.hypot(run.pts[i][0] - run.pts[i - 1][0], run.pts[i][2] - run.pts[i - 1][2])); }
    const L = run.len, all = L[L.length - 1], u = AF.clamp(t / run.s, 0, 1), k = run.ease ? u * u * (1.6 - 0.6 * u) : u * (2 - u) * 0.35 + u * 0.65;
    const at = (d) => { d = AF.clamp(d, 0, all); let i = 1; while (i < L.length - 1 && L[i] < d) i++; const f = (d - L[i - 1]) / (L[i] - L[i - 1] || 1), a = run.pts[i - 1], b = run.pts[i]; CR.x = a[0] + (b[0] - a[0]) * f; CR.y = a[1] + (b[1] - a[1]) * f; CR.z = a[2] + (b[2] - a[2]) * f; return CR; };
    at(k * all + 3); const fx = CR.x, fz = CR.z; at(k * all - 3); const bx = CR.x, bz = CR.z; at(k * all);
    const g = AF.surfaceBelow(CR.x, CR.z, CR.y + 4, 12);
    c.x = CR.x; c.y = Number.isFinite(g) ? g : CR.y; c.z = CR.z; if (Math.hypot(fx - bx, fz - bz) > 0.5) c.yaw = Math.atan2(fx - bx, fz - bz);
    c.v = 0; VV.placeMesh(c); return c;
  };
  // what 81-heist-cuts may touch (everything here is undone or repeated by the step the scene leads to)
  const CK = {
    A, get HB() { return HB.spots; }, get street() { return A.veraStreet; }, depot: HO, slot: mySlot, pose: (at) => spotFor(at), sfx: (id) => sfx(id),
    npc: (k) => HS.npc[k], show: (k, on) => HS.showNpc(k, on), car: veraCar, carOn,
    vera: (p) => (p ? veraTo(p) : H.vera), hideVera: (on) => { if (H.vera) AF.npc.setHidden(H.vera, on); },
    // the crew's bodies go on ahead to the next place (side > 0 spreads the crew, out of the picture)
    sendCrew: (at, side) => { const s = spotFor(at), P = AF.player; P.teleport(s.x - (side || 0), s.y, s.z, s.yaw); if (P.mesh) P.mesh.rotation.y = P.yaw; },
    dropCrate: (on) => { if (HS.props.dropCrate) HS.props.dropCrate.visible = !!on; },
    spray: () => { if (carUp()) repaint(H.car); const g = A.garage; if (AF.fx) for (let k = 0; k < 3; k++) AF.fx.burst('steam', g.x + (k - 1) * 1.2, g.y + 1.4, g.z, 8, { spread: 2.5 }); },
    carOut: () => paintOut(),
  };

  // ---------------------------------------------------------------- the story, step by step
  // sc: the set (people + zone) that is live · where: the place's name (restore label, "Continue the job") · at(): where a restore puts
  // the crew (spotFor spreads them) · seat(restored): takes a seat after that · enter(restored): what the step sets up (idempotent) ·
  // got: the facts finishing it earns · cut: a cutscene step (name, what is true after it) · cues: [line, when?, urgent?] Vera and the
  // others on the radio, each once a run · line / tag / mark: the objective, the marker's label, its place · big: a checkpoint worth a toast ·
  // mu: the music · hostOnly: only the host decides it's done · time: hours to hold (host sets) · act: the title card
  const flyLine = (to, get) => (flying() ? to : AF.mode === 'skydive' ? null : get);
  const ST = [
    { id: 'drive', where: 'the Blue Heron', sc: 'none', at: () => A.c0, time: 20.6, mu: 'mu_brief', vo: ['vera.b1', 'vera.d1', 'vera.d2', 'vera.d3'],
      cut: () => cutscene('drive', () => { const ho = HO(); depotSet(); if (ho) goTo(ho.door, ho.name); }) },
    { id: 'maproom', where: 'Dry Creek Depot', sc: 'none', at: () => (HO() ? HO().door : A.vera), tag: 'Map table', line: 'Join Vera at the {map table}', mark: () => (HO() ? HO().table : null),
      enter: () => depotSet(), done: () => !HO() || near(HO().table, 3.8, 2.6), mu: 'mu_brief', time: 20.8 },
    { id: 'brief', sc: 'none', at: () => (HO() ? HO().crew[0] : A.vera), enter: () => depotSet(), cut: () => (HO() ? cutscene('brief') : (H.flag.cut = true)), vo: ['vera.b2', 'vera.w1', 'vera.b3', 'vera.w2', 'vera.w3', 'vera.w4'], mu: 'mu_brief', time: 20.9 },
    { id: 'uniform', big: true, where: 'Kovac\u2019s tailor shop', act: 'Act I \u00b7 Papers', sc: 'shop', at: () => A.shopDoor, tag: () => (H.got.uniform ? 'Out' : H.got.grille ? 'Uniforms' : 'Kovac\u2019s'), line: () => uniformLine(),
      mark: () => (H.got.uniform ? A.shopDoor : H.got.grille ? A.rail : A.grille || A.shopDoor), enter: () => depotSet(), done: () => !!H.got.uniform && !inShop(), got: ['grille', 'uniform'], mu: 'mu_stealth', time: 21.2,
      cues: [['vera.b4', () => !nearSpot(A.shopDoor, 60)], ['vera.b5', () => !nearSpot(A.shopDoor, 60)], ['vera.shop', () => nearSpot(A.shopDoor, 45) && !H.got.grille]] },
    { id: 'forger', where: 'Harbour Stationers', sc: 'ezra', at: () => A.ezraDoor, tag: 'Ezra', line: () => (mgDone('papers') ? 'Wait for the crew\u2019s papers' + mgTag('papers') : 'Get pilot papers from {Ezra Quill}'), mark: () => A.ezra, done: () => !!H.got.papers, got: ['papers'], mu: 'mu_plan', cues: [['vera.shop2']] },
    { id: 'gate', where: 'Westgate Airfield', sc: 'gate', at: () => A.gateSpot, tag: 'Crew gate', line: 'Show your papers at the {crew gate}', mark: () => A.gate, done: () => !!H.got.cleared, got: ['cleared'], mu: 'mu_plan', cues: [['vera.ezra']] },
    { id: 'plane', where: 'the Westgate apron', sc: 'gate', at: () => A.apron, tag: 'Plane', line: 'Board a {plane} on the apron', mark: () => planeAt(), enter: () => resetPlanes(), done: () => flying(), mu: 'mu_plan' },
    { id: 'fly', where: 'the Westgate apron', sc: 'none', at: () => A.apron, tag: () => (flying() ? 'Serena Isle' : 'Plane'), line: () => (RADAR.on ? 'Stay inside the {green altitude band}' : flyLine('Fly south and land on {Serena Isle}', onIsland() ? 'Get out at {Serena Isle}' : 'Take a {plane} to Serena Isle') || 'Land on {Serena Isle}'),
      mark: () => (flying() || AF.mode === 'skydive' || onIsland() ? A.strip : planeAt()), enter: (r) => { if (r) resetPlanes(); }, done: () => onIsland() && (AF.mode === 'walk' || landed()), mu: 'mu_island',
      cues: [['tower.t1', () => flying()], ['vera.plane', () => flying()], ['tower.t2', () => flying() && dist(me(), A.plane) > 900], ['vera.island', () => dist(me(), A.strip) < 700]] },
    { id: 'kit', big: true, where: 'Serena Isle', act: 'Act II \u00b7 Serena Isle', sc: 'kit', at: () => A.c2, tag: 'Kit', line: 'Meet {Kit Morrow} on the hotel terrace', mark: () => A.kit, enter: () => kitReset(), done: () => near(A.kit, 5, 4), mu: 'mu_island', time: 21.9, cues: [['vera.kit']] },
    { id: 'kitcut', where: 'Hotel Serena', sc: 'kit', at: () => A.kitMeet, cut: () => cutscene('kitcut'), got: ['kitkey'], vo: ['kit.k1', 'kit.k2', 'kit.k3', 'kit.k4'], mu: 'mu_island' },
    { id: 'follow', where: 'Hotel Serena', sc: 'kit', at: () => A.kitMeet, tag: 'Kit', line: () => (kitThere() ? 'Join {Kit} in the study' : 'Follow {Kit}'), mark: () => kitMark(), enter: () => { H.got.kitkey = true; kitLead(); }, done: () => !SEC() || (kitThere() && nearKit(4.5)), mu: 'mu_island' },
    { id: 'secret', where: 'the hotel study', sc: 'kit', at: () => { const s = SEC(); return s ? { x: s.room.x, y: s.room.y, z: s.room.z + 1.4, yaw: s.door.yaw } : A.tunnelEntry; }, tag: 'Bookcase', line: 'Go through the {bookcase door}', mark: () => (SEC() ? SEC().stairTop : A.tunnelEntry), enter: (r) => { kitWait(); secretOpen(r); }, done: () => !SEC() || inPassage(), mu: 'mu_tension' },
    { id: 'passage', where: 'the secret passage', sc: 'tunnel', at: () => { const s = SEC(); return s ? { x: s.tunnelIn.x, y: s.tunnelIn.y, z: s.tunnelIn.z, yaw: 0 } : A.tunnelEntry; }, tag: 'Tunnel', line: 'Follow the {secret passage}', mark: () => passMark(), enter: () => { const s = SEC(); if (s && s.open) s.open(true); }, done: () => !SEC() || near(SEC().exit, 7, 6) || inTube() || near(A.tunnelEntry, 9, 6), mu: 'mu_tension' },
    { id: 'cache', big: true, where: 'the smugglers\u2019 tunnel', sc: 'tunnel', at: () => (H.crack > 0 || (H.CP && H.CP.q) ? A.cacheStand : passEnd()), tag: 'Arms cache', line: () => cacheLine(), mark: () => A.cache, done: () => !!H.got.cache, got: ['cache'], mu: 'mu_tension',
      cues: [['vera.tunnel'], ['vera.maze', () => nearSpot(A.cache, 30)], ['vera.tough', () => S && S.zone && S.zone.alarm && !H.siege]] },
    { id: 'cave', where: 'the arms cache', sc: 'tunnel', at: () => A.cacheStand, tag: 'Sea cave', line: 'Leave through the {sea cave}', mark: () => A.caveExit, done: () => near(A.caveExit, 7, 6) || near(A.cove, 10, 6), mu: 'mu_tension', cues: [['vera.gear']] },
    { id: 'ambush', where: 'Moretti\u2019s cove', sc: 'none', at: () => A.caveExit, tag: 'Jet skis', line: 'Fight your way to the {jet skis}', mark: () => nearestSki(), enter: () => { resetSkis(); ambush(); }, done: () => ambushOver(), mu: 'mu_action', cues: [['vera.cove', null, true], ['tony.cove']] },
    { id: 'chase', where: 'Moretti\u2019s cove', sc: 'none', at: () => A.cove, seat: () => rideSki(), tag: () => (onSki() ? 'Chasers' : 'Jet ski'), line: () => (onSki() || !CH.list.length ? 'Shoot down the {chasers}' + (CH.list.length ? ' \u2014 ' + chaseLeft() + ' left' : '') : 'Get on a {jet ski}'), mark: () => (onSki() ? chaseMark() : nearestSki()),
      enter: (r) => { const C = CB(); if (C) C.clearGoons(); if (r) resetSkis(); if (host()) chaseStart(); }, done: () => chaseOver(), mu: 'mu_chase', hostOnly: true, cues: [['tony.chase', null, true], ['vera.chase']] },
    { id: 'ski', where: 'the open sea', sc: 'none', at: () => A.cove, seat: () => rideSki(), tag: () => (onSki() || near(A.pontoon, 40, 9) ? 'Solace Queen' : 'Jet ski'), line: () => (onSki() || near(A.pontoon, 40, 9) ? 'Ride to the {Solace Queen}' : 'Get back on a {jet ski}'), mark: () => (onSki() || near(A.pontoon, 40, 9) ? A.pontoon : nearestSki()),
      enter: (r) => { const C = CB(); if (C) C.clearGoons(); if (r) resetSkis(); }, done: () => onQueen() || near(A.pontoon, 8), mu: 'mu_island', cues: [['vera.ski'], ['vera.ski2', () => dist(me(), A.pontoon) < 420]] },
    { id: 'uniforms', big: true, where: 'the Solace Queen', act: 'Act III \u00b7 The Queen', sc: 'queen', at: () => A.c4, tag: () => (!H.took.waiter ? 'Waiter' : crewN() > 1 && !H.took.dealer ? 'Dealer' : 'Officer'), line: () => uniformsLine(),
      mark: () => (myStingRole() ? null : !H.took.waiter ? A.pantry : crewN() > 1 && !H.took.dealer ? A.crewLounge : secMark()), enter: () => holster(), done: () => allUniformed(), mu: 'mu_casino', time: 22.3,
      cues: [['vera.q1'], ['vera.q2', () => crewN() > 1], ['vera.qsolo', () => crewN() < 2], ['vera.q2b', () => crewN() > 2], ['vera.qsec']] },
    { id: 'lace', where: 'the crew stairs', sc: 'queen', at: () => A.crewStairs, tag: () => (myStingRole() === 'waiter' ? (H.laced ? 'Detective' : 'Bar') : 'Salon door'), line: () => laceLine(), mark: () => laceMark(),
      enter: () => { holster(); H.laced = false; H.detT = 0; H.detGone = false; }, done: () => !!H.got.detOut && H.detGone, got: ['detOut'], mu: 'mu_casino', hostOnly: true, cues: [['vera.det1'], ['vera.det2', () => crewN() > 1]] },
    { id: 'salon', where: 'the crew stairs', sc: 'queen', at: () => A.crewStairs, tag: 'Salon', line: 'Take the {crew stairs} up to the salon', mark: () => A.salonDoor, enter: () => holster(), done: () => near(A.salon, 7, 3), mu: 'mu_casino', cues: [['vera.det3']] },
    { id: 'sting', where: 'the High Rollers\u2019 Salon', sc: 'queen', at: () => A.salon, tag: () => stingTag(), line: () => stingLine(), mark: () => stingMark(), enter: () => { holster(); H.anger = 0; H.strikes = 0; H.tray = false; }, done: () => !!H.got.key, got: ['key'], mu: 'mu_casino',
      cues: [['vera.q4', () => crewN() > 1], ['vera.q5', () => crewN() > 1], ['vera.q4b', () => crewN() > 2]] },
    { id: 'silas', where: 'the High Rollers\u2019 Salon', sc: 'queen', at: () => A.salon, tag: 'Silas', line: 'See {Silas} behind the purser\u2019s cage', mark: () => A.silas, enter: () => { holster(); if (LN() && LN().openStaff) LN().openStaff(true); }, done: () => near(A.silas, 3.6, 3), mu: 'mu_casino', cues: [['vera.got']] },
    { id: 'silascut', where: 'Silas\u2019s office', sc: 'queen', at: () => A.silasMeet, enter: () => { if (LN() && LN().openStaff) LN().openStaff(true); }, cut: () => cutscene('silascut', () => goTo(A.c5, 'the Pleasure Pier')), vo: ['silas.s1', 'silas.s2', 'silas.s3'], mu: 'mu_casino' },

    { id: 'wheels', big: true, where: 'the Motor Exchange', act: 'Act IV \u00b7 Firepower', sc: 'none', at: () => A.wheelsWalk, tag: () => (anyCar() ? 'Army stash' : 'Car'), line: () => (anyCar() ? 'Drive east to the {army stash}' : 'Get in {Vera\u2019s car}'),
      mark: () => (anyCar() ? A.armyGate : rideUp() ? H.ride : A.wheelsSpot), enter: (r) => wheels(r), done: () => !A.army || dist(me(), A.army) < (AF.mode === 'walk' ? 75 : 46), mu: 'mu_plan', time: 23, cues: [['vera.army1']] },
    { id: 'armycut', where: 'the Ochre Flats', sc: 'army', at: () => A.armyWalk, enter: (r) => { if (r) armyRide(); }, cut: () => cutscene('armycut'), vo: ['vera.army2', 'vera.army3'], mu: 'mu_stealth' },
    { id: 'army', where: 'the Ochre Flats', sc: 'army', at: () => A.armyWalk, tag: () => (atCrate() && !anyCar() && !carNear(A.armyCrate, 9) ? 'Car' : 'Launchers'), line: () => armyLine(), mark: () => (atCrate() && !anyCar() && !carNear(A.armyCrate, 9) && rideUp() ? H.ride : A.armyCrate || null),
      enter: (r) => { if (r) armyRide(); }, done: () => !!H.got.crate, got: ['crate'], mu: 'mu_stealth' },
    { id: 'haul', where: 'the Ochre Flats', sc: 'none', at: () => A.armyWalk, seat: () => rideHaul(), tag: () => (anyCar() ? 'Drop' : 'Car'), line: () => (anyCar() ? 'Drive the crate to {Southfield Farm}' : 'Get back in the {car}'), mark: () => (anyCar() || !rideUp() ? A.farmDrop : H.ride), enter: (r) => { if (r) armyRide(); }, done: () => !!H.got.drop, got: ['drop', 'launchers'], mu: 'mu_plan', cues: [['vera.army4', null, true]] },
    { id: 'farmcut', where: 'Southfield Farm', sc: 'farm', at: () => A.farmDrop, enter: () => armoredAt(A.armor, 0), cut: () => cutscene('farmcut', () => CK.dropCrate(true)), vo: ['vera.army5', 'vera.farm2', 'vera.farm5'], mu: 'mu_stealth', time: 23.3 },
    { id: 'farm', where: 'Southfield Farm', sc: 'farm', at: () => A.farmDrop, tag: 'Armoured car', line: () => (farmHot() ? 'Get in the {armoured car}!' : 'Sneak to the {armoured car} and get in'), mark: () => (carUp() ? H.car : A.armor), enter: (r) => armoredAt(A.armor, 0, r), done: () => inHeistCar(), mu: 'mu_stealth' },
    { id: 'carchase', big: true, where: 'Southfield Farm', sc: 'farm', at: () => beside(A.armor), seat: () => rideArmor(), tag: () => (!inHeistCar() ? 'Armoured car' : CC.helis ? 'Helicopters' : 'Chasers'), line: () => ccLine(), mark: () => (inHeistCar() || !carUp() ? ccMark() : H.car), enter: (r) => ccEnter(r), done: () => ccOver(), mu: 'mu_chase', hostOnly: true, cues: [['tony.farm', null, true], ['tony.cc', null, true], ['vera.cc1']] },
    { id: 'paint', where: 'the desert road', sc: 'none', at: () => beside(A.paintSpot), seat: () => rideArmor(), tag: () => (inHeistCar() ? 'Dusty\u2019s' : 'Armoured car'), line: () => (inHeistCar() ? 'Drive into {Dusty\u2019s Respray}' : 'Get back in the {armoured car}'), mark: () => (inHeistCar() || !carUp() ? A.garageDoor : H.car),
      enter: (r) => armoredAt(A.paintSpot, 0, r), done: () => !!H.got.paint, got: ['paint'], mu: 'mu_plan', cues: [['vera.garage1', null, true]] },
    { id: 'paintcut', where: 'Dusty\u2019s Respray', sc: 'none', at: () => A.garageSide, enter: (r) => { if (r) { armoredAt({ x: A.garage.x, z: A.garage.z, yaw: A.garageDoor.yaw || 0 }, 0, true); } }, cut: () => { const ride = seatNow(); cutscene('paintcut', () => { paintOut(); if (ride) seatBack(ride); else goTo(A.garageOut, whereOf(H.i)); }); }, vo: ['vera.garage2', 'vera.paint2'], mu: 'mu_brief', time: 23.7 },
    { id: 'park', where: 'Dusty\u2019s Respray', sc: 'none', at: () => A.garageOut, seat: () => rideArmor(), tag: () => (inHeistCar() ? 'Charter Street' : 'Armoured car'), line: () => (inHeistCar() ? 'Park on {Charter Street} by the bank' : 'Get back in the {armoured car}'), mark: () => (H.got.wheels ? null : inHeistCar() || !carUp() ? A.carSpot : H.car),
      enter: (r) => { if (r || !carUp()) paintOut(true); }, done: () => !!H.got.wheels, got: ['wheels'], mu: 'mu_plan' },
    { id: 'nightcut', where: 'Charter Street', sc: 'roof', at: () => HB.spots.ladder, enter: () => { parkCar(); rifleCase(true); }, cut: () => cutscene('nightcut', () => goTo(HB.spots.ladder, 'City Hall')), vo: ['vera.n1'], mu: 'mu_stealth', time: 0 },
    { id: 'vantage', big: true, where: 'City Hall', act: 'Act IV \u00b7 Midnight', sc: 'roof', at: () => HB.spots.ladder, tag: () => (onCityRoof() ? 'Roof edge' : 'Ladder'), line: () => (onCityRoof() ? 'Take position at the {roof edge}' : 'Climb the {ladder} on City Hall'), mark: () => (onCityRoof() ? HB.spots.vantage : HB.spots.ladder), enter: () => { parkCar(); lendSniper(); rifleCase(true); }, done: () => onCityRoof() && dist(AF.player, HB.spots.vantage) < 10, mu: 'mu_stealth' },
    { id: 'snipe', where: 'City Hall\u2019s roof', sc: 'roof', at: () => LV.roof.spots()[SN.roof - 1], tag: () => snipeTag('roof'), line: () => snipeLine('roof'), mark: () => snipeMark('roof'), enter: () => { parkCar(); lendSniper(); rifleCase(false); }, done: () => vantageLeft() === 0, got: ['sniped'], mu: 'mu_stealth', hostOnly: true, cues: [['vera.n2']] },
    { id: 'zooplane', where: 'Westgate Airfield', sc: 'none', at: () => A.apron, tag: 'Plane', line: 'Take a {plane} from Westgate', mark: () => planeAt(), enter: () => { parkCar(); resetPlanes(); }, done: () => flying(), mu: 'mu_plan', time: 0.4, cues: [['vera.n3'], ['vera.n4']] },
    { id: 'zoojump', where: 'Westgate Airfield', sc: 'zoo', at: () => A.apron, tag: () => (flying() || AF.mode === 'skydive' ? 'Great Banyan' : 'Plane'), line: () => flyLine('Bail out over the {Great Banyan}', 'Get back in a {plane}') || 'Steer for the {treehouse deck}', mark: () => (flying() || AF.mode === 'skydive' ? A.treeDeck : planeAt()), enter: (r) => { if (r) resetPlanes(); }, done: () => jumpedTo(A.banyan, 45), mu: 'mu_tension', cues: [['vera.m2', () => flying()]] },
    { id: 'zoosnipe', big: true, where: 'the Treetop Trail', sc: 'zoo', at: () => (SN.zoo > 1 ? LV.zoo.spots()[SN.zoo - 1] : A.treeDeck), tag: () => snipeTag('zoo'), line: () => snipeLine('zoo'), mark: () => snipeMark('zoo'), enter: () => lendSniper(), done: () => zooSnipeLeft() === 0, mu: 'mu_stealth', hostOnly: true, cues: [['vera.n5'], ['vera.zooall', () => atPerch('zoo')]] },
    { id: 'lions', where: 'the Treetop Trail', sc: 'zoo', at: () => A.treeDeck, tag: 'Lion house', line: 'Reach the {lion house}', mark: () => A.denGate, done: () => near(A.denGate, 3.2, 2.5) || belowZoo(), mu: 'mu_stealth', cues: [['vera.n6']] },
    { id: 'den', where: 'the lion house', sc: 'zoo', at: () => A.denGate, tag: 'Hatch', line: 'Creep past the lions to the {hatch}', mark: () => A.hatch, done: () => near(A.hatch, 2.2, 2.5) || belowZoo(), mu: 'mu_stealth', cues: [['vera.z2']] },
    { id: 'bunker', where: 'the old hatch', sc: 'zoo', at: () => A.hatchTop || A.hatch, tag: () => (belowZoo() ? 'Kestrel' : 'Hatch'), line: () => (belowZoo() ? 'Follow the tunnels to the {Kestrel junction}' : 'Open the {hatch} and climb down'), mark: () => (belowZoo() ? A.server : A.hatch), done: () => near(A.server, 3, 2.5), mu: 'mu_stealth', cues: [['vera.z3']] },
    { id: 'hack', where: 'the Kestrel junction', sc: 'zoo', at: () => A.serverWalk || A.server, tag: 'Terminal', line: 'Hack the {Kestrel terminal}', mark: () => A.server, done: () => !!H.got.hacked, got: ['hacked'], mu: 'mu_stealth' },
    { id: 'drain', where: 'the Kestrel junction', sc: 'none', at: () => A.serverWalk || A.server, tag: 'Street', line: 'Climb the {drain stair} to the street', mark: () => (AF.player.y < -1 ? A.manhole : A.street), done: () => (dist(me(), A.street) < 9 && AF.player.y > -1) || flying(), mu: 'mu_plan', time: 0.7, cues: [['vera.n7']] },
    { id: 'bankplane', where: 'Westgate Airfield', sc: 'none', at: () => A.apron, tag: 'Plane', line: 'Take another {plane} from Westgate', mark: () => planeAt(), enter: () => resetPlanes(), done: () => flying(), mu: 'mu_plan', cues: [['vera.n8']] },
    { id: 'bankjump', where: 'Westgate Airfield', sc: 'roof', at: () => A.apron, tag: () => (flying() || AF.mode === 'skydive' ? 'Sky deck' : 'Plane'), line: () => flyLine('Bail out over the bank\u2019s {sky deck}', 'Get back in a {plane}') || 'Steer for the steel {sky deck}', mark: () => (flying() || AF.mode === 'skydive' ? HB.spots.skyDeck : planeAt()), enter: (r) => { if (r) resetPlanes(); }, done: () => !!H.flag.chuted && onBankTop(), mu: 'mu_tension' },
    { id: 'roofclear', big: true, where: 'the Harbour Trust roof', sc: 'roof', at: () => HB.spots.podium || HB.spots.skyDeck, tag: () => (roofLeft() ? 'Guard' : 'Roof door'), line: () => (roofLeft() ? 'Clear the roof \u2014 {' + roofLeft() + (roofLeft() > 1 ? ' guards' : ' guard') + '} left' : 'Go down to the {roof door}'),
      mark: () => (roofLeft() ? nextGuard(HB.roofGuards(false)) : AF.player.y > 15.5 ? HB.spots.deckStair : HB.spots.bulkhead), enter: () => parkCar(), done: () => roofLeft() === 0 && near(HB.spots.bulkhead, 5, 2.5), mu: 'mu_stealth', time: 0.9, cues: [['vera.n9']] },
    { id: 'door', where: 'the Harbour Trust roof', sc: 'bank', at: () => HB.spots.bulkhead, tag: 'Roof door', line: () => (H.got.hatch ? 'Go in through the {roof door}' : 'Unlock the {roof door}'), mark: () => HB.spots.bulkhead, done: () => inStair() || inBank(), got: ['hatch'], mu: 'mu_stealth', cues: [['vera.n12', () => !H.got.hatch], ['vera.hatch2', () => !!H.got.hatch]] },
    { id: 'vault', where: 'the bank stairs', sc: 'bank', at: () => HB.spots.landing, tag: 'Vault', line: 'Reach the {vault door}', mark: () => HB.spots.gate, done: () => near(HB.spots.gate, 2.8, 2), mu: 'mu_stealth', cues: [['vera.cams'], ['vera.tip', () => H.t > 45]] },
    { id: 'keys', where: 'the bank stairs', sc: 'bank', at: () => HB.spots.landing, tag: 'Vault keys', line: () => (H.lockT > 0 ? 'Turn {both keys} \u2014 ' + Math.ceil(H.lockT) + ' s' : 'Override the {time lock} on the tablet'), mark: () => HB.spots.keys[H.grip[0] > 0 ? 1 : 0], done: () => !!H.got.gate, got: ['gate'], mu: 'mu_stealth', cues: [['vera.keys']] },
    { id: 'lasers', where: 'the bank stairs', sc: 'bank', at: () => HB.spots.landing, tag: 'Cage', line: () => (H.got.lasersOff ? 'Walk to the {deposit cage}' : 'Get past the {laser grid}'), mark: () => HB.spots.cage, done: () => inVaultFar() || !!H.got.cage, mu: 'mu_stealth', cues: [['vera.laser']] },
    { id: 'drill', where: 'the deposit cage', sc: 'bank', at: () => HB.spots.cage, tag: 'Drill', line: 'Drill open the {deposit cage}', mark: () => HB.spots.cage, done: () => !!H.got.cage, got: ['cage'], mu: 'mu_stealth', cues: [['vera.drill'], ['vera.loadout', () => S && S.zone && S.zone.alarm && !H.loadout]] },
    { id: 'cash', where: 'the deposit cage', sc: 'bank', at: () => HB.spots.cage, tag: 'Cash', line: () => 'Grab the {cash bags} \u2014 ' + H.bags.filter(Boolean).length + ' of 4', mark: () => nextBag(), done: () => H.bags.every(Boolean), mu: 'mu_stealth', cues: [['vera.cash']] },
    { id: 'escape', big: true, where: 'the fire exit', act: 'Act V \u00b7 The Getaway', sc: 'bank', at: () => (H.got.exit ? HB.spots.fire : HB.spots.exitIn), tag: () => (H.got.exit ? 'Armoured car' : 'Fire exit'), line: () => (H.got.exit ? 'Get to the {armoured car}' : 'Open the {fire exit}'),
      mark: () => (!H.got.exit ? HB.spots.exitPad : carUp() ? H.car : A.car), enter: () => getaway(), done: () => (H.got.exit && inCar()) || flying(), got: ['exit'], mu: 'mu_chase', time: 1.2, cues: [['vera.g1', () => !!H.got.exit, true]] },
    { id: 'jets', where: 'Charter Street', sc: 'none', at: () => beside(A.carSpot), seat: () => rideArmor(), tag: 'Jet', line: () => (H.flag.jetsOn ? 'Shoot down the {jets} \u2014 ' + jetsLeft() + ' left' : 'Get to the {armoured car}'), mark: () => jetMark(), enter: (r) => { if (r) getaway(); jetsStart(); }, done: () => jetsOver(), mu: 'mu_chase', hostOnly: true, cues: [['vera.jets1', null, true]] },
    { id: 'run', where: 'Charter Street', sc: 'none', at: () => beside(A.carSpot), seat: () => rideArmor(), tag: 'Plane', line: () => (nearSpot(A.plane, 90) ? 'Board a {plane}' : 'Race to {Westgate Airfield}'), mark: () => planeAt(), enter: (r) => { if (r) getaway(); run(); }, done: () => flying(), mu: 'mu_chase', cues: [['vera.g2']] },
    { id: 'away', where: 'Westgate Airfield', sc: 'none', at: () => A.apron, tag: () => (flying() || onKey() ? 'Corsair Key' : 'Plane'), line: () => (onKey() ? 'Land on {Corsair Key}' : flyLine('Fly the cash to {Corsair Key}', 'Get in a {plane}') || 'Steer for {Corsair Key}'), mark: () => (flying() || onKey() || AF.mode === 'skydive' ? A.keyStrip : planeAt()),
      enter: (r) => { if (r) resetPlanes(); returnLoadout(); const C = CB(); if (C) { if (C.unlend) { C.unlend('seeker'); C.unlend('bazooka'); } if (C.jetMission) C.jetMission(null); } }, done: () => onKey() && (AF.mode === 'walk' || landed()), mu: 'mu_tension', cues: [['vera.g5']] },

    { id: 'stash', big: true, where: 'Corsair Key', act: 'Act VI \u00b7 Corsair Key', sc: 'key', at: () => A.c8, tag: 'Hangar', line: 'Carry the cash to the {hangar}', mark: () => A.stash, done: () => near(A.stash, 4, 3), mu: 'mu_tension', time: 1.9, cues: [['vera.k1']] },
    { id: 'betray', where: 'the hangar', sc: 'key', at: () => A.finaleMeet, cut: () => cutscene('betray', () => { for (const k of ['silas2', 'kit2', 'tony', 'vera2']) HS.showNpc(k, false); }), vo: ['silas.k1', 'silas.k2', 'kit.t1', 'silas.k3', 'kit.t2', 'tony.k1', 'vera.k2'], mu: 'mu_tension' },
    { id: 'fight', big: true, where: 'the hangar', sc: 'key', at: () => A.finaleMeet, tag: () => (hasLmg() ? (bossUp() ? 'Boss' : 'Fight') : 'LMG'), line: () => (!hasLmg() ? 'Grab the {LMG} from Silas\u2019s crate' : bossUp() ? 'Take down {' + bossName() + '}' : 'Fight off {Moretti\u2019s men}'), mark: () => (hasLmg() ? bossMark() : A.crate),
      enter: () => fight(), done: () => fightOver(), mu: 'mu_finale', hostOnly: true, cues: [['tony.k2']] },
    { id: 'finale', where: 'the hangar', sc: 'key', at: () => A.finaleMeet, enter: () => HS.showNpc('vera2', true), cut: () => cutscene('finale'), vo: ['vera.f1', 'vera.f2', 'vera.f3'], mu: 'mu_brief', time: 5.7 },
  ];
  const IDX = {}; ST.forEach((s, i) => { IDX[s.id] = i; });
  // general guidance for the steps that need a new skill (no key names: the same words on a keyboard, a pad or a phone)
  const SKY = 'Bail out high over the target, open the chute early, steer for the deck and flare just before touchdown.';
  const TIPS = {
    uniform: 'Stay low and out of the torchlight. Line up the pins to pick a lock.',
    plane: 'Open the throttle down the runway, ease the nose up, bank to turn.',
    cache: 'Take guards from behind for a silent kill, then hide the bodies.',
    chase: 'Keep riding and shoot from the saddle.',
    uniforms: 'Hands empty. Strike from behind, take the uniform, hide the body.',
    lace: 'The detective trusts only the waiter.',
    army: 'Quiet: take soldiers from behind. Loud: drive straight up to the crate.',
    farm: 'The yard opens fire the moment anyone gets in. Be ready to drive.',
    carchase: 'Driver: weave round mines and roadblocks. Gunners: hold the trigger, then reload.',
    snipe: 'Shoot when no other guard can see the one you drop.',
    zoojump: SKY,
    zoosnipe: 'Nobody on the ground can see you up here. Being seen in the zoo means five stars.',
    bankjump: SKY,
    door: 'The Kestrel tablet works cameras, lights and locks.',
    jets: 'Seeker: hold a jet in the box until it turns green, then fire. Bazooka: lead the target.',
  };
  for (const s of ST) if (TIPS[s.id]) s.tip = TIPS[s.id];
  // the bank's own steps (inside, with the tablet) and the night's zoo steps
  const BANK = new Set(['door', 'vault', 'keys', 'lasers', 'drill', 'cash']), ZOO = new Set(['zoojump', 'zoosnipe', 'lions', 'den', 'bunker', 'hack']);
  const is = (id) => H.on && H.i === IDX[id];
  const lineOf = (s) => (typeof s.line === 'function' ? s.line() : s.line) || '';
  const tagOf = (s) => (typeof s.tag === 'function' ? s.tag() : s.tag);
  const back = (i, key) => { for (let k = i; k >= 0; k--) if (ST[k][key] != null) return ST[k][key]; return ''; };
  const actOf = (i) => back(i, 'act') || 'Prologue \u00b7 The pitch', whereOf = (i) => back(i, 'where');
  // ---------------------------------------------------------------- the night: helpers shared by the roof, the zoo and the bank
  const isAny = (set) => H.on && !!ST[H.i] && set.has(ST[H.i].id);
  const nearSpot = (p, r) => dist(me(), p) < r;
  const belowZoo = () => { const p = AF.player, d = A.server; return AF.mode === 'walk' && !!d && p.y < (A.hatch ? A.hatch.y - 2.5 : -2) && dist(p, A.hatch) < 60; };
  const inShop = () => { const b = A.shopBox, p = AF.player; return AF.mode === 'walk' && !!b && p.x > b[0] && p.x < b[3] && p.z > b[2] && p.z < b[5] && p.y < b[4]; };
  const uniformLine = () => (H.got.uniform ? 'Slip out of {Kovac\u2019s} unseen'
    : !H.got.grille ? (mgDone('grille') ? 'Cover the crew at the grille' + mgTag('grille') : near(A.shopDoor, 30) ? 'Pick the lock on the {night grille}' + mgTag('grille') : 'Break into {Kovac\u2019s tailor shop}')
      : mgDone('rail') ? 'Wait for the crew\u2019s uniforms' + mgTag('rail') : 'Take a {pilot uniform} off the rail' + mgTag('rail'));
  const cacheLine = () => (!H.siege && !H.crack ? 'Sneak through the maze to the {arms cache}' : H.crackOn && H.cracker !== mySlot() ? 'Hold them off \u2014 lock ' + Math.min(CRACK_N, H.crack + 1) + ' of ' + CRACK_N : 'Crack the {arms cache} \u2014 lock ' + Math.min(CRACK_N, H.crack + 1) + ' of ' + CRACK_N);
  // the bank's state follows the facts (every client)
  const applyNight = () => {
    if (!HB || !HB.ready) return;
    const inside = isAny(BANK), loot = is('lasers') || is('drill') || is('cash');
    HB.door('bulkhead', !!H.got.hatch); HB.door('gate', !!H.got.gate); HB.cage(!!H.got.cage); if (HB.exit) HB.exit(!!H.got.exit);
    if (H.got.lasersOff) HB.killLasers(); else HB.lasers(loot && !H.bags.every(Boolean));
    let mask = 0; for (let k = 0; k < 4; k++) if (!H.bags[k] && (inside || is('escape'))) mask |= 1 << k; HB.bagsShow(H.got.cage || loot ? mask : 0);
    if (AF.den && AF.den.setActive) AF.den.setActive(isAny(ZOO));
    // the drain's street hatch opens only once Kestrel is hacked: the crew's way out to Westgate
    if (AF.den && AF.den.setDrain) AF.den.setDrain(H.on && !!H.got.hacked && (is('hack') || is('drain') || is('bankplane')));
    tableau(is('betray') || is('fight') || is('finale'));
  };
  // the four bags on the hangar floor (Corsair Key), the rifle case at the foot of City Hall's ladder
  const tableau = (on) => { if (HB && HB.lootAt) HB.lootAt(on ? A.lootSpot : null); };
  const rifleCase = (on) => { if (HB && HB.rifleCase) HB.rifleCase(on); };
  const gotList = () => Object.keys(H.got).filter((k) => H.got[k]);
  // Vera's silenced sniper rifle: lent for the roof watch and the zoo, kept (a loan) until the job ends
  const lendSniper = () => { const C = CB(); if (C && C.lend && !(C.has && C.has('sniper'))) C.lend('sniper', 25); };
  // seen at the zoo or on the bank roof: every cop in the city (five stars); the job waits until they lose you, or a retry
  const blown = (where) => {
    const C = CB(); if (!C || !H.on || H.failing) return;
    const G = AF.G || {}, top = G.stars && G.stars.length ? G.stars[G.stars.length - 1] : 400;
    C.crime(Math.max(1, top - C.heat + 5), 'heist');
    radio('vera.n10', true); sfx('jg_spot');
    MI.shard('Spotted at the ' + where, 'Lose the police, or retry the checkpoint', 'fail', 3600);
  };
  // ---- Serena: Kit leads the crew to the hotel's back room and opens the bookcase door (AF.island.heist.secret, 44-island)
  const SEC = () => { const I = AF.island && AF.island.heist, s = I && I.secret; return s && s.kitPath && s.kitPath.length && s.exit ? s : null; };
  const KL = { i: 0, on: false, done: false, wait: 0 };
  const kitNpc = () => HS.npc && HS.npc.kit;
  const kitPose = (n, x, y, z, yaw) => { n.x = x; n.y = y; n.z = z; if (yaw != null) n.yaw = n.yaw0 = yaw; n.root.position.set(x, y, z); n.root.rotation.y = n.yaw; if (n.interact) { n.interact.x = x; n.interact.y = y + 1; n.interact.z = z; } };
  const kitReset = () => { const n = kitNpc(), s = SEC(); KL.on = false; KL.done = false; KL.i = 0; if (n) { n.walk = 0; kitPose(n, A.kit.x, A.kit.y, A.kit.z, A.kitYaw); } if (s && s.open) s.open(false); };
  const kitWait = () => { const s = SEC(), n = kitNpc(); if (!s || !n) return; const w = s.kitWait || s.room; n.walk = 0; kitPose(n, w.x, w.y, w.z, w.yaw); KL.on = false; KL.done = true; };
  const kitLead = () => { const s = SEC(), n = kitNpc(); if (!s || !n) return; kitReset(); KL.on = true; KL.wait = 1.2; if (!H.said.has('kit.f1')) { H.said.add('kit.f1'); speak('kit.f1', n); } };
  const crewNear = (x, z, r) => {
    const p = AF.player; if (AF.mode === 'walk' && Math.hypot(p.x - x, p.z - z) < r) return true;
    if (online() && AF.coop && AF.coop.players) for (const q of AF.coop.players.values()) if (q && q.seen && !q.dead && Math.hypot(q.x - x, q.z - z) < r) return true;
    return false;
  };
  const kitTick = (dt) => {
    const n = kitNpc(), s = SEC(); if (!n || !s || !KL.on) return;
    if (KL.wait > 0) { KL.wait -= dt; return; }
    const P = s.kitPath, q = P[KL.i];
    if (!q) { KL.on = false; KL.done = true; n.walk = 0; const w = s.kitWait; if (w) kitPose(n, w.x, w.y, w.z, w.yaw); return; }
    // Kit waits whenever nobody in the crew is within 9 m of him
    if (!crewNear(n.x, n.z, 9)) { n.walk = 0; return; }
    const dx = q[0] - n.x, dz = q[2] - n.z, d = Math.hypot(dx, dz);
    if (d < 0.12) { KL.i++; return; }
    const sp = 1.5, st = Math.min(d, sp * dt);
    n.yaw += AF.angDiff(n.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 8); n.yaw0 = n.yaw;
    kitPose(n, n.x + dx / d * st, n.y + (q[1] - n.y) * Math.min(1, dt * 8), n.z + dz / d * st); n.walk = sp;
  };
  const kitThere = () => KL.done;
  const nearKit = (r) => { const n = kitNpc(); return !!n && near(n, r, 3); };
  const kitMark = () => { const n = kitNpc(); if (!n) return A.kit; SC.x = n.x; SC.y = n.y; SC.z = n.z; return SC; };
  const secretOpen = (restored) => {
    const s = SEC(), n = kitNpc(); if (!s) return;
    if (restored) { if (s.open) s.open(true); return; }
    if (n) speak('kit.f2', n);
    later(() => { if (!SEC()) return; if (s.open) s.open(true); sfx('latch'); if (n) speak('kit.f3', n); }, AF.TEST ? 0 : 2400);
  };
  // a clear standing spot at the end of the passage, back `m` metres from where it breaks into the Morettis' tube (out of the guards' sight)
  const passEnd = (m = 9) => {
    const s = SEC(); if (!s) return A.tunnelEntry; const P = s.path || [];
    for (let i = P.length - 1; i > 0; i--) { const q = P[i]; if (Math.hypot(q[0] - s.exit.x, q[2] - s.exit.z) >= m && !AF.boxBlocked(q[0], q[1] + 0.05, q[2], 0.3, 1.7)) return { x: q[0], y: q[1], z: q[2], yaw: Math.atan2(s.exit.x - P[i - 1][0], s.exit.z - P[i - 1][2]) }; }
    return s.exit;
  };
  const inPassage = () => { const s = SEC(), p = AF.player; if (!s || AF.mode !== 'walk') return false; return (s.tunnelIn && near(s.tunnelIn, 3, 3)) || (dist(p, s.stairTop || s.room) < 14 && p.y < (s.room ? s.room.y : p.y) - 1.6); };
  // inside the Morettis' tube itself (not Kit's passage)
  const inTube = () => { const O = AF.outland, p = AF.player; return AF.mode === 'walk' && !!O && !!O.tunnelMain && O.tunnelMain(p.x, p.z) === 2 && O.tunnelInfo.s > 2; };
  // the next waypoint along the passage ahead of the player (the gold marker leads the way underground)
  const passMark = () => {
    const s = SEC(); if (!s) return A.tunnelEntry; const P = s.path || [], p = AF.player;
    if (P.length < 2) return s.exit;
    let bi = 0, bd = 1e9; for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i][0] - p.x, P[i][2] - p.z); if (d < bd) { bd = d; bi = i; } }
    const q = P[Math.min(P.length - 1, bi + 3)]; if (bi + 3 >= P.length - 1) return s.exit;
    SC.x = q[0]; SC.y = q[1]; SC.z = q[2]; return SC;
  };

  // ---------------------------------------------------------------- uniforms + who wears what
  const myLook = () => (AF.save.looks && AF.friends.current && AF.save.looks[AF.friends.current.id]) || (AF.friends.current && AF.friends.current.look) || AF.player.look;
  const dress = (kind) => {
    if (kind === H.wear || !AF.player || !AF.player.setLook) return;
    H.wear = kind || null; H.wears[mySlot()] = H.wear;
    AF.player.setLook(kind && HS ? HS.uniform(myLook(), kind) : myLook());
    send({ op: 'wear', k: H.wear || '' });
  };
  const wears = (slot) => (slot === mySlot() ? H.wear : H.wears[slot]);
  // another character picked from the menu mid-job: dressed for the step, back with the crew (the title had sent them home)
  AF.on('friend', () => { if (!H.on) return; later(() => { outfit(); const s = ST[H.i]; if (!s.cut) goTo((s.at && s.at()) || A.vera, whereOf(H.i)); }, 0); });

  // ---------------------------------------------------------------- scenes: which set is live (people, zones, music beds)
  const scene = (name) => {
    if (!HS || !HS.ready) return;
    const on = (k) => name === k;
    HS.show('watch', on('shop')); HS.show('shop2', on('shop')); HS.show('shop3', on('shop')); if (HS.props.rail) HS.props.rail.visible = on('shop');
    if (HS.grille) HS.grille(on('shop') && !H.got.grille); HS.shopShut = on('shop'); if (HS.racks) HS.racks(on('shop'));
    HS.showNpc('ezra', on('ezra')); HS.showNpc('gate', on('gate') || on('ezra'));
    HS.showNpc('kit', on('kit'));
    for (const k in HS.walkers) if (/^(tunnel|post|wave)/.test(k)) HS.show(k, on('tunnel'));
    for (const k of ['steward', 'waiter', 'dealer', 'sec0', 'sec1', 'sec2', 'sec3', 'sec4', 'sec5']) HS.show(k, on('queen'));
    HS.show('detective', on('queen') && !(H.got.detOut && (H.detGone || H.i > IDX.lace)));
    for (const k of ['door', 'prescott', 'celeste', 'pit']) HS.showNpc(k, on('queen'));
    for (let k = 0; k < 6; k++) HS.show('farm' + k, on('farm'));
    for (let k = 0; k < 6; k++) HS.show('army' + k, on('army'));
    if (HS.props.armyCrate) HS.props.armyCrate.visible = on('army') && !H.got.crate;
    if (HS.props.dropCrate) HS.props.dropCrate.visible = H.on && !!H.got.drop && H.i <= IDX.farm;
    for (const k of ['vera2', 'silas2', 'kit2']) HS.showNpc(k, on('key') && H.i <= IDX.betray);
    HS.showNpc('tony', false);   // he only walks in on the betrayal
    if (HS.props.crate) HS.props.crate.visible = on('key');
    // the night: the zoo's Kestrel guards, the bank's roof watch (the sniper and the jump), the bank itself once the crew is on its roof
    HS.show('watchman', on('zoo')); for (let k = 0; k < (HS.zooN || 7); k++) HS.show('zoo' + k, on('zoo'));
    const armed = on('bank') || (on('roof') && (is('bankjump') || is('roofclear')));
    if (HB && HB.ready) { if (HB.on !== armed) HB.night(armed); if (HB.roof && HB.roofOn !== (on('roof') || on('bank'))) HB.roof(on('roof') || on('bank')); }
    if (!on('zoo') && AF.den && AF.den.setActive) AF.den.setActive(false);
    // zones are reset by resetWorld (a checkpoint); moving between scenes never revives anyone
    const zone = on('shop') ? 'shop' : on('tunnel') ? 'tunnel' : on('queen') ? 'queen' : on('farm') ? 'farm' : on('army') ? 'army' : on('zoo') ? 'zoo' : on('roof') ? 'roof' : on('bank') ? 'bank' : null;
    if (S && (!S.zone || S.zone.id !== zone)) S.activate(zone);
    H.scene = name;
  };
  // music: the step's bed, the action track while a fight or an alarm is on
  let muCur = null;
  const music = () => {
    let id = null;
    if (H.on) { const s = ST[H.i]; id = s ? s.mu || null : null; if ((S && S.zone && S.zone.alarm && S.zone.mode === 'fight') || (is('ambush') && H.goonsN)) id = 'mu_action'; if (is('carchase')) id = HE.on && helisLeft() ? 'mu_finale' : 'mu_chase'; }
    if (id !== muCur) { muCur = id; if (AF.audio && AF.audio.music) AF.audio.music(id, { fade: 2.5 }); }
  };
  // ---------------------------------------------------------------- markers + HUD
  const MK2 = { sting: () => (myStingRole() === 'dealer' ? A.dealer : null), uniforms: () => (crewN() > 1 && !H.took.dealer ? A.crewLounge : null) };
  const markers = () => {
    const s = ST[H.i];
    if (!s || (!s.mark && !s.cut)) { MI.unblip('heist-obj'); MI.unblip('heist-2'); return; }
    if (!s.mark) MI.unblip('heist-obj');
    else MI.blip('heist-obj', { at: () => (H.on && ST[H.i] && ST[H.i].mark ? ST[H.i].mark() : null), on: () => H.on && !H.failing && !H.moving && !!(ST[H.i] && ST[H.i].mark && ST[H.i].mark()), kind: 'objective', label: tagOf(s) || '', primary: true, marker: true, r: 1.8, y: null });
    const m2 = MK2[s.id];
    if (!m2) MI.unblip('heist-2');
    else MI.blip('heist-2', { at: m2, on: () => H.on && !H.failing && !!m2(), kind: 'objective', label: 'Partner', marker: true, r: 1.4, y: null });
  };
  let hudT = 0;

  // ---------------------------------------------------------------- no progress while wanted: the job waits until the police lose you
  // (the getaway and the Key's gunfight are the exceptions — the heat is the story there)
  const HEAT_OK = new Set(['army', 'haul', 'farm', 'carchase', 'escape', 'jets', 'run', 'away', 'fight']);
  const wanted = () => { const C = CB(); return !!C && C.stars > 0; };
  const wantedHold = () => { if (!H.on || !wanted()) return false; const s = ST[H.i]; return !!s && !s.cut && !HEAT_OK.has(s.id); };
  let nagT = -1e9;
  const wantedNag = (now) => {
    const t = AF.clock.t; if (t - nagT < (now ? 2.5 : 12)) return; nagT = t;
    sfx('ui_alert'); MI.shard('Wanted', 'Lose the police first \u2014 the job waits until they\u2019ve lost your trail', 'info', 2800);
  };
  H.wantedHold = wantedHold;

  // ---------------------------------------------------------------- step engine
  const radioCue = (id, first, when) => { if (H.said.has(id)) return; H.said.add(id); radio(id, first, when); };
  // the step's radio lines, each once a run (a retry doesn't repeat them): checked five times a second
  let cueT = 0;
  const cueTick = (dt) => {
    if ((cueT -= dt) > 0) return; cueT = 0.2;
    const c = ST[H.i].cues; if (!c) return;
    for (let k = 0; k < c.length; k++) if (!(H.cue & (1 << k)) && (!c[k][1] || c[k][1]())) { H.cue |= 1 << k; radioCue(c[k][0], !!c[k][2]); }
  };
  const enter = (i, restored) => {
    endCut();
    H.i = i; H.t = 0; H.flag = {}; H.cue = 0; H.sentFor = -1; H.lifting = false; H.votes.clear(); H.voteT = 0; H.stuck = 0;
    const s = ST[i];
    if (s.time != null && host() && !restored) AF.time.set({ hours: s.time, paused: true });
    if (s.act && !s.cut && !restored) MI.shard('The Harbour Trust Job', s.act, 'start', 3200);
    if (!restored && i > 0) { sfx(s.big ? 'jg_pass' : 'ui_check'); if (s.big) note('Checkpoint', 'ok'); }
    hudT = doneT = 0;
    // a how-to tip for the step's controls (top-left on desktop, a toast on touch), once a run
    const tip = s.tip && !H.said.has('tip.' + s.id) ? s.tip : '';
    if (tip) H.said.add('tip.' + s.id);
    if (AF.touch) { if (tip) note(tip, 'mission'); } else if (UI.help) UI.help(tip, 9000);
    if (s.sc != null) scene(s.sc); else if (restored) scene('none');
    if (s.enter) s.enter(!!restored);
    H.cp = i; if (!restored || !H.CP || H.CP.i !== i) cpTake();
    if (s.cut) s.cut();
    // the next cutscene's lines start decoding now, so its first line never lands late
    const nx = ST[i + 1]; if (nx && nx.vo && AF.audio && AF.audio.voicePreload) AF.audio.voicePreload(nx.vo);
    markers(); applyNight(); music();
    AF.emit('heist', H);
  };
  const advance = (from) => {   // host
    if (!H.on || from !== H.i || H.failing) return;
    for (const k of ST[from].got || []) H.got[k] = true;
    if (H.i + 1 >= ST.length) { finish(true); return; }
    enter(H.i + 1, false); send({ op: 'st', i: H.i, g: gotList() });
  };
  // a cutscene step moves on when everyone has seen it (or skipped it), at the latest 15 s after the first
  const vote = (slot) => { if (!H.votes.size) H.voteT = H.t; H.votes.add(slot); };
  const votesIn = () => H.votes.size > 0 && (crewSlots().every((s) => H.votes.has(s)) || H.t - H.voteT > 15);
  const complete = () => {
    if (H.sentFor === H.i) return; H.sentFor = H.i;
    const s = ST[H.i];
    if (host()) { if (s.cut) vote(mySlot()); else advance(H.i); } else if (!s.hostOnly) send({ op: 'done', i: H.i }, 0);
  };
  const fail = (why) => {
    if (!H.on || H.failing || H.moving) return;
    if (host()) { doFail(why); send({ op: 'fail', why }); }
    else { H.failing = true; send({ op: 'fail', why }, 0); later(() => { if (H.failing === true) H.failing = false; }, 4000); }
  };
  H.fail = fail;
  const cancelAttempt = () => {
    attempt++; clearTimers();
    H.after = H.cutAfter = null; H.cutting = H.busy = H.lifting = H.dealing = H.drilling = H.moving = false;
    AF.PL.still = false;
    if (MI.cut.on) MI.cut.finish(true);
    if (AF.mode === 'cctv' && AF.cctv) AF.cctv.close();
    if (AF.minigame.open) AF.minigame.cancel();
    AF.hud.meterCancel(); MI.clearBars('heist'); hushVoices();
  };
  // the mission failed: a beat to read why, then the crew is back at the checkpoint
  const FAIL_MS = 1300;
  const doFail = (why) => {
    cancelAttempt(); H.failing = 'restore';
    sfx('jg_fail'); later(() => sfx('v_failed'), 500); MI.shard('Mission failed', why || 'The job went sideways.', 'fail', 2000);
    // the host restores and tells the crew ('rs', ordered before any later 'st'); a guest waits for that message
    if (host()) later(() => { retry(true); radio(Math.random() < 0.5 ? 'vera.fail' : 'vera.fail2'); }, AF.TEST ? 0 : FAIL_MS);
  };

  // ---------------------------------------------------------------- checkpoints: the snapshot, the world it stands for, the save
  // snapshot: i step · g facts · k locks open on the cache, q its tripwire is out · sn sniper shifts [roof, zoo] · b cash bags (bits) ·
  // dn guards already dealt with { zone: bits } · tk uniforms { role: slot } · mg own parts done { kind: [slots] } · lo vault loadout
  const ZN = ['shop', 'tunnel', 'queen', 'farm', 'army', 'zoo', 'roof', 'bank'];
  const downBits = (z) => { let m = 0; for (const g of z.guards) if (g.down && !g.reserve && g.i < 30) m |= 1 << g.i; return m; };
  const snap = () => {
    const dn = {}, mg = {}, z = S && S.zone; if (z && ZN.includes(z.id)) { const m = downBits(z); if (m) dn[z.id] = m; }
    for (const k in H.mg) if (H.mg[k].size) mg[k] = [...H.mg[k]];
    let b = 0; for (let k = 0; k < 4; k++) if (H.bags[k]) b |= 1 << k;
    return { i: H.i, g: gotList(), k: H.crack | 0, q: H.siege ? 1 : 0, sn: [SN.roof, SN.zoo], b, dn, tk: Object.assign({}, H.tookBy), mg, lo: H.loadout ? 1 : 0 };
  };
  const cpTake = () => { const C = CB(); H.CP = snap(); H.cpGuns = C && C.snapLent ? C.snapLent() : null; saveCp(); };
  // something was earned inside the step: a retry keeps it (the guns stay as they were when the step began)
  const cpTouch = () => { if (H.on && !H.failing && !H.moving && H.CP && H.CP.i === H.i) { H.CP = snap(); saveCp(); } };
  const factsBefore = (i) => { const g = {}; for (let k = 0; k < i; k++) for (const f of ST[k].got || []) g[f] = true; return g; };
  // a snapshot from anywhere (the save, the host): every field checked, anything odd dropped; null = unusable
  const bits = (v, n) => Number.isInteger(v) && v >= 0 && v < 2 ** n;
  const cleanSnap = (q) => {
    if (!q || typeof q !== 'object' || !Number.isInteger(q.i) || q.i < 0 || q.i >= ST.length) return null;
    const o = { i: q.i, g: [], k: Number.isInteger(q.k) && q.k >= 0 && q.k < CRACK_N ? q.k : 0, q: q.q === 1 ? 1 : 0, sn: [1, 1], b: bits(q.b, 4) ? q.b : 0, dn: {}, tk: {}, mg: {}, lo: q.lo === 1 ? 1 : 0 };
    if (Array.isArray(q.g)) for (const k of q.g) if (GOT.has(k) && !o.g.includes(k)) o.g.push(k);
    if (Array.isArray(q.sn)) for (let k = 0; k < 2; k++) if (Number.isInteger(q.sn[k]) && q.sn[k] >= 1 && q.sn[k] <= 3) o.sn[k] = q.sn[k];
    if (q.dn && typeof q.dn === 'object') for (const z of ZN) if (bits(q.dn[z], 30)) o.dn[z] = q.dn[z];
    if (q.tk && typeof q.tk === 'object') for (const k of Object.keys(q.tk).slice(0, 8)) if (ROLE.test(k) && Number.isInteger(q.tk[k]) && q.tk[k] >= 0 && q.tk[k] <= 3) o.tk[k] = q.tk[k];
    if (q.mg && typeof q.mg === 'object') for (const k in MGF) if (Array.isArray(q.mg[k])) o.mg[k] = q.mg[k].filter((s) => Number.isInteger(s) && s >= 0 && s <= 3).slice(0, 4);
    return o;
  };
  // who wears which of the Queen's uniforms once the crew has them: kept where it still fits the crew, dealt out again where it doesn't
  const deal = (tk, i) => {
    const slots = crewSlots().slice().sort(), out = {}; if (i < IDX.uniforms || i > IDX.silascut) return out;
    for (const k in tk) if (slots.includes(tk[k]) && !Object.values(out).includes(tk[k])) out[k] = tk[k];
    if (i === IDX.uniforms) return out;
    const free = slots.filter((s) => !Object.values(out).includes(s));
    if (out.waiter == null) { if (free.length) out.waiter = free.shift(); else { const k = Object.keys(out).find((q) => q !== 'dealer') || 'dealer'; out.waiter = out[k]; delete out[k]; } }
    if (slots.length > 1 && out.dealer == null) { if (free.length) out.dealer = free.shift(); else { const k = Object.keys(out).find((q) => /^sec/.test(q)); if (k) { out.dealer = out[k]; delete out[k]; } } }
    for (let k = 0; free.length && k < 6; k++) if (out['sec' + k] == null) out['sec' + k] = free.shift();
    return out;
  };
  const resetWorld = (i, soft) => {
    const C = CB(); if (C) { C.clearWanted(); C.clearGoons(); if (C.unlend) C.unlend(); if (C.armor) C.armor(0, 'heist'); if (C.jetMission) C.jetMission(null); }
    H.grip[0] = H.grip[1] = 0; H.lockT = 0; H.anger = 0; H.strikes = 0; H.tray = false; H.goonsN = 0; H.waves = 0; H.bosses.length = 0; H.fightT = 0;
    if (HB && HB.ready) HB.reset();
    if (S) for (const z of ZN) if (S.zones.get(z)) S.reset(z);
    if (AF.den) { if (AF.den.reset) AF.den.reset(); if (AF.den.setHatch) AF.den.setHatch(false); }
    kitReset();
    H.took = {}; H.tookBy = {}; H.mg = {}; H.busy = H.drilling = H.dealing = H.drillR = false; AF.PL.still = false;
    H.crack = 0; H.cracker = -1; H.crackOn = false; H.siege = null; H.pitHold = 0; H.laced = false; H.detT = 0; H.detGone = false; SN.zoo = SN.roof = 1; SN.said = {};
    H.bankWave = null; H.loadout = false; H.exitT = 0; H.ccLeft = null; H.carHp = null;
    chaseClear(); ccClear(true); heliClear();
    if (S && S.carrying) S.carrying = null;
    if (LN() && LN().openStaff) LN().openStaff(false);
    if (H.roadblock) { for (const c of H.roadblock.cars) dropCar(c, soft); H.roadblock = null; }
    H.car = dropCar(H.car, soft); H.ride = dropCar(H.ride, soft); H.vcar = i <= IDX.uniform ? H.vcar : dropCar(H.vcar, soft);
    HS.showNpc('celeste', false); rifleCase(false);
  };
  // the guards a snapshot has already dealt with are gone (nobody finds them); the shifts the rifle cleared never come back
  const gone = (g) => { if (!g || !g.a) return; if (!g.down) S.knockOut(g, 0, 1, 'dead'); g.hid = true; if (g.a.ctl) g.a.ctl.y -= 40; g.a.y -= 40; };
  const applyDown = (q) => {
    if (!S) return; H.hushKO = true;
    try {
      for (const id in q.dn) { const z = S.zones.get(id); if (z) for (const g of z.guards) if (!g.reserve && q.dn[id] & (1 << g.i)) gone(g); }
      if (HB && HB.roofGuards) for (const g of HB.roofGuards()) if (!g.hid && (g.vantage ? q.i > IDX.snipe || g.level < SN.roof : q.i > IDX.roofclear)) gone(g);
      for (const g of HS.zooG || []) if (!g.hid && g.vantage && (q.i > IDX.zoosnipe || g.level < SN.zoo)) gone(g);
      if (H.took.waiter && HS.waiterG && !HS.waiterG.hid) gone(HS.waiterG);
      if (H.took.dealer && HS.dealerG && !HS.dealerG.hid) gone(HS.dealerG);
      (HS.secG || []).forEach((g, k) => { if (H.took['sec' + k] && !g.hid) gone(g); });
    } finally { H.hushKO = false; }
  };
  // clothes, then guns: what the story has given the crew by now, with the ammunition of the checkpoint (never less than a fresh load)
  const outfit = () => {
    const i = H.i, mine = Object.keys(H.tookBy).find((k) => H.tookBy[k] === mySlot());
    H.wear = undefined;   // re-dress for real, whatever the avatar wore when it went wrong
    if (i >= IDX.wheels) dress('night');
    else if (i >= IDX.uniforms) dress(mine ? mine.replace(/^sec\d$/, 'security') : null);
    else if (i > IDX.uniform ? i <= IDX.kitcut : i === IDX.uniform && (H.got.uniform || mgDone('rail'))) dress('pilot');
    else dress(null);
    for (const k in H.tookBy) H.wears[H.tookBy[k]] = k.replace(/^sec\d$/, 'security');
  };
  const arm = () => {
    const C = CB(), i = H.i; if (!C || !C.lend) return;
    const kit = {}; if (H.got.cache) kit.spistol = 60;
    if (i >= IDX.ambush && i <= IDX.ski) kit.tommy = 200;
    if (i >= IDX.vantage && i < IDX.escape) kit.sniper = 25;
    if (H.loadout) { kit.tommy = 250; kit.lmg = 200; if (C.armor) C.armor(100, 'heist'); }
    for (const k in H.cpGuns || {}) if (!kit[k] && !(k === 'minigun' || k === 'seeker' || k === 'bazooka' || (k === 'lmg' && i >= IDX.away))) kit[k] = 1;
    for (const k in kit) { const g = H.cpGuns && H.cpGuns[k], W = C.GUNS[k], had = g ? g.mag + g.ammo : 0; C.lend(k, Math.max(had, g ? W.mag * 2 : kit[k])); }
    if (!C.selectId) return;
    if (i < IDX.cache || (i >= IDX.uniforms && i <= IDX.wheels) || i === IDX.maproom) C.select(0);
    else if (i === IDX.snipe || i === IDX.zoosnipe) C.selectId('sniper');
    else if ((i >= IDX.ambush && i <= IDX.ski) && C.has('tommy')) C.selectId('tommy');
    else if (C.has('spistol')) C.selectId('spistol');
  };
  // the one way into a step from outside it. cp: a snapshot, or a step (index / id: whatever that step implies). o.fresh: play it as if
  // the crew had just arrived (its lines, its title) · o.stay: don't move a crew that is already there
  const snapAt = (v) => cleanSnap({ i: typeof v === 'string' ? IDX[v] : v });
  const restore = (cp, o = {}) => {
    const q = cp && typeof cp === 'object' ? cleanSnap(cp) : snapAt(cp); if (!q) return false;
    const i = q.i, s = ST[i];
    cancelAttempt(); H.failing = false; H.on = true;
    if (['drive', 'passenger', 'jetski', 'climb'].includes(AF.mode) || AF.health.dead) { const p = me(); AF.health.dead = false; place({ x: p.x, y: p.y, z: p.z, yaw: p.yaw || 0 }); }
    leaveFlight();
    resetWorld(i);
    H.i = i; H.CP = q; H.wears = [];
    H.got = factsBefore(i); for (const k of q.g) H.got[k] = true;
    H.bags = [0, 1, 2, 3].map((k) => i > IDX.cash || !!(q.b & (1 << k)));
    H.crack = i === IDX.cache ? q.k : 0; SN.roof = i === IDX.snipe ? q.sn[0] : 1; SN.zoo = i === IDX.zoosnipe ? q.sn[1] : 1; H.loadout = q.lo === 1 && i <= IDX.run;
    for (const k in q.mg) if (i === (k === 'papers' ? IDX.forger : IDX.uniform)) H.mg[k] = new Set(q.mg[k].filter((v) => crewSlots().includes(v)));
    H.tookBy = deal(q.tk, i); for (const k in H.tookBy) H.took[k] = true;
    q.tk = Object.assign({}, H.tookBy);
    const time = back(i, 'time'); if (host() && time !== '') AF.time.set({ hours: time, paused: true });
    AF.health.heal(AF.health.max);
    const at = (s.at && s.at()) || A.vera, guns = H.cpGuns;
    if (!o.stay) { if (s.cut) place(spotFor(at)); else goTo(at, whereOf(i)); }
    enter(i, !o.fresh);
    applyDown(q);
    H.cpGuns = guns; outfit(); arm(); if (o.fresh) cpTake(); else saveCp();
    if (!o.stay && s.seat) s.seat();
    H.grace = GRACE; if (S) S.blind = true; markers();
    return true;
  };
  const newRun = () => {
    attempt++; clearTimers();
    const J = AF.jobs; if (J && J.cur) J.cur.end('You clock off \u2014 there\u2019s a bigger job tonight.');
    H.on = true; H.failing = false; H.got = {}; H.bags = [false, false, false, false]; H.wears = []; H.mg = {}; H.cpGuns = null; H.CP = null; H.said = new Set();
    veraBlip(); sfx('jg_start');
  };
  const begin = () => { newRun(); resetWorld(0); enter(0, false); };
  const start = () => {
    if (H.on) return;
    if (wanted()) { sfx('ui_alert'); MI.shard('Wanted', 'Lose the police first \u2014 Vera won\u2019t talk with heat on you', 'info', 2800); return; }
    if (crewN() < NEED && !H.solo) { note('The job needs a crew of two. Host a co-op game \u2014 or pick "Go alone".', 'warn'); return; }
    if (!host()) { send({ op: 'go' }, 0); return; }
    begin(); send({ op: 'st', i: H.i, g: [] });
  };
  // the job is over (done, called off, the crew gone): the world is as it was before Vera's offer
  const end = (ok, quiet) => {
    if (!H.on) return;
    H.on = false; H.failing = false; cancelAttempt();
    if (AF.mode === 'passenger' && H.car && rideVeh() === H.car && AF.coop) AF.coop.getOut(true);
    const C = CB();
    resetWorld(IDX.finale, true); if (C && ok) C.clearWanted('Corsair Key keeps its secrets. The police lose the trail.');
    H.i = -1; H.CP = null; H.cpGuns = null; H.got = {}; H.flag = {}; H.bags = [false, false, false, false]; H.cp = 0;
    scene('none'); if (S) { S.activate(null); S.blind = false; } if (HB && HB.ready) { HB.night(false); if (HB.roof) HB.roof(false); }
    if (AF.den && AF.den.setDrain) AF.den.setDrain(false);
    dress(null); H.wears = []; veraHome();
    act4Tick(0); tableau(false);
    for (const k of ['heist-alarm', 'heist-drill', 'heist-heli']) if (AF.audio && AF.audio.release) AF.audio.release(k);
    MI.unblip('heist-obj'); MI.unblip('heist-2'); MI.clearBars('heist'); if (AF.hud.job === H.hud) AF.hud.job = null;
    AF.quiet = false; AF.emit('quiet', false);
    if (host()) AF.time.set({ paused: false });
    clearCp();
    if (ok) {
      H.runs++; AF.money.add(H.pay); AF.saveSoon();
      sfx('jg_win'); later(() => sfx('v_complete'), 1300); MI.shard('Heist passed', 'Your cut \u00b7 ' + AF.cash(H.pay), 'pass', 7000);
      later(() => note('Silas\u2019s Cub by the hangar is yours to borrow.', 'ok'), 5000);
      if (AF.save.wear && !AF.TEST && !AF.save.wear.includes('uniform:pilot')) { AF.save.wear.push('uniform:pilot'); AF.saveSoon(); later(() => note('You kept the pilot\u2019s uniform. Westgate\u2019s crew gate opens for it.', 'ok'), 10000); }
    } else if (!quiet) note('The job is off. Vera is back at the Blue Heron.', 'warn');
    veraBlip(); music();
    AF.emit('heist', H);
  };
  const finish = (ok) => { if (!H.on) return; if (host()) send({ op: 'end', ok: ok ? 1 : 0 }); end(ok); };
  // back to the checkpoint. The host decides for the crew and sends the snapshot everyone restores
  const retry = (now) => {
    if (!H.on || (H.failing && !now) || H.moving) return;
    if (!host()) { send({ op: 'retry' }, 0); return; }
    const q = H.CP || snapAt(H.i); q.tk = deal(q.tk, q.i); send({ op: 'rs', s: q }); restore(q);
  };
  H.start = start; H.retry = () => retry(); H.quit = () => (host() ? finish(false) : send({ op: 'quit' }, 0));
  H.dbg = { IDX, ST, begin, enter, restore, snap, cleanSnap, factsBefore, whereOf, TIMERS, skip: () => advance(H.i), solo: (on = true) => { H.solo = on; } };
  H.dbg.jump = (v) => { if (!host()) return; const q = snapAt(v); if (!H.on) { newRun(); } send({ op: 'rs', s: q }); restore(q); };
  // ---------------------------------------------------------------- skip (pause menu): the current step counts as done; the crew goes to the
  // start of the next one (restore: the same state a retry of it would build), its lines and cutscene play as usual
  const skipStep = () => {
    if (!H.on || H.failing || H.moving) return;
    if (!host()) { send({ op: 'skip', i: H.i }, 0); return; }
    const from = H.i, q = snap(); if (from + 1 >= ST.length) { finish(true); return; }
    const C = CB(); H.cpGuns = C && C.snapLent ? C.snapLent() : null;
    q.i = from + 1; q.k = 0; q.q = 0; q.b = 0; q.sn = [1, 1]; q.tk = deal(q.tk, q.i);
    send({ op: 'rs', s: q, sk: 1 }); restore(q, { fresh: true });
  };
  H.skip = skipStep;
  // ---------------------------------------------------------------- the save: "Continue the job" after a reload, a crash, another day
  // AF.save.heist = { v, s: step id, n: snapshot, gu: the lent guns at the checkpoint, sl: this player's slot, rl: 'host' | 'guest' | '', cd: lobby
  // code, at: when }. Written as the checkpoint moves (and flushed by 76 when the page goes away); dropped when the job ends or it is
  // unreadable / from another version.
  const SAVE_V = 2;
  const saveCp = () => {
    if (AF.TEST && !H.testSave || !H.CP) return;
    const gu = {}; for (const k in H.cpGuns || {}) gu[k] = [H.cpGuns[k].mag, H.cpGuns[k].ammo];
    AF.save.heist = { v: SAVE_V, s: ST[H.CP.i].id, n: H.CP, gu, sl: mySlot(), rl: online() ? N.role : '', cd: online() ? N.code : '', at: Date.now() };
    AF.saveSoon();
  };
  const clearCp = () => { if (AF.save.heist && !(AF.TEST && !H.testSave)) { delete AF.save.heist; AF.saveNow(); } };
  // the saved checkpoint, checked: { snap, guns, slot, role, code } or null (an unusable one is thrown away)
  const saved = () => {
    const q = AF.save.heist; if (!q) return null;
    let n = null;
    if (typeof q === 'object' && q.v === SAVE_V && typeof q.s === 'string' && Object.hasOwn(IDX, q.s) && q.n && typeof q.n === 'object') n = cleanSnap(Object.assign({}, q.n, { i: IDX[q.s] }));
    if (!n) { delete AF.save.heist; AF.saveSoon(); return null; }
    const guns = {}, C = CB();
    if (q.gu && typeof q.gu === 'object' && C) for (const k of Object.keys(q.gu).slice(0, 12)) { const g = q.gu[k], W = C.GUNS[k]; if (W && Array.isArray(g) && bits(g[0], 17) && bits(g[1], 17)) guns[k] = { mag: Math.min(g[0], W.mag), ammo: Math.min(g[1], 99999) }; }
    return { snap: n, guns, slot: Number.isInteger(q.sl) && q.sl >= 0 && q.sl <= 3 ? q.sl : 0, role: q.rl === 'guest' ? 'guest' : q.rl === 'host' ? 'host' : '', code: typeof q.cd === 'string' && N && N.validCode && N.validCode(q.cd) ? q.cd : '' };
  };
  H.saved = () => { const q = H.on ? null : saved(); return q ? { step: ST[q.snap.i].id, act: actOf(q.snap.i), where: whereOf(q.snap.i), role: q.role, code: q.code } : null; };
  const resume = () => {
    const q = H.on ? null : saved(); if (!q) return false;
    if (online() && !host()) { note('Your host runs the job. It starts when they do.', 'warn'); return false; }
    newRun(); H.solo = crewN() < NEED; H.cpGuns = q.guns;
    // slots belong to the old session: whoever continues is slot 0 and keeps their own part of the work
    const tk = {}; for (const k in q.snap.tk) if (q.snap.tk[k] === q.slot) tk[k] = 0; q.snap.tk = tk;
    for (const k in q.snap.mg) q.snap.mg[k] = q.snap.mg[k].includes(q.slot) ? [0] : [];
    H.CP = q.snap; restore(q.snap);
    if (online()) send({ op: 'rs', s: H.CP });
    if (!ST[q.snap.i].cut) later(() => MI.shard('The Harbour Trust Job', actOf(H.i), 'start', 3200), 400);
    return true;
  };
  H.resume = resume;
  // ---------------------------------------------------------------- everyone does their own part: a padlock each on the grille, a uniform each
  // off the rail, a licence each from Ezra (the arms cache is the exception). The shared fact (got) lands once
  // every member of the crew has done theirs; the host decides.
  const crewSlots = () => (online() ? [mySlot(), ...N.peers.keys()] : [0]);
  const MGF = { grille: 'grille', rail: 'uniform', papers: 'papers' }, ROLE = /^(waiter|dealer|sec[0-5])$/;
  const mgDone = (k, slot = mySlot()) => !!(H.mg && H.mg[k] && H.mg[k].has(slot));
  const mgCount = (k) => crewSlots().filter((s) => mgDone(k, s)).length;
  const mgTag = (k) => (crewN() > 1 ? ' (' + mgCount(k) + '/' + crewN() + ')' : '');
  const mgCheck = () => { if (!host() || !H.on || !H.mg) return; for (const k in MGF) if (!H.got[MGF[k]] && H.mg[k] && crewSlots().every((s) => mgDone(k, s))) setGot(MGF[k]); };
  const mgMark = (k, slot, remote) => { if (!H.mg) H.mg = {}; (H.mg[k] || (H.mg[k] = new Set())).add(slot); if (!remote) send({ op: 'mg', k }); hudT = 0; cpTouch(); mgCheck(); };
  // ---------------------------------------------------------------- shared facts (got) + their side effects on every client
  const setGot = (k, remote) => {
    if (H.got[k]) return; H.got[k] = true;
    if (!remote) send({ op: 'got', k });
    if (k === 'grille' || k === 'papers' || k === 'key' || k === 'hatch') sfx('jg_pass');
    if (k === 'grille') { sfx('latch'); if (HS.grille) HS.grille(false); radioCue('vera.shop1'); }
    if (k === 'uniform') dress('pilot');
    if (k === 'cache') { const C = CB(); if (C && C.lend) C.lend('spistol', 60); H.siege = null; note('Silenced pistols and a diamond drill.', 'ok'); }
    if (k === 'key') H.lifting = false;
    if (k === 'hacked') { radio('kestrel.in'); note('The Kestrel tablet is yours.', 'ok'); }
    if (k === 'hatch') { radio('kestrel.hatch'); if (HB) HB.door('bulkhead', true); }
    if (k === 'exit') { radio('kestrel.exit'); if (HB && HB.exit) HB.exit(true); }
    if (k === 'wheels') radioCue('vera.drop');
    if (k === 'crate') { sfx('zip_bag'); if (HS.props.armyCrate) HS.props.armyCrate.visible = false; }
    if (k === 'drop') { sfx('zip_bag'); H.got.launchers = true; if (HS.props.dropCrate) HS.props.dropCrate.visible = true; }
    if (k === 'paint' && carUp()) respray(H.car);
    if (k === 'gate') { sfx('vault'); if (HB) HB.door('gate', true); }
    if (k === 'cage') { sfx('latch'); if (HB) HB.cage(true); }
    applyNight(); cpTouch();
  };
  H.setGot = setGot;

  // ---------------------------------------------------------------- act I: the tailor's after dark, Ezra, the crew gate
  const pickGrille = () => {
    if (H.got.grille || H.busy || mgDone('grille')) return;
    H.busy = true; sfx('click_metal');
    play('lockpick', { title: 'Kovac\u2019s night grille', sub: crewN() > 1 ? 'One padlock each' : 'Line up the pins', diff: 0.35, time: 45 },
      (r) => { H.busy = false; if (r && r.ok && is('uniform')) { mgMark('grille', mySlot()); sfx('latch'); } });
  };
  const ezraPapers = () => {
    const n = HS.npc.ezra; if (H.got.papers || H.busy || mgDone('papers')) return;
    H.busy = true; speak('ezra.e1', n);
    later(() => {
      speak('ezra.e2', n);
      play('stamp', { title: 'Forging your pilot\u2019s licence', sub: 'Ezra Quill \u00b7 Harbour Stationers', diff: 0.4 }, (r) => {
        H.busy = false;
        if (r && r.ok) { speak('ezra.done', n); mgMark('papers', mySlot()); } else if (!(r && r.cancelled)) speak('ezra.fail', n);
      });
    }, AF.TEST ? 0 : 2600);
  };
  const showPapers = () => {
    const n = HS.npc.gate; if (H.got.cleared) return;
    if (H.wear !== 'pilot' || !H.got.papers) { speak('gate.no', n); return; }
    speak('gate.g1', n);
    later(() => { speak('gate.g2', n); setGot('cleared'); }, AF.TEST ? 0 : 2400);
  };

  // ---------------------------------------------------------------- act II: the stash maze, the siege at the cache, the cove, the chase
  // The cache has three padlocks and a tripwire: the moment someone starts on it, Moretti's men pour in from both ends of the tube in
  // waves (bigger for a bigger crew) while one cracker works the locks and the rest hold them off with the loud guns off the rack.
  // Solo: put the picks down (Esc) to fight, then carry on from the lock you were on.
  const CRACK_N = 3, WAVE_N = [0, 3, 4, 5, 6];
  const crackCache = () => {
    if (H.got.cache || H.busy) return;
    if (H.crackOn && H.cracker >= 0 && H.cracker !== mySlot()) { note('A crewmate has the locks. Cover them!', 'warn'); return; }
    H.busy = true; H.cracker = mySlot(); H.crackOn = true; send({ op: 'crack', on: 1 }); if (host()) siegeStart();
    const k = Math.min(CRACK_N - 1, H.crack); sfx('click_metal');
    play('lockpick', { title: 'The Moretti arms cache \u00b7 lock ' + (k + 1) + ' of ' + CRACK_N, sub: crewN() > 1 ? 'Your crew holds them off' : 'Put the picks down any time to fight', diff: 0.45 + k * 0.08, time: 75 }, (r) => {
      H.busy = false; H.crackOn = false; send({ op: 'crack', on: 0 });
      if (!is('cache') || H.got.cache || !(r && r.ok)) return;
      const n = Math.max(H.crack, k + 1); H.crack = n; sfx('latch'); send({ op: 'crackp', n });
      if (n >= CRACK_N) { if (host()) setGot('cache'); } else cpTouch();
    });
  };
  const siegeStart = () => {   // host
    if (H.siege || H.got.cache || !is('cache')) return;
    H.siege = { t: 0, wave: 0, next: 2 };
    const z = S && S.zones.get('tunnel');
    if (z) { z.lastSeen.x = A.cache.x; z.lastSeen.y = A.cache.y; z.lastSeen.z = A.cache.z; z.lastSeen.t = AF.clock.t; if (S.zone === z) S.requestAlarm('The cache was wired'); }
    radioCue('vera.siege', true); cpTouch();
  };
  const siegeTick = (dt) => {   // host: the waves keep coming until the cache is open
    const sg = H.siege; if (!sg || !is('cache') || !S || H.got.cache) return;
    const z = S.zones.get('tunnel'); if (!z || S.zone !== z) return;
    sg.t += dt;
    let alive = 0; for (const g of z.guards) if (g.reserve && g.live && !g.down) alive++;
    sg.next -= dt; if (alive === 0 && sg.wave > 0 && sg.next > 5) sg.next = 5;
    if (sg.next > 0) return;
    sg.next = 26; if (alive >= 8) return;
    const n = Math.min(WAVE_N[Math.min(4, crewN())], 8 - alive);
    for (let k = 0; k < n; k++) {
      const i = S.freeReserve('tunnel', 22); if (i < 0) break;
      const sp = A.waveSpawns[(sg.wave + k) % A.waveSpawns.length], o = ((k >> 1) % 3 - 1) * 0.8;
      S.spawn('tunnel', i, sp.x + o, sp.y, sp.z - o);
    }
    sg.wave++; if (!z.alarm) S.requestAlarm('Reinforcements');
    if (sg.wave > 1) radioCue('vera.siege2', false, () => is('cache') && !H.got.cache);
  };
  const SKIS = () => (AF.island && AF.island.jetski && AF.island.jetski.skis) || NONE;
  const freeSki = (s) => s.net == null && AF.island.jetski.cur !== s;
  const nearestSki = () => {
    let best = null, bd = 1e9; const p = me();
    for (const s of SKIS()) { if (!freeSki(s)) continue; const d = dist(p, s); if (d < bd) { bd = d; best = s; } }
    if (best) { SC.x = best.x; SC.y = best.y + 0.5; SC.z = best.z; return SC; }
    return A.cove;
  };
  const onSki = () => { if (AF.mode === 'jetski') return true; const v = rideVeh(); return !!v && SKIS().includes(v); };
  const skiTo = (k, x, z, yaw) => { k.x = x; k.z = z; k.yaw = yaw; k.v = k.w = 0; k.pitch = k.roll = 0; k.vy = k.air = k.land = 0; if (k.wake) { k.wake.position.x = x; k.wake.position.z = z; k.wake.rotation.y = yaw; k.wake.updateMatrixWorld(); } k.sync(); };
  const resetSkis = () => { for (const k of SKIS()) if (k.home && freeSki(k) && dist(k, k.home) > 3) skiTo(k, k.home.x, k.home.z, k.home.yaw); };
  // back on the water after a restore: a ski each (the fourth rides pillion with the host)
  const rideSki = () => {
    const mine = SKIS().filter((k) => k.home && dist(k.home, A.cove) < 40)[mySlot()];
    if (mine && mine.net == null) AF.setMode('jetski', { ski: mine }); else rideAlong(0);
  };
  const ambush = () => {
    const C = CB(), p = AF.player; H.goonsN = 0;
    if (!C || !C.spawnGoon || dist(p, A.cove) > 160) return;
    C.clearGoons();
    // each client spawns its share; the whole crew faces 4 + 2 per player
    const n = Math.max(2, Math.ceil((4 + 2 * crewN()) / crewN()));
    for (let k = 0; k < n; k++) {
      const a = (k + mySlot() * 0.5) / n * PI * 2 + 0.4, r = 16 + (k % 2) * 8, x = A.cove.x + Math.sin(a) * r, z = A.cove.z + Math.cos(a) * r, y = AF.surfaceBelow(x, z, A.cove.y + 14, 30);
      if (!Number.isFinite(y) || y < -0.9 || AF.boxBlocked(x, y + 0.05, z, 0.3, 1.7)) continue;
      if (C.spawnGoon(x, y, z, { kind: k % 3 === 2 ? 'brawl' : 'gun', weapon: k === 1 ? 'smg' : 'pistol', hp: 140 })) H.goonsN++;
    }
  };
  const ambushOver = () => {
    if (AF.mode === 'jetski' || dist(me(), A.cove) > 220) return true;
    return H.t > 6 && !goonsUp();
  };
  // the mob still standing (no garbage: asked every tick of a fight)
  const goonsUp = () => { const C = CB(), L = AF.peopleKit && AF.peopleKit.crowd && AF.peopleKit.crowd.walkers; if (!C) return 0; let n = 0; for (const w of L || C.goons()) if (w.goon && w.act && !(w.agg && w.agg.st === 'down')) n++; return n; };
  // ---- the chase: Moretti men on jet skis come after the crew; nobody heads for the Queen with them on their tail. The host steers them
  // (8 Hz 'ch' to the crew), guests forward their hits ('chit'); riders are path walkers in the 'ride' pose (shared draws, hittable via
  // actor.chase), hulls ride along in the island's jet-ski InstancedMesh (AF.island.jetski.extra).
  const SEA = AF.PLAN.harbour.waterY, CH = { list: [], on: false, sendT: 0, t: 0 };
  const deepAt = (x, z) => AF.W.groundY(x, z) < SEA - 1.5, rideAt = (x, z) => AF.W.groundY(x, z) < SEA - 0.6;
  // the cove is a basin behind a dog-leg channel: a chaser on the other side of it threads the channel's points
  const CVP = AF.PLAN.world.island.cove, inCove = (x, z) => !!CVP && Math.hypot(x - CVP.x, z - CVP.z) < CVP.r + 3;
  const viaChannel = (e, tx, tz, out) => {
    if (!CVP || !CVP.channel || inCove(e.x, e.z) === inCove(tx, tz)) return false;
    const pts = CVP.channel, inward = !inCove(e.x, e.z); let k = 0, bd = 1e9;
    for (let i = 0; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - e.x, pts[i][1] - e.z); if (d < bd) { bd = d; k = i; } }
    if (bd < 9) k += inward ? -1 : 1;
    if (k < 0) { out[0] = CVP.x; out[1] = CVP.z; } else if (k >= pts.length) { out[0] = tx; out[1] = tz; } else { out[0] = pts[k][0]; out[1] = pts[k][1]; }
    return true;
  };
  const WP = [0, 0];
  const chaseMake = (k) => {
    const P = HS.walkers.chase, a = P && P.actors[k]; if (!a) return null;
    const e = { k, x: 0, y: SEA - 0.1, z: 0, yaw: 0, v: 0, hp: 110, alive: true, side: k % 2 ? 1 : -1, fireT: 1.5 + k * 0.4, sink: 0, a, nx: 0, nz: 0, nyaw: 0, pitch: 0.08, roll: 0, on: true, fired: 0, w: 0 };
    a.chase = e; if (AF.walkers && AF.walkers.revive) AF.walkers.revive(a);   // a fresh rider (54's lifecycle helper; chase riders aren't stealth guards)
    const J = AF.island && AF.island.jetski; if (J && J.extra) J.extra.push(e);
    if (P) P.enabled = true;
    return e;
  };
  const chaseClear = () => {
    for (const e of CH.list) { e.on = false; if (e.a) { e.a.chase = null; e.a.ctl = { x: e.x, y: SEA - 60, z: e.z, yaw: 0, moving: false, ph: 0 }; } if (AF.audio) AF.audio.hold('heist-ch' + e.k, 'jetski_loop', 0, 1, e.x, e.y, e.z); }
    CH.list.length = 0; CH.on = false;
    const J = AF.island && AF.island.jetski; if (J && J.extra) J.extra.length = 0;
    if (HS && HS.walkers && HS.walkers.chase) HS.walkers.chase.enabled = false;
  };
  const chaseStart = () => {   // host: they come round the headland, out beyond the cove's channel
    chaseClear(); CH.on = true; CH.t = 0;
    const CV = AF.PLAN.world.island.cove, ch = CV && CV.channel && CV.channel.length ? CV.channel[CV.channel.length - 1] : null;
    const c = ch ? { x: ch[0], z: ch[1] } : A.cove, base = ch ? Math.atan2(ch[0] - CV.x, ch[1] - CV.z) : 0, n = Math.min(8, 1 + 2 * crewN()), p = me();
    for (let k = 0; k < n; k++) {
      const e = chaseMake(k); if (!e) break;
      let x = c.x, z = c.z;
      for (let tries = 0; tries < 30; tries++) {
        const ang = base + ((n > 1 ? k / (n - 1) : 0.5) - 0.5) * 1.6 + (tries % 2 ? 1 : -1) * Math.ceil(tries / 2) * 0.22, r = 60 + (tries % 3) * 20;
        x = c.x + Math.sin(ang) * r; z = c.z + Math.cos(ang) * r; if (deepAt(x, z) && dist({ x, z }, p) > 45) break;
      }
      e.x = e.nx = x; e.z = e.nz = z; e.yaw = e.nyaw = Math.atan2(p.x - x, p.z - z); e.v = 14;
      CH.list.push(e);
    }
  };
  const chaseIngest = (rows) => {   // guest
    if (!is('chase')) return;
    if (CH.list.length !== rows.length) { chaseClear(); CH.on = true; for (let k = 0; k < rows.length; k++) { const e = chaseMake(k); if (e) { e.x = +rows[k][0]; e.z = +rows[k][1]; CH.list.push(e); } } }
    rows.forEach((r, k) => {
      const e = CH.list[k]; if (!e || !Array.isArray(r) || ![r[0], r[1], r[2]].every(Number.isFinite)) return;
      e.nx = r[0]; e.nz = r[1]; e.nyaw = r[2]; e.hp = +r[4] || 0;
      if (e.alive && r[3] !== 1) chaseKill(e);
      if (r[5] > 0) { const slot = (r[5] | 0) - 1, P = slot === mySlot() ? me() : AF.coop && AF.coop.players.get(slot); if (P) chaseTracer(e, P.x, (P.y || SEA) + 0.9, P.z, false); }
    });
  };
  const chaseTracer = (e, tx, ty, tz, hit) => {
    const C = CB(), mx = hit ? 0 : (Math.random() - 0.5) * 3, mz = hit ? 0 : (Math.random() - 0.5) * 3;
    if (C && C.tracer) C.tracer(e.x, e.y + 1.35, e.z, tx + mx, ty, tz + mz, false);
    if (AF.audio) AF.audio.play('gun_smg', { x: e.x, y: e.y + 1.3, z: e.z, vol: 0.85 });
  };
  const chaseKill = (e) => {
    e.alive = false; e.sink = 0; e.v *= 0.5;
    if (e.a) AF.walkers.kill(e.a, Math.sin(e.yaw), Math.cos(e.yaw), 2);
    sfx('splash', { x: e.x, y: SEA, z: e.z });
    if (AF.fx && AF.fx.burst) AF.fx.burst('smoke', e.x, e.y + 0.6, e.z, 3, { size: 0.8, spread: 1.2 });
    if (!chaseLeft() && is('chase')) radioCue('vera.chase2', true);
  };
  const chaseHit = (e, dmg, head, remote) => {
    if (!e || !e.alive) return;
    if (!host()) { send({ op: 'chit', k: e.k, d: Math.round(dmg), h: head ? 1 : 0 }, 0); return; }
    e.hp -= head ? dmg * 2.5 : dmg; void remote;
    if (e.hp <= 0) chaseKill(e);
  };
  const chaseTargets = (out) => {
    out.length = 0; const p = me();
    if (AF.mode !== 'dead') out.push(mySlot(), p.x, p.y, p.z);
    if (online() && AF.coop && AF.coop.players) for (const [slot, r] of AF.coop.players) if (r && r.seen && !r.dead) out.push(slot, r.x, r.y, r.z);
    return out;
  };
  const TG = [], CHROW = [];
  const chaseTick = (dt, t) => {
    if (!CH.list.length) return;
    if (!is('chase')) { chaseClear(); return; }
    CH.t += dt;
    const hostSide = host();
    if (hostSide) chaseTargets(TG);
    for (const e of CH.list) {
      if (!e.alive) {
        e.sink += dt; e.v *= Math.exp(-dt * 1.5); e.x += Math.sin(e.yaw) * e.v * dt; e.z += Math.cos(e.yaw) * e.v * dt;
        e.y = SEA - 0.1 - Math.min(1.2, e.sink * 0.35); e.pitch = 0.08 + Math.min(0.5, e.sink * 0.2);
        if (e.a) { const c = e.a.ctl || (e.a.ctl = { x: 0, y: 0, z: 0, yaw: 0, moving: false, ph: 0 }); c.x = e.x; c.y = e.sink > 2.5 ? SEA - 60 : e.y - 0.02; c.z = e.z; c.yaw = e.yaw; }
        if (e.sink > 5) e.on = false;
        if (AF.audio) AF.audio.hold('heist-ch' + e.k, 'jetski_loop', 0, 1, e.x, e.y, e.z);
        continue;
      }
      if (hostSide) {
        let bi = -1, bd = 1e9;
        for (let i = 0; i < TG.length; i += 4) { const d = Math.hypot(TG[i + 1] - e.x, TG[i + 3] - e.z); if (d < bd) { bd = d; bi = i; } }
        let want = e.yaw, vt = 12;
        if (bi >= 0) {
          const tx = TG[bi + 1], tz = TG[bi + 3], dx = tx - e.x, dz = tz - e.z, d = Math.max(0.1, bd);
          // ride 14 m short of the target and 8 m off to one side: they flank and keep shooting rather than ram
          const px = tx - dx / d * 14 - dz / d * e.side * 8, pz = tz - dz / d * 14 + dx / d * e.side * 8, dd = Math.hypot(px - e.x, pz - e.z);
          want = Math.atan2(px - e.x, pz - e.z); vt = dd > 45 ? 25 : dd > 14 ? 19 : 11;
          if (viaChannel(e, tx, tz, WP)) { want = Math.atan2(WP[0] - e.x, WP[1] - e.z); vt = 15; }
          if ((e.fireT -= dt) <= 0 && d < 46) {
            e.fireT = 0.9 + Math.random() * 0.9;
            // they fire forward-ish, need a clear line, and miss a lot more at a fast or unseen (off-screen) target
            const slot = TG[bi], ty = TG[bi + 2] + 0.9, fwd = (dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)) / d;
            if (fwd > -0.2 && AF.segClear(e.x, e.y + 1.35, e.z, tx, ty, tz)) {
              const sp = Math.hypot(tx - (e.lx ?? tx), tz - (e.lz ?? tz)) / Math.max(1e-3, CH.t - (e.lt ?? CH.t - 1));
              let pHit = AF.clamp(0.32 - d / 130 - sp / 70, 0.04, 0.3);
              if (slot === mySlot()) { V3.set(e.x, e.y + 1, e.z).project(AF.camera); if (V3.z > 1 || Math.abs(V3.x) > 1 || Math.abs(V3.y) > 1) pHit *= 0.3; }
              const hit = Math.random() < pHit;
              chaseTracer(e, tx, ty, tz, hit); e.fired = slot + 1;
              if (hit) { if (slot === mySlot()) { if (AF.health && !AF.health.dead) AF.health.hurt(5 + Math.round(Math.random() * 4), 'gun'); } else send({ op: 'chshot', d: 6 }, slot); }
            }
            e.lx = tx; e.lz = tz; e.lt = CH.t;
          }
        }
        // keep off the rocks: look ahead and swing to the side with water
        const look = Math.max(6, Math.min(14, e.v * 0.7)), ax = e.x + Math.sin(e.yaw) * look, az = e.z + Math.cos(e.yaw) * look;
        if (!rideAt(ax, az)) { const l = e.yaw + 0.9, r = e.yaw - 0.9; want = rideAt(e.x + Math.sin(l) * look, e.z + Math.cos(l) * look) ? l : r; vt = Math.min(vt, 9); }
        const turn = AF.clamp(AF.angDiff(e.yaw, want), -1.9 * dt, 1.9 * dt); e.yaw += turn; e.w = turn / Math.max(dt, 1e-3);
        e.v += (vt - e.v) * (1 - Math.exp(-dt * 1.3));
        const nx = e.x + Math.sin(e.yaw) * e.v * dt, nz = e.z + Math.cos(e.yaw) * e.v * dt;
        if (rideAt(nx, nz) || !rideAt(e.x, e.z)) { e.x = nx; e.z = nz; } else { e.v *= 0.5; e.yaw += 2.2 * dt * (e.side || 1); }
        for (const o of CH.list) { if (o === e || !o.alive) continue; const sx = e.x - o.x, sz = e.z - o.z, s = Math.hypot(sx, sz); if (s > 0.01 && s < 4) { const k = (4 - s) / s * 0.5 * Math.min(1, dt * 4); if (rideAt(e.x + sx * k, e.z + sz * k)) { e.x += sx * k; e.z += sz * k; } } }
      } else {
        const k = 1 - Math.exp(-dt * 6), dx = e.nx - e.x, dz = e.nz - e.z;
        if (dx * dx + dz * dz > 900) { e.x = e.nx; e.z = e.nz; } else { e.x += dx * k; e.z += dz * k; }
        const turn = AF.angDiff(e.yaw, e.nyaw) * k; e.yaw += turn; e.w = turn / Math.max(dt, 1e-3);
      }
      e.y = SEA - 0.1 + Math.sin(t * 2.4 + e.k) * 0.06; e.roll = AF.clamp(-e.w * 0.35, -0.45, 0.45); e.pitch = 0.08;
      if (e.a) { const c = e.a.ctl || (e.a.ctl = { x: 0, y: 0, z: 0, yaw: 0, moving: false, ph: 0 }); c.x = e.x; c.y = e.y - 0.02; c.z = e.z; c.yaw = e.yaw; }
      if (AF.audio) AF.audio.hold('heist-ch' + e.k, 'jetski_loop', 0.75, 0.9 + Math.min(0.5, e.v / 50), e.x, e.y, e.z);
    }
    if (hostSide && online() && (CH.sendT -= dt) <= 0) {
      CH.sendT = 1 / 8; CHROW.length = 0;
      for (const e of CH.list) { CHROW.push([+e.x.toFixed(1), +e.z.toFixed(1), +e.yaw.toFixed(2), e.alive ? 1 : 0, Math.max(0, Math.round(e.hp)), e.fired]); e.fired = 0; }
      send({ op: 'ch', s: CHROW });
    }
  };
  const chaseLeft = () => { let n = 0; for (const e of CH.list) if (e.alive) n++; return n; };
  const chaseMark = () => { let b = null, bd = 1e9; const p = me(); for (const e of CH.list) if (e.alive) { const d = dist(p, e); if (d < bd) { bd = d; b = e; } } if (b) { SC.x = b.x; SC.y = b.y + 1; SC.z = b.z; return SC; } return null; };
  const chaseOver = () => CH.on && CH.t > 3 && CH.list.length > 0 && !chaseLeft();

  // ---------------------------------------------------------------- act III: the Queen — uniforms, the salon, the sting
  const myStingRole = () => (H.wear === 'dealer' ? 'dealer' : H.wear === 'waiter' ? 'waiter' : H.wear === 'security' ? 'security' : null);
  const STAFFW = new Set(['waiter', 'dealer', 'security']);
  const secTaken = () => { let n = 0; for (const k in H.took) if (/^sec/.test(k)) n++; return n; };
  // a crew of two: a waiter and a dealer; three or four: the rest borrow ship's-security uniforms. Every one of them needs a uniform.
  const allUniformed = () => !!H.took.waiter && (crewN() < 2 || !!H.took.dealer) && (crewN() < 3 || secTaken() >= crewN() - 2) && crewSlots().every((s) => STAFFW.has(wears(s)));
  const uniformsLine = () => {
    if (myStingRole()) return 'Wait for the crew\u2019s uniforms' + (crewN() > 1 ? ' (' + crewSlots().filter((s) => STAFFW.has(wears(s))).length + '/' + crewN() + ')' : '');
    if (!H.took.waiter) return 'Take the {waiter\u2019s} uniform in the pantry';
    if (crewN() > 1 && !H.took.dealer) return 'Take the {dealer\u2019s} uniform in the crew lounge';
    return 'Take a {ship\u2019s officer\u2019s} uniform \u2014 from behind';
  };
  const takeRole = (role, kind) => { H.took[role] = true; H.tookBy[role] = mySlot(); send({ op: 'took', k: role }); dress(kind); sfx('cloth'); cpTouch(); };
  const secMark = () => { const p = me(), L = HS.secG || NONE; let b = null, bd = 1e9; for (let k = 0; k < L.length; k++) { const g = L[k]; if (H.took['sec' + k]) continue; const d = dist(p, g.a); if (d < bd) { bd = d; b = g.a; } } if (b) { SC.x = b.x; SC.y = b.y; SC.z = b.z; return SC; } return null; };
  // aboard the Queen: guns away (security shoots on sight)
  const holster = () => { const C = CB(); if (C && C.selectId && C.heldId && C.heldId !== 'fists' && C.heldId !== 'baton') C.select(0); };
  // the officer's job in the sting: keep the pit boss looking elsewhere
  const holdPit = (remote) => { H.pitHold = 30; if (!remote) { speak('pit.chat', HS.npc.pit); send({ op: 'hold' }); } };
  const stingLine = () => {
    const r = myStingRole();
    if (r === 'dealer') return H.dealing ? 'Deal a {bad hand} when the drink arrives' : 'Take over {Prescott\u2019s table}';
    if (r === 'waiter') return !H.tray ? 'Pick up a {drink tray} at the bar' : H.anger > 0 ? 'Serve {Prescott} now \u2014 lift the key' : 'Stand by until {Prescott} loses his temper';
    if (r === 'security') return H.pitHold > 0 ? 'The pit boss is distracted \u2014 stand by' : 'Distract the {pit boss}';
    return 'Help the crew lift {Prescott\u2019s key}';
  };
  const stingMark = () => { const r = myStingRole(); return r === 'security' ? (H.pitHold > 0 ? null : HS.npc.pit) : r === 'dealer' && !H.dealing ? A.dealer : r === 'waiter' && !H.tray ? A.salonBar : A.prescott; };
  const stingTag = () => { const r = myStingRole(); return r === 'security' ? 'Pit boss' : r === 'dealer' && !H.dealing ? 'Table' : r === 'waiter' && !H.tray ? 'Bar' : 'Prescott'; };
  // the house detective trusts nobody but the waiter: the waiter brings him a laced drink, he feels unwell and goes to lie down,
  // and only then can the rest of the crew come up to the salon
  const laceLine = () => (H.got.detOut ? 'Let the {detective} leave' : myStingRole() !== 'waiter' ? 'Wait outside the {salon door}' : H.laced ? 'Serve the {house detective} his drink' : 'Lace a drink at the {salon bar}');
  const laceMark = () => {
    if (myStingRole() !== 'waiter') return A.salonDoor;
    if (H.got.detOut) return null;
    if (!H.laced) return A.salonBar;
    const g = HS.detG, a = g && g.a; if (!a) return null; const c = a.ctl || a; SC.x = c.x; SC.y = c.y; SC.z = c.z; return SC;
  };
  const detDrink = () => {
    const g = HS.detG; if (!is('lace') || !H.laced || H.got.detOut || !g || g.down) return;
    H.laced = false; sfx('glass'); speak('det.thanks', g.a); setGot('detOut');
  };
  // after a few sips he says he's unwell and walks out of the salon (the zone's authority steers him; the others see it over 'gs')
  const detTick = (dt) => {
    if (!is('lace') || !H.got.detOut || H.detGone) return;
    H.detT = (H.detT || 0) + dt;
    const g = HS.detG, a = g && g.a; if (!a || g.down) { H.detGone = true; scene('queen'); return; }
    if (H.detT < 4.5) return;
    if (!H.flag.detSaid) { H.flag.detSaid = true; speak('det.unwell', a); }
    if (H.detT < 8.5 || (S && online() && !S.isAuth())) return;
    if (!a.ctl) a.ctl = { x: a.x, y: a.y, z: a.z, yaw: a.yaw, moving: false, ph: a.ph || 0 };
    const c = a.ctl, T = A.salonDoor, dx = T.x - c.x, dz = T.z - c.z, d = Math.hypot(dx, dz);
    if (d < 0.7 || H.detT > 26) { c.moving = false; H.detGone = true; scene('queen'); return; }
    const st = Math.min(d, 0.85 * dt); c.x += dx / d * st; c.z += dz / d * st; c.yaw = Math.atan2(dx, dz); c.moving = true; c.ph += st * 4.2;
  };
  const ANGRY = ['prescott.angry1', 'prescott.angry2', 'prescott.angry3'];
  const anger = (secs, remote) => {
    H.anger = secs; if (!remote) send({ op: 'anger', s: secs });
    const n = HS.npc.prescott; if (n) { speak(ANGRY[H.angerN++ % 3], n); n.yaw = (A.prescott.yaw || 0) + 0.6; }
  };
  const strike = (remote) => {
    if (H.pitHold > 0) return;   // an officer is keeping the pit boss busy
    H.strikes++; if (!remote) send({ op: 'strike' });
    const n = HS.npc.pit;
    if (H.strikes >= 3) { speak('pit.fire', n); if (!remote) fail('The pit boss pulled you off the table.'); }
    else speak('pit.warn', n);
  };
  const takeTable = () => {
    if (H.dealing || myStingRole() !== 'dealer') return;
    H.dealing = true; send({ op: 'table' }); HS.showNpc('celeste', false);
    speak('pit.relieve', HS.npc.pit); later(() => speak('prescott.greet', HS.npc.prescott), 1800);
    AF.PL.still = true;
    play('deal', { title: 'Baccarat \u00b7 Mr Prescott', sub: 'Deal clean until the drink arrives', diff: 0.5, noCatch: true, hands: 999, need: 999,
      onBad: () => { if (is('sting')) anger(7); }, onSloppy: () => { if (is('sting')) strike(); } }, () => { H.dealing = false; AF.PL.still = false; });
  };
  const serve = () => {
    const n = HS.npc.prescott; if (!n || myStingRole() !== 'waiter' || !H.tray || H.lifting || H.got.key) return;
    if (crewN() > 3 && !(H.pitHold > 0)) { note('The pit boss is watching. An officer has to distract him.', 'warn'); return; }
    if (!(H.anger > 0)) { speak('prescott.drink', n); H.tray = false; note('He\u2019s watching his drink. Wait for the rant.', 'warn'); return; }
    H.lifting = true;
    AF.hud.meter({ label: 'Lift the key', sub: AF.touch ? 'Tap in the green' : 'Click or E in the green', speed: 1.35, zone: [0.56, 0.73] }, (v, ok) => {
      H.lifting = false; H.tray = false; if (!is('sting')) return;
      if (ok) { sfx('zip_bag'); setGot('key'); return; }
      if (Math.abs(v - 0.645) < 0.2) { speak('prescott.calm', n); note('Too soon. Fetch another tray.', 'warn'); return; }
      speak('prescott.caught', n); fail('Prescott felt a hand in his pocket.');
    });
  };
  // ---------------------------------------------------------------- act IV: the hack, the cameras, the bank
  const hackTerminal = () => {
    if (H.busy) return;
    if (H.got.hacked) { openCams(); return; }
    H.busy = true; radio('kestrel.auth');
    play('signal', { title: 'Kestrel Systems', sub: 'Match the carrier wave', diff: 0.55, time: 50 }, (r) => {
      H.busy = false;
      if (r && r.ok) setGot('hacked'); else if (!(r && r.cancelled)) radio('kestrel.fail');
    });
  };
  const lockOn = (remote) => { H.lockT = LOCK; if (!remote) send({ op: 'lock' }); radio('kestrel.lock'); };
  const LASERS_OFF = { label: 'Lasers', value: 'off', ok: true };
  // the hacker's shutdown is permanent for the night: no beams drawn, no damage, no alarm (HB.killLasers + H.got.lasersOff)
  const cutLasers = (remote) => { if (H.got.lasersOff) return; setGot('lasersOff', true); if (!remote) send({ op: 'laser' }); radio('kestrel.laser'); };
  const camActions = () => {
    const out = [];
    if (!isAny(BANK) && !is('roofclear') && !is('escape')) return out;
    if (!H.got.hatch) out.push({ kind: 'mission', mission: true, label: 'Unlock the roof door', game: 'keypad', diff: 0.45, run: () => setGot('hatch') });
    if (is('keys') && !H.got.gate) out.push({ kind: 'mission', mission: true, label: H.lockT > 0 ? 'Time lock open \u2014 ' + Math.ceil(H.lockT) + ' s' : 'Override the time lock', game: 'circuit', diff: 0.6, disabled: H.lockT > 0, run: () => lockOn() });
    if ((is('lasers') || is('drill')) && !H.got.cage) out.push({ kind: 'mission', mission: true, label: H.got.lasersOff ? 'Lasers off' : 'Shut down the laser grid', game: 'flow', diff: 0.45, disabled: !!H.got.lasersOff, run: () => cutLasers() });
    if (S && S.zone && S.zone.alarm && S.zone.id === 'bank') out.push({ kind: 'mission', mission: true, label: 'Reset the alarm', game: 'signal', diff: 0.6, run: () => { S.act('reset', 0, 1); } });
    if (H.bags.every(Boolean) && !H.got.exit) out.push({ kind: 'mission', mission: true, label: 'Open the exit door', game: 'keypad', diff: 0.4, run: () => setGot('exit') });
    return out;
  };
  const openCams = (tablet) => {
    if (!AF.cctv || !H.got.hacked || AF.mode === 'cctv') return;
    if (S && (!S.zone || S.zone.id !== 'bank')) S.activate('bank');
    AF.cctv.open({ zone: 'bank', sit: !tablet, tablet: !!tablet, actions: camActions, feed: tablet ? 2 : 0 });
  };
  // the Kestrel tablet: everyone's once Kestrel is hacked, from the roof door to the getaway
  const tabletOk = () => H.on && H.got.hacked && ((is('roofclear') && !roofLeft()) || isAny(BANK) || is('escape')) && AF.mode === 'walk' && !(S && S.zone && S.zone.alarm && S.zone.seen);
  // the service ladder: climbed, rung by rung (a small 'climb' mode, no teleport)
  const CL = { o: null, y: 0, t: 0 };
  AF.modes.climb = {
    enter(o) { CL.o = o; CL.y = o.y0; CL.t = 0; const P = AF.player; P.teleport(o.x, o.y0, o.z, o.yaw); AF.interactTarget = null; },
    exit() { const P = AF.player; if (P.parts) { P.parts.armL.rotation.x = P.parts.armR.rotation.x = 0; } },
    update(dt) {
      const o = CL.o, I = AF.input, P = AF.player; if (!o) { AF.setMode('walk'); return; }
      const up = (I.key('KeyS') || I.key('ArrowDown') ? -1 : 1) * 1.7;
      CL.y = Math.max(o.y0, CL.y + up * dt); CL.t += dt * Math.abs(up);
      if (up < 0 && CL.y <= o.y0 + 0.01) { AF.setMode('walk', { x: o.x - Math.sin(o.yaw) * 0.8, y: o.y0, z: o.z - Math.cos(o.yaw) * 0.8, yaw: o.yaw + PI }); return; }
      if (CL.y >= o.y1) { AF.setMode('walk', { x: o.top.x, y: o.top.y, z: o.top.z, yaw: o.top.yaw, snap: true }); return; }
      P.x = o.x; P.y = CL.y; P.z = o.z;
      if (P.mesh) { P.mesh.position.set(o.x, CL.y, o.z); P.mesh.rotation.set(0, o.yaw, 0); }
      if (P.parts) { const s = Math.sin(CL.t * 3.4); P.parts.armL.rotation.x = -2.7 + s * 0.35; P.parts.armR.rotation.x = -2.7 - s * 0.35; if (P.parts.legL) { P.parts.legL.rotation.x = -0.5 - s * 0.4; P.parts.legR.rotation.x = -0.5 + s * 0.4; } }
      const c = AF.camera, bx = -Math.sin(o.yaw) * 3.6, bz = -Math.cos(o.yaw) * 3.6;
      c.position.set(o.x + bx, CL.y + 1.2, o.z + bz); AF.camTarget.set(o.x, CL.y + 1.3, o.z); c.lookAt(AF.camTarget); AF.shadowFocus.set(o.x, 0, o.z);
      if ((CL.t % 0.6) < dt * 1.8) sfx('step_concrete_0', { vol: 0.5 });
    },
  };
  const climbLadder = () => { const L = HB.spots.ladder; AF.setMode('climb', { x: L.x, z: L.z, y0: L.y, y1: HB.spots.ladderTop.y - 0.2, yaw: L.yaw ?? PI, top: HB.spots.ladderTop }); };
  const keypad = () => {
    if (H.got.hatch) return;
    if (!H.got.hacked) { note('The keypad needs the Kestrel hack first.', 'warn'); return; }
    if (H.busy) return; H.busy = true;
    play('keypad', { title: 'Roof door', sub: 'Follow the worn keys', diff: 0.35 }, (r) => { H.busy = false; if (r && r.ok) setGot('hatch'); });
  };
  const KEYN = ['north', 'south'];
  const grip = (k, remote) => {
    if (!is('keys') || H.grip[k] > 0) return;
    if (!(H.lockT > 0)) { if (!remote) note('Time lock engaged. Override it on the tablet.', 'warn'); return; }
    H.grip[k] = GRIP; sfx('click_metal');
    if (!remote) { send({ op: 'grip', k }); if (!(H.grip[1 - k] > 0)) note('Now the ' + KEYN[1 - k] + ' key \u2014 ' + GRIP + ' seconds!', 'ok'); }
    if (H.grip[0] > 0 && H.grip[1] > 0 && host()) setGot('gate');
  };
  const drill = () => {
    if (H.drilling || H.got.cage || !is('drill')) return;
    H.drilling = true; send({ op: 'drill', on: 1 });
    play('drill', { title: 'Diamond-core drill', sub: 'Keep the pressure in the green', diff: 0.5, time: 30 }, (r) => {
      H.drilling = false; send({ op: 'drill', on: 0 });
      if (r && r.ok) setGot('cage'); else if (!(r && r.cancelled)) note('The bit jammed. Set it up again.', 'warn');
    });
  };
  const nextBag = () => { for (let k = 0; k < 4; k++) if (!H.bags[k]) return HB.spots.bags[k]; return HB.spots.fire; };
  const bag = (k, remote) => {
    if (H.bags[k]) return; H.bags[k] = true; sfx('zip_bag'); sfx('money');
    if (!remote) send({ op: 'bag', k });
    const n = H.bags.filter(Boolean).length; applyNight(); cpTouch(); hudT = 0;
    if (n === 4 && S && S.zone && S.zone.id === 'bank') { S.raiseAlarm('Silent alarm'); radioCue('vera.alarm', true); }
  };

  // ---------------------------------------------------------------- act V: the getaway
  const getaway = () => {
    const C = CB(); if (C) C.crime(Math.max(0, 270 - C.heat));
    // the street exit beside the car stays shut (and solid) until someone opens it: setGot('exit')
    if (HB && HB.ready && H.scene === 'bank') { for (const d of ['hallEast', 'c4', 'gate']) HB.door(d, true); if (HB.exit) HB.exit(!!H.got.exit); }
    // the armoured car from the farm (repainted), launchers in the boot
    parkCar(true); if (H.car) H.car.armor = AF.G.armorCarK || 0.12;
  };
      // Act IV before midnight. wheels: Vera's car at the Motor Exchange (or any car) east into the desert; armycut + army: the army
      // stash on the Ochre Flats (stealth zone 'army'): a car brought right up to the crate loads the seeker launchers; haul: west across
      // the city to the drop outside Southfield Farm; farmcut + farm: on foot into Moretti's yard, and the moment anyone sits in the
      // armoured car the yard opens fire; carchase: Moretti throws everything at it — a dozen limousines with gunmen at the windows,
      // roadblocks with men on the road, then helicopters. The armoured car's back doors stand open on two mounted machine guns (endless
      // belts, they still reload); no police tonight (CB.noCops); the chase ends when the last helicopter is down. paint: Dusty's Respray on
      // the desert road (paintcut), park: Charter Street (nightcut). The armoured car (VV 'armored') is spawned by every client at the same
      // spot so co-op matches the copies by netKey; its hit points live with its driver's client ('chp' tells the crew, 'cdm' sends damage).
      const ARMOR_HP = 300, CC_TYPE = 'wagon', HELI_HP = 520;
      const NOCOP = new Set(['wheels', 'armycut', 'army', 'haul', 'farmcut', 'farm', 'carchase', 'paint', 'paintcut', 'park']);
      const wheelsType = () => { const T = VV.TYPES; const f = (id) => T.find((t) => t.id === id && t.kind === 'car'); return (f('duesy') || f('sport') || f('coupe') || T.find((t) => t.kind === 'car')).id; };
      const rideUp = () => !!H.ride && !H.ride.dead && H.ride.active !== false && !(H.ride.burnT > 0);
      const carUp = () => !!H.car && !H.car.dead && H.car.active !== false && !(H.car.burnT > 0);
      const armoredMake = (K, paint) => {
        try { const car = VV.makeCar('armored', paint | 0, K.x, K.z, K.yaw || 0, { y: K.y ?? AF.W.groundY(K.x, K.z) }); car.temp = false; car.parked = true; car.mission = true; car.armor = AF.G.armorCarK || 0.12; car.hp = ARMOR_HP; return car; }
        catch (e) { AF.warnOnce('heist armoured car', e); return null; }
      };
      // the armoured car at K (force: a fresh one, whatever is left of the last)
      const armoredAt = (K, paint, force) => {
        if (!K || !VV || !VV.makeCar || (carUp() && !force)) return;
        H.car = dropCar(H.car); H.car = armoredMake(K, paint);
      };
      // it waits on Charter Street through the night; borrowed for the ride to Westgate, somebody brings it back while nobody looks
      const seenFrom = (q, r) => Math.hypot(AF.camera.position.x - q.x, AF.camera.position.z - q.z) < r;
      const parkCar = (now) => {
        const K = A.carSpot; H.got.wheels = true; if (!K) return;
        if (!carUp()) armoredAt(K, 1, true);
        else if (dist(H.car, K) > 40 && !H.car.player && H.car.net == null && (now || !seenFrom(H.car, 90))) { carTo(H.car, K.x, K.y, K.z, K.yaw); H.car.hp = ARMOR_HP; H.car.dmg = 0; }
        if (H.car) A.car = { x: H.car.x, y: H.car.y, z: H.car.z };
      };
      // in the garage, turned round to face the street, in its new paint
      const paintOut = (force) => {
        const g = A.garage, o = A.garageDoor; if (!g || !o) return;
        const K = { x: g.x, z: o.z + Math.sign(g.z - o.z) * 0.6, yaw: (o.yaw || 0) + PI };
        if (force === true || !carUp()) { armoredAt(K, 1, true); return; }
        const c = H.car; repaint(c); if (c.net == null && !c.player && dist(c, g) < 14) carTo(c, K.x, null, K.z, K.yaw);
      };
      // standing beside a car parked at K (its driver's door)
      const beside = (K) => { const w = K.yaw || 0, x = K.x + Math.cos(w) * 2.1, z = K.z - Math.sin(w) * 2.1, y = AF.surfaceBelow(x, z, (K.y ?? AF.W.groundY(K.x, K.z)) + 1.5, 4); return { x, y: Number.isFinite(y) ? y : K.y || 0, z, yaw: w }; };
      // seats after a restore or a cutscene: the host drives, the crew rides along (their seats follow the driver's snapshots)
      const rideArmor = () => { if (!carUp()) return; if (mySlot() === 0) AF.setMode('drive', { car: H.car }); else rideAlong(0); };
      const rideHaul = () => { if (!rideUp()) return; if (mySlot() === 0) AF.setMode('drive', { car: H.ride }); else rideAlong(0); };
      const seatNow = () => { const v = curCar(); return v ? { v, drive: AF.mode === 'drive', by: v.net ?? 0 } : null; };
      const seatBack = (r) => { if (!r || r.v.dead || r.v.active === false) return; if (r.drive) AF.setMode('drive', { car: r.v }); else later(() => rideAlong(r.by), 500); };
      const rideSpawn = (K) => {
        if (!K || !VV || !VV.makeCar) return;
        H.ride = dropCar(H.ride);
        try { const car = VV.makeCar(wheelsType(), 0, K.x, K.z, K.yaw || 0, K.y != null ? { y: K.y } : undefined); car.temp = false; car.parked = true; car.mission = true; H.ride = car; } catch (e) { AF.warnOnce('heist wheels', e); }
      };
      const wheels = (restored) => { const C = CB(); if (C) C.clearWanted(); if (!rideUp() || restored) rideSpawn(A.wheelsSpot); };
      // a restore at the stash: Vera's car waits on the sand short of the gate
      const armyRide = () => { if (!rideUp() || dist(H.ride, A.armyPark) > 40) rideSpawn(A.armyPark); };
      const atCrate = () => near(A.armyCrate, 6, 3);
      const carNear = (p, r) => { if (!p) return null; for (const c of VV.cars) if (!c.dead && c.active !== false && !c.static && c.type && (c.type.kind === 'car' || c.type.kind === 'van') && dist(c, p) < r) return c; return null; };
      const loadCrate = () => {
        if (H.got.crate) return;
        if (!carNear(A.armyCrate, 9)) { note('Too heavy to carry. Bring a car up to it.', 'warn'); return; }
        setGot('crate');
      };
      const hot = (id) => !!(S && S.zone && S.zone.id === id && S.zone.alarm);
      const armyLine = () => (anyCar() ? 'Drive up to the {launcher crate}' : atCrate() && !carNear(A.armyCrate, 9) ? 'Bring a {car} up to the crate' : hot('army') ? 'They\u2019re onto you \u2014 get a car to the {crate}' : 'Clear a way to the {launcher crate}');
      const farmHot = () => hot('farm');

      // ---- the chase (host): limousines, roadblocks; helicopters run on every client (kills shared by index, 'hk')
      const CC = { list: [], on: false, t: 0, left: 0, helis: 0, spawnT: 0, blockT: 0, fleeT: 0, k: 0 };
      const ccMax = () => Math.min(20, 12 + 3 * crewN());
      const heliN = () => Math.min(5, 2 + crewN());
      const isChaser = (c) => !!c && !c.dead && c.type && c.type.id === CC_TYPE && (host() ? !!c.chaser : c.net === 0 && isAny(CHASE));
      // all: a restore (the screen is black) takes every car away; otherwise the ones in sight stay behind as abandoned cars
      const ccClear = (all) => {
        for (const c of CC.list) { c.netOwned = false; c.hostile = false; if (!c.dead) { c.parked = true; c.v = c.vx = c.vz = 0; } if (!all && seenFrom(c, 160) && !AF.TEST) { c.chaser = null; c.mission = false; c.temp = true; } else dropCar(c); }
        CC.list.length = 0; CC.on = false; CC.left = 0; CC.fleeT = 0; rbClear(all); mineClear();
      };
      const ccPlace = (c, T, k, n, tries) => {
        const hy = T.yaw || 0;
        for (let t = 0; t < tries; t++) {
          const a = hy + PI + (k % 5 - 2) * 0.3 + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 0.22, r = 70 + (t % 3) * 15 + (k % 4) * 6;
          const x = T.x + Math.sin(a) * r, z = T.z + Math.cos(a) * r, y = AF.W.groundY(x, z);
          if (!Number.isFinite(y) || (AF.PL.waterAt && AF.PL.waterAt(x, z) > y + 0.3)) continue;
          if (VV.carBlocked({ halfL: 2.9, halfW: 1, height: 1.6, y }, x, z, a + PI)) continue;
          if (c) { c.x = x; c.z = z; c.y = y; c.yaw = Math.atan2(T.x - x, T.z - z); c.v = Math.abs(T.v || 0) * 0.8; c.vx = c.vz = 0; VV.placeMesh(c); return c; }
          return { x, z, y, yaw: Math.atan2(T.x - x, T.z - z) };
        }
        return null;
      };
      const ccSpawn = (T) => {
        const k = CC.k++, p = ccPlace(null, T, k, 1, 14); if (!p) return null;
        try {
          const c = VV.makeCar(CC_TYPE, 0, p.x, p.z, p.yaw, { y: p.y });
          c.temp = false; c.mission = true; c.netOwned = true; c.hostile = true; c.parked = false; c.vx = c.vz = 0; c.hp = 150;
          c.chaser = { k, stuck: 0, rev: 0, fireT: 1.5 + (k % 5) * 0.6, burst: 0, side: k % 2 ? 1 : -1, farT: 0, back: 2.5 + (k % 4) * 5, cut: false };
          CC.list.push(c); return c;
        } catch (e) { AF.warnOnce('heist chaser', e); return null; }
      };
      const ccStart = () => {
        ccClear(); CC.on = true; CC.t = 0; CC.spawnT = 0; CC.blockT = 14; CC.k = 0; MN.t = 8;
        const T = H.car && !H.car.dead ? H.car : me();
        for (let k = 0; k < 8; k++) ccSpawn(T);
        CC.left = CC.list.length; send({ op: 'cc', n: CC.left });
      };
      // damage the armoured car by n real hit points: on the client that drives it (that one simulates the car), else a 'cdm' to the crew
      const armorHurt = (n) => { const C = CB(), c = H.car; if (!C || !c || c.dead) return; if (c.net == null) C.dmgCar(c, n / (c.armor || 1), false); else send({ op: 'cdm', d: n }); };
      const riding = () => { const v = rideVeh(); return AF.mode === 'passenger' && !!v && (v === H.car || !!v.armor); };
      // the crew at the open back doors catch some of it (the cab is armoured: drivers don't); never too much
      const crewHit = (p, n, remote) => {
        if (!remote) send({ op: 'cph', p, n });
        if (riding() && Math.random() < p && AF.health) { AF.health.hurt(n, 'shot'); if (AF.camfx) AF.camfx.shake(0.02, 0.2); }
      };
      const gunPos = (c, T, out) => {
        const s = Math.sin(c.yaw), co = Math.cos(c.yaw), lx = (T.x - c.x) * co - (T.z - c.z) * s, side = lx >= 0 ? 1 : -1, sz = side > 0 ? -0.95 : 0.15;
        out.x = c.x + co * 1.25 * side + s * sz; out.y = c.y + 1.35; out.z = c.z - s * 1.25 * side + co * sz; return out;
      };
      const GP = { x: 0, y: 0, z: 0 };
      const ccShot = (c, T, d, real) => {
        const C = CB(), hit = Math.random() < (d < 20 ? 0.18 : d < 40 ? 0.12 : 0.07), sc = hit ? 0.8 : 4;
        const ex = T.x + (Math.random() - 0.5) * sc, ey = T.y + 1 + (Math.random() - 0.5) * (hit ? 0.5 : 2), ez = T.z + (Math.random() - 0.5) * sc;
        gunPos(c, T, GP);
        if (C && C.tracer) C.tracer(GP.x, GP.y, GP.z, ex, ey, ez, 1);
        if (AF.fx && Math.random() < 0.6) AF.fx.burst('flash', GP.x, GP.y, GP.z, 1, { size: 0.3 });
        if (AF.audio && Math.random() < 0.5) AF.audio.play('smg', { x: c.x, y: c.y + 1.3, z: c.z, vol: 0.8 });
        if (hit) { if (AF.fx) AF.fx.burst('spark', ex, ey, ez, 2, { spread: 4 }); if (real) { armorHurt(1.2); crewHit(0.12, 3); } }
      };
      const CC_IN = { up: false, down: false, left: 0, right: 0, brake: false, thr: 1 };
      const ccTick = (dt) => {
        if (!CC.list.length && !CC.on) return;
        const flee = !is('carchase');
        if (flee) { if ((CC.fleeT += dt) > 12 || !(is('paint') || is('paintcut'))) { ccClear(); return; } }
        CC.t += dt;
        const T = H.car; let left = 0;
        // keep the pressure on: fresh limousines roll in (out of the crew's sight) until the helicopters are down
        if (!flee && T && !T.dead && (CC.spawnT -= dt) <= 0) {
          CC.spawnT = 1.2; let alive = 0; for (const c of CC.list) if (c.chaser && !c.dead && !(c.burnT > 0)) alive++;
          if (alive < ccMax()) ccSpawn(T);
          for (let i = CC.list.length - 1; i >= 0; i--) { const c = CC.list[i]; if (c.dead && AF.clock.t - (c.deadT || 0) > (seenFrom(c, 120) ? 25 : 6)) { c.netOwned = false; dropCar(c); CC.list.splice(i, 1); } }
        }
        for (const c of CC.list) {
          const Q = c.chaser; if (!Q || c.dead || c.active === false) continue;
          if (c.burnT > 0) { if (!Q.cut) { Q.cut = true; c.burnT = Math.min(c.burnT, 0.35); } continue; }
          if (!(c.hp > 0)) continue;
          left++;
          if (!T || T.dead) continue;
          const tv = T.v || 0, hx = Math.sin(T.yaw), hz = Math.cos(T.yaw), d = Math.hypot(T.x - c.x, T.z - c.z), close = d < 26, lead = Math.min(16, Math.abs(tv) * 0.5);
          let px, pz;
          if (flee) { const k = 60 / (d || 1); px = c.x + (c.x - T.x) * k; pz = c.z + (c.z - T.z) * k; }
          else { px = close ? T.x + hz * 3.6 * Q.side - hx * Q.back : T.x + hx * lead; pz = close ? T.z - hx * 3.6 * Q.side - hz * Q.back : T.z + hz * lead; }
          let diff = AF.angDiff(c.yaw, Math.atan2(px - c.x, pz - c.z));
          if (Q.rev > 0) { Q.rev -= dt; diff = -diff; }
          CC_IN.left = diff > 0.04 ? Math.min(1, diff * 2.2) : 0; CC_IN.right = diff < -0.04 ? Math.min(1, -diff * 2.2) : 0;
          const want = flee ? 30 : close ? Math.abs(tv) + (Math.hypot(px - c.x, pz - c.z) > 3 ? 4 : 0) : 99;
          CC_IN.up = Q.rev <= 0 && c.v < want; CC_IN.down = Q.rev > 0; CC_IN.brake = Q.rev <= 0 && c.v > want + 2.5;
          if (CC_IN.up && Math.abs(c.v) < 0.6) { if ((Q.stuck += dt) > 1.4) { Q.stuck = 0; Q.rev = 1.1; } } else Q.stuck = 0;
          const n = d < 90 ? Math.min(3, Math.ceil(dt * 60 - 0.01)) || 1 : 1; for (let i = 0; i < n; i++) VV.physics(c, dt / n, CC_IN);
          VV.placeMesh(c); if (c.interact) c.sync();
          // fell far behind and out of sight: they always find the car again (out of view of the crew)
          if (!flee && d > 230) { if ((Q.farT += dt) > 5 && AF.camera.position.distanceTo(c) > 120) { Q.farT = 0; ccPlace(c, T, Q.k, CC.list.length, 10); } } else Q.farT = 0;
          // the gunmen lean out of the windows: bursts at the armoured car with a clear line
          if (!flee && (Q.fireT -= dt) <= 0) {
            if (d < 60 && AF.segClear(c.x, c.y + 1.4, c.z, T.x, T.y + 1.1, T.z)) {
              if (Q.burst <= 0) Q.burst = 4 + ((Math.random() * 4) | 0);
              Q.burst--; Q.fireT = Q.burst > 0 ? 0.12 : 1.6 + Math.random() * 1.4;
              ccShot(c, T, d, true);
            } else Q.fireT = 0.4;
          }
        }
        if (!flee && left !== CC.left) { CC.left = left; send({ op: 'cc', n: left }); }
        if (!flee) { rbTick(dt); mineSpawnTick(dt); }
      };
      // a crewmate's view: the host's limousines arrive as remote cars; their gunfire is drawn here too (damage comes from the host)
      let ccFxT = 0;
      const ccGuestFx = (dt) => {
        if (host() || !is('carchase') || (ccFxT -= dt) > 0) return; ccFxT = 0.16;
        const me0 = curCar() || H.car; if (!me0) return;
        for (const c of VV.cars) if (isChaser(c) && !(c.burnT > 0) && Math.random() < 0.3) { const d = Math.hypot(c.x - me0.x, c.z - me0.z); if (d < 60) ccShot(c, me0, d, false); }
      };
      const ccLeftN = () => (host() ? CC.left : H.ccLeft == null ? 6 : H.ccLeft);
      // ---- roadblocks: two limousines across the road ahead of the armoured car and three men on the tarmac (host)
      const RB = { cars: [], at: null, t: 0 };
      const rbClear = (all) => { for (const c of RB.cars) { c.netOwned = false; c.rb = false; if (!all && seenFrom(c, 160) && !AF.TEST) { c.mission = false; c.temp = true; } else dropCar(c); } RB.cars.length = 0; RB.at = null; const C = CB(); if (C) C.clearGoons(); };
      const rbStart = (T) => {
        if (!T || Math.abs(T.v || 0) < 8 || !VV || !VV.makeCar) return false;
        const hx = Math.sin(T.yaw), hz = Math.cos(T.yaw), d = 150 + Math.min(80, Math.abs(T.v) * 2);
        let px = T.x + hx * d, pz = T.z + hz * d, yaw = T.yaw;
        const k = kerbAt(px, pz); if (k && Math.hypot(k.cx - px, k.cz - pz) < 25) { px = k.cx; pz = k.cz; yaw = Math.abs(AF.angDiff(k.yaw, T.yaw)) < PI / 2 ? k.yaw : k.yaw + PI; }
        const y = AF.W.groundY(px, pz); if (!Number.isFinite(y) || (AF.PL.waterAt && AF.PL.waterAt(px, pz) > y + 0.3)) return false;
        const nx = Math.cos(yaw), nz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
        rbClear();
        for (const [o, a] of [[-2.4, 0], [2.8, 7], [0.2, -6]]) {
          try { const c = VV.makeCar(CC_TYPE, 1, px + nx * o + fx * a, pz + nz * o + fz * a, yaw + PI / 2, { y }); c.temp = false; c.mission = true; c.parked = true; c.netOwned = true; c.rb = true; c.hp = 120; RB.cars.push(c); } catch (e) { AF.warnOnce('heist roadblock', e); }
        }
        const C = CB(); if (C && C.spawnGoon) for (let i = 0; i < 4; i++) { const gx = px + nx * (i - 1.5) * 4 - fx * 3, gz = pz + nz * (i - 1.5) * 4 - fz * 3, gy = AF.W.groundY(gx, gz); if (Number.isFinite(gy)) C.spawnGoon(gx, gy, gz, { weapon: i === 1 ? 'tommy' : 'smg', hp: 90, name: 'Moretti', role: 'hold' }); }
        RB.at = { x: px, z: pz }; RB.t = 0; radioCue('vera.block', true);
        return true;
      };
      const rbTick = (dt) => {
        const T = H.car; if (!T || T.dead) return;
        if (RB.at) { RB.t += dt; const fx = Math.sin(T.yaw), fz = Math.cos(T.yaw), ahead = (RB.at.x - T.x) * fx + (RB.at.z - T.z) * fz; if (RB.t > 45 || (ahead < -90 && Math.hypot(RB.at.x - T.x, RB.at.z - T.z) > 90)) rbClear(); }
        else if ((CC.blockT -= dt) <= 0) CC.blockT = rbStart(T) ? 20 : 4;
      };
      // ---- mines: the host lays them across the road ahead of the armoured car ('mn'); the client that owns the car sets them off
      // (heavy damage) and tells the crew ('mx'). One instanced draw (81-heist-act4's kit), only while any are down.
      const MN = { list: [], k: 0, t: 8, said: false, hitT: -99, M: new THREE.Matrix4() };
      const MINE_DMG = 45, MINE_R = 2.3;
      const mineClear = () => { MN.list.length = 0; MN.said = false; const X4 = AF.act4; if (X4 && X4.mineReady) { const im = X4.mines(); im.count = 0; im.visible = false; } MN.drawn = false; };
      const mineAdd = (k, x, z, remote) => {
        const y = AF.W.groundY(x, z); if (!Number.isFinite(y) || MN.list.length >= 16) return;
        MN.list.push({ k, x, y, z, t: 0 }); if (!remote) send({ op: 'mn', k, x: +x.toFixed(1), z: +z.toFixed(1) });
      };
      const mineGone = (k, boom, remote) => {
        const i = MN.list.findIndex((m) => m.k === k); if (i < 0) return; const m = MN.list[i]; MN.list.splice(i, 1);
        if (boom && AF.fx) { AF.fx.boom(m.x, m.y + 0.3, m.z, 1.3); AF.fx.burst('spark', m.x, m.y + 0.5, m.z, 20, { spread: 10 }); }
        if (!remote) send({ op: 'mx', k, b: boom ? 1 : 0 });
      };
      // host: a row of two or three mines across the road 90-140 m ahead, a gap left to weave through
      const mineSpawnTick = (dt) => {
        const T = H.car; if (!T || T.dead || (MN.t -= dt) > 0) return;
        MN.t = 6 + Math.random() * 4; if (Math.abs(T.v || 0) < 6) { MN.t = 2; return; }
        const hx = Math.sin(T.yaw), hz = Math.cos(T.yaw), d = 90 + Math.random() * 50; let px = T.x + hx * d, pz = T.z + hz * d, nx = Math.cos(T.yaw), nz = -Math.sin(T.yaw), w = 7;
        const k = kerbAt(px, pz); if (k && Math.hypot(k.cx - px, k.cz - pz) < 25) { px = k.cx; pz = k.cz; nx = k.nx; nz = k.nz; w = Math.max(5, k.road.w * 0.5 - 1); }
        const gap = (Math.random() * 3) | 0, offs = [-w * 0.6, 0, w * 0.6];
        for (let i = 0; i < 3; i++) if (i !== gap || Math.random() < 0.25) mineAdd(++MN.k, px + nx * offs[i], pz + nz * offs[i]);
        for (let i = MN.list.length - 1; i >= 0; i--) { const m = MN.list[i]; if (AF.clock.t - (m.born || (m.born = AF.clock.t)) > 70) mineGone(m.k, false); }
      };
      // every client: draw them, warn once, and the car's owner (or the host for a chaser) sets them off
      const mineTick = (dt) => {
        const X4 = AF.act4; if (!MN.list.length && !MN.drawn) return;
        const c = H.car, own = !!c && !c.dead && c.net == null;
        let n = 0;
        for (let i = MN.list.length - 1; i >= 0; i--) {
          const m = MN.list[i]; m.t += dt;
          if (own && Math.hypot(c.x - m.x, c.z - m.z) < MINE_R && Math.abs(c.y - m.y) < 2) {
            mineGone(m.k, true); armorHurt(MINE_DMG); if (AF.camfx) AF.camfx.shake(0.06, 0.7); c.v *= 0.55;
            if (AF.clock.t - MN.hitT > 14) { MN.hitT = AF.clock.t; radio('vera.mine2', true); } continue;
          }
          if (host()) { let blown = false; for (const q of CC.list) if (q.chaser && !q.dead && Math.hypot(q.x - m.x, q.z - m.z) < MINE_R) { const C = CB(); if (C) C.dmgCar(q, 999); blown = true; break; } if (blown) { mineGone(m.k, true); continue; } }
          if (!MN.said && c && Math.hypot(c.x - m.x, c.z - m.z) < 160) { MN.said = true; radio('vera.mine1', true); }
        }
        if (!X4 || !X4.mineReady) return;
        const im = X4.mines();
        for (const m of MN.list) { if (n >= 16) break; MN.M.makeRotationY(m.k).setPosition(m.x, m.y + 0.02, m.z); im.setMatrixAt(n++, MN.M); }
        if (im.count !== n || n) { im.count = n; im.instanceMatrix.needsUpdate = true; }
        im.visible = n > 0; MN.drawn = n > 0;
      };
      // ---- the gunners: everyone riding along in the armoured car during the chase stands on the gun step in its back, head and
      // shoulders up through the open roof hatch, with a minigun; the camera sits over their shoulder, looking back by default, and the
      // mouse aims all round (the aim holds while the car turns): nothing of the car is in the way of a shot
      const GUN = { yaw: 0, pitch: 0.1, veh: null, seat: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, stand: true, seatH: 0, lean: 0 }, look: new THREE.Vector3() };
      const STAND = [null, [0.5, 1.7, -1.55], [-0.5, 1.7, -1.55], [0, 1.7, -0.9]];
      const isHeistCar = (v) => !!v && (v === H.car || !!v.armor || !!(v.type && v.type.id === 'armored'));
      const standSeat = (v, seat) => (H.on && is('carchase') && seat >= 1 && isHeistCar(v) ? STAND[Math.min(3, seat)] : null);
      const standHook = (v, seat, dt, P) => {
        const l = standSeat(v, seat); if (!l) { GUN.veh = null; return false; }
        if (GUN.veh !== v) { GUN.veh = v; GUN.yaw = v.yaw + PI; GUN.pitch = -0.06; }
        const s = Math.sin(v.yaw), co = Math.cos(v.yaw), S = GUN.seat;
        S.x = v.x + co * l[0] + s * l[2]; S.y = v.y + (v.bob || 0) + l[1]; S.z = v.z - s * l[0] + co * l[2]; S.yaw = GUN.yaw; AF.PL.seat = S;
        P.x = P.body.x = S.x; P.y = P.body.y = S.y; P.z = P.body.z = S.z; P.body.vy = 0;
        const m = AF.input.mouse, aim = AF.Vehicle.aim;
        if (!(AF.ui.modalOpen && AF.ui.modalOpen()) && (document.pointerLockElement || (m.buttons & 1)) && (m.dx || m.dy)) { const k = aim ? 0.7 : 1; GUN.yaw -= m.dx * 0.006 * k; GUN.pitch = AF.clamp(GUN.pitch - m.dy * 0.004 * k, -0.5, 1.2); }
        const cp = Math.cos(GUN.pitch), dx = Math.sin(GUN.yaw) * cp, dy = Math.sin(GUN.pitch), dz = Math.cos(GUN.yaw) * cp, rx = -Math.cos(GUN.yaw), rz = Math.sin(GUN.yaw);
        const dist0 = aim ? 2.0 : 3.0, side = aim ? 0.6 : 0.65, hx = S.x, hy = S.y + 1.65, hz = S.z, cam = AF.camera;
        cam.position.set(hx - dx * dist0 + rx * side, Math.max(hy - dy * dist0 + (aim ? 0.7 : 1.15), v.y + 3.3), hz - dz * dist0 + rz * side);
        GUN.look.set(cam.position.x + dx * 20, cam.position.y + dy * 20, cam.position.z + dz * 20);
        cam.up.set(0, 1, 0); cam.lookAt(GUN.look); if (AF.camTarget) AF.camTarget.copy(GUN.look);
        AF.shadowFocus.set(v.x, v.y, v.z); AF.shadowRadius = 60;
        if (AF.player.mesh) AF.player.mesh.visible = AF.player.visible !== false;
        return true;
      };
      if (AF.coop) { AF.coop.standSeat = standSeat; AF.coop.standHook = standHook; }
      // ---- the adrenaline: Vera and Tony on the radio while the chase is on (a line every 20-30 s; one when a limousine goes up)
      const HYPE = ['vera.cc3', 'tony.cc2', 'vera.cc4', 'tony.cc3'], HY = { i: 0, t: 18, boomT: -99 };
      const hypeTick = (dt) => {
        if (!is('carchase') || talking()) return;
        if ((HY.t -= dt) > 0) return;
        HY.t = 20 + Math.random() * 10; radio(HYPE[HY.i++ % HYPE.length]);
      };
      // ---- Moretti's helicopters (every client runs its own copies; kills are shared by index)
      const HE = { list: [], on: false };
      const helisLeft = () => { let n = 0; for (const h of HE.list) if (h.on && !h.fall) n++; return n; };
      const heliTarget = () => (H.car && !H.car.dead ? H.car : me());
      const heliClear = () => { for (const h of HE.list) { h.on = false; h.xt.on = false; if (h.v) h.v.grp.visible = false; } HE.list.length = 0; HE.on = false; CC.helis = 0; const C = CB(); if (C && C.xt) C.xt.length = 0; };
      const heliDown = (h, remote) => {
        if (!h.on || h.fall) return;
        h.fall = true; h.vy = 0; h.xt.on = false; if (AF.fx) AF.fx.boom(h.x, h.y + 1, h.z, 1.4);
        if (!remote) send({ op: 'hk', k: h.k });
        const n = helisLeft(); if (n) radioCue('vera.heli2', true); else radio('vera.cc2', true);
      };
      const heliStart = () => {
        heliClear(); const X4 = AF.act4; if (!X4 || !X4.heli) return;
        const n = heliN(), T = heliTarget(), C = CB();
        for (let k = 0; k < n; k++) {
          const v = X4.heli(k), a = k / n * PI * 2 + 0.6;
          const h = { k, v, on: true, fall: false, hp: HELI_HP, x: T.x + Math.sin(a) * 240, y: T.y + 70, z: T.z + Math.cos(a) * 240, yaw: 0, vx: 0, vz: 0, vy: 0, a, dir: k % 2 ? 1 : -1, cd: 4 + k * 1.3, burst: 0, xt: null };
          h.xt = { on: true, x: h.x, y: h.y + 1.6, z: h.z, r: 3.4, hit: (dmg) => { if (!h.on || h.fall) return; h.hp -= dmg; if (AF.fx) AF.fx.burst('smoke', h.x, h.y + 1.5, h.z, 1); if (h.hp <= 0) heliDown(h, false); } };
          if (C && C.xt) C.xt.push(h.xt);
          v.grp.visible = true; HE.list.push(h);
        }
        HE.on = true; CC.helis = n; radioCue('vera.heli1', true); sfx('jg_spot');
      };
      const HT = { x: 0, y: 0, z: 0 };
      const heliTick = (dt) => {
        if (!HE.list.length) return;
        const T = heliTarget(), own = !!H.car && H.car.net == null && (VV.player === H.car || host()), C = CB();
        for (const h of HE.list) {
          if (!h.on) continue;
          const gy = AF.W.groundY(h.x, h.z);
          if (h.fall) {
            h.vy -= 9.8 * dt; h.y += h.vy * dt; h.x += h.vx * dt; h.z += h.vz * dt; h.yaw += dt * 5; if (AF.fx && Math.random() < 0.5) AF.fx.burst('smoke', h.x, h.y + 1, h.z, 1, { size: 1.6 });
            if (h.y <= (Number.isFinite(gy) ? gy : 0) + 0.5) { if (AF.fx) AF.fx.boom(h.x, h.y, h.z, 2.2); h.on = false; h.v.grp.visible = false; }
          } else {
            h.a += dt * 0.3 * h.dir;
            const R = 38 + (h.k % 3) * 8, tx = T.x + Math.sin(h.a) * R, tz = T.z + Math.cos(h.a) * R, ty = Math.max(T.y, Number.isFinite(gy) ? gy : 0) + 20 + (h.k % 2) * 6;
            const dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz) || 1, sp = Math.min(46, d * 0.9);
            h.vx += (dx / d * sp - h.vx) * Math.min(1, dt * 1.4); h.vz += (dz / d * sp - h.vz) * Math.min(1, dt * 1.4);
            h.x += h.vx * dt; h.z += h.vz * dt; h.y += (ty - h.y) * Math.min(1, dt * 0.9);
            h.yaw += AF.angDiff(h.yaw, Math.atan2(T.x - h.x, T.z - h.z)) * Math.min(1, dt * 1.5);
            // the door gunner: bursts at the armoured car with a clear line
            if ((h.cd -= dt) <= 0) {
              const d3 = Math.hypot(T.x - h.x, T.y - h.y, T.z - h.z);
              if (d3 < 120 && AF.segClear(h.x, h.y + 0.6, h.z, T.x, T.y + 1.4, T.z)) {
                if (h.burst <= 0) h.burst = 6;
                h.burst--; h.cd = h.burst > 0 ? 0.11 : 2.6 + Math.random() * 1.6;
                const hit = Math.random() < 0.15, sc = hit ? 0.6 : 5, ex = T.x + (Math.random() - 0.5) * sc, ey = T.y + 1.2 + (hit ? 0 : (Math.random() - 0.5) * 2), ez = T.z + (Math.random() - 0.5) * sc;
                const gx = h.x + Math.cos(h.yaw) * 1.4, gz = h.z - Math.sin(h.yaw) * 1.4;
                if (C && C.tracer) C.tracer(gx, h.y + 1.2, gz, ex, ey, ez, 2);
                if (AF.fx) { AF.fx.burst('flash', gx, h.y + 1.2, gz, 1, { size: 0.4 }); if (hit) AF.fx.burst('spark', ex, ey, ez, 2, { spread: 4 }); }
                if (AF.audio && h.burst % 2 === 0) AF.audio.play('lmg', { x: h.x, y: h.y, z: h.z, vol: 0.7 });
                if (hit) { if (own) armorHurt(1.5); if (riding() && Math.random() < 0.25 && AF.health) { AF.health.hurt(3, 'shot'); if (AF.camfx) AF.camfx.shake(0.02, 0.2); } }
              } else h.cd = 0.5;
            }
          }
          h.xt.x = h.x; h.xt.y = h.y + 1.6; h.xt.z = h.z;
          const g = h.v.grp; g.position.set(h.x, h.y, h.z);
          const fwd = h.vx * Math.sin(h.yaw) + h.vz * Math.cos(h.yaw), side = h.vx * Math.cos(h.yaw) - h.vz * Math.sin(h.yaw);
          g.rotation.set(h.fall ? 0.4 : AF.clamp(fwd * 0.012, -0.3, 0.3), h.yaw, h.fall ? 0.5 : AF.clamp(-side * 0.015, -0.4, 0.4));
          h.v.rotor.rotation.y += dt * 26; h.v.tail.rotation.x += dt * 30;
        }
        if (AF.audio) { let best = null, bd = 1e9; for (const h of HE.list) if (h.on) { const d = dist(me(), h); if (d < bd) { bd = d; best = h; } } AF.audio.hold('heist-heli', 'heli_loop', best ? 1 : 0, 1, best && best.x, best && best.y, best && best.z); }
      };
      const ccEnter = (restored) => {
        armoredAt(A.armor, 0, restored);
        if (!restored && S && S.zone && S.zone.id === 'farm' && !S.zone.alarm && S.requestAlarm) S.requestAlarm('Somebody is stealing the boss\u2019s car!');
        heliClear(); CC.t = 0; H.carHp = null;
        if (host()) ccStart();
      };
      const ccLine = () => { const n = helisLeft(); return !inHeistCar() ? 'Get back in the {armoured car}' : HE.on && n ? 'Shoot down the {helicopters} \u2014 ' + n + ' left' : 'Outrun {Moretti\u2019s cars}'; };
      const ccMark = () => {
        let b = null, bd = 1e9; const p = me();
        for (const h of HE.list) if (h.on && !h.fall) { const d = dist(p, h); if (d < bd) { bd = d; b = h; } }
        if (b) { SC.x = b.x; SC.y = b.y + 2; SC.z = b.z; return SC; }
        for (const c of host() ? CC.list : VV.cars) if (isChaser(c) && !(c.burnT > 0)) { const d = dist(p, c); if (d < bd) { bd = d; b = c; } }
        if (b) { SC.x = b.x; SC.y = b.y + 1.6; SC.z = b.z; return SC; }
        return null;
      };
      const ccOver = () => CC.on && CC.t > 25 && HE.on && helisLeft() === 0;
      // hip fire from a seat finds the limousines and the helicopters (77 CB.seatTargets)
      const seatTargets = () => {
        if (!H.on || !isAny(CHASE)) return null;
        const out = [];
        for (const h of HE.list) if (h.on && !h.fall) out.push(h.xt);
        for (const c of host() ? CC.list : VV.cars) if (isChaser(c) && !(c.burnT > 0)) out.push({ x: c.x, y: c.y + 1.0, z: c.z });
        return out;
      };
      // a limousine (or a roadblock car) going up: a violent blast that throws the wreck over
      const onBoom = (car) => {
        if (!H.on || !(car.chaser || car.rb || (car.type && car.type.id === CC_TYPE && isAny(CHASE)))) return;
        car.roll = (Math.random() < 0.5 ? -1 : 1) * (1.3 + Math.random() * 1.5); car.pitch = (Math.random() - 0.5) * 0.9; car.y += 0.5; VV.placeMesh(car);
        if (AF.fx) { AF.fx.boom(car.x, car.y + 0.6, car.z, 1.3); AF.fx.burst('spark', car.x, car.y + 1.2, car.z, 30, { spread: 18 }); }
        if (is('carchase') && AF.clock.t - HY.boomT > 25 && !talking()) { HY.boomT = AF.clock.t; radio('vera.cc5'); }
      };
      // the respray (every client does it to its own copy): patched plating at once, the new colour in the cutscene's steam
      const repaint = (car) => { const T = car.type; car.key = VV.getGeo(T, 1 % T.paints.length).key; VV.placeMesh(car); };
      const respray = (car) => {
        car.hp = Math.max(car.hp || 0, ARMOR_HP); car.dmg = 0; H.carHp = null;
        if (AF.fx) AF.fx.burst('steam', car.x, car.y + 1.2, car.z, 10, { spread: 2.5 });
        sfx('ui_check');
        const C = CB(); if (C && C.stars) C.clearWanted();
      };
      const inGarage = (c) => { const b = A.garageBox; return !!b && c.x > b[0] && c.x < b[2] && c.z > b[1] && c.z < b[3]; };
      // the gunmen in the limousines (one instanced draw per pose), the armoured car's open back with its guns, the HP bar, the crew's guns
      const GM = new THREE.Matrix4(), GV3 = new THREE.Vector3();
      const menTick = () => {
        const X4 = AF.act4, K = X4 && X4.gunmen ? X4.gunmen() : null; if (!K) return;
        let nd = 0, ng = 0;
        if (isAny(CHASE)) {
          const T = heliTarget();
          for (const c of host() ? CC.list : VV.cars) {
            if (!isChaser(c) || c.burnT > 0 || c.rb) continue;
            const s = Math.sin(c.yaw), co = Math.cos(c.yaw), y = c.y + (c.bob || 0);
            if (nd < 24) { const L = K.wheel; GM.makeRotationY(c.yaw).setPosition(c.x + co * L[0] + s * L[2], y + L[1], c.z - s * L[0] + co * L[2]); K.driver.setMatrixAt(nd++, GM); }
            for (const L of K.seats) {
              if (ng >= 48) break;
              const wx = c.x + co * L[0] + s * L[2], wz = c.z - s * L[0] + co * L[2];
              GM.makeRotationY(Math.atan2(T.x - wx, T.z - wz)).setPosition(wx, y + L[1], wz); K.gun.setMatrixAt(ng++, GM);
            }
          }
        }
        if (K.driver.count !== nd || nd) { K.driver.count = nd; K.driver.instanceMatrix.needsUpdate = true; }
        if (K.gun.count !== ng || ng) { K.gun.count = ng; K.gun.instanceMatrix.needsUpdate = true; }
        void GV3;
      };
      const rearTick = () => {
        const X4 = AF.act4; if (!X4 || !X4.rear) return;
        const on = is('carchase') && !!H.car && !H.car.dead && H.car.active !== false;
        if (!on && !X4.rearMade) return;
        const g = X4.rear(); X4.rearMade = true; g.visible = on; if (!on) return;
        const c = H.car, m = c.mesh;
        if (m) { g.position.copy(m.position); g.rotation.copy(m.rotation); } else { g.position.set(c.x, c.y, c.z); g.rotation.set(c.pitch || 0, c.yaw, c.roll || 0); }
      };
      const HPB = document.createElement('div'); HPB.id = 'heist-armor';
      HPB.style.cssText = 'position:fixed;left:50%;top:max(10px,env(safe-area-inset-top));transform:translateX(-50%);width:min(320px,56vw);pointer-events:none;z-index:4;display:none;font:700 11px var(--font,system-ui);letter-spacing:2px;color:#fff;text-shadow:0 1px 2px #000;text-align:center';
      HPB.innerHTML = '<div>ARMOURED CAR</div><div style="height:8px;margin-top:4px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35);border-radius:3px;overflow:hidden"><i style="display:block;height:100%;width:100%;background:#5fd36a;transition:width .2s"></i></div>';
      (document.getElementById('ui') || document.body).appendChild(HPB);
      const HPBI = HPB.querySelector('i'); let hpShown = -1;
      const carHp = () => { const c = H.car; if (!c) return 0; return c.net == null || H.carHp == null ? Math.max(0, c.hp ?? ARMOR_HP) : H.carHp; };
      const hpBar = () => {
        const on = H.on && isAny(HPSTEPS) && !!H.car && !(MI.cut && MI.cut.on);
        const v = on ? Math.round(AF.clamp(carHp() / ARMOR_HP, 0, 1) * 100) : -1;
        if (v === hpShown) return; hpShown = v;
        HPB.style.display = on ? '' : 'none'; if (!on) return;
        HPBI.style.width = v + '%'; HPBI.style.background = v > 55 ? '#5fd36a' : v > 28 ? '#e8b440' : '#e4483a';
      };
      let hpSendT = 0, hpSent = -1, lent = false, warned = false;
      const act4Tick = (dt) => {
        const C = CB(), s = ST[H.i], id = s ? s.id : '';
        if (C) { C.noCops = H.on && NOCOP.has(id); C.freeArc = H.on && is('carchase') && inHeistCar(); C.seatTargets = seatTargets; C.onBoom = onBoom; }
        // no traffic in the city while Moretti's crew hunts the armoured car: only the chasers are on the road
        VV.hideTraffic = H.on && is('carchase');
        if (C && C.noCops && C.stars) C.clearWanted();
        heliTick(dt); menTick(); rearTick(); hpBar(); mineTick(dt);
        if (!H.on) { lent = false; warned = false; return; }
        hypeTick(dt);
        const v = curCar();
        // the stash: drive a car up to the crate and stop = loaded; the drop: park beside it; the garage: drive in and stop
        if (is('army') && !H.got.crate && v && A.armyCrate && dist(v, A.armyCrate) < 7 && Math.abs(v.v || 0) < 2.5) setGot('crate');
        if (is('haul') && !H.got.drop && v && A.farmDrop && dist(v, A.farmDrop) < 10 && Math.abs(v.v || 0) < 2.5) setGot('drop');
        if (is('paint') && !H.got.paint && v && (v === H.car || v.armor) && inGarage(v) && Math.abs(v.v || 0) < 2) setGot('paint');
        // the chase: the guns at the back doors, the camera, the helicopters' cue, the farm's guards left behind, the car's hit points
        if (is('carchase')) {
          if (H.t > 20 && !HE.on) heliStart();
          if (inHeistCar()) {
            if (!lent && C && C.lend) { lent = true; C.lend('minigun', 99999); if (C.selectId) C.selectId('minigun'); }
            if (C && C.resOf && C.has('minigun') && C.resOf('minigun') < 5000) C.lend('minigun', 99999);
            const sp = Math.abs(v ? v.v || 0 : 0);
            if (AF.camfx) { AF.camfx.rumble('heist-cc', 0.003 + Math.min(0.006, sp * 0.00018), 9); if (sp > 22) AF.camfx.wind(Math.min(1, (sp - 22) / 20)); }
            if (riding() && AF.health && AF.clock.t - AF.health.last > 3) AF.health.heal(dt * 2.5);
          }
          if (H.scene === 'farm' && H.car && dist(H.car, A.farm) > 160) scene('none');
          const c = H.car;
          if (c && c.net == null) {
            if ((hpSendT -= dt) <= 0) { hpSendT = 0.5; const r = Math.round(Math.max(0, c.hp ?? 0)); if (r !== hpSent) { hpSent = r; send({ op: 'chp', h: r }); } }
            if (!warned && c.hp < ARMOR_HP * 0.3) { warned = true; radio('vera.armor', true); }
          }
        } else if (lent) { lent = false; warned = false; if (C && C.unlend) C.unlend('minigun'); }
        if (!is('carchase')) { if (MN.list.length) mineClear(); if (HE.list.length) heliClear(); }
        // the armoured car wrecked = the job's over (its driver's client decides; Moretti's men or a crash)
        const c = H.car;
        if (isAny(WRECK) && c && c.net == null && (c.dead || c.burnT > 0 || c.hp <= 0) && !H.failing) fail('The armoured car is wrecked.');
      };
      const CHASE = new Set(['carchase', 'paint', 'paintcut']), HPSTEPS = new Set(['carchase', 'paint']), WRECK = new Set(['farm', 'carchase', 'paint', 'park']);
      const wheelsTick = () => {
        if (!is('park') || H.got.wheels) return;
        const c = H.car; if (!c || c.dead || !A.carSpot) return;
        if (dist(c, A.carSpot) < 9 && Math.abs(c.v || 0) < 1.5) setGot('wheels');
      };
      // the getaway's air cover: strike jets hunt the crew until the launchers from the armoured car's boot bring them down. Every client runs
      // its own copies of the n jets (77 CB.jetMission); kills are shared by index ('jk'); the car's damage lands only on its driver's client
      const jetsN = () => Math.min(4, 1 + crewN());
      const jetsLeft = () => { const C = CB(); return C && C.jetsLeft ? C.jetsLeft() : 0; };
      const jetKilled = (k) => { void k; const n = jetsLeft(); if (n) radioCue('vera.jets2', true); else radio('vera.jets3', true); };
      const jetsStart = () => {
        const C = CB(); if (!C || !C.jetMission) return;
        if (carUp()) { H.car.hp = Math.max(H.car.hp || 0, ARMOR_HP); H.car.armor = AF.G.armorCarK || 0.12; }
        C.jetMission({ n: jetsN(), onKill: (k) => { send({ op: 'jk', k }); jetKilled(k); }, owner: () => { const c = curCar(); return !c || c.net == null; } });
        H.flag.jetsOn = true;
        if (C.lend) { C.lend('bazooka', 6); C.lend('seeker', 10); }
      };
      const jetsOver = () => !!H.flag.jetsOn && H.t > 3 && jetsLeft() === 0;
      const jetMark = () => {
        const C = CB(), J = C && C.jets, p = me(); let b = null, bd = 1e9;
        if (J) for (const j of J.jets) if (j.on && !j.dead) { const d = dist(p, j); if (d < bd) { bd = d; b = j; } }
        if (b) { SC.x = b.x; SC.y = b.y; SC.z = b.z; return SC; }
        return null;
      };
      // bank alarm: the host keeps topping the bank up through the street doors every 25 s until the crew is out (escape step) or
      // the job ends; there is no wave cap. Bounded: never more than min(8, 3 + crew) guards standing at once, drawn from the bank's
      // 8 reserves (HB.reserve) via S.freeReserve: unused ones first, then corpses stealth has retired (TTL + hidden gap, host-only);
      // S.spawn at a street entry is the only revival. Pool empty for now -> retry in 4 s, the wave count only moves on a real spawn.
      const bankWaveTick = (dt) => {
        if (!HB || !HB.spots.waves || !S || !S.zone || S.zone.id !== 'bank' || !S.zone.alarm || !isAny(BANK)) { if (H.bankWave && !(S && S.zone && S.zone.alarm)) H.bankWave.t = 6; return; }
        bankWaveRun(H.bankWave || (H.bankWave = { n: 0, t: 6, idx: 0, sent: 0 }), dt, true);
      };
      const bankWaveRun = (W, dt, talk) => {
        if ((W.t -= dt) > 0) return;
        let up = 0; for (const g of S.zone.guards) if (!g.down && (!g.reserve || g.live)) up++;
        const P = HB.spots.waves, room = Math.min(8, 3 + crewN()) - up;
        if (room <= 0) { W.t = 6; return; }
        let n = 0;
        for (let j = 0; j < room; j++) {
          const i = S.freeReserve ? S.freeReserve('bank', 1) : -1; if (i < 0) break;
          const p = P[W.idx++ % P.length]; if (S.spawn('bank', i, p.x + (j % 3) * 0.8, p.y, p.z + ((j / 3) | 0) * 0.8)) n++;
        }
        if (!n) { W.t = 4; return; }
        W.t = 25; W.n++; W.sent += n;
        if (talk && (W.n <= 2 || W.n % 4 === 0)) radio('vera.wave');
      };
      const run = () => {
    resetPlanes(); { const C = CB(); if (C && C.jetMission) C.jetMission(null); }
    if (H.roadblock || !A.carSpot || !A.plane || !VV || !VV.makeCar) return;
    const Sp = A.carSpot, G = A.plane, k = kerbAt(Sp.x + (G.x - Sp.x) * 0.4, Sp.z + (G.z - Sp.z) * 0.4); if (!k) return;
    const cars = [];
    for (const s of [-1.5, 1.5]) { try { const c = VV.makeCar('police', 0, k.cx + k.nx * s, k.cz + k.nz * s, Math.atan2(k.nx, k.nz) + (s > 0 ? 0 : PI)); c.temp = true; c.mission = true; c.parked = true; c.v = c.vx = c.vz = 0; cars.push(c); } catch (e) { AF.warnOnce('heist roadblock', e); } }
    H.roadblock = { x: k.cx, z: k.cz, cars, blown: false };
  };

  // ---------------------------------------------------------------- act VI: the betrayal fight
  // the vault armoury is a loan for the bank only: handed back once the plane is up, so the crate still matters on Corsair Key
  const returnLoadout = () => { if (!H.loadout) return; H.loadout = false; const C = CB(); if (C) { if (C.unlend) { C.unlend('tommy'); C.unlend('lmg'); } if (C.armor) C.armor(0, 'heist'); } };
  const WAVES = [4, 4, 5];
  const fight = () => {
    returnLoadout(); const C = CB(); if (C) { if (C.unlend) C.unlend('lmg'); C.clearGoons(); }   // the finale's LMG comes only from Silas's crate
    H.waves = 0; H.bosses.length = 0; H.fightT = 0;
  };
  const hasLmg = () => { const C = CB(); return !!C && !!C.has && C.has('lmg') && C.magOf('lmg') + C.resOf('lmg') > 0; };
  const spawnWave = () => {
    const C = CB(); if (!C || !C.spawnGoon) return;
    const n = Math.max(2, Math.ceil(WAVES[H.waves] * (1 + 0.45 * (crewN() - 1)) / crewN())), P = AF.player, spots = A.goonSpawns.filter((s) => dist(s, P) > 14);
    for (let k = 0; k < n; k++) { const s = spots[(k * 3 + H.waves + mySlot()) % spots.length] || A.goonSpawns[k % A.goonSpawns.length]; C.spawnGoon(s.x + (k % 2) * 1.2, s.y, s.z, { kind: 'gun', weapon: H.waves === 2 && k === 0 ? 'lmg' : k % 2 ? 'smg' : 'pistol', hp: 120 }); }
    if (host() && H.waves === 1) {
      const sp = (s, name, wpn, hp) => { const w = C.spawnGoon(s.x, s.y, s.z, { kind: 'gun', weapon: wpn, hp, name }); if (w) H.bosses.push(w); };
      sp(A.goonSpawns[0], 'Kit Morrow', 'smg', 320); sp(A.goonSpawns[Math.min(3, A.goonSpawns.length - 1)], 'Tony Moretti', 'smg', 340);
      radio('kit.boss');
    }
    if (host() && H.waves === 2) { const s = A.silasRun[0]; const w = C.spawnGoon(s[0], s[1], s[2], { kind: 'gun', weapon: 'lmg', hp: 480, name: 'Silas Crane' }); if (w) H.bosses.push(w); radio('silas.boss'); radio('vera.k4'); }
    H.waves++;
  };
  const downed = (w) => !w.act || (w.agg && w.agg.st === 'down');
  const bossUp = () => { for (const w of H.bosses) if (!downed(w)) return w; return null; };
  const bossName = () => { const w = bossUp(), n = (w && w.agg && w.agg.name) || ''; return n.split(' ')[0] || 'Silas'; };
  const bossMark = () => { const b = bossUp(); if (b) { SC.x = b.x; SC.y = b.y; SC.z = b.z; return SC; } return A.fight; };
  const fightOver = () => H.waves >= WAVES.length && H.t > 8 && !goonsUp() && !bossUp();
  const fightTick = (dt) => {
    if (!is('fight')) return;
    const C = CB(); if (!C) return;
    if (!hasLmg() && !H.waves && H.t < 20) return;   // the fight starts when someone opens the crate (or 20 s on)
    H.fightT = (H.fightT || 0) + dt;
    const alive = goonsUp();
    if (H.waves < WAVES.length && (H.waves === 0 || (alive <= 1 && H.fightT > 4))) { H.fightT = 0; spawnWave(); }
    for (const b of H.bosses) if (!b.said && downed(b)) { b.said = true; const id = /Kit/.test(b.agg && b.agg.name || '') ? 'kit.down' : /Tony/.test(b.agg && b.agg.name || '') ? 'tony.down' : 'silas.down'; radio(id, true); }
  };
  // ---------------------------------------------------------------- build: Vera, interacts, the places only the story needs
  const veraBlip = () => { if (!A.vera) return; if (H.on) MI.unblip('heist'); else MI.blip('heist', { x: A.vera.x, y: A.vera.y, z: A.vera.z, kind: 'heist', label: 'Heist \u00b7 Vera' }); };
  const walkOk = () => AF.mode === 'walk';
  const follow = (it, getA) => { it._follow = getA; return it; };
  const FOLLOW = [];
  AF.onBuild('heist', 950, () => {
    const NP = AF.npc; if (!NP || !HS || !HS.ready) return;
    H.vera = NP.spawn({ id: 'heist-vera', name: 'Vera Lark', role: 'Planner \u00b7 The Harbour Trust Job', look: LOOKS.vera, x: A.vera.x, y: A.vera.y, z: A.vera.z, yaw: A.veraYaw, greet: ['Psst. Got a minute?', 'Looking for work? Bring a friend.'], lines: [['Walk with me a minute.']] });
    const vi = H.vera.interact; vi.label = 'Talk to Vera Lark'; vi.prio = 1.2; vi.act = vera;
    A.planes = (AF.planes.list || []).filter((p) => p.home && p.home.x < -400);
    const pl0 = A.planes[0]; A.plane = pl0 ? { x: pl0.home.x, y: AF.W.groundY(pl0.home.x, pl0.home.z), z: pl0.home.z } : { x: -520, y: 0.5, z: 80 };
    A.carSpot = kerbAt(30, -98); if (A.carSpot) A.car = { x: A.carSpot.x, y: A.carSpot.y, z: A.carSpot.z };
    A.veraStreet = kerbAt(A.vera.x, A.vera.z, -13);
    A.wheelsSpot = kerbAt(-60, 60, 12) || A.carSpot;   // the Motor Exchange forecourt (78), a kerb space along from its zone
    const LS = (LN() && LN().spots) || {};
    A.c5 = LS.tender ? { x: LS.tender.x, y: LS.tender.y, z: LS.tender.z, yaw: PI } : Object.assign(free(-230, 262, 4, 8), { yaw: PI });
    // where a restore puts the crew: standing room beside things, out of sight of whoever guards them
    const facing = (q, t) => Object.assign(q, { yaw: Math.atan2(t.x - q.x, t.z - q.z) });
    A.gateSpot = facing(free(A.gate.x - 4.2, A.gate.z - 2.4, A.gate.y + 2, 4), A.gate);
    A.apron = facing(free(A.plane.x + 11, A.plane.z - 3, 3, 6), A.plane);
    { const K = A.wheelsSpot; A.wheelsWalk = K.nx != null ? facing(free(K.x + K.nx * 2.8, K.z + K.nz * 2.8, K.y + 2, 4), K) : K; }
    { const g = A.armyGate, a = A.army; if (g && a) { const d = Math.sign(g.z - a.z) || -1; A.armyPark = { x: g.x + 12, z: g.z + d * 18, yaw: d < 0 ? 0 : PI }; A.armyPark.y = AF.W.groundY(A.armyPark.x, A.armyPark.z); A.armyWalk = facing(free(g.x + 8, g.z + d * 18, A.armyPark.y + 2, 5), g); } }
    { const g = A.garageDoor, O = AF.outland; if (g && O && O.roadInfo) { let bz = g.z, bd = 1e9; const x = g.x + 46; for (let z = g.z - 24; z <= g.z + 24; z += 0.5) { const q = O.roadInfo(x, z); if (q && q.d < bd) { bd = q.d; bz = z; } } A.paintSpot = { x, z: bz, yaw: -PI / 2 }; A.paintSpot.y = AF.W.groundY(x, bz); } }
    { const f = A.finaleMeet; A.lootSpot = { x: f.x - 2.0, y: f.y, z: f.z + 0.7 }; }
    // every story interaction waits while the police are after you (the job only goes on once you've lost them)
    const add = (o) => { const f = o.act; if (f) o.act = (...a) => { if (wantedHold()) { wantedNag(true); return; } f(...a); }; return AF.addInteract(Object.assign({ prio: 2 }, o)); };
    // act I
    add({ x: A.grille.x, y: A.grille.y + 1, z: A.grille.z, r: 1.8, label: 'Pick the lock', prio: 2.4, can: () => walkOk() && is('uniform') && !H.got.grille && !H.busy && !mgDone('grille'), act: pickGrille });
    add({ x: A.rail.x, y: A.rail.y + 1, z: A.rail.z, r: 1.7, label: 'Take a pilot uniform', can: () => walkOk() && is('uniform') && H.got.grille && !H.got.uniform && !mgDone('rail'), act: () => { sfx('cloth'); dress('pilot'); mgMark('rail', mySlot()); } });
    add({ x: A.ezra.x, y: A.ezra.y + 1, z: A.ezra.z, r: 2.4, label: 'Ask Ezra for papers', prio: 2.4, can: () => walkOk() && is('forger') && !H.got.papers && !H.busy && !mgDone('papers'), act: ezraPapers });
    add({ x: A.gate.x, y: A.gate.y + 1, z: A.gate.z, r: 2.6, label: 'Show your papers', prio: 2.4, can: () => walkOk() && is('gate') && !H.got.cleared, act: showPapers });
    // act II (the cache and the racks only answer from their own side of the maze wall)
    const sees = (x, y, z) => { const p = AF.player; return AF.segClear(p.x, p.y + 1.1, p.z, x, y, z); };
    add({ x: A.cache.x, y: A.cache.y + 1, z: A.cache.z, r: 2.2, label: 'Crack the arms cache', can: () => walkOk() && is('cache') && !H.got.cache && !H.busy && sees(A.cacheStand.x, A.cacheStand.y + 1.1, A.cacheStand.z), act: crackCache });
    (A.racks || []).forEach((rk, i) => add({ x: rk.x, y: rk.y + 1, z: rk.z, r: 1.7, label: i % 2 ? 'Take the shotgun' : 'Take the Tommy gun', prio: 2.5, can: () => walkOk() && (is('cache') || is('cave')) && sees(rk.x + Math.sin(rk.yaw) * 0.5, rk.y + 1.1, rk.z + Math.cos(rk.yaw) * 0.5),
      act: () => { const C = CB(); if (C && C.lend) { C.lend(i % 2 ? 'shotgun' : 'tommy', i % 2 ? 48 : 250); sfx('gun_reload'); } } }));
    // act III
    FOLLOW.push(follow(add({ x: 0, y: -999, z: 0, r: 1.8, label: 'Take the waiter\u2019s uniform', prio: 2.9, can: () => walkOk() && is('uniforms') && HS.waiterG && HS.waiterG.down && !H.took.waiter && !myStingRole(), act: () => takeRole('waiter', 'waiter') }), () => HS.waiterG));
    FOLLOW.push(follow(add({ x: 0, y: -999, z: 0, r: 1.8, label: 'Take the dealer\u2019s uniform', prio: 2.9, can: () => walkOk() && is('uniforms') && HS.dealerG && HS.dealerG.down && !H.took.dealer && !myStingRole(), act: () => takeRole('dealer', 'dealer') }), () => HS.dealerG));
    add({ x: A.dealer.x, y: A.dealer.y + 1, z: A.dealer.z, r: 2.0, label: 'Take the table', prio: 2.5, can: () => walkOk() && is('sting') && myStingRole() === 'dealer' && !H.dealing, act: takeTable });
    // a crew of three or four: the others borrow ship's-security uniforms off officers they put down
    (HS.secG || []).forEach((g, i) => FOLLOW.push(follow(add({ x: 0, y: -999, z: 0, r: 1.8, prio: 2.9, label: 'Take the officer\u2019s uniform', can: () => walkOk() && is('uniforms') && g.down && !H.took['sec' + i] && !myStingRole() && crewN() > 2 && secTaken() < crewN() - 2,
      act: () => takeRole('sec' + i, 'security') }), () => g)));
    if (HS.detG) FOLLOW.push(follow(add({ x: 0, y: -999, z: 0, r: 2.2, prio: 2.9, label: 'Serve the drink', can: () => walkOk() && is('lace') && myStingRole() === 'waiter' && H.laced && !H.got.detOut && !HS.detG.down, act: detDrink }), () => HS.detG));
    add({ x: A.salonBar.x, y: A.salonBar.y + 1, z: A.salonBar.z, r: 2.0, prio: 2.6, label: 'Lace a drink', can: () => walkOk() && is('lace') && myStingRole() === 'waiter' && !H.laced && !H.got.detOut, act: () => { H.laced = true; sfx('glass'); } });
    if (HS.npc.pit) add({ x: HS.npc.pit.x, y: (HS.npc.pit.y || A.dealer.y) + 1, z: HS.npc.pit.z, r: 2.2, prio: 2.7, label: 'Distract the pit boss', can: () => walkOk() && is('sting') && myStingRole() === 'security' && !(H.pitHold > 0), act: () => holdPit() });
    add({ x: A.salonBar.x, y: A.salonBar.y + 1, z: A.salonBar.z, r: 2.0, label: 'Pick up a drink tray', can: () => walkOk() && is('sting') && myStingRole() === 'waiter' && !H.tray, act: () => { H.tray = true; sfx('glass'); } });
    if (HS.npc.prescott) { const pi = HS.npc.prescott.interact; pi.r = 2.2; pi.prio = 2.6; const t0 = pi.act; pi.act = () => { if (is('sting') && myStingRole() === 'waiter' && H.tray) serve(); else t0(); }; }
    if (HS.npc.silas) { const si = HS.npc.silas.interact; const t0 = si.act; si.act = () => { if (!is('silas')) t0(); }; }
    // act IV
    if (A.armyCrate) add({ x: A.armyCrate.x, y: A.armyCrate.y + 1, z: A.armyCrate.z, r: 2.2, label: 'Load the crate', prio: 2.6, can: () => walkOk() && is('army') && !H.got.crate, act: loadCrate });
    add({ x: A.server.x, y: A.server.y + 1, z: A.server.z, r: 2.0, label: 'Hack the terminal', prio: 2.6, can: () => walkOk() && (is('hack') || is('bunker')) && !H.busy && !H.got.hacked, act: hackTerminal });
    add({ x: HB.spots.ladder.x, y: 1.3, z: HB.spots.ladder.z, r: 1.6, label: 'Climb the ladder', can: () => walkOk() && (is('vantage') || is('snipe')), act: climbLadder });
    add({ x: HB.spots.bulkhead.x, y: HB.spots.bulkhead.y + 1.2, z: HB.spots.bulkhead.z, r: 1.6, label: 'Roof door keypad', can: () => walkOk() && (is('door') || is('roofclear')) && !H.got.hatch, act: keypad });
    HB.spots.keys.forEach((k, i) => add({ x: k.x, y: 1.5, z: k.z, r: 1.5, label: 'Turn the ' + KEYN[i] + ' vault key', can: () => walkOk() && is('keys') && !(H.grip[i] > 0), act: () => grip(i) }));
    add({ x: HB.spots.cage.x, y: 1.3, z: HB.spots.cage.z, r: 1.3, label: 'Set up the drill', can: () => walkOk() && is('drill') && !H.drilling && !H.got.cage, act: drill });
    HB.spots.bags.forEach((b, k) => add({ x: b.x, y: 1.0, z: b.z, r: 1.2, label: 'Grab the cash bag', can: () => walkOk() && is('cash') && !H.bags[k], act: () => bag(k) }));
    if (HB.spots.exitPad) { const E = HB.spots.exitPad; add({ x: E.x, y: E.y + 0.8, z: E.z, r: 1.4, label: 'Open the fire exit',
      can: () => walkOk() && (is('cash') || is('escape')) && H.bags.every(Boolean) && !H.got.exit,
      act: () => { if (H.busy) return; H.busy = true; play('keypad', { title: 'Fire exit', sub: 'Follow the worn keys', diff: 0.4 }, (r) => { H.busy = false; if (r && r.ok) setGot('exit'); }); } }); }
    // vault armoury: loaned guns + vest for holding the vault while the drill runs; returned (unlend / armor 0) when the job ends
    if (HB.spots.loadout) { const L = HB.spots.loadout; add({ x: L.x, y: L.y + 0.8, z: L.z, r: 1.4, label: 'Take guns and a vest',
      can: () => walkOk() && (is('lasers') || is('drill') || is('cash')) && !!H.got.gate && !H.loadout,
      act: () => { const C = CB(); if (C) { if (C.lend) { C.lend('tommy', 250); C.lend('lmg', 200); } if (C.armor) C.armor(100, 'heist'); } H.loadout = true; sfx('gun_reload'); cpTouch(); } }); }
    // act VI
    add({ x: A.crate.x, y: A.crate.y + 1, z: A.crate.z, r: 2.0, label: 'Take the LMG', prio: 2.6, can: () => walkOk() && is('fight') && !hasLmg(), act: () => { const C = CB(); if (C && C.lend) C.lend('lmg', 300); sfx('gun_reload'); } });
    // zone rules: disguises, alarms
    const z = (id) => S && S.zones.get(id);
    if (z('queen')) { const q = z('queen'); const STAFF = new Set(['crew', 'pantry', 'crewLounge', 'stairs', 'salon', 'vestibule', 'office', 'vault', 'cage']);
      // the house detective: on duty he trusts only the waiter; once the laced drink lands he's watching nobody
      q.disguise = (slot, g) => { if (g && g === HS.detG) { if (H.got.detOut) return 2; if (wears(slot) === 'waiter' && !(slot === mySlot() && H.lifting)) return 2; return false; }
        if (slot === mySlot() && H.lifting) return false; if (STAFFW.has(wears(slot))) return true; const p = slot === mySlot() ? AF.player : AF.coop && AF.coop.players.get(slot); return !!p && !!LN() && !!LN().room && !STAFF.has(LN().room(p.x, p.y, p.z)); }; q.onAlarm = () => fail('Ship\u2019s security caught you.'); }
    // seen at the zoo or on the bank roof: five stars (the zones fight; the job waits until the police lose the crew). During the
    // rifle work on the roof a patrol that finds a body ends the night (the crew comes back to City Hall).
    if (z('zoo')) z('zoo').onAlarm = () => blown('zoo');
    if (z('roof')) { const q = z('roof'); q.onAlarm = () => blown('bank roof'); q.onBody = (g, body) => { if (!is('snipe')) return false; if ((g.level || 0) !== (body.level || 0)) return true; fail('A patrol found a body on the bank roof.'); return true; }; }
    if (z('tunnel')) z('tunnel').onAlarm = () => { if (!H.siege) radio('vera.spotted', true); };
    if (z('bank')) z('bank').onAlarm = (why) => { if (!H.bags.every(Boolean)) radio(/Gunfire|loud/i.test(why || '') ? 'vera.loud' : 'vera.spotted', true); };
    veraBlip();
  });
  // the shop zone after closing (the watchman is a path walker from 81-heist-sets): nobody belongs inside, so any sighting counts
  AF.onBuild('heist-shop-zone', 945, () => {
    if (!S || !HS || !HS.ready || !HS.walkers.watch) return;
    const zz = S.define('shop', { box: A.shopBox, mode: 'fail', voice: 'g2', reflexS: 2.2, radius: 60 });
    // the tailor's: three watchmen on torch-only sight (80-stealth draws the torch); no room floodlight
    for (const k of ['watch', 'shop2', 'shop3']) if (HS.walkers[k]) S.guard('shop', { path: HS.walkers[k], voice: 'g2', name: 'Night watchman', range: 9, armed: false, torch: { range: 9, cone: 0.8, eye: 1.35 } });
    zz.onAlarm = () => fail('The night watchman caught you in Kovac\u2019s.');
  });

  // ---------------------------------------------------------------- Vera: the offer, the menu mid-job, the pause-menu buttons
  let sheetOpen = false;
  function vera() {
    if (H.on) { menu(); return; }
    const L = VO(H.runs ? 'vera.a1' : 'vera.offer');
    if (AF.audio && AF.audio.voice) AF.audio.voice(H.runs ? 'vera.a1' : 'vera.offer', { x: A.vera.x, y: A.vera.y + 1.6, z: A.vera.z });
    AF.emit('dialogue', { name: 'Vera Lark', role: 'Planner', lines: [L ? L[2] : 'There\u2019s a job.'], look: LOOKS.vera });
    H.after = offer; H.afterT = 0.3;
  }
  const copyInvite = () => { const url = N.inviteUrl(); try { navigator.clipboard.writeText(url).then(() => note('Invite link copied \u2014 send it to your crew.', 'ok'), () => note('Invite link: ' + url, 'info')); } catch (e) { note('Invite link: ' + url, 'info'); } };
  const hostCrew = () => {
    if (!N || !N.host) return;
    N.host().then(() => { note('Lobby open \u2014 code ' + N.code + '.', 'mission'); if (sheetOpen) AF.shop.refresh(); })
      .catch((e) => note('Couldn\u2019t open a lobby (' + ((e && e.message) || 'error') + ').', 'bad'));
  };
  const ICON = { play: '<path d="M7 4.5v15l12-7.5z"/>', again: '<path d="M4 12a8 8 0 1 1 2.4 5.7M4 20v-5h5"/>', skip: '<path d="M5 5v14l9-7zM17 5v14"/>', no: '<path d="m6 6 12 12M18 6 6 18"/>', crew: '<circle cx="9" cy="8" r="3.4"/><path d="M3 20c0-4 2.6-6 6-6s6 2 6 6M16 5.2a3.4 3.4 0 0 1 0 6.2M17.5 14.5c2.3.6 3.5 2.5 3.5 5.5"/>', solo: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c0-4.4 3-6.6 7-6.6s7 2.2 7 6.6"/>' };
  const placeLine = (q) => q.act + ' \u00b7 ' + q.where;
  const rejoin = (code) => N.join(code).then(() => { if (sheetOpen) AF.shop.close(); }, () => { note('That crew has gone. Continue on your own.', 'warn'); if (sheetOpen) AF.shop.refresh(); });
  const continueItems = (q) => {
    const out = []; if (!q) return out;
    if (q.role === 'guest' && q.code && !online()) out.push({ icon: ICON.crew, name: 'Rejoin the crew', desc: 'Code ' + q.code, tag: ' ', act: () => rejoin(q.code) });
    out.push({ icon: ICON.play, name: out.length ? 'Continue alone' : 'Continue the job', desc: placeLine(q), tag: ' ', act: () => { AF.shop.close(); resume(); } });
    return out;
  };
  const offer = () => {
    sheetOpen = true;
    AF.shop.open({ title: 'The Harbour Trust Job', sub: AF.cash(H.pay) + ' each \u00b7 2\u20134 players or solo', onClose: () => { sheetOpen = false; }, items: () => {
      const n = crewN(), go = () => { AF.shop.close(); start(); }, out = continueItems(H.saved()), more = out.length > 0;
      if (n >= NEED) out.push({ icon: more ? ICON.again : ICON.play, name: more ? 'Start over' : 'Take the job', desc: n + ' players', tag: ' ', act: go });
      else {
        if (online()) out.push({ icon: ICON.crew, name: 'Waiting for your crew', desc: 'Code ' + (N.code || ''), tag: 'Copy link', act: copyInvite }); else out.push({ icon: ICON.crew, name: 'Host a crew', desc: 'Friends join with a code', tag: ' ', act: hostCrew });
        out.push({ icon: more ? ICON.again : ICON.solo, name: more ? 'Start over alone' : 'Go alone', desc: 'Every step works for one', tag: ' ', act: () => { H.solo = true; go(); } });
      }
      out.push({ icon: ICON.no, name: 'Not tonight', tag: ' ', act: () => AF.shop.close() });
      return out;
    } });
  };
  // once per visit, as play starts: a job was under way when the page went away
  let asked = false;
  const askResume = () => {
    if (asked || AF.TEST || AF.SHOT || H.on) return; asked = true;
    const q = H.saved(); if (!q || online()) return;
    setTimeout(() => {
      if (H.on || online() || UI.modalOpen() || AF.mode !== 'walk') return;
      sheetOpen = true;
      AF.shop.open({ title: 'Continue the job?', sub: placeLine(q), ask: true, onClose: () => { sheetOpen = false; }, items: () => continueItems(q).map((it) => Object.assign(it, it.icon === ICON.play ? { desc: '', name: it.name === 'Continue the job' ? 'Continue' : it.name } : null)).concat({ icon: ICON.no, name: 'Not now', desc: 'It waits in the pause menu', tag: ' ', act: () => AF.shop.close() }) });
    }, 700);
  };
  AF.on('friend', () => { if (!(UI.titleOpen && UI.titleOpen())) askResume(); });
  const menu = () => AF.shop.open({ title: 'The Harbour Trust Job', sub: ST[H.i] ? lineOf(ST[H.i]).replace(/[{}]/g, '') : '', items: () => [
    { icon: ICON.play, name: 'Keep going', tag: ' ', act: () => AF.shop.close() },
    { icon: ICON.again, name: 'Retry checkpoint', desc: whereOf(H.i), tag: ' ', act: () => { AF.shop.close(); retry(); } },
    { icon: ICON.skip, name: 'Skip this step', tag: ' ', act: () => { AF.shop.close(); skipStep(); } },
    { icon: ICON.no, name: 'Call off the job', tag: ' ', act: () => { AF.shop.close(); H.quit(); } },
  ] });
  const MENU = document.createElement('div'); MENU.className = 'coop-m heist-m'; MENU.style.display = 'none';
  MENU.innerHTML = '<div class="row"><label>Heist</label><div class="acts"><button class="btn" data-h="retry">Retry</button><button class="btn" data-h="skip">Skip step</button><button class="btn" data-h="quit">Call it off</button><button class="btn" data-h="resume">Continue the job</button></div></div>';
  { const menuEl = document.querySelector('#m-menu .panel'), stack = menuEl && menuEl.querySelector('.stack'); if (stack) menuEl.insertBefore(MENU, stack); }
  const menuPaint = () => { const can = !H.on && !!AF.save.heist && !!H.saved(); MENU.style.display = H.on || can ? '' : 'none'; for (const b of MENU.querySelectorAll('[data-h]')) b.style.display = (b.dataset.h === 'resume') === can ? '' : 'none'; };
  AF.on('heist', menuPaint); AF.on('ready', () => { menuPaint(); const el = document.getElementById('m-menu'); if (el) new MutationObserver(menuPaint).observe(el, { attributes: true, attributeFilter: ['class'] }); });
  MENU.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[data-h]'); if (!b) return; if (UI.resume) UI.resume(); const k = b.dataset.h; if (k === 'retry') retry(); else if (k === 'skip') skipStep(); else if (k === 'resume') resume(); else H.quit(); });
  // the Kestrel tablet button (solo inside man; also T)
  const TB = document.createElement('button'); TB.id = 'heist-tablet'; TB.textContent = AF.touch ? '\u25a3 TABLET' : '\u25a3 TABLET (T)';
  TB.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:6;display:none;font:700 12px/1 system-ui,sans-serif;letter-spacing:.1em;color:#cfe9d4;background:rgba(8,30,18,.78);border:1px solid rgba(160,230,180,.5);border-radius:4px;padding:8px 14px;cursor:pointer';
  TB.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (tabletOk()) openCams(true); });
  document.body.appendChild(TB);

  // ---------------------------------------------------------------- the flight south under the coast radar
  // Between Westgate and Serena Isle the pilot keeps the plane inside a height band that keeps drifting (the gauge on the right).
  // Outside it the lock builds: 5 s outside in all (it bleeds off slowly inside the band) and Westgate has them — the job fails.
  // The band opens round the plane's height and drifts onto its course over the first 12 s.
  const RD = document.createElement('div'); RD.id = 'heist-radar';
  RD.innerHTML = '<i></i><b></b><span></span><small>RADAR</small>';
  RD.style.cssText = 'position:fixed;right:max(24px,env(safe-area-inset-right));top:50%;width:26px;height:min(220px,38vh);transform:translateY(-50%);z-index:5;display:none;pointer-events:none;background:rgba(8,12,18,.6);border:1px solid rgba(255,255,255,.3);border-radius:3px;font:700 12px/1 system-ui,sans-serif;color:#fff;text-shadow:0 1px 2px #000';
  const [rdBand, rdMark, rdAlt, rdTag] = RD.children;
  rdBand.style.cssText = 'position:absolute;left:0;right:0;border-radius:2px;transition:background .2s';
  rdMark.style.cssText = 'position:absolute;left:-7px;right:-7px;height:3px;margin-top:-1px;background:#fff;box-shadow:0 0 4px #000';
  rdAlt.style.cssText = 'position:absolute;right:34px;margin-top:-7px;white-space:nowrap';
  rdTag.style.cssText = 'position:absolute;left:50%;top:calc(100% + 6px);transform:translateX(-50%);font-size:9px;letter-spacing:.12em;opacity:.8';
  document.body.appendChild(RD);
  const RADAR = { on: false, k: 0, t: 0, b: 0, lo: 0, hi: 0, off: 0, ping: 0, grace: 18 }, RTOP = 100, RLOCK = 12;
  // everyone aboard sees the gauge of the plane they're in: the band is a function of the distance flown from Westgate, so the pilot
  // and the passengers of one plane read the same band; only the pilot's client can fail the job on a lock
  const radarTick = (dt) => {
    const rv = rideVeh(), pilot = AF.mode === 'fly' && AF.planes ? AF.planes.cur : null, pl = pilot || (isPlane(rv) ? rv : null);
    const on = is('fly') && !!pl && !pl.onGround && !H.failing && !MI.cut.on && !wanted() && dist(pl, A.plane) > 850 && dist(pl, A.strip) > 450;
    const alt = pl ? Math.max(0, pl.y - Math.max(0, AF.W.groundY(pl.x, pl.z))) : 0, band = (t) => 48 + 20 * Math.sin(t * 0.1) + 8 * Math.sin(t * 0.25 + 2);
    if (on !== RADAR.on) {
      RADAR.on = on; RD.style.display = on ? 'block' : 'none';
      if (on && !H.flag.radarSaid) { H.flag.radarSaid = true; RADAR.k = 0; RADAR.b = AF.clamp(alt, 24, 80) - band(0); note('Coast radar ahead. ' + (pilot ? 'Match the green band.' : 'Call out the green band.'), 'warn'); }
    }
    if (!on) return;
    const t = RADAR.t = Math.max(0, dist(pl, A.plane) - 850) / 42, c = AF.clamp(band(t) + RADAR.b * Math.max(0, 1 - t / 14), 26, 78);
    RADAR.lo = c - 12; RADAR.hi = c + 12;
    RADAR.off = alt < RADAR.lo ? RADAR.lo - alt : alt > RADAR.hi ? alt - RADAR.hi : 0;
    const inGrace = t < (RADAR.grace || 18);
    RADAR.k = AF.clamp(RADAR.k + ((RADAR.off && !inGrace) ? 1 / RLOCK : -0.04) * dt, 0, 1);
    if (RADAR.off && !inGrace && (RADAR.ping -= dt) <= 0) { RADAR.ping = 1.1 - RADAR.k * 0.8; sfx('ui_click'); }
    if (RADAR.k >= 1) { if (pilot) { sfx('jg_spot'); fail('Radar lock. Westgate tracked the plane.'); return; } RADAR.k = 0.99; }
    const Y = (v) => (100 - AF.clamp(v, 0, RTOP) / RTOP * 100).toFixed(1) + '%';
    rdBand.style.top = Y(RADAR.hi); rdBand.style.bottom = (AF.clamp(RADAR.lo, 0, RTOP) / RTOP * 100).toFixed(1) + '%';
    rdBand.style.background = inGrace ? 'rgba(74,180,255,.55)' : RADAR.off ? 'rgba(255,90,74,.55)' : 'rgba(125,220,138,.6)';
    rdMark.style.top = rdAlt.style.top = Y(alt); rdAlt.textContent = Math.round(alt) + ' m' + (inGrace ? ' [WARMUP ' + Math.ceil(RADAR.grace - t) + 's]' : '');
  };

  // ---------------------------------------------------------------- the bag lends the crew's gear while the job is on
  if (AF.inv) AF.inv.extra.push(() => {
    if (!H.on) return null;
    const g = H.got, out = [];
    if (g.papers && H.i < IDX.kit) out.push({ name: 'Pilot\u2019s licence', desc: 'Ezra\u2019s finest forgery', icon: 'card', tag: 'Papers' });
    if (g.kitkey && !g.gate) out.push({ name: 'Kit\u2019s vault key', desc: 'Turns the north lock', icon: 'key', tag: 'Key' });
    if (g.key && !g.gate) out.push({ name: 'Prescott\u2019s vault key', desc: 'Turns the south lock', icon: 'key', tag: 'Key' });
    if (g.cache && !g.cage) out.push({ name: 'Diamond-core drill', desc: 'For the deposit cage', icon: 'drill', tag: 'Gear' });
    if (g.hacked && !g.cage) out.push({ name: 'Kestrel tablet', desc: 'T \u2014 the bank\u2019s cameras, lights and locks', icon: 'card', tag: 'Gear' });
    if (H.wear) out.push({ name: { pilot: 'Pilot\u2019s uniform', waiter: 'Waiter\u2019s jacket', dealer: 'Dealer\u2019s vest', keeper: 'Keeper\u2019s overalls', night: 'Night clothes' }[H.wear] || 'Uniform', desc: 'Borrowed', icon: 'wear', tag: 'Worn' });
    const n = H.bags.filter(Boolean).length; if (n && H.i >= IDX.cash) out.push({ name: 'Cash bags', desc: 'The Harbour Trust\u2019s money', icon: 'cash', tag: 'Loot', n });
    return out;
  });
  // ---------------------------------------------------------------- co-op
  const OPS = new Set(['go', 'st', 'done', 'fail', 'end', 'quit', 'retry', 'skip', 'lv', 'mn', 'mx', 'rs', 'got', 'wear', 'took', 'anger', 'strike', 'table', 'lock', 'laser', 'grip', 'bag', 'drill', 'mg', 'crack', 'crackp', 'ch', 'chit', 'chshot', 'hold', 'cc', 'cdm', 'jk', 'hk', 'chp', 'cph', 'tk']);
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const GOT = new Set(['grille', 'uniform', 'papers', 'cleared', 'kitkey', 'cache', 'key', 'sniped', 'hacked', 'hatch', 'gate', 'cage', 'exit', 'lasersOff', 'crate', 'drop', 'wheels', 'launchers', 'paint', 'detOut']);
  // joining a job under way: once the co-op welcome has set this player down, the step is built like a restore, then the crew's cars are
  // where they really are and this player is beside the host (in their vehicle if there is a seat)
  const pose4 = (a) => (Array.isArray(a) && a.length === 4 && a.every(Number.isFinite) && Math.abs(a[0]) < 6000 && Math.abs(a[1]) < 1000 && Math.abs(a[2]) < 6000 ? a : null);
  const joinAt = (q, m, tries = 60) => {
    if (AF.stream && AF.stream.traveling && tries > 0) { setTimeout(() => { if (online() && !host()) joinAt(q, m, tries - 1); }, 200); return; }
    newRun(); const at = pose4(m.p), c = pose4(m.c), r = pose4(m.r), s = ST[q.i];
    restore(q, { stay: !!at && !s.cut });
    if (c && carUp()) carTo(H.car, c[0], c[1], c[2], c[3]); if (r && rideUp()) carTo(H.ride, r[0], r[1], r[2], r[3]);
    if (s.cut) return;
    if (at) { const f = free(at[0] - Math.sin(at[3]) * 1.6, at[2] - Math.cos(at[3]) * 1.6, at[1] + 2, 4); goTo({ x: f.x, y: Math.abs(f.y - at[1]) < 3 ? f.y : at[1], z: f.z, yaw: at[3] }, whereOf(q.i)); }
    else rideAlong(0);
    note(actOf(q.i) + ' \u2014 ' + whereOf(q.i), 'mission');
  };
  const adoptGot = (g) => { if (!Array.isArray(g)) return; for (const k of g) if (GOT.has(k) && !H.got[k]) setGot(k, true); };
  if (N && N.on) {
    N.on('heist', (m, from) => {
      if (!m || typeof m.op !== 'string' || !OPS.has(m.op)) return;
      const why = typeof m.why === 'string' ? m.why.slice(0, 120) : '', fromHost = from === 0;
      switch (m.op) {
        case 'go': if (host() && !H.on) start(); break;
        case 'st':
          if (!fromHost || host() || !int(m.i, 0, ST.length - 1)) break;
          if (!H.on) { newRun(); resetWorld(m.i); }
          H.failing = false; adoptGot(m.g); if (m.i !== H.i) enter(m.i, false); break;
        case 'done': if (host() && H.on && int(m.i, 0, ST.length - 1) && m.i === H.i && !ST[m.i].hostOnly) { if (ST[m.i].cut) vote(from); else advance(m.i); } break;
        case 'fail':
          if (host()) { if (H.on && !H.failing && !H.moving) { doFail(why || 'The crew was made.'); send({ op: 'fail', why }); } }
          else if (fromHost && H.on) doFail(why);
          break;
        case 'end': if (fromHost && !host()) end(m.ok === 1); break;
        case 'quit': if (host() && H.on) finish(false); break;
        case 'retry': if (host()) retry(); break;
        case 'skip': if (host() && H.on && int(m.i, 0, ST.length - 1) && m.i === H.i) skipStep(); break;
        case 'lv': if (fromHost && H.on && (m.k === 'zoo' || m.k === 'roof') && int(m.n, 1, 3)) lvSet(m.k, m.n, true); break;
        // the host's snapshot: a retry, a skip (sk), the host's own "Continue", or (j) this player just joined a job under way
        case 'rs': { const q = fromHost && !host() ? cleanSnap(m.s) : null; if (!q) break;
          if (m.j === 1) { joinAt(q, m); break; }
          if (!H.on) newRun(); restore(q, { fresh: m.sk === 1 }); break; }
        case 'tk': if (fromHost && !host() && H.on) { const q = cleanSnap({ i: H.i, tk: m.tk }); if (q) { H.tookBy = q.tk; for (const k in q.tk) { H.took[k] = true; H.wears[q.tk[k]] = k.replace(/^sec\d$/, 'security'); } const mine = Object.keys(q.tk).find((k) => q.tk[k] === mySlot()); if (mine && !myStingRole()) dress(mine.replace(/^sec\d$/, 'security')); } } break;
        case 'got': if (H.on && GOT.has(m.k)) setGot(m.k, true); break;
        case 'wear': if (typeof m.k === 'string' && m.k.length < 10) H.wears[from] = m.k || null; break;
        case 'took':
          if (typeof m.k !== 'string' || !ROLE.test(m.k) || !int(from, 0, 3)) break;
          if (H.took[m.k] && H.tookBy[m.k] != null && H.tookBy[m.k] !== from) break;   // first taker keeps it
          H.took[m.k] = true; H.tookBy[m.k] = from; cpTouch(); break;
        case 'mg': if (H.on && typeof m.k === 'string' && Object.hasOwn(MGF, m.k) && int(from, 0, 3)) mgMark(m.k, from, true); break;
        case 'crack': if (H.on && is('cache') && int(from, 0, 3)) { if (m.on === 1) { H.cracker = from; H.crackOn = true; if (host()) siegeStart(); } else if (H.cracker === from) H.crackOn = false; } break;
        case 'crackp': if (H.on && is('cache') && int(m.n, 0, 3) && m.n > H.crack) { H.crack = m.n; if (m.n >= CRACK_N && host()) setGot('cache'); else cpTouch(); } break;
        case 'ch': if (fromHost && !host() && Array.isArray(m.s) && m.s.length <= 8) chaseIngest(m.s); break;
        case 'chit': if (host() && int(m.k, 0, 7)) { const e = CH.list[m.k]; if (e) chaseHit(e, AF.clamp(+m.d || 20, 1, 400), m.h === 1, true); } break;
        case 'chshot': if (fromHost && AF.health && !AF.health.dead) AF.health.hurt(AF.clamp(+m.d || 6, 1, 15), 'gun'); break;
        case 'hold': if (H.on && is('sting')) holdPit(true); break;
        case 'anger': if (is('sting')) anger(AF.clamp(+m.s || 5, 1, 9), true); break;
        case 'strike': if (is('sting')) strike(true); break;
        case 'table': HS.showNpc('celeste', false); break;
        case 'lock': if (is('keys')) lockOn(true); break;
        case 'laser': if (isAny(BANK)) cutLasers(true); break;
        case 'grip': if (int(m.k, 0, 1)) grip(m.k, true); break;
        case 'bag': if (int(m.k, 0, 3) && (is('cash') || is('escape'))) bag(m.k, true); break;
        case 'drill': H.drillR = m.on === 1; break;
        case 'cc': if (fromHost && !host() && int(m.n, 0, 30)) H.ccLeft = m.n; break;
        case 'mn': if (fromHost && !host() && is('carchase') && int(m.k, 0, 1e6) && Number.isFinite(m.x) && Number.isFinite(m.z) && Math.abs(m.x) < 6000 && Math.abs(m.z) < 6000) mineAdd(m.k, m.x, m.z, true); break;
        case 'mx': if (H.on && int(m.k, 0, 1e6)) mineGone(m.k, m.b === 1, true); break;
        case 'hk': if (H.on && is('carchase') && int(m.k, 0, 7)) { const h = HE.list[m.k]; if (h) heliDown(h, true); } break;
        case 'chp': if (H.on && int(m.h, 0, 400)) H.carHp = m.h; break;
        case 'cph': if (fromHost && H.on && typeof m.p === 'number' && m.p > 0 && m.p <= 0.5 && typeof m.n === 'number' && m.n > 0 && m.n <= 6) crewHit(m.p, m.n, true); break;
        case 'cdm': { const v = AF.mode === 'drive' ? VV.player : null; if (H.on && v && (v === H.car || v.armor) && typeof m.d === 'number' && m.d > 0 && m.d <= 20) { const C = CB(); if (C) C.dmgCar(v, m.d / (v.armor || 1), false); } break; }
        case 'jk': if (H.on && int(m.k, 0, 3)) { const C = CB(); if (C && C.jetKill) { const n0 = jetsLeft(); C.jetKill(m.k); if (jetsLeft() < n0) jetKilled(m.k); } } break;
      }
    });
    // somebody joins (or comes back to) a job under way: they get the state of this moment, a part to play, and a place beside the crew
    const poseOf = (c) => (c && !c.dead && c.active !== false ? [+c.x.toFixed(1), +c.y.toFixed(1), +c.z.toFixed(1), +c.yaw.toFixed(2)] : null);
    const sync = (slot, tries = 30) => {
      if (!H.on || !N.peers.has(slot)) return;
      if ((H.failing || H.moving) && tries > 0) { setTimeout(() => sync(slot, tries - 1), 400); return; }
      const q = snap(); q.tk = deal(q.tk, q.i); H.tookBy = q.tk; for (const k in q.tk) { H.took[k] = true; H.wears[q.tk[k]] = k.replace(/^sec\d$/, 'security'); }
      const P = AF.player, b = P.body, foot = AF.mode === 'walk' && b && b.onGround && !AF.health.dead;
      send({ op: 'rs', s: q, j: 1, p: foot ? poseOf(P) : null, c: poseOf(H.car), r: poseOf(H.ride) }, slot);
      if (Object.keys(q.tk).length) send({ op: 'tk', tk: q.tk });
      for (const k in LV) if (is(LV[k].step)) send({ op: 'lv', k, n: SN[k] }, slot);
    };
    N.on('join', (p) => { if (host() && H.on && p && Number.isInteger(p.slot)) sync(p.slot); if (sheetOpen) AF.shop.refresh(); });
    const dropSlot = slot => {
      for (const k in MGF) H.mg[k]?.delete(slot);
      H.wears[slot] = null; H.votes.delete(slot);
      if (H.cracker === slot) { H.cracker = -1; H.crackOn = false; }
      for (const k in H.tookBy) if (H.tookBy[k] === slot) { delete H.tookBy[k]; delete H.took[k]; }
    };
    const coverUniform = lostRole => {
      if (H.i < IDX.uniforms || H.i > IDX.sting || H.failing) return;
      // Hand a missing role to a spare officer. Alone, only the waiter is essential.
      if (crewN() < 2) {
        if (H.dealing) AF.minigame.cancel();
        delete H.took.dealer; delete H.tookBy.dealer;
        if (!H.took.waiter && lostRole !== 'waiter' && is('uniforms')) { dress(null); return; }
        H.took.waiter = true; H.tookBy.waiter = 0; dress('waiter');
      } else if (lostRole || secTaken() > crewN() - 2) {
        const spare = Object.keys(H.tookBy).filter(k => k.startsWith('sec')).sort()[0];
        if (!spare) return;
        const slot = H.tookBy[spare];
        delete H.took[spare]; delete H.tookBy[spare];
        if (lostRole) { H.took[lostRole] = true; H.tookBy[lostRole] = slot; }
        if (slot === mySlot()) dress(lostRole);
      }
    };
    N.on('left', p => {
      if (sheetOpen) AF.shop.refresh();
      if (!H.on) return;
      const lostRole = H.tookBy.waiter === p.slot ? 'waiter' : H.tookBy.dealer === p.slot ? 'dealer' : null;
      dropSlot(p.slot); coverUniform(lostRole);
      if (crewN() < NEED) note('You\u2019re on your own now. Every step still works.', 'warn');
      cpTouch();
    });
    N.on('end', (_, previousSlot) => {
      if (sheetOpen) AF.shop.refresh();
      if (!H.on) return;
      const lostRole = H.took.waiter && H.tookBy.waiter !== previousSlot ? 'waiter' : null;
      for (let s = 0; s < 4; s++) if (s !== previousSlot) dropSlot(s);
      if (previousSlot > 0) {
        for (const k in MGF) if (H.mg[k]?.delete(previousSlot)) H.mg[k].add(0);
        if (H.cracker === previousSlot) H.cracker = 0;
        for (const k in H.tookBy) if (H.tookBy[k] === previousSlot) H.tookBy[k] = 0;
        H.wears = [H.wear];
      }
      coverUniform(lostRole);
      H.solo = true; H.sentFor = -1; cpTouch();
      if (H.failing || H.moving) retry(true);
      note('The crew split up. You\u2019re on your own now.', 'warn');
    });
  }
  AF.on('died', (src) => { if (H.on && !H.failing) fail(src === 'crash' ? 'The plane went down.' : (AF.friends.current ? AF.friends.current.name : 'Someone') + ' was knocked out.'); });
  // only if a knocked-out player outlasts the retry (76's own respawn): wake at the step's place
  AF.respawnAt = () => { if (!H.on) return null; const s = ST[H.i], at = spotFor((s.at && s.at()) || A.vera); return at ? { label: whereOf(H.i), x: at.x, y: at.y, z: at.z, yaw: at.yaw || 0 } : null; };
  if (AF.casino) AF.casino.can = () => !H.lifting && !H.dealing;
  // stealth events -> Vera on the radio. "Clean" only if it still is when she'd say it: no alarm, no reflex, nobody hunting the crew
  const quietNow = () => { if (!H.on || !S || !S.zone) return false; const z = S.zone; return !z.alarm && !S.reflex && !z.guards.some((g) => !g.down && (g.st === 'alert' || g.st === 'combat')); };
  let niceT = -99, bodyT = -99;
  AF.on('stealth', (e) => {
    if (!H.on || !e || H.hushKO) return;
    if (e.type === 'reflex') { radio('vera.reflex', true); sfx('jg_spot'); }
    else if (e.type === 'alarm') { for (let i = RQ.length - 1; i >= 0; i--) if (RQ[i].id === 'vera.nice') RQ.splice(i, 1); }
    else if ((e.type === 'reflexOk' || (e.type === 'ko' && Math.random() < 0.35)) && AF.clock.t - niceT > 20) {
      niceT = AF.clock.t; const z = S && S.zone;
      later(() => { if (S && S.zone === z && quietNow()) radio('vera.nice', false, quietNow); }, 1400);
    }
    if (e.type === 'ko' && e.zone === 'queen' && AF.clock.t - bodyT > 40) { bodyT = AF.clock.t; later(() => radio('vera.bodies', false, () => H.on && S.zone && S.zone.id === 'queen' && S.zone.guards.some((g) => g.down && !g.hid && g.carrier < 0)), 2600); }
  });
  // the liner: a passenger hit where security can see it is violence on board (the alarm, the job fails)
  const onWalker = (a, kind, fx, fz, info) => {
    if (a && a.chase) { chaseHit(a.chase, (info && info.dmg) || 20, !!(info && info.head)); return true; }
    if (!S || !H.on) return false;
    if (S.hit(a, kind, fx, fz, info)) return true;
    const z = S.zone; if (z && z.strict && !z.alarm && H.scene === 'queen') { const w = S.witness(z, a.x, a.y, a.z); if (w) S.raiseAlarm('Security saw you attack a passenger', w); }
    return false;
  };
  if (AF.combat) AF.combat.onWalkerHit = onWalker;
  Object.assign(H.dbg, { grip, bag, setGot, lockOn, cutLasers, serve, takeTable, anger, openCams, scene, fail, CH, CC, HE, RB, crackCache, chaseHit, takeRole, endCut, saved, saveCp, recover: () => { recT = 0; recover(0); },
    openExit: () => setGot('exit'), wheels: () => setGot('wheels'), bankWave: () => H.bankWave, kit: KL, secret: SEC,
    detDrink, SN, lvSet, lvLeft, lvMax, standSeat, MINES: MN, mineAdd, skipStep, heliDown, lineOf: () => (ST[H.i] ? lineOf(ST[H.i]) : ''), markOf: () => { const st = ST[H.i], m = st && st.mark && st.mark(); return m ? { x: m.x, y: m.y, z: m.z } : null; } });

  // ---------------------------------------------------------------- never stuck: once a second, whatever the step needs is put within reach again
  // (a plane on the apron, a jet ski by a swimmer, a car, one more magazine, a guard who can no longer be served)
  const NEEDPLANE = new Set(['plane', 'fly', 'zooplane', 'zoojump', 'bankplane', 'bankjump', 'run', 'away']), NEEDSKI = new Set(['ambush', 'chase', 'ski']), NEEDRIDE = new Set(['wheels', 'army', 'haul']);
  const NEEDGUN = { cache: ['spistol', 36], ambush: ['spistol', 48], chase: ['tommy', 100], snipe: ['sniper', 15], zoosnipe: ['sniper', 15], roofclear: ['spistol', 36], jets: ['seeker', 4], fight: ['spistol', 48] };
  const rounds = (only) => { const C = CB(); let n = 0; if (!C) return 1; for (const id of C.owned()) if (id && (!only || id === only || (only === 'seeker' && id === 'bazooka'))) n += C.magOf(id) + C.resOf(id); return n; };
  let recT = 0, dryT = 0, seaT = 0;
  const recover = (dt) => {
    if ((recT -= dt) > 0) return; recT = 1;
    const id = ST[H.i].id, foot = AF.mode === 'walk';
    if (NEEDPLANE.has(id) && !flying() && AF.mode !== 'skydive') { let ok = false; for (const pl of A.planes) if (pl !== AF.planes.cur && pl.net == null && !pl.ghost && pl.onGround && dist(pl, pl.home) < 120) { ok = true; break; } if (!ok) resetPlanes(); }
    if (NEEDSKI.has(id) && foot) {
      const p = me(), k = nearestSki(), wet = AF.player.swimming; let has = false; for (const q of SKIS()) if (freeSki(q)) { has = true; break; }
      if (has && dist(p, k) > (wet ? 25 : 90)) { if (++seaT > (wet ? 5 : 12)) { seaT = 0; if (!wet) resetSkis(); else for (const q of SKIS()) if (freeSki(q)) { const w = AF.PL.walk ? AF.PL.walk.camYaw + PI : 0, x = p.x + Math.sin(w) * 5, z = p.z + Math.cos(w) * 5; if (rideAt(x, z)) { skiTo(q, x, z, w); break; } } } } else seaT = 0;
    }
    if (NEEDRIDE.has(id) && !anyCar() && (!rideUp() || (AF.PL.waterAt && AF.PL.waterAt(H.ride.x, H.ride.z) > H.ride.y + 0.8))) { const K = id === 'wheels' ? A.wheelsSpot : A.armyPark; if (!seenFrom(K, 30)) rideSpawn(K); }
    if ((id === 'escape' || id === 'bankjump' || id === 'roofclear') && !carUp()) parkCar();
    if (id === 'lace' && host() && !H.got.detOut && HS.detG && HS.detG.down) { H.detGone = true; setGot('detOut'); }
    // out of ammunition with somebody left to shoot: one more magazine turns up after a while
    const need = NEEDGUN[id];
    if (need && (id !== 'cache' || hot('tunnel')) && rounds(need[0] === 'sniper' || need[0] === 'seeker' ? need[0] : null) <= 0) { if (++dryT > 4) { dryT = 0; const C = CB(); C.lend(need[0], need[1]); note('Spare ammunition.', 'ok'); } } else dryT = 0;
    // the armoured car went into the water: that is a wreck
    if (isAny(WRECK) && carUp() && H.car.net == null && AF.PL.waterAt && AF.PL.waterAt(H.car.x, H.car.z) > H.car.y + 1.2) fail('The armoured car is under water.');
    // fell out of the world (70 puts such a player at home): back to the crew
    const s = ST[H.i], home = AF.PLAN.spawn; if (foot && home && dist(AF.player, home) < 3 && s.at && dist(home, s.at() || home) > 300) goTo(s.at(), whereOf(H.i));
  };

  // ---------------------------------------------------------------- tick
  const bars = () => {
    const s = ST[H.i].id;
    if (s === 'sting') {
      MI.bar('heist-anger', H.anger > 0 ? { label: 'He\u2019s ranting', value: H.anger.toFixed(1) + ' s', hot: true } : null);
      MI.bar('heist-strikes', H.strikes > 0 ? { label: 'Pit boss', value: H.strikes + ' / 3', hot: H.strikes > 1 } : null);
      MI.bar('heist-hold', H.pitHold > 0 ? { label: 'Pit boss distracted', value: Math.ceil(H.pitHold) + ' s', ok: true } : null);
    } else if (s === 'keys') {
      MI.bar('heist-lock', H.lockT > 0 ? { label: 'Time lock open', value: MI.time(H.lockT), ok: true } : null);
      for (let k = 0; k < 2; k++) MI.bar('heist-k' + k, H.grip[k] > 0 ? { label: KEYN[k] + ' key', value: Math.ceil(H.grip[k]) + ' s', pct: H.grip[k] / GRIP, ok: true } : null);
    } else if (s === 'snipe' || s === 'zoosnipe') { const k = s === 'snipe' ? 'roof' : 'zoo'; MI.bar('heist-roof', { label: 'Shift', value: SN[k] + ' / ' + lvMax(k) }); }
    else if (s === 'fight') MI.bar('heist-wave', H.waves ? { label: 'Wave', value: Math.min(H.waves, WAVES.length) + ' / ' + WAVES.length, hot: true } : null);
    else if (s === 'fly') MI.bar('heist-radar', RADAR.on && RADAR.k > 0.01 ? { label: 'Radar lock', pct: RADAR.k, hot: true } : null);
    else if (s === 'carchase' && !(HE.on && helisLeft())) MI.bar('heist-cc', ccLeftN() ? { label: 'Cars', value: String(ccLeftN()), hot: true } : null);
    else if (s === 'carchase') MI.bar('heist-cc', null);
  };
  // first person inside the smugglers' tunnel and its maze (a chase camera fights the tight walls); the player's own setting is
  // given back on the way out (never saved)
  let caveV = -1;
  const caveView = () => {
    const p = AF.player, b = A.tunnelBox, O = AF.outland, V = AF.view;
    const inside = H.on && AF.mode === 'walk' && !!b && !!p && p.x > b[0] && p.x < b[3] && p.z > b[2] && p.z < b[5] && O.tunnelAt(p.x, p.z) === 2 && p.y < O.tunnelInfo.ceil;
    if (inside && caveV < 0) { caveV = V.i; if (V.i !== 0) { V.i = 0; note('First person in the tunnel \u2014 change the camera view any time.'); } }
    else if (!inside && caveV >= 0) { if (V.i === 0) V.i = caveV; caveV = -1; }
  };
  let natT = 0, laserT = 0, drillNT = 0, warnT = 0, mgT = 0, doneT = 0, tbOn = false, siren = false;
  const tabletPaint = (on) => { if (on !== tbOn) { tbOn = on; TB.style.display = on ? '' : 'none'; } };
  const offTick = () => { tabletPaint(false); if (RADAR.on) radarTick(0); if (caveV >= 0) caveView(); if (muCur) music(); };
  let slept = false;
  AF.onTick('heist', 425, (dt, tw) => {
    // no job, nobody talking, no offer coming: nothing to do
    if (!H.on && !H.after && !RQ.length) { if (!slept) { slept = true; offTick(); } return; }
    slept = false;
    voiceNow();
    if (H.after) { H.afterT -= dt; if (H.afterT <= 0 && !(UI.dialogueOpen && UI.dialogueOpen())) { const f = H.after; H.after = null; f(); } }
    if (!H.on) return;
    if (!AF.quiet) { AF.quiet = true; AF.emit('quiet', true); }
    // behind the veil (a restore streaming in) the step stands still and nobody can be hurt
    if (S) S.blind = H.moving || H.grace > 0;
    if (H.moving) { AF.health.safe(1); return; }
    if (H.grace > 0) { H.grace -= dt; AF.health.safe(0.3); }
    tabletPaint(tabletOk()); radarTick(dt); caveView(); kitTick(dt);
    // a parachute landing (skydive -> walk) is what the jump steps wait for
    if (AF.mode === 'skydive') H.flag.chuted = true;
    H.t += dt;
    const s = ST[H.i]; if (!s) return;
    if ((hudT -= dt) <= 0) { hudT = 0.16; H.hud.title = actOf(H.i); H.hud.line = s.cut ? (H.flag.cut && crewN() > 1 ? 'Waiting for the crew\u2026' : '') : wantedHold() ? '\u2605 Lose the police first' : lineOf(s); if (s.mark) { const b = MI.blips.get('heist-obj'), tag = tagOf(s) || ''; if (b && b.label !== tag) b.label = tag; } bars(); music(); }
    if (!(AF.combat && AF.combat.gallery)) AF.hud.job = MI.cut.on || AF.mode === 'cctv' || !H.hud.line ? null : H.hud;
    // interactions that follow a guard (a hidden body can still be stripped where it was hidden)
    if (H.i >= IDX.uniforms && H.i <= IDX.sting) for (const it of FOLLOW) { const g = it._follow(), a = g && g.a && (g.a.ctl || g.a); if (a && it.can()) { it.x = a.x; it.y = a.y + 1 + (g.hid ? 40 : 0); it.z = a.z; } else it.y = -999; }
    else if (FOLLOW.length && FOLLOW[0].y > -900) for (const it of FOLLOW) it.y = -999;
    if (A.salonRope) A.salonRope.y1 = A.salonRope.y0 + (((is('salon') || is('sting')) && !myStingRole()) || (is('lace') && myStingRole() !== 'waiter' && !H.detGone) ? 2.6 : 1e-6);
    detTick(dt);
    // the doorman greets staff at the salon door once
    if ((is('salon') || is('sting')) && myStingRole() && !H.flag.doorSaid && near(A.salonDoor, 3.5, 3)) { H.flag.doorSaid = true; speak('door.in', HS.npc.door); }
    if (H.failing) return;
    cueTick(dt); recover(dt);
    if (host() && s.cut && votesIn()) { advance(H.i); return; }
    lvTick();
    if ((is('jets') || is('run')) && H.scene === 'bank' && dist(me(), HB.spots.fire) > 120) scene('none');
    if (H.pitHold > 0) H.pitHold -= dt;
    if (host() && (mgT -= dt) <= 0) { mgT = 0.5; mgCheck(); }
    if (host()) { siegeTick(dt); bankWaveTick(dt); wheelsTick(); ccTick(dt); }
    act4Tick(dt);
    ccGuestFx(dt);
    chaseTick(dt, tw);
    if (H.anger > 0 && (H.anger -= dt) <= 0) { H.anger = 0; const n = HS.npc.prescott; if (n) n.yaw = A.prescott.yaw || 0; }
    if (is('sting') && !H.dealing && !H.drillR && (crewN() < 2 || !H.took.dealer)) { if ((natT += dt) > 24) { natT = 0; speak('dealer.hand', HS.npc.celeste); later(() => { if (is('sting')) anger(4.8, true); }, 1200); } } else natT = 0;
    if (H.lockT > 0) H.lockT -= dt;
    for (let k = 0; k < 2; k++) if (H.grip[k] > 0 && (H.grip[k] -= dt) <= 0) { H.grip[k] = 0; if (is('keys') && !H.got.gate) note('The ' + KEYN[k] + ' key springs back \u2014 they have to turn together.', 'warn'); }
    // no papers, no plane: Westgate calls the police on a crew that skips the gate
    if (H.i > IDX.brief && H.i < IDX.plane && !H.flag.towerSaid && flying()) { H.flag.towerSaid = true; radio('tower.t3', true); const C = CB(); if (C) C.crime(120); note('No papers. Westgate called the police \u2014 land and see the gate guard.', 'bad'); }
    // the night: the tablet (T) from the roof door on; the lasers, the drill, the lions
    if (AF.input.hit('KeyT') && tabletOk()) openCams(true);
    if (isAny(BANK)) {
      if ((is('lasers') || is('drill') || is('cash')) && !H.got.lasersOff && HB && HB.touch() && (laserT -= dt) <= 0) { laserT = 3; sfx('ui_alert'); if (S) S.raiseAlarm('The laser grid tripped'); note('You broke a beam!', 'bad'); }
      if (laserT > 0) laserT -= dt;
      const drilling = H.drilling || H.drillR;
      if (AF.audio && (drilling || H.drillOn)) { H.drillOn = drilling; if (drilling) AF.audio.hold('heist-drill', 'drill_loop', 0.9, 1, HB.spots.cage.x + 0.6, 1.4, HB.spots.cage.z); else AF.audio.release('heist-drill'); }
      if (drilling && (drillNT -= dt) <= 0) { drillNT = 4; if (S) S.noiseAt(HB.spots.cage.x, 0.5, HB.spots.cage.z, 9, 'noise'); }
    }
    if ((is('den') || is('bunker')) && AF.den && AF.den.awake && AF.den.awake() && (warnT -= dt) <= 0) { warnT = 8; radio('vera.go'); }
    { const ring = (isAny(BANK) && hot('bank')) || is('escape'); if (AF.audio && (ring || siren)) { siren = ring; if (ring) AF.audio.hold('heist-alarm', 'alarm_loop', 1, 1, 30, 6, -125); else AF.audio.release('heist-alarm'); } }
    fightTick(dt);
    const R = H.roadblock;
    if (R && !R.blown && inCar() && dist(me(), R) < 55) {
      R.blown = true; radioCue('vera.g3', true);
      later(() => { const C = CB(); for (const c of R.cars) if (!c.dead) { AF.fx.boom(c.x, c.y + 0.5, c.z, 1); if (C) C.dmgCar(c, 999); } if (AF.camfx) AF.camfx.shake(0.04, 0.8); }, 900);
    }
    if (is('away') && !H.flag.water && dist(me(), A.keyStrip) < 2400) { H.flag.water = true; const C = CB(); if (C && C.stars) C.clearWanted('Out over open water \u2014 the police lose your trail.'); }
    if ((doneT -= dt) > 0) return; doneT = 0.1;
    if (s.cut ? cutDone() : s.done()) { if (wantedHold()) wantedNag(); else complete(); }
  });

  // ---------------------------------------------------------------- tests
  AF.test('heist: bank alarm waves keep coming after every guard and reserve is down (retired reserves, empty pool retries)', () => {
    if (!S || !HB || !HB.ready || !HB.zone) return { ok: false, info: 'bank zone missing' };
    const z = HB.zone, res = z.guards.filter((g) => g.reserve);
    if (res.length < 6) return { ok: false, info: 'bank reserves ' + res.length };
    const zone0 = S.zone, fr0 = S.freeReserve, sp0 = S.spawn, keep = z.guards.map((g) => ({ g, down: g.down, live: g.live, dead: g.dead }));
    const spawned = []; let pool = [];
    try {
      for (const g of z.guards) { g.down = true; g.dead = true; if (g.reserve) g.live = true; }
      S.zone = z;
      S.freeReserve = () => pool.length ? pool.shift() : -1;
      S.spawn = (zid, i, x, y, zz) => { const g = z.guards[i]; if (!g) return false; g.down = false; spawned.push({ i, x, z: zz }); return true; };
      const W = { n: 0, t: 0, idx: 0, sent: 0 };
      bankWaveRun(W, 1, false);
      if (W.n !== 0 || W.t !== 4) return { ok: false, info: 'empty pool consumed a wave n=' + W.n + ' t=' + W.t };
      let n = 0;
      for (let k = 0; k < 6; k++) {
        for (const g of z.guards) g.down = true;
        pool = res.slice(0, 3).map((g) => g.i);
        W.t = 0; bankWaveRun(W, 1, false); n++;
        if (W.n !== n || W.t !== 25) return { ok: false, info: 'wave ' + k + ' n=' + W.n };
      }
      const P = HB.spots.waves, far = spawned.find((s) => !P.some((p) => Math.hypot(p.x - s.x, p.z - s.z) < 3));
      if (far) return { ok: false, info: 'spawned off the street entries at ' + far.x.toFixed(1) + ',' + far.z.toFixed(1) };
      return { ok: true, info: W.n + ' waves, ' + spawned.length + ' guards past any cap' };
    } finally {
      S.zone = zone0; S.freeReserve = fr0; S.spawn = sp0;
      for (const k of keep) { k.g.down = k.down; k.g.live = k.live; k.g.dead = k.dead; }
    }
  });
  // harness for the tests below: runs fn with a solo job and puts the world, the money and the player back
  const trial = (fn) => {
    const solo0 = H.solo, m0 = AF.money.v, mode = AF.mode, p = AF.player, keep = { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
    try { return fn(); }
    finally { if (H.on) end(false, true); H.solo = solo0; H.testSave = false; AF.money.add(m0 - AF.money.v); AF.setMode(mode === 'walk' ? 'walk' : 'aerial', keep); }
  };
  AF.test('heist: solo starts, every step completes for the whole crew, keys need the time lock, a retry keeps what was earned, guards + zones exist', () => {
    if (!H.vera || !HS || !HS.ready || !HB || !HB.ready) return { ok: false, info: 'cast/sets missing' };
    const role = N ? N.role : 'off';
    let refused = false, walked = 0, cuts = 0, keysLocked = false, keysOk = false, restored = false, wheelsCar = false, exitShut = false, exitOpen = false, sniped = false, zooOk = false, tablet = false;
    const nCuts = ST.filter((s) => s.cut).length;
    trial(() => {
      H.solo = false; start(); refused = !H.on && crewN() < NEED;
      H.solo = true; begin();
      for (let n = 0; n < 140 && H.on; n++) {
        if (ST[H.i].cut && cutDone()) cuts++;
        if (H.i === IDX.farm) wheelsCar = carUp();
        if (H.i === IDX.snipe) { for (const g of HB.roofGuards(true)) S.knockOut(g, 0, 1, 'dead'); sniped = vantageLeft() === 0 && ST[H.i].done(); }
        if (H.i === IDX.zoosnipe) { for (const g of HS.zooG || []) if (g.vantage) S.knockOut(g, 0, 1, 'dead'); zooOk = (HS.zooG || []).length >= 6 && ST[H.i].done(); }
        if (H.i === IDX.roofclear) { for (const g of HB.roofGuards(false)) S.knockOut(g, 0, 1, 'dead'); }
        if (H.i === IDX.door) tablet = camActions().some((a) => /roof door/i.test(a.label));
        if (H.i === IDX.keys) {
          grip(0, true); keysLocked = keysLocked || !(H.grip[0] > 0); lockOn(true); grip(0, true); grip(1, true); keysOk = !!H.got.gate;
        }
        if (H.i === IDX.lasers && !restored) {
          cutLasers(true); retry();
          restored = H.i === IDX.lasers && !!H.got.hacked && !!H.got.gate && H.got.lasersOff && HB.lasersOff && HB.roofGuards().every((g) => g.down);
          if (!restored) break;
          continue;
        }
        if (H.i === IDX.cash) for (let k = 0; k < 4; k++) bag(k, true);
        if (H.i === IDX.escape && !H.got.exit) { exitShut = !(HB.exitOpen && HB.exitOpen()); setGot('exit'); exitOpen = !!(HB.exitOpen && HB.exitOpen()); }
        walked++; advance(H.i);
      }
    });
    const zones = ['shop', 'tunnel', 'queen', 'zoo', 'bank', 'roof'].filter((z) => S && S.zones.get(z) && S.zones.get(z).guards.length);
    return { ok: refused && walked >= ST.length && cuts === nCuts && keysLocked && keysOk && restored && wheelsCar && exitShut && exitOpen && sniped && zooOk && tablet && zones.length === 6 && !H.on && role === (N ? N.role : 'off'),
      info: `refused solo ${refused}, ${ST.length} steps walked ${walked}, cutscenes ${cuts}/${nCuts}, keys locked ${keysLocked} ok ${keysOk}, retry ${restored}, armoured car ${wheelsCar}, exit shut ${exitShut} opens ${exitOpen}, sniped ${sniped}, zoo ${zooOk}, tablet ${tablet}, zones ${zones.join('/')}` };
  });
  AF.test('heist: every step restores from its index alone: solid ground, an objective of at most 9 words, a marker, the facts before it; five retries leave no cars, timers or goons behind', () => trial(() => {
    if (!HS || !HS.ready) return { ok: false, info: 'sets missing' };
    H.solo = true; newRun(); const bad = []; let cars = 0, longest = 0;
    for (let i = 0; i < ST.length; i++) {
      const s = ST[i]; if (!restore(snapAt(i))) { bad.push(s.id + ' refused'); continue; }
      const at = s.at && s.at(), p = AF.player, want = factsBefore(i);
      if (!at || ![at.x, at.y, at.z].every(Number.isFinite)) bad.push(s.id + ' spot');
      else if (!s.cut && AF.mode === 'walk' && (Math.hypot(p.x - at.x, p.z - at.z) > 4.5 || Math.abs(p.y - at.y) > 1.6 || AF.boxBlocked(p.x, p.y + 0.05, p.z, 0.25, 1.6))) bad.push(s.id + ' stands at ' + [p.x, p.y, p.z].map((v) => v.toFixed(1)).join(' '));
      for (const k in want) if (!H.got[k]) bad.push(s.id + ' lacks ' + k);
      if (s.cut) continue;
      const line = lineOf(s).replace(/[{}]/g, ''), words = line.split(/\s+/).filter((w) => /\w/.test(w)).length; longest = Math.max(longest, words);
      if (!line || words > 9) bad.push(s.id + ' line "' + line + '"');
      if (s.mark && s.id !== 'park') { const m = s.mark(); if (m && !Number.isFinite(m.x)) bad.push(s.id + ' marker'); }
      if (s.done() && !['keys', 'lasers'].includes(s.id)) bad.push(s.id + ' already done');
      const n0 = VV.cars.length, t0 = TIMERS.size, it0 = AF.interacts.length;
      for (let k = 0; k < 5; k++) retry();
      cars = Math.max(cars, VV.cars.length - n0);
      if (VV.cars.length !== n0 || TIMERS.size > t0 || AF.interacts.length !== it0) bad.push(s.id + ' leaks cars ' + (VV.cars.length - n0) + ' timers ' + (TIMERS.size - t0) + ' interacts ' + (AF.interacts.length - it0));
    }
    return { ok: !bad.length, info: bad.length ? bad.slice(0, 8).join(' | ') : ST.length + ' steps, longest objective ' + longest + ' words, no leaks' };
  }));
  AF.test('heist: the saved checkpoint survives a reload (step, facts, dealt-with guards, uniform, guns); damaged or foreign saves are dropped', () => trial(() => {
    if (!HS || !HS.ready || !S) return { ok: false, info: 'sets missing' };
    const S0 = AF.save, was = S0.heist; let out = '';
    try {
      H.solo = true; H.testSave = true; newRun(); restore(snapAt('uniforms'));
      takeRole('waiter', 'waiter'); const officer = HS.secG[0]; S.knockOut(officer, 0, 1, 'melee'); AF.combat.lend('spistol', 41); cpTake();
      const text = JSON.stringify(S0.heist); end(false, true); const cleared = !S0.heist;
      S0.heist = JSON.parse(text); const q = H.saved(), ok1 = !!q && q.step === 'uniforms' && resume();
      const back1 = ok1 && H.i === IDX.uniforms && H.got.cache && H.got.kitkey && H.wear === 'waiter' && H.took.waiter && officer.down && officer.hid && AF.combat.has('spistol') && AF.combat.magOf('spistol') + AF.combat.resOf('spistol') >= 41;
      end(false, true);
      const junk = [null, 7, 'x', {}, { v: 1, cp: 3 }, { v: SAVE_V, s: 'nowhere', n: {} }, { v: SAVE_V, s: 'constructor', n: {} }, { v: SAVE_V, s: 'keys' }]; let dropped = 0;
      for (const j of junk) { if (j == null) { dropped++; continue; } S0.heist = j; if (!H.saved() && !S0.heist) dropped++; }
      S0.heist = { v: SAVE_V, s: 'cache', n: { g: ['cache', 'evil', 3], k: 99, sn: [9, -1], b: 1e9, dn: { tunnel: -4, moon: 3 }, tk: { waiter: 9, king: 0 }, mg: { grille: ['a', 7] } }, gu: { nuke: [1, 1], spistol: [1e9, 'x'] } };
      const w = saved(), tame = !!w && w.snap.k === 0 && w.snap.sn.join() === '1,1' && w.snap.b === 0 && w.snap.g.join() === 'cache' && !Object.keys(w.snap.dn).length && !Object.keys(w.snap.tk).length && !Object.keys(w.guns).length;
      out = `cleared at the end ${cleared}, back ${back1}, junk dropped ${dropped}/${junk.length}, odd fields tamed ${tame}, ${text.length} bytes`;
      return { ok: cleared && back1 && dropped === junk.length && tame && text.length < 700, info: out };
    } finally { if (was) S0.heist = was; else delete S0.heist; }
  }));
  AF.test('heist: Act IV \u2014 army stash + garage exist, the chase fields a dozen cars + helicopters, no police, the respray heals', () => trial(() => {
    const C = CB(); if (!C || !A.army || !A.garage || !A.farmDrop || !S || !S.zones.get('army')) return { ok: false, info: 'army / garage / drop missing' };
    let cars = 0, helis = 0, over = false, painted = false, cops = false; const soldiers = S.zones.get('army').guards.length;
    H.solo = true; newRun(); restore(snapAt('farm')); const car = carUp() && H.i === IDX.farm;
    enter(IDX.carchase, false); for (let k = 0; k < 6; k++) ccTick(2);
    cars = CC.list.filter((c) => c.chaser && !c.dead).length; act4Tick(0); cops = !!C.noCops; C.crime(500); cops = cops && !C.stars;
    heliStart(); helis = helisLeft(); for (const h of HE.list.slice()) heliDown(h, true); CC.t = 30; over = ccOver();
    enter(IDX.paint, true); H.car.hp = 40; setGot('paint'); painted = H.car.hp >= ARMOR_HP;
    end(false, true);
    return { ok: car && cars >= 9 && helis === heliN() && over && painted && cops && soldiers >= 6 && !C.noCops, info: `car ${car}, chasers ${cars}, helis ${helis}, over ${over}, painted ${painted}, no cops ${cops}, soldiers ${soldiers}` };
  }));
}
} catch (e) { AF.partError('81-heist.js', e); }
