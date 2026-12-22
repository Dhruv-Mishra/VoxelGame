// ================================================================ 80-stealth.js
try {
// ===== 80-stealth: guards that see, hear, investigate and raise the alarm — the heist's sneaking (OWNER: game) =====
// A ZONE (the bank at night, the smugglers' tunnel, the liner's crew deck, the zoo yard, a shop) holds GUARDS (path walkers from
// 54 or static NPCs), security CAMERAS, LIGHT circuits and DISTRACTION points. Only the active zone simulates, at 15 Hz, and only
// while a player is near it. Per guard and player: sight (a 110-degree cone, range, line of sight, darkness, crouch, movement,
// disguise) and hearing (AF.player.noise footsteps, gunshots, thrown noises) raise AWARENESS 0..1, drawn as a filling mark above the
// head (AF.alertMark) and as the fill of his sight fan on the ground (both 80-stealth-view). States, after Metal Gear Solid V:
//   patrol -> sus (stops, turns to the spot) -> search (walks there by the zone's nav graph, looks around) -> return (back onto
//   the timetable) | alert ('!': a REFLEX window — take him down before it ends and nobody knows) -> ALARM: every guard hunts the
//   last known position and shoots on sight (zone.mode 'fight'), or the job fails (zone.mode 'fail'). 45 s unseen = evasion over.
// Knocked-out guards stay down; a guard who sees one raises the alarm. A guard off its timetable is steered through actor.ctl (54)
// and walks back onto its route afterwards (the timetable resumes where he left: actor.lag).
// Co-op: the host is the zone's AUTHORITY, including when watching CCTV off site. It runs every guard against every
// player (remote players from 80-coop's snapshots) and streams guard states at 6 Hz ('stealth' gs); the others render them and
// forward their hits / hacker actions ('hit', 'act'). Cameras sweep on the shared world clock W.
{
  const PI = Math.PI, N = AF.net, WK = () => AF.walkers;
  const online = () => !!N && N.role !== 'off';
  const mySlot = () => (online() ? Math.max(0, N.me) : 0);
  const send = (m, to) => { if (online()) N.send('stealth', m, to); };

  // ---------------------------------------------------------------- the reflex vignette + the phase tag (marks and sight fans: 80-stealth-view)
  const css = document.createElement('style');
  css.textContent = `#stealth-vig{position:fixed;inset:0;pointer-events:none;z-index:5;opacity:0;transition:opacity .25s;box-shadow:inset 0 0 160px 40px rgba(220,20,20,.55)}
#stealth-vig.on{opacity:1}
#stealth-vig.reflex{animation:sv-flash .35s ease-in-out infinite alternate}
@keyframes sv-flash{from{opacity:.55}to{opacity:1}}
#stealth-tag{position:fixed;left:50%;top:16%;transform:translateX(-50%);z-index:7;pointer-events:none;font:800 15px/1.2 system-ui,sans-serif;letter-spacing:.14em;color:#fff;
 text-transform:uppercase;padding:6px 16px;border-radius:3px;background:rgba(160,10,14,.82);box-shadow:0 2px 12px rgba(0,0,0,.4);opacity:0;transition:opacity .2s}
#stealth-tag.on{opacity:1}#stealth-tag.caution{background:rgba(190,120,10,.85)}#stealth-tag.ok{background:rgba(20,110,70,.85)}`;
  document.head.appendChild(css);
  const vig = document.createElement('div'); vig.id = 'stealth-vig'; document.body.appendChild(vig);
  const tag = document.createElement('div'); tag.id = 'stealth-tag'; document.body.appendChild(tag);
  // ---------------------------------------------------------------- zones
  const S = AF.stealth = { zones: new Map(), zone: null, alarm: false, reflex: null, reflexT: 0, rset: [], caution: 0, evadeT: 0, auth: 0, seenAny: false, hooks: [] };
  const Z = (id) => S.zones.get(id);
  S.define = (id, o) => {
    const z = Object.assign({ id, box: null, mode: 'fail', guards: [], cams: [], lights: [], points: [], nav: null, alarm: false, disguise: null, sight: 1, hearing: 1, radius: 90,
      voice: 'g1', reflexS: 1.8, onAlarm: null, onSpot: null, onKO: null, onCalm: null, seen: false, lastSeen: { x: 0, y: 0, z: 0, t: -99 } }, o);
    if (z.nav) prepNav(z);
    S.zones.set(id, z); return z;
  };
  // a guard: a path walker's actor (o.path.actors[0]) or an NPC-like object with x, y, z, yaw (o.npc). Path walker guards move.
  S.guard = (zid, o) => {
    const z = Z(zid); if (!z) return null;
    const g = Object.assign({ i: z.guards.length, z: zid, a: null, path: null, npc: null, voice: z.voice, name: 'Guard', range: 15, fov: 0.34, eye: 1.62, hp: 100, armed: true,
      st: 'patrol', lv: 0, t: 0, tgt: { x: 0, y: 0, z: 0 }, route: null, ri: 0, ctl: null, leftW: 0, barkT: -9, fireT: 0, look0: 0, lookT: 0, heard: 0, hearT: 0, down: false, dead: false, spotT: 0, who: -1, hid: false, carrier: -1 }, o);
    // armed guards soak a lot more (a takedown from behind is still one blow); everyone can be put down
    g.hp0 = o.hp != null ? o.hp : g.armed ? 240 : 100; g.hp = g.hp0;
    if (g.path) g.a = g.path.actors[0];
    if (g.npc) g.a = g.npc;
    if (g.a) { g.a.weapon = g.armed ? (g.weapon || 'revolver') : null; g.a.torch = g.torch || null; }
    z.guards.push(g); return g;
  };
  // a camera: x,y,z (lens), yaw0 + sweep amplitude (rad) over period s, pitch (down, rad), range, fov cos(half angle)
  S.camera = (zid, o) => {
    const z = Z(zid); if (!z) return null;
    const c = Object.assign({ i: z.cams.length, z: zid, name: 'CAM ' + (z.cams.length + 1), yaw0: 0, sweep: 0.7, period: 9, ph: 0, pitch: 0.42, range: 13, fov: 0.86, off: 0, lv: 0, yaw: 0, mesh: null, alarmed: false }, o);
    c.yaw = c.yaw0; z.cams.push(c); return c;
  };
  S.lights = (zid, o) => { const z = Z(zid); if (!z) return null; const l = Object.assign({ i: z.lights.length, z: zid, name: 'Lights', off: 0, lamps: [], meshes: [] }, o); z.lights.push(l); return l; };
  S.point = (zid, o) => { const z = Z(zid); if (!z) return null; const p = Object.assign({ i: z.points.length, z: zid, name: 'Noise', kind: 'phone', cd: 0, r: 12 }, o); z.points.push(p); return p; };

  // ---------------------------------------------------------------- nav graph: nodes [[x,y,z]], links [[i,j]] -> adjacency; BFS routes (state changes only)
  function prepNav(z) {
    const n = z.nav.pts.length, adj = []; for (let i = 0; i < n; i++) adj.push([]);
    for (const [a, b] of z.nav.links) { adj[a].push(b); adj[b].push(a); }
    z.nav.adj = adj;
  }
  const nearestNode = (z, x, y, zz) => {
    let best = -1, bd = 1e9; const P = z.nav.pts;
    for (let i = 0; i < P.length; i++) { const p = P[i], d = (p[0] - x) ** 2 + (p[2] - zz) ** 2 + ((p[1] - y) * 3) ** 2; if (d < bd && (d < 4 || los(p[0], p[1] + 0.9, p[2], x, y + 0.9, zz))) { bd = d; best = i; } }
    if (best < 0) for (let i = 0; i < P.length; i++) { const p = P[i], d = (p[0] - x) ** 2 + (p[2] - zz) ** 2 + ((p[1] - y) * 3) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  };
  // shortest way over the zone's graph (Dijkstra by distance: a few dozen nodes), entering it past any node already behind
  const route = (z, x0, y0, z0, x1, y1, z1) => {
    const out = [], NV = AF.nav;
    if (z.nav && !NV.way(x0, y0, z0, x1, z1)) {
      const P = z.nav.pts, a = nearestNode(z, x0, y0, z0), b = nearestNode(z, x1, y1, z1);
      if (a >= 0 && b >= 0 && a !== b) {
        const m = P.length, dist = new Float64Array(m).fill(1e18), prev = new Int32Array(m).fill(-1), done = new Uint8Array(m); dist[a] = 0;
        for (;;) { let u = -1, d = 1e18; for (let i = 0; i < m; i++) if (!done[i] && dist[i] < d) { d = dist[i]; u = i; } if (u < 0 || u === b) break; done[u] = 1; for (const v of z.nav.adj[u]) { const e = d + Math.hypot(P[v][0] - P[u][0], P[v][2] - P[u][2]); if (e < dist[v]) { dist[v] = e; prev[v] = u; } } }
        if (dist[b] < 1e18) { const chain = []; for (let u = b; u >= 0; u = prev[u]) chain.push(u); chain.reverse(); for (const u of chain) out.push({ x: P[u][0], y: P[u][1], z: P[u][2] }); }
        while (out.length >= 2 && NV.way(x0, y0, z0, out[1].x, out[1].z)) out.shift();
      } else if (a >= 0) out.push({ x: P[a][0], y: P[a][1], z: P[a][2] });
    }
    out.push({ x: x1, y: y1, z: z1 });
    return out;
  };
  // line of sight: exact (voxels, ground, colliders — 02 AF.segClear)
  const los = S.los = (x0, y0, z0, x1, y1, z1) => AF.segClear(x0, y0, z0, x1, y1, z1);
  const inBox = (b, x, y, z, pad = 0) => !!b && x > b[0] - pad && x < b[3] + pad && y > b[1] - pad && y < b[4] + pad && z > b[2] - pad && z < b[5] + pad;
  S.inZone = (zid, x, y, z, pad) => { const zz = Z(zid); return !!zz && inBox(zz.box, x, y, z, pad); };
  S.isDark = (z, x, y, zz) => { for (const l of z.lights) if (l.off > 0 && x > l.box[0] && x < l.box[2] && zz > l.box[1] && zz < l.box[3]) return true; return false; };
  // A torch is an actual narrow sight cone, not a room-wide detection buff or an extra renderer light.
  const torchSees = (g, x, y, z) => {
    const t = g.torch; if (!t) return false;
    const a = g.a, c = a.ctl || a, dx = x - c.x, dy = y - c.y - (t.eye ?? 1.35), dz = z - c.z, d = Math.hypot(dx, dy, dz);
    return d <= (t.range ?? 9) && (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / (d || 1) >= (t.cone ?? 0.8) && los(c.x, c.y + (t.eye ?? 1.35), c.z, x, y, z);
  };
  S.torchSees = torchSees;

  // ---------------------------------------------------------------- players in the zone (local + remote), scratch objects, no garbage
  const PS = []; for (let k = 0; k < 4; k++) PS.push({ slot: k, x: 0, y: 0, z: 0, eye: 1.5, noise: 0, crouch: false, moving: false, on: false, px: 0, pz: 0, has: false, armed: false, carry: false });
  // what counts as a weapon in hand (80-coop's held ids): guns and melee weapons, not a guitar or a shopping bag
  const ARMS = new Set(['bat', 'pan', 'cutlass', 'revolver', 'shotgun', 'tommy', 'rifle', 'spistol', 'ssmg', 'lmg', 'bazooka', 'seeker', 'sniper', 'minigun']);
  const carrying = (slot) => { const z = S.zone; if (!z) return false; for (const g of z.guards) if (g.carrier === slot) return true; return false; };
  const gather = (z) => {
    let n = 0; const me = mySlot(), p = AF.player;
    for (const q of PS) q.on = false;
    if ((AF.mode === 'walk' || AF.mode === 'cctv') && p && inBox(z.box, p.x, p.y, p.z, 6)) {
      const q = PS[me & 3]; q.on = true; q.x = p.x; q.y = p.y; q.z = p.z; q.eye = p.eyeH || (p.crouch ? 0.95 : 1.55); q.crouch = !!p.crouch;
      const sp = AF.mode === 'walk' && AF.PL && AF.PL.walk ? AF.PL.walk.speed || 0 : 0; q.moving = sp > 0.4;
      q.noise = AF.mode === 'cctv' ? 0 : p.noise != null ? p.noise : (sp > 4.5 ? 1 : sp > 0.4 ? 0.35 : 0); n++;
      q.armed = !!AF.combat && ARMS.has(AF.combat.heldId); q.carry = !!S.carrying;
    }
    if (online() && AF.coop && AF.coop.players) for (const [slot, r] of AF.coop.players) {
      if (!r || !r.seen || r.dead || r.veh || slot === me || !inBox(z.box, r.x, r.y, r.z, 6)) continue;
      const q = PS[slot & 3], sp = r.speed || 0;
      q.on = true; q.x = r.x; q.y = r.y; q.z = r.z; q.crouch = !!r.crouch; q.eye = q.crouch ? 0.95 : 1.55; q.moving = sp > 0.4;
      q.noise = r.noise != null ? r.noise : q.crouch ? (sp > 0.4 ? 0.12 : 0) : sp > 4.5 ? 1 : sp > 0.4 ? 0.35 : 0; n++;
      q.armed = ARMS.has(r.heldId); q.carry = carrying(slot);
    }
    for (const q of PS) { if (q.on) { q.px = q.x; q.pz = q.z; q.has = true; } else q.has = false; }
    return n;
  };
  // Authority must not depend on delayed player poses or which camera a client is viewing.
  const authority = () => 0;
  S.isAuth = () => !!S.zone && S.auth === mySlot();

  // ---------------------------------------------------------------- guard voice + steering
  const bark = (g, key, force) => {
    const now = AF.clock.t; if (!force && (now - g.barkT < 3 || now < (g.barkEnd || 0))) return; g.barkT = now;
    const id = AF.voAlias ? AF.voAlias(g.voice + '.' + key) : g.voice + '.' + key, L = AF.voLine && AF.voLine(id), a = g.a;
    const len = AF.audio && AF.audio.voice && L ? AF.audio.voice(id, { x: a.x, y: a.y + 1.6, z: a.z }) : 0;
    g.barkEnd = now + (len || 1.2) + 0.2;   // a guard never talks over himself
    AF.emit('bubble', { who: a, name: L ? L[1] : g.name, text: L ? L[2] : key, dur: 2.2 });
  };
  S.bark = bark;
  const takeCtl = (g) => {
    const a = g.a; if (!g.path || a.ctl) return;
    a.ctl = { x: a.x, y: a.y, z: a.z, yaw: a.yaw, moving: false, ph: a.ph || 0 }; g.leftW = AF.clock.w;
    g.home = { x: a.x, y: a.y, z: a.z, yaw: a.yaw };
  };
  const dropCtl = (g) => {
    const a = g.a; if (!g.path || !a.ctl) return;
    a.ctl = null; a.lag = (a.lag || 0) + Math.max(0, AF.clock.w - g.leftW); a.aim = 0;
  };
  const faceTo = (g, x, z, dt, k = 4) => { const c = g.a.ctl || g.a; return turn(c, Math.atan2(x - c.x, z - c.z), dt, k) < 0.15; };
  // is any player close enough, or looking, to notice something at (x, y, z)?
  const unseen = (x, y, z) => {
    const c = AF.camera, e = c.matrixWorld.elements, dx = x - e[12], dz = z - e[14], d = Math.hypot(dx, dz);
    if (d < 7 || (d < 70 && (-e[8] * dx - e[10] * dz) / (d || 1) > 0.2 && los(e[12], e[13], e[14], x, y + 1.2, z))) return false;
    for (const q of PS) if (q.on && (Math.hypot(q.x - x, q.z - z) < 7 || (Math.hypot(q.x - x, q.z - z) < 45 && los(q.x, q.y + 1.5, q.z, x, y + 1.2, z)))) return false;
    return true;
  };
  // follow g.route by AF.steer. Held up: ask AF.nav for a way round; still held up: give the errand up (true) - and a guard who only wants
  // to get back to his post is put there once nobody can see it
  const walk = (g, dt, speed) => {
    const a = g.a, c = a.ctl, M = g.mv || (g.mv = AF.steer.mover(g)); if (!c || !g.route || g.ri >= g.route.length) { if (c) c.moving = false; return true; }
    let p = g.route[g.ri]; const last = g.ri === g.route.length - 1, d = Math.hypot(p.x - c.x, p.z - c.z);
    if (d < (last ? 0.3 : 0.55)) { g.ri++; AF.steer.reset(M); return g.ri >= g.route.length; }
    if (!last && (g.cutT = (g.cutT || 0) - dt) <= 0) { g.cutT = 0.3; const q = g.route[g.ri + 1]; if (AF.nav.way(c.x, c.y, c.z, q.x, q.z)) { g.ri++; p = q; } }
    const o = AF.steer(M, c.x, c.y, c.z, p.x, p.z, Math.min(d, speed * dt), dt, Z(g.z).guards);
    c.moving = o.moved > speed * dt * 0.15; c.ph += o.moved; c.x = o.x; c.y = o.y; c.z = o.z;
    if (o.moved > 0) turn(c, o.yaw, dt, 8);
    if (M.stuck > 1.0 && !g.asked) {
      g.asked = true; const e = g.route[g.route.length - 1], t0 = g.route;
      AF.nav.path(g, c, e, (r) => { if (g.route !== t0 || g.down) return; if (r.length) { g.route = r; g.ri = 0; AF.steer.reset(M); } });
    }
    if (M.stuck > (g.asked && AF.nav.pending(g) ? 6 : 2.6)) {
      M.stuck = 0; g.asked = false; if (g.st !== 'return') { c.moving = false; return true; }
      if ((g.lost = (g.lost || 0) + 1) > 1) { c.moving = false; const h = g.home; if (h && unseen(c.x, c.y, c.z) && unseen(h.x, h.y, h.z)) { c.x = h.x; c.y = h.y; c.z = h.z; g.lost = 0; return true; } }
    }
    return false;
  };
  const goTo = (g, x, y, z) => { const a = g.a, c = a.ctl || a; g.route = route(Z(g.z), c.x, c.y, c.z, x, y, z); g.ri = 0; g.asked = false; AF.nav.cancel(g); if (g.mv) AF.steer.reset(g.mv); };
  // turning: eased, never faster than a person (k rad/s)
  const turn = (c, want, dt, k) => { const d = AF.angDiff(c.yaw, want), s = Math.min(Math.abs(d) * (1 - Math.exp(-dt * 9)), k * dt); c.yaw += Math.sign(d) * s; return Math.abs(d); };

  // ---------------------------------------------------------------- state changes
  const set = (g, st) => { g.st = st; g.t = 0; };
  const toSus = (g, x, y, z, why) => {
    if (g.down || g.st === 'combat' || g.st === 'alert') return;
    g.tgt.x = x; g.tgt.y = y; g.tgt.z = z;
    if (g.st === 'patrol' || g.st === 'return') { takeCtl(g); set(g, 'sus'); bark(g, why === 'noise' ? 'sus3' : AF.whash(g.i, AF.clock.t | 0) < 0.5 ? 'sus1' : 'sus2'); }
    else if (g.st === 'look') { set(g, 'search'); goTo(g, x, y, z); }
  };
  const SP = { x: 0, y: 0, z: 0 };
  const toSearch = (g, key) => { takeCtl(g); set(g, 'search'); g.checks = g.lv > 0.7 ? 2 : 1; const s = AF.nav.spot(g.tgt.x, g.tgt.y, g.tgt.z, SP, 1.5) || g.tgt; goTo(g, s.x, s.y, s.z); bark(g, key || (g.i & 1 ? 'check1' : 'check2')); };
  // one more place to look: behind something near the last one, away from where he stands and from his mates
  const nextSpot = (z, g, x, y, zz, r0, r1) => {
    const c = g.a.ctl || g.a; let bx = 0, by = 0, bz = 0, bs = -1e9;
    for (let i = 0; i < 9; i++) {
      const a = (i + AF.whash(g.i, i, AF.clock.t | 0) * 0.8) * PI * 2 / 9, r = r0 + (r1 - r0) * AF.whash(g.i, i + 20, AF.clock.t | 0), px = x + Math.sin(a) * r, pz = zz + Math.cos(a) * r; if (!inBox(z.box, px, y, pz, 1)) continue;
      const s = AF.nav.spot(px, y, pz, SP, 0.6); if (!s) continue;
      let q = Math.min(6, Math.hypot(s.x - c.x, s.z - c.z)) + (los(c.x, c.y + 1.5, c.z, s.x, s.y + 1, s.z) ? 0 : 3);   // somewhere he can't already see
      for (const o of z.guards) if (o !== g && !o.down && o.route && o.a.ctl) { const e = o.route[o.route.length - 1]; if (Math.hypot(e.x - s.x, e.z - s.z) < 4) q -= 5; }
      if (z.looked) for (const v of z.looked) if (AF.clock.t - v.t < 25 && Math.hypot(v.x - s.x, v.z - s.z) < 3.5) q -= 4;
      if (q > bs) { bs = q; bx = s.x; by = s.y; bz = s.z; }
    }
    if (bs < -100) return false; SP.x = bx; SP.y = by; SP.z = bz; return true;
  };
  const looked = (z, x, zz) => { const L = z.looked || (z.looked = []); if (L.length < 12) L.push({ x, z: zz, t: AF.clock.t }); else { let o = L[0]; for (const v of L) if (v.t < o.t) o = v; o.x = x; o.z = zz; o.t = AF.clock.t; } };
  const toReturn = (g, quiet) => {
    if (!g.path) { set(g, 'patrol'); g.lv = Math.min(g.lv, 0.1); return; }
    if (!quiet) bark(g, AF.whash(g.i, 7, AF.clock.t | 0) < 0.5 ? 'clear1' : 'clear2');
    set(g, 'return'); const h = g.home || g.a; goTo(g, h.x, h.y, h.z);
  };
  const toAlert = (g, who) => {
    const z = Z(g.z); if (g.down || g.st === 'alert' || g.st === 'combat') return;
    takeCtl(g); set(g, 'alert'); g.lv = 1; g.who = who; bark(g, g.i & 1 ? 'spot2' : 'spot1', true);
    if (z.alarm) { toCombat(g); return; }
    // the REFLEX window: every guard who spots you inside it must go down before it closes
    if (!S.reflex) { S.reflex = g; S.reflexT = z.reflexS; S.rset.length = 0; emit('reflex', g); }
    if (!S.rset.includes(g)) S.rset.push(g);
    if (z.onSpot) z.onSpot(g);
  };
  const toCombat = (g) => { if (g.down || g.st === 'combat') return; takeCtl(g); set(g, 'combat'); g.tac = 'stand'; g.thinkT = 0.5; g.seek = 0; g.route = null; g.seenT = AF.clock.t; g.expo = 0; g.burst = 0; g.huntN = 0; g.lv = 1; const z = Z(g.z); g.tgt.x = z.lastSeen.x; g.tgt.y = z.lastSeen.y; g.tgt.z = z.lastSeen.z; g.fireT = 0.7 + AF.whash(g.i, 3) * 0.8; };
  const emit = (type, g, extra) => { AF.emit('stealth', Object.assign({ type, zone: g ? g.z : S.zone && S.zone.id, g }, extra)); };
  S.raiseAlarm = (why, g, remote) => {
    const z = S.zone; if (!z || z.alarm) return;
    z.alarm = true; S.alarm = true; S.reflex = null; S.rset.length = 0; S.evadeT = 0;
    if (g) bark(g, 'alarm', true);
    emit('alarm', g, { why });
    if (!remote && S.isAuth()) send({ op: 'alarm', z: z.id, why: String(why || '').slice(0, 80) });
    if (z.mode === 'fight') for (const q of z.guards) if (!q.down && q.armed) toCombat(q);
    if (z.onAlarm) z.onAlarm(why, g);
  };
  // a mission raising the alarm from any client: the zone's authority decides (and tells everyone)
  S.requestAlarm = (why) => { const z = S.zone; if (!z || z.alarm) return; if (S.isAuth() || !online()) S.raiseAlarm(why); else send({ op: 'areq', z: z.id, why: String(why || '').slice(0, 80) }, S.auth); };
  S.calm = (remote) => {
    const z = S.zone; if (!z || !z.alarm) return;
    z.alarm = false; S.alarm = false; S.caution = 60; emit('calm');
    for (const g of z.guards) if (!g.down && (g.st === 'combat' || g.st === 'alert')) { g.lv = 0.3; bark(g, 'lost'); toReturn(g, true); }
    if (!remote && S.isAuth()) send({ op: 'calm', z: z.id });
    if (z.onCalm) z.onCalm();
  };
  const knockOut = (g, fx, fz, how) => {
    const lethal = how === 'shot' || how === 'head' || how === 'dead';
    if (g.dead || g.down && !lethal) return;
    const a = g.a, z = Z(g.z); if (!a) return;
    takeCtl(g); g.down = true; g.dead = lethal; g.downAt = AF.clock.t; g.retired = false; g.lv = 0; g.see = false; g.net = null; set(g, 'down'); a.aim = 0; a.low = false; AF.nav.cancel(g); if (lethal) g.hp = 0;
    if (a.ctl) a.ctl.moving = false;
    if (g.path) {
      if (lethal) AF.walkers.kill(a, fx || 0, fz || 1); else AF.walkers.sleep(a, fx || 0, fz || 1);
      // Corpses use the transmitted control pose, not an unsent local sliding offset.
      bodyAt(g, a.x, a.y, a.z, a.ctl.yaw);
    }
    else if (g.npc && g.npc.root) { g.npc.root.rotation.x = -PI / 2; g.npc.down = true; }
    const ri = S.rset.indexOf(g); if (ri >= 0) S.rset.splice(ri, 1);
    if (S.reflex && !S.rset.length) { S.reflex = null; emit('reflexOk', g); } else if (S.reflex === g) S.reflex = S.rset[0];
    AF.alertMark.clear('g' + g.z + g.i);
    emit('ko', g, { how }); if (z.onKO) z.onKO(g, how);
  };
  S.knockOut = knockOut;

  // ---------------------------------------------------------------- hits from 77-combat (the heist routes CB.onWalkerHit here)
  // melee from behind on an unaware guard = a silent takedown; a headshot on an unaware guard = down; otherwise every hit (fists,
  // bats, bullets) wears his health down until he drops — nobody is unkillable, armed guards just take a lot more
  // a one-hit takedown only ever comes from behind (a melee blow or a headshot on a guard who isn't fighting yet); from the front
  // every guard soaks hits until his health runs out
  const behindOf = (a, P) => { if (!P) return false; const dx = P.x - a.x, dz = P.z - a.z, d = Math.hypot(dx, dz) || 1, yaw = a.ctl ? a.ctl.yaw : a.yaw; return (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d < 0; };
  S.hit = (a, kind, fx, fz, info, from) => {
    let z = S.zone, g = z ? z.guards.find((q) => q.a === a) : null;
    if (!g) {
      for (const zz of S.zones.values()) { const q = zz.guards.find((r) => r.a === a); if (q) { g = q; z = zz; break; } }
      if (!g) return false;
      // Inactive mission guards still have one owner; shooting one must not create a client-local corpse.
      if (online() && mySlot() !== 0) { send({ op: 'hit', z: z.id, i: g.i, k: kind === 'melee' ? 1 : 0, h: info && info.head ? 1 : 0, s: info && info.silenced ? 1 : 0, d: Math.round((info && info.dmg) || 30), fx: +(fx || 0).toFixed(2), fz: +(fz || 0).toFixed(2) }, 0); return true; }
      if (!g.dead) {
        g.hp -= (info && info.dmg) || 20;
        const P = from == null || from === mySlot() ? AF.player : AF.coop && AF.coop.players.get(from);
        if (g.hp <= 0 || kind === 'melee' && !g.down && g.st !== 'combat' && behindOf(a, P)) { knockOut(g, fx, fz, kind === 'melee' ? 'melee' : 'shot'); broadcastKO(g, fx, fz); }
        else if (!g.down) AF.walkers.stagger(a, fx || 0, fz || 1);
      }
      return true;
    }
    if (!S.isAuth() && online()) { send({ op: 'hit', z: z.id, i: g.i, k: kind === 'melee' ? 1 : 0, h: info && info.head ? 1 : 0, s: info && info.silenced ? 1 : 0, d: Math.round((info && info.dmg) || 30), fx: +(fx || 0).toFixed(2), fz: +(fz || 0).toFixed(2) }, S.auth); predictHit(g, kind, info); return true; }
    applyHit(g, kind, fx, fz, info, from == null ? mySlot() : from);
    return true;
  };
  // A predicted stagger must never commit a death/KO which the authority has not accepted.
  const predictHit = (g) => { if (!g.down && g.path) AF.walkers.stagger(g.a, 0, 1); };
  // somebody else on duty sees (x, y, z)? (a takedown, a body being dragged, a brawl with a passenger) -> that guard, else null
  const witness = S.witness = (z, x, y, zz, not) => {
    if (!z) return null;
    for (const o of z.guards) {
      if (o === not || o.down || !o.a || o.path && !o.path.enabled) continue;
      const a = o.a, yaw = a.ctl ? a.ctl.yaw : a.yaw, dx = x - a.x, dz = zz - a.z, d = Math.hypot(dx, dz);
      if (d > o.range * 0.85 || Math.abs(y - a.y) > 3 || (d > 1.5 && (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / (d || 1) < o.fov)) continue;
      if (o.torch ? !torchSees(o, x, y + 1, zz) : S.isDark(z, x, y, zz) && d > 4) continue;
      if (los(a.x, a.y + o.eye, a.z, x, y + 1.0, zz)) return o;
    }
    return null;
  };
  const seenViolence = (g, from) => {
    const z = Z(g.z), a = g.a, w = witness(z, a.x, a.y, a.z, g); if (!w || z.alarm) return;
    w.tgt.x = a.x; w.tgt.y = a.y; w.tgt.z = a.z; bark(w, 'body', true);
    if (z.strict) S.raiseAlarm('A guard saw the attack', w); else toAlert(w, from);
  };
  const applyHit = (g, kind, fx, fz, info, from) => {
    if (g.dead) return;
    if (g.down) { if (kind !== 'melee') { knockOut(g, fx, fz, 'shot'); broadcastKO(g, fx, fz); } return; }
    const a = g.a, P = from === mySlot() ? AF.player : AF.coop && AF.coop.players.get(from);
    const behind = behindOf(a, P), head = !!(info && info.head), dmg = (info && info.dmg) || 30, fighting = g.st === 'combat';
    if (kind === 'melee') {
      if (behind && !fighting) { knockOut(g, fx, fz, 'melee'); broadcastKO(g, fx, fz); seenViolence(g, from); return; }
      g.hp -= dmg * 1.5;
      if (g.hp <= 0) { knockOut(g, fx, fz, 'melee'); broadcastKO(g, fx, fz); seenViolence(g, from); return; }
      AF.walkers.stagger(a, fx || 0, fz || 1); toAlert(g, from); seenViolence(g, from); return;
    }
    g.hp -= head ? (behind && !fighting ? 1e4 : dmg * 2.5) : dmg;
    if (g.hp <= 0) { knockOut(g, fx, fz, head ? 'head' : 'shot'); broadcastKO(g, fx, fz); if (!(info && info.silenced)) S.noiseAt(a.x, a.y, a.z, 40, 'shot'); seenViolence(g, from); return; }
    AF.walkers.stagger(a, fx || 0, fz || 1); g.hurtT = 3; g.thinkT = 0; g.burst = 0; g.expo = 0;
    if (P) { const z = Z(g.z); z.lastSeen.x = P.x; z.lastSeen.y = P.y; z.lastSeen.z = P.z; z.lastSeen.t = AF.clock.t; }
    toAlert(g, from); seenViolence(g, from);
  };
  // Same-size rare event: ko = unconscious, kd = dead. gs[9] also persists that distinction.
  const broadcastKO = (g, fx, fz) => { if (mySlot() === 0) send({ op: g.dead ? 'kd' : 'ko', z: g.z, i: g.i, fx: +(fx || 0).toFixed(2), fz: +(fz || 0).toFixed(2) }); };

  // ---------------------------------------------------------------- noises: footsteps (sensed), gunshots (events), distractions
  S.noiseAt = (x, y, z, r, kind) => {
    const Zn = S.zone; if (!Zn || !S.isAuth()) return;
    let n = 0;
    const order = Zn.guards.filter((g) => !g.down && Math.abs(g.a.y - y) < 4 && Math.hypot(g.a.x - x, g.a.z - z) < r * Zn.hearing).sort((p, q) => Math.hypot(p.a.x - x, p.a.z - z) - Math.hypot(q.a.x - x, q.a.z - z));
    for (const g of order) {
      if (kind === 'shot') { Zn.lastSeen.x = x; Zn.lastSeen.y = y; Zn.lastSeen.z = z; Zn.lastSeen.t = AF.clock.t; if (Zn.mode === 'fight' || Zn.alarm) { if (!Zn.alarm) S.raiseAlarm('Gunfire', g); toCombat(g); } else toAlert(g, -1); continue; }
      if (g.st === 'combat' || g.st === 'alert') continue;
      if (kind === 'distraction') { if (n >= 2) break; g.lv = Math.max(g.lv, 0.42); g.tgt.x = x; g.tgt.y = y; g.tgt.z = z; takeCtl(g); set(g, 'sus'); g.t = 0.6; bark(g, 'phone', true); n++; continue; }
      g.lv = Math.max(g.lv, 0.36); toSus(g, x, y, z, 'noise');
      if (++n >= 3) break;
    }
  };
  AF.on('gunshot', (e) => {
    const z = S.zone; if (!z || !e || !inBox(z.box, e.x, e.y, e.z, 30)) return;
    if (!S.isAuth()) return;
    S.noiseAt(e.x, e.y, e.z, e.silenced ? Math.min(e.loud || 7, 7) : Math.max(45, e.loud || 60), e.silenced ? 'noise' : 'shot');
  });

  // ---------------------------------------------------------------- hacker actions: loop a camera, kill a light circuit, ring a phone
  S.act = (kind, id, secs, remote) => {
    const z = S.zone; if (!z) return false;
    if (!S.isAuth() && !remote) { send({ op: 'act', z: z.id, k: kind, id, s: secs }, S.auth); applyAct(z, kind, id, secs, true); return true; }
    applyAct(z, kind, id, secs, false);
    if (S.isAuth()) send({ op: 'actx', z: z.id, k: kind, id, s: secs });
    return true;
  };
  const applyAct = (z, kind, id, secs, predict) => {
    if (kind === 'loop') { const c = z.cams[id]; if (c) { c.off = secs || 30; c.lv = 0; AF.alertMark.clear('c' + z.id + c.i); } }
    else if (kind === 'dark') { const l = z.lights[id]; if (l) { l.off = secs || 25; setLamps(l, false); if (!predict) for (const g of z.guards) if (!g.down && g.a.x > l.box[0] - 2 && g.a.x < l.box[2] + 2 && g.a.z > l.box[1] - 2 && g.a.z < l.box[3] + 2) { bark(g, 'dark'); break; } } }
    else if (kind === 'dist') { const p = z.points[id]; if (p) { p.cd = 12; if (AF.audio) AF.audio.play(p.sfx || 'phone_ring', { x: p.x, y: p.y, z: p.z }); if (!predict) S.noiseAt(p.x, p.y, p.z, p.r, 'distraction'); } }
    else if (kind === 'reset') { if (z.alarm && S.isAuth()) S.calm(); }
  };
  const setLamps = (l, on) => { for (const L of l.lamps) { if (L.i0 == null) L.i0 = L.intensity ?? 1; L.intensity = on ? L.i0 : 0; } for (const m of l.meshes) m.visible = on; };

  // ---------------------------------------------------------------- bodies: carry a downed guard over your shoulder (E), put him down (E)
  // or stash him in one of the zone's hiding places (zone.hides [{x, y, z, r, label}]) where nobody will find him. A body seen by a guard
  // raises the alarm; a guard who sees you carrying one in a strict zone (the liner) raises it at once. The zone's authority owns where
  // bodies lie (a carrier on another client streams the body's spot to it at 6 Hz; 'gs' carries it to everyone).
  S.carrying = null;
  const CARRY = { sendT: 0, hide: null };
  const hideNear = (z, x, y, zz) => { if (z && z.hides) for (const h of z.hides) if (Math.hypot(h.x - x, h.z - zz) < (h.r || 1.6) && Math.abs(h.y - y) < 2.4) return h; return null; };
  const bodyAt = (g, x, y, zz, yaw) => {
    const a = g.a; if (!a) return;
    if (!a.ctl) a.ctl = { x, y, z: zz, yaw, moving: false, ph: 0 };
    a.ctl.x = x; a.ctl.y = y; a.ctl.z = zz; a.ctl.yaw = yaw; a.ctl.moving = false;
    a.x = x; a.y = y; a.z = zz; a.yaw = yaw;
    if (a.rx) { a.rx.ox = a.rx.oz = a.rx.vx = a.rx.vz = 0; }
  };
  const putDown = (g, x, y, zz, yaw, hid) => {
    g.carrier = -1; g.hid = !!hid; g.seenBy = null;
    bodyAt(g, x, hid ? y - 40 : y, zz, yaw);
  };
  const pickUp = (g) => {
    const z = S.zone; if (!z || !g || !g.down || g.hid || g.carrier >= 0 || S.carrying) return;
    S.carrying = g; g.carrier = mySlot(); CARRY.sendT = 0;
    if (AF.audio) AF.audio.play('cloth', { x: g.a.x, y: g.a.y, z: g.a.z });
    if (!S.isAuth()) send({ op: 'carry', z: z.id, i: g.i, on: 1 }, S.auth);
    const w = witness(z, g.a.x, g.a.y, g.a.z, g); if (w && !z.alarm) { bark(w, 'body', true); if (z.strict) S.raiseAlarm('A guard saw you carrying a body', w); else toAlert(w, mySlot()); }
  };
  const drop = () => {
    const g = S.carrying, z = S.zone; S.carrying = null; if (!g || !z) return;
    const p = AF.player, h = hideNear(z, p.x, p.y, p.z), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const x = h ? h.x : p.x + fx * 0.9, zz = h ? h.z : p.z + fz * 0.9, y0 = h ? h.y : AF.surfaceBelow(x, zz, p.y + 1, 3), y = Number.isFinite(y0) ? y0 : p.y;
    putDown(g, x, y, zz, p.yaw, !!h);
    if (AF.audio) AF.audio.play(h ? 'latch' : 'cloth', { x, y, z: zz });
    if (h) AF.emit('toast', { text: 'Body hidden ' + (h.label || 'out of sight') + '.', kind: 'ok' });
    if (!S.isAuth()) send({ op: 'carry', z: z.id, i: g.i, on: 0, x: +x.toFixed(2), y: +y.toFixed(2), zz: +zz.toFixed(2), yaw: +p.yaw.toFixed(2), hid: h ? 1 : 0 }, S.auth);
    emit('body', g, { hid: !!h });
  };
  S.dropBody = () => { if (S.carrying) drop(); };
  // reinforcements: a reserve guard (S.guard {reserve: true}, off stage) walks on at (x, y, z) and joins the fight (81-heist's waves;
  // whoever decides sends it to everyone, the zone's authority then steers him)
  S.spawn = (zid, i, x, y, zz, remote) => {
    const z = Z(zid), g = z && z.guards[i]; if (!g || !g.reserve || !g.a || ![x, y, zz].every(Number.isFinite)) return null;
    if (!remote && online() && mySlot() !== 0) return null;
    if (g.live && !g.down) return g;
    const a = g.a;
    g.down = g.dead = false; g.hid = false; g.live = true; g.retired = false; g.downAt = -Infinity; g.carrier = -1; g.seenBy = null; g.hp = g.hp0; g.lv = 1; g.route = null; g.net = null;
    AF.walkers.revive(a);
    a.ctl = { x, y, z: zz, yaw: 0, moving: false, ph: 0 }; g.home = { x, y, z: zz }; g.leftW = AF.clock.w;
    bodyAt(g, x, y, zz, 0);
    // A spawn/death between gs ticks can return to the cached corpse pose after cleanup.
    SYNC.clear();
    if (S.carrying === g) S.carrying = null;
    if (g.path) g.path.enabled = true;
    if (z.alarm) toCombat(g); else { set(g, 'search'); g.tgt.x = z.lastSeen.x; g.tgt.y = z.lastSeen.y; g.tgt.z = z.lastSeen.z; goTo(g, g.tgt.x, g.tgt.y, g.tgt.z); }
    if (!remote) send({ op: 'spawn', z: zid, i, x: +x.toFixed(2), y: +y.toFixed(2), zz: +zz.toFixed(2) });
    return g;
  };
  // Reserve bodies explicitly expire, then stay hidden for a full second before a different life may enter.
  // The existing gs hidden bit carries cleanup; no observer can see a corpse stand up in place.
  const retireReserves = (z) => {
    for (const g of z.guards) if (g.reserve && g.live && g.down && !g.retired && g.carrier < 0 && AF.clock.t - g.downAt >= 15) {
      g.retired = true; g.retiredAt = AF.clock.t; g.hid = true;
      if (g.path) g.path.enabled = false;
      bodyAt(g, g.a.x, g.a.y - 40, g.a.z, g.a.yaw);
    }
  };
  S.freeReserve = (zid, far) => {
    const z = Z(zid); if (!z || online() && mySlot() !== 0) return -1;
    for (const g of z.guards) if (g.reserve && !g.live) return g.i;
    for (const g of z.guards) if (g.reserve && g.down && g.retired && g.carrier < 0 && AF.clock.t - g.retiredAt >= 1) return g.i;
    void far; // retained for existing mission callers; cleanup no longer depends on camera visibility
    return -1;
  };
  const bodyIt = AF.addInteract({ x: 0, y: -999, z: 0, r: 1.7, prio: 2.7, label: 'Carry the body', can: () => AF.mode === 'walk' && (!!S.carrying || !!bodyIt.g), act: () => { if (S.carrying) drop(); else pickUp(bodyIt.g); } });
  const carryTick = (z, dt) => {
    const p = AF.player, g = S.carrying;
    if (z) for (const o of z.guards) if (o.a && o.path) o.a.carried = o.down && o.carrier >= 0;
    if (g) {
      if (!z || !z.guards.includes(g) || !g.down || AF.mode !== 'walk') { if (z && z.guards.includes(g) && g.down) drop(); else S.carrying = null; return; }
      // over the right shoulder: hips on it, head and arms down the carrier's back, legs held in front
      const yaw = p.yaw + PI, sx = Math.sin(p.yaw), sz = Math.cos(p.yaw), lift = p.mesh ? p.mesh.scale.y : 1;
      bodyAt(g, p.x + sx * 0.7 - sz * 0.27, p.y + 1.44 * lift - (p.crouch ? 0.32 : 0), p.z + sz * 0.7 + sx * 0.27, yaw);
      const h = hideNear(z, p.x, p.y, p.z);
      bodyIt.x = p.x; bodyIt.y = p.y + 1; bodyIt.z = p.z; bodyIt.label = h ? 'Hide the body ' + (h.label || 'here') : 'Put the body down';
      if (!S.isAuth() && (CARRY.sendT -= dt) <= 0) { CARRY.sendT = 1 / 6; send({ op: 'cpos', z: z.id, i: g.i, x: +g.a.ctl.x.toFixed(2), y: +g.a.ctl.y.toFixed(2), zz: +g.a.ctl.z.toFixed(2), yaw: +yaw.toFixed(2) }, S.auth); }
      return;
    }
    bodyIt.g = null; bodyIt.y = -999;
    if (!z || AF.mode !== 'walk') return;
    let bd = 2.2;
    for (const o of z.guards) {
      if (!o.down || o.hid || o.carrier >= 0 || !o.a) continue;
      const d = Math.hypot(o.a.x - p.x, o.a.z - p.z); if (d < bd && Math.abs(o.a.y - p.y) < 1.6) { bd = d; bodyIt.g = o; }
    }
    if (bodyIt.g) { const a = bodyIt.g.a; bodyIt.x = a.x; bodyIt.y = a.y + 0.6; bodyIt.z = a.z; bodyIt.label = hideNear(z, a.x, a.y, a.z) ? 'Hide the body' : 'Carry the body'; }
  };

  // ---------------------------------------------------------------- activation / reset
  S.activate = (zid) => {
    const z = zid ? Z(zid) : null;
    if (S.zone === z) return;
    if (S.zone) leave(S.zone);
    S.zone = z; S.alarm = false; S.reflex = null; S.rset.length = 0; S.caution = 0;
    S.auth = authority(); senseAcc = syncAcc = 0; SYNC.clear();
    if (z) { z.alarm = false; for (const g of z.guards) if (g.path) g.path.enabled = !g.reserve || !!g.live; }
    hud(true);
  };
  const leave = (z) => {
    if (S.carrying && z.guards.includes(S.carrying)) { S.carrying.carrier = -1; S.carrying = null; }
    for (const g of z.guards) AF.alertMark.clear('g' + z.id + g.i);
    for (const c of z.cams) AF.alertMark.clear('c' + z.id + c.i);
  };
  S.reset = (zid) => {
    const z = Z(zid); if (!z) return;
    z.alarm = false; if (S.zone === z) { S.alarm = false; S.reflex = null; S.rset.length = 0; S.caution = 0; }
    for (const g of z.guards) {
      const a = g.a; g.down = g.dead = false; g.retired = false; g.downAt = -Infinity; g.lv = 0; g.hp = g.hp0 || 100; g.st = 'patrol'; g.t = 0; g.route = null; g.home = null; g.hid = false; g.carrier = -1; g.seenBy = null; g.flagged = false; g.heard = g.hearT = g.spotT = 0; g.net = null; g.evidence = null; g.evidenceT = 0;
      if (g.path && S.carrying === g) S.carrying = null;
      if (g.path) { a.ctl = null; a.aim = 0; a.lag = 0; AF.walkers.revive(a); }
      if (g.npc && g.npc.root) { g.npc.root.rotation.x = 0; g.npc.down = false; }
      if (g.reserve) { g.down = true; g.hid = true; g.live = false; g.st = 'down'; if (g.path) g.path.enabled = false; }
      AF.alertMark.clear('g' + z.id + g.i);
    }
    for (const c of z.cams) { c.off = 0; c.lv = 0; c.alarmed = false; AF.alertMark.clear('c' + z.id + c.i); }
    for (const l of z.lights) { l.off = 0; setLamps(l, true); }
    for (const p of z.points) p.cd = 0;
    SYNC.clear();
    hud(true);
  };

  // ---------------------------------------------------------------- the 15 Hz sense step (authority only) + per-frame motion
  let senseAcc = 0, syncAcc = 0;
  const sightRange = (g, z) => {
    const range = (g.torch ? g.torch.range ?? 9 : g.range) * z.sight * (S.caution > 0 ? 1.35 : 1) * (z.alarm ? 1.5 : 1);
    return g.torch ? Math.min(range, g.torch.range ?? 9) : range;
  };
  S.sightRange = sightRange;
  const sense = (z, dt) => {
    let np = gather(z); z.seen = false;
    if (S.blind) { np = 0; for (const q of PS) q.on = false; }   // a crew that was just put back (a mission's retry or resume) isn't seen yet
    for (const g of z.guards) {
      if (g.down || !g.a || g.path && !g.path.enabled) continue;
      const a = g.a, yaw = a.ctl ? a.ctl.yaw : a.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), ex = a.x, ey = a.y + g.eye, ez = a.z;
      let best = 0, bq = null, heard = null, loudest = 0;
      g.hearT = Math.max(0, g.hearT - dt);
      if (np) for (const q of PS) {
        if (!q.on) continue;
        const dx = q.x - ex, dz = q.z - ez, d = Math.hypot(dx, dz), dy = q.y - a.y;
        if (Math.abs(dy) > 3.2) continue;
        // hearing: footsteps carry noise * 15 m (sprint 15, walk ~5, crouch-walk ~2)
        let hr = q.noise * 15 * z.hearing;
        if (hr > 0.5 && d < hr && g.st !== 'combat' && g.st !== 'alert') {
          if (!los(ex, ey, ez, q.x, q.y + 1, q.z)) hr *= 0.28;
          const loud = hr > d ? 1 - d / hr : 0;
          if (loud > loudest) { loudest = loud; heard = q; }
        }
        // sight
        const rng = sightRange(g, z);
        if (d > rng) continue;
        const c = (dx * fx + dz * fz) / (d || 1);
        if (d > 1.3 && c < g.fov) continue;
        const ty = q.y + q.eye * 0.8;
        const lit = torchSees(g, q.x, ty, q.z);
        if (g.torch && !lit) continue;
        if (!los(ex, ey, ez, q.x, ty, q.z) && !los(ex, ey, ez, q.x, q.y + q.eye, q.z)) continue;
        let k = Math.pow(1 - d / rng, 0.55) * (c > 0.8 ? 1 : 0.5);
        if (d < 1.3) k = 0.9;
        if (!lit && S.isDark(z, q.x, q.y, q.z)) k *= d < 3 ? 0.7 : 0.32;
        if (q.crouch) k *= d < 3.5 ? 0.8 : 0.5;
        k *= q.moving ? (q.noise > 0.8 ? 1.35 : 1) : 0.6;
        // a weapon in hand or a body over the shoulder: no uniform covers that, and a strict zone (the liner) reacts at once
        const flagged = z.strict && (q.armed || q.carry);
        if (flagged) k = Math.max(k, 0.5) * 4;
        else if (z.disguise) { const dg = z.disguise(q.slot, g); if (dg === 2) k = 0; else if (dg) k *= d < 2.2 && c > 0.8 ? 0.35 : 0.08; }
        if (k > best) { best = k; bq = q; g.flagged = flagged; }
      }
      if (heard && !g.hearT) {
        g.heard += dt * (0.5 + loudest);
        if (g.heard >= 0.35) { g.heard = 0; g.hearT = 1.2; g.lv = Math.max(g.lv, 0.36); toSus(g, heard.x, heard.y, heard.z, 'noise'); }
      } else g.heard = Math.max(0, g.heard - dt * 2);
      // bodies: a guard who sees a downed colleague raises the alarm (hidden bodies and ones being carried don't count)
      let evidence = null;
      if (!z.alarm && g.st !== 'alert') for (const o of z.guards) {
        if (!o.down || o === g || o.seenBy || o.hid || o.carrier >= 0) continue;
        const dx = o.a.x - ex, dz = o.a.z - ez, d = Math.hypot(dx, dz);
        if (d > 11 || Math.abs(o.a.y - a.y) > 3 || (dx * fx + dz * fz) / (d || 1) < g.fov || !los(ex, ey, ez, o.a.x, o.a.y + 0.3, o.a.z)) continue;
        if (g.torch ? !torchSees(g, o.a.x, o.a.y + 0.3, o.a.z) : S.isDark(z, o.a.x, o.a.y, o.a.z) && d > 4) continue;
        evidence = o; break;
      }
      if (evidence) {
        g.evidenceT = g.evidence === evidence ? (g.evidenceT || 0) + dt : dt; g.evidence = evidence;
        if (g.evidenceT >= 0.45) { evidence.seenBy = g; bark(g, 'body', true); g.tgt.x = evidence.a.x; g.tgt.y = evidence.a.y; g.tgt.z = evidence.a.z; if (!(z.onBody && z.onBody(g, evidence))) toAlert(g, -1); }
      } else { g.evidence = null; g.evidenceT = 0; }
      if (best > 0) {
        z.seen = true; z.lastSeen.x = bq.x; z.lastSeen.y = bq.y; z.lastSeen.z = bq.z; z.lastSeen.t = AF.clock.t;
        g.lastQ = bq.slot;
        if (g.st === 'combat') { g.tgt.x = bq.x; g.tgt.y = bq.y; g.tgt.z = bq.z; g.see = true; continue; }
        g.spotT += dt;
        if (g.flagged) g.lv = 1;
        else if (g.spotT >= 0.18) g.lv = Math.min(1, g.lv + best * 1.55 * dt);
        g.tgt.x = bq.x; g.tgt.y = bq.y; g.tgt.z = bq.z;
        if (g.lv >= 1) { toAlert(g, bq.slot); if (g.flagged && !z.alarm) S.raiseAlarm(bq.carry ? 'A guard saw you carrying a body' : 'A guard saw your weapon', g); }
        else if (g.lv > 0.3 && (g.st === 'patrol' || g.st === 'return' || g.st === 'look')) toSus(g, bq.x, bq.y, bq.z, 'sight');
      } else {
        g.spotT = Math.max(0, g.spotT - dt * 2);
        g.see = false;
        if (g.st !== 'alert' && g.st !== 'combat') g.lv = Math.max(0, g.lv - dt * (g.st === 'search' || g.st === 'look' ? 0.06 : 0.16));
      }
    }
    // cameras: a cone on a sweep; a full meter trips the alarm at once (no reflex — have the hacker loop them)
    for (const c of z.cams) {
      if (c.off > 0) continue;
      let best = 0;
      if (np) for (const q of PS) {
        if (!q.on) continue;
        const cy = Math.cos(c.pitch), dx = q.x - c.x, dy = q.y + q.eye * 0.7 - c.y, dz = q.z - c.z, d = Math.hypot(dx, dy, dz);
        if (d > c.range) continue;
        const cc = (dx * Math.sin(c.yaw) * cy + dz * Math.cos(c.yaw) * cy - dy * Math.sin(c.pitch)) / (d || 1);
        if (cc < c.fov || !los(c.x, c.y - 0.2, c.z, q.x, q.y + q.eye * 0.7, q.z)) continue;
        let k = Math.pow(1 - d / c.range, 0.4); if (S.isDark(z, q.x, q.y, q.z)) k *= 0.45; if (q.crouch) k *= 0.8; if (q.armed || q.carry) k *= 1.6; else if (z.disguise && z.disguise(q.slot)) k *= 0.1;
        if (k > best) { best = k; z.lastSeen.x = q.x; z.lastSeen.y = q.y; z.lastSeen.z = q.z; z.lastSeen.t = AF.clock.t; }
      }
      if (best > 0) { c.lv = Math.min(1, c.lv + best * 0.75 * dt); if (c.lv >= 1 && !z.alarm) { c.alarmed = true; S.raiseAlarm('A camera saw you', null); } }
      else c.lv = Math.max(0, c.lv - dt * 0.3);
    }
  };
  const motion = (z, dt) => {
    const auth = S.isAuth();
    for (const g of z.guards) {
      if (!g.a) continue;
      const a = g.a; g.t += dt;
      if (!auth || g.down) { if (!auth && g.net) remoteStep(g, dt); continue; }
      switch (g.st) {
        case 'sus':
          faceTo(g, g.tgt.x, g.tgt.z, dt, 3);
          if (g.lv >= 0.55 || (g.t > 1.6 && g.lv > 0.32)) toSearch(g);
          else if (g.t > 3 && g.lv < 0.3) toReturn(g);
          break;
        case 'search':
          if (walk(g, dt, g.lv > 0.6 ? 1.9 : 1.45)) { set(g, 'look'); g.look0 = a.ctl ? a.ctl.yaw : a.yaw; }
          break;
        case 'look':
          if (a.ctl) turn(a.ctl, g.look0 + Math.sin(g.t * 1.3) * 1.25, dt, 2.6);
          if (g.t > 3.6) { looked(z, a.x, a.z); if ((g.checks = (g.checks || 0) - 1) >= 0 && g.lv > 0.12 && nextSpot(z, g, a.x, a.y, a.z, 2.5, 6)) { set(g, 'search'); goTo(g, SP.x, SP.y, SP.z); } else if (g.lv > 0.6) { g.t = 0; g.checks = 1; } else toReturn(g); }
          break;
        case 'return':
          if (walk(g, dt, 1.3)) { const h = g.home; if (h && a.ctl && Math.hypot(a.ctl.x - h.x, a.ctl.z - h.z) > 0.7) { if (g.t > 4) { g.t = 0; goTo(g, h.x, h.y, h.z); } } else if (!a.ctl || !h || turn(a.ctl, h.yaw, dt, 4) < 0.25) { dropCtl(g); set(g, 'patrol'); } }
          if (g.lv > 0.32) toSus(g, g.tgt.x, g.tgt.y, g.tgt.z, 'sight');
          break;
        case 'alert':
          faceTo(g, g.tgt.x, g.tgt.z, dt, 6); if (a.ctl) a.aim = Math.min(1, (a.aim || 0) + dt * 3);
          if (!S.reflex && !z.alarm && g.t > 0.4) { S.raiseAlarm(z.mode === 'fight' ? 'A guard raised the alarm' : 'Spotted', g); }
          else if (z.alarm && z.mode === 'fight') toCombat(g);
          break;
        case 'combat': combat(z, g, dt); break;
      }
      if (g.st !== 'combat' && g.st !== 'alert' && a.ctl && a.aim) a.aim = Math.max(0, a.aim - dt * 2);
    }
    // the reflex window: take the guard down before it closes
    if (S.reflex) { S.reflexT -= dt; if (S.reflexT <= 0 && auth) { const g = S.rset.find((q) => !q.down) || null; S.reflex = null; S.rset.length = 0; if (g) S.raiseAlarm(z.mode === 'fight' ? 'A guard raised the alarm' : 'Spotted', g); } }
    // evasion: 45 s without anyone seeing a player ends the alarm (MGS: alert -> evasion -> caution)
    if (z.alarm && auth && z.mode === 'fight') { if (z.seen) S.evadeT = 0; else if ((S.evadeT += dt) > 45) S.calm(); }
    if (S.caution > 0) S.caution -= dt;
    for (const c of z.cams) { if (c.off > 0) c.off -= dt; c.yaw = c.yaw0 + Math.sin((AF.clock.w / c.period + c.ph) * PI * 2) * c.sweep; }
    for (const l of z.lights) if (l.off > 0 && (l.off -= dt) <= 0) { l.off = 0; setLamps(l, true); }
    for (const p of z.points) if (p.cd > 0) p.cd -= dt;
  };
  // zones with holds (the stash maze): only the `hunters` nearest the crew's last sighting close in; the rest each take the nearest free
  // hold point (re-dealt once a second) and wait there, firing at whoever comes into view
  const FIGHT = [];
  const dealRoles = (z) => {
    const now = AF.clock.t; if (now - (z.roleT || -9) < 1) return; z.roleT = now;
    const L = z.lastSeen, P = z.holds; FIGHT.length = 0;
    for (const g of z.guards) { if (!g.down && g.st === 'combat' && g.a && g.a.ctl) { g.rd = Math.hypot(g.a.ctl.x - L.x, g.a.ctl.z - L.z); FIGHT.push(g); } else g.hold = -1; }
    FIGHT.sort((a, b) => a.rd - b.rd);
    const used = new Set();
    FIGHT.forEach((g, k) => {
      if (k < (z.hunters || 2)) { g.hold = -1; return; }
      let best = g.hold >= 0 && !used.has(g.hold) ? g.hold : -1;
      if (best < 0) { let bd = 1e9; const c = g.a.ctl; for (let i = 0; i < P.length; i++) { if (used.has(i)) continue; const d = Math.hypot(P[i][0] - c.x, P[i][2] - c.z); if (d < bd) { bd = d; best = i; } } }
      if (best < 0) best = k % P.length;
      if (best !== g.hold) g.route = null;
      g.hold = best; used.add(best);
    });
  };
  // One guard's fight. He only knows what he sees: in sight he picks a tactic every couple of seconds (hold and shoot, sidestep, get behind
  // something and lean out, close in or swing round the side), keeps off his mates, fires in bursts and gets surer the longer he has you
  // in view; out of sight he covers the corner a moment, then the nearest checks where you were last seen while the others spread out over
  // the places around it, each to a different one.
  const FC = { x: 0, y: 0, z: 0 }, CX = { x: 0, y: 0, z: 0 };
  const BURST = { revolver: [2, 3, 0.46, 1.5], spistol: [2, 3, 0.4, 1.4], shotgun: [1, 1, 1, 1.7], tommy: [4, 7, 0.11, 1.5], ssmg: [4, 7, 0.1, 1.5], lmg: [7, 12, 0.09, 1.7], rifle: [1, 1, 1.3, 1.9] };
  const spaced = (z, g, x, zz) => { for (const o of z.guards) if (o !== g && !o.down && o.a && Math.hypot((o.a.ctl || o.a).x - x, (o.a.ctl || o.a).z - zz) < 1.9) return false; return true; };
  // cover: a standable spot 2-7 m off with something solid at chest height toward the target, from which a sidestep sees it
  const coverFor = (z, g, tx, ty, tz) => {
    const c = g.a.ctl; let best = 1e9; const a0 = AF.whash(g.i, AF.clock.t | 0) * PI * 2;
    for (let i = 0; i < 14; i++) {
      const a = a0 + i * 2.4, r = 1.6 + (i / 14) * 5.4, s = AF.nav.spot(c.x + Math.sin(a) * r, c.y, c.z + Math.cos(a) * r, CX, 0.5); if (!s) continue;
      const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz); if (d < 5 || !spaced(z, g, s.x, s.z) || !inBox(z.box, s.x, s.y, s.z, 1)) continue;
      if (AF.segClear(s.x, s.y + 0.85, s.z, s.x + dx / d * 1.6, s.y + 0.85, s.z + dz / d * 1.6)) continue;
      const q = r + Math.abs(d - 11) * 0.35; if (q < best) { best = q; FC.x = s.x; FC.y = s.y; FC.z = s.z; }
    }
    return best < 1e9;
  };
  const combat = (z, g, dt) => {
    const a = g.a, c = a.ctl; if (!c) return;
    if (z.holds && z.holds.length) dealRoles(z);
    const q = PS[g.lastQ & 3], live = g.see && q && q.on, now = AF.clock.t; if (live) { g.tgt.x = q.x; g.tgt.y = q.y; g.tgt.z = q.z; g.seenT = now; g.huntN = 0; }
    const tx = g.tgt.x, ty = g.tgt.y, tz = g.tgt.z, dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz) || 1e-3, B = BURST[g.a.weapon] || BURST.revolver;
    g.expo = live ? Math.min(3, (g.expo || 0) + dt) : Math.max(0, (g.expo || 0) - dt * 1.2); g.hurtT = Math.max(0, (g.hurtT || 0) - dt); g.tacT = (g.tacT || 0) + dt; a.low = false;
    a.aimP = Math.atan2(ty + (live && q.crouch ? 0.8 : 1.2) - (c.y + 1.35), d);
    if (live && d < 26) {
      if ((g.thinkT = (g.thinkT || 0) - dt) <= 0 || (g.hurtT > 2.7 && g.tac !== 'cover')) {
        g.thinkT = 1.6 + Math.random() * 1.6; g.tacT = 0; const u = Math.random(), held = g.hold >= 0;
        if ((g.hurtT > 0 || u < 0.45) && !g.torchOnly && coverFor(z, g, tx, ty, tz)) { g.tac = 'cover'; goTo(g, FC.x, FC.y, FC.z); g.cx = FC.x; g.cz = FC.z; g.peek = 0.7 + Math.random() * 0.9; }
        else if (!held && d > 9 && u > 0.72) { g.tac = 'push'; const sg = g.i & 1 ? 1 : -1, an = Math.atan2(-dx, -dz) + sg * 0.8, s = AF.nav.spot(tx + Math.sin(an) * 6.5, ty, tz + Math.cos(an) * 6.5, SP, 2); if (s && spaced(z, g, s.x, s.z)) goTo(g, s.x, s.y, s.z); else g.tac = 'side'; }
        else { g.tac = d < 3.2 ? 'back' : u < 0.62 ? 'side' : 'stand'; g.side = Math.random() < 0.5 ? 1 : -1; }
      }
      let shootNow = true; c.moving = false;
      if (g.tac === 'cover' || g.tac === 'push') { if (g.route && !walk(g, dt, 3.1)) shootNow = d < 5; else if (g.route) { g.route = null; g.tacT = 0; } if (!g.route) { faceTo(g, tx, tz, dt, 7); if (g.tac === 'push') g.tac = 'stand'; } }
      else {
        const M = g.mv || (g.mv = AF.steer.mover(g)), sp = g.tac === 'back' ? 1.5 : g.tac === 'side' ? 1.15 : 0, crowded = !spaced(z, g, c.x, c.z);
        if (sp || crowded) {
          const s = g.side || 1, vx = g.tac === 'back' ? -dx / d : -dz / d * s, vz = g.tac === 'back' ? -dz / d : dx / d * s, o = AF.steer(M, c.x, c.y, c.z, c.x + vx * 2, c.z + vz * 2, Math.max(sp, 0.9) * dt, dt, z.guards);
          M.tx = 1e9; if (o.moved > 0 && los(o.x, o.y + 1.4, o.z, tx, ty + 1.2, tz)) { c.x = o.x; c.y = o.y; c.z = o.z; c.moving = true; c.ph += o.moved; } else g.side = -s;
        }
        faceTo(g, tx, tz, dt, 7);
      }
      a.aim = Math.min(1, Math.max(0, (a.aim || 0) + dt * (shootNow ? 3.6 : -3)));
      g.fireT -= dt;
      if (shootNow && g.armed && a.aim > 0.85 && g.fireT <= 0 && Math.abs(AF.angDiff(c.yaw, Math.atan2(dx, dz))) < 0.25) {
        if (!(g.burst > 0)) g.burst = B[0] + Math.floor(Math.random() * (B[1] - B[0] + 1));
        shoot(g, q, d); g.burst--; g.fireT = g.burst > 0 ? B[2] * (0.9 + Math.random() * 0.25) : B[3] * (0.75 + Math.random() * 0.6);
      }
      return;
    }
    g.burst = 0; const gone = now - (g.seenT || -99);
    if (g.tac === 'cover' && !g.route && (g.tacT < 9)) {   // behind cover: down, then a lean out to one side and back
      a.low = g.peek > 0; g.peek -= dt; faceTo(g, tx, tz, dt, 5); c.moving = false; a.aim = Math.max(0.35, (a.aim || 0) - dt);
      if (g.peek <= 0) { const s = g.side || 1, px = g.cx - dz / d * s * 1.15, pz = g.cz + dx / d * s * 1.15, M = g.mv || (g.mv = AF.steer.mover(g)), o = AF.steer(M, c.x, c.y, c.z, px, pz, 1.7 * dt, dt, null); if (o.moved > 0) { c.x = o.x; c.y = o.y; c.z = o.z; c.moving = true; c.ph += o.moved; } a.aim = Math.min(1, a.aim + dt * 4); if (g.peek < -1.6) { g.peek = 1 + Math.random(); g.side = -s; goTo(g, g.cx, c.y, g.cz); g.back = true; } }
      return;
    }
    if (g.back && g.route) { if (walk(g, dt, 1.8)) { g.back = false; g.route = null; } a.aim = Math.max(0.3, (a.aim || 0) - dt); return; } g.back = false;
    if (g.hold >= 0) {
      const h = z.holds[g.hold];
      if (Math.hypot(h[0] - c.x, h[2] - c.z) > 0.6) { if (!g.route || g.ri >= g.route.length) goTo(g, h[0], h[1], h[2]); walk(g, dt, 3.1); a.aim = Math.max(0.3, (a.aim || 0) - dt); }
      else { c.moving = false; g.route = null; faceTo(g, tx, tz, dt, 3); a.aim = Math.min(0.9, (a.aim || 0) + dt * 2); a.low = g.i % 2 === 0; }
      return;
    }
    if (gone < 1.6) { c.moving = false; faceTo(g, tx, tz, dt, 6); a.aim = Math.min(1, (a.aim || 0) + dt * 2); g.route = null; g.seek = 0; return; }   // covering the corner
    // the hunt: g.seek = seconds left looking round the spot he reached
    a.aim = Math.max(0.35, (a.aim || 0) - dt * 0.7); a.aimP = 0;
    if (g.seek > 0) { g.seek -= dt; c.moving = false; turn(c, g.look0 + Math.sin(now * 1.7 + g.i) * 1.2, dt, 3); if (g.seek <= 0) g.route = null; return; }
    const L = z.lastSeen; if (g.route && Math.hypot(L.x - g.hx, L.z - g.hz) > 5) g.route = null;   // seen somewhere else since he set off
    if (!g.route || g.ri >= g.route.length) {
      if (now - (z.leadT || -9) > 1) {   // the nearest one checks the last sighting itself
        z.leadT = now; z.lead = null; let bd = 1e9; for (const o of z.guards) if (!o.down && o.st === 'combat' && o.a.ctl && !(o.hold >= 0)) { const e = Math.hypot(o.a.ctl.x - L.x, o.a.ctl.z - L.z) + (z.ledOf === o && z.ledT === L.t ? 50 : 0); if (e < bd) { bd = e; z.lead = o; } } }
      const first = z.lead === g && !(z.ledOf === g && z.ledT === L.t); if (first) { z.ledOf = g; z.ledT = L.t; }
      g.hx = L.x; g.hz = L.z; g.huntN = (g.huntN || 0) + 1; const s = first ? AF.nav.spot(L.x, L.y, L.z, SP, 2) : nextSpot(z, g, L.x, L.y, L.z, 4, Math.min(16, 6 + g.huntN * 2)) ? SP : null;
      if (s) goTo(g, s.x, s.y, s.z); else { g.seek = 1.2; g.look0 = c.yaw; return; }
    }
    if (walk(g, dt, now - z.lastSeen.t < 8 ? 3.1 : 2.1)) { looked(z, c.x, c.z); g.route = null; g.seek = 1.1 + (g.i % 3) * 0.5; g.look0 = c.yaw; }
  };
  const shoot = (g, q, d) => {
    if (!q || !q.on || g.down || !los(g.a.x, g.a.y + g.eye, g.a.z, q.x, q.y + q.eye * 0.8, q.z)) return;
    const a = g.a, yaw = a.ctl.yaw, gx = a.x + Math.sin(yaw) * 0.5, gy = a.y + 1.35, gz = a.z + Math.cos(yaw) * 0.5;
    const hitP = AF.clamp(0.1 + 0.55 * AF.smooth(0.2, 2.6, g.expo || 0) - d / 42 - (q.moving ? 0.16 : 0) - (q.crouch ? 0.1 : 0) - ((g.hurtT || 0) > 2.3 ? 0.2 : 0), 0.03, 0.6), hit = Math.random() < hitP; g.a.shotT = AF.clock.t;
    const tx = q.x + (hit ? 0 : (Math.random() - 0.5) * 2.2), ty = q.y + (hit ? 1.1 : 0.4 + Math.random() * 1.6), tz = q.z + (hit ? 0 : (Math.random() - 0.5) * 2.2);
    const CB = AF.combat;
    if (CB && CB.tracer) CB.tracer(gx, gy, gz, tx, ty, tz, false); else if (AF.fx && AF.fx.line) AF.fx.line(gx, gy, gz, tx, ty, tz);
    if (AF.audio) AF.audio.play('rev', { x: gx, y: gy, z: gz, vol: 0.8 });
    if (hit) {
      if (q.slot === mySlot()) { if (AF.health && !AF.health.dead) AF.health.hurt(7 + Math.round(Math.random() * 5), 'guard'); }
      else send({ op: 'shot', z: g.z, i: g.i, d: 10 }, q.slot);
    }
    if (S.isAuth()) send({ op: 'fire', z: g.z, i: g.i, x: +tx.toFixed(1), y: +ty.toFixed(1), zz: +tz.toFixed(1) });
  };

  // ---------------------------------------------------------------- co-op: guard state stream from the authority
  const GS = [], SYNC = new Map(), UTF8 = new TextEncoder();
  S.syncStats = { sent: 0, skipped: 0, bytes: 0 };
  const interested = (z, r) => !r || !r.seen || r.observer || inBox(z.box, r.x, r.y, r.z, z.radius);
  const syncOut = (z) => {
    GS.length = 0;
    for (const g of z.guards) {
      if (!g.a || (!g.a.ctl && g.lv < 0.02 && !g.down) || (g.reserve && !g.live)) continue;
      const a = g.a, c = a.ctl || a;
      GS.push([g.i, ST.indexOf(g.st), +c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2), +c.yaw.toFixed(2), (c.moving ? 1 : 0) | (a.rxOn && a.rx.st > 0 ? 2 : 0) | (a.low ? 4 : 0), +(a.aim || 0).toFixed(2), +g.lv.toFixed(2), g.down ? g.dead ? 2 : 1 : 0, g.hid ? 1 : 0, g.carrier + 1]);
    }
    const cams = z.cams.map((c) => +c.lv.toFixed(2));
    const m = { op: 'gs', z: z.id, g: GS, c: cams, al: z.alarm ? 1 : 0 }, key = JSON.stringify(m);
    // Reliable ordered delivery needs no identical refreshes. A newly interested observer always gets the full touched state.
    for (const [slot] of N.peers) {
      const r = AF.coop && AF.coop.players.get(slot);
      if (!interested(z, r)) { SYNC.delete(slot); continue; }
      const peer = N.peers.get(slot), prev = SYNC.get(slot), observer = !!(r && r.observer);
      if (prev && prev.peer === peer && prev.key === key && prev.observer === observer) { S.syncStats.skipped++; continue; }
      SYNC.set(slot, { peer, key, observer }); send(m, slot); S.syncStats.sent++;
      S.syncStats.bytes += UTF8.encode(JSON.stringify(m)).byteLength;
    }
  };
  const ST = ['patrol', 'sus', 'search', 'look', 'return', 'alert', 'combat', 'down'];
  const remoteStep = (g, dt) => {
    const a = g.a, n = g.net; if (!a.ctl) return;
    const k = 1 - Math.exp(-dt * 10), c = a.ctl, dx = n.x - c.x, dz = n.z - c.z;
    if (dx * dx + dz * dz > 25) { c.x = n.x; c.z = n.z; } else { c.x += dx * k; c.z += dz * k; c.ph += Math.hypot(dx * k, dz * k); }
    c.y += (n.y - c.y) * k; c.yaw += AF.angDiff(c.yaw, n.yaw) * k; c.moving = n.mv; a.aim = n.aim;
  };
  const ingest = (z, list, cams, al) => {
    const seen = new Set();
    for (const r of list) {
      if (!Array.isArray(r) || r.length !== 12 || !r.every(Number.isFinite) || !Number.isInteger(r[0]) || r[0] < 0 || !Number.isInteger(r[1]) || r[1] < 0 || r[1] >= ST.length || ![0, 1, 2].includes(r[9]) || r[6] < 0 || r[6] > 7 || r[8] < 0 || r[8] > 1 || r[11] < 0 || r[11] > 4) continue;
      const g = z.guards[r[0]]; if (!g || !g.a) continue; seen.add(g);
      if (g.down && !r[9] || g.dead && r[9] !== 2) continue;
      const st = ST[r[1]];
      if (r[9] && (!g.down || r[9] === 2 && !g.dead)) knockOut(g, 0, 1, r[9] === 2 ? 'dead' : 'remote');
      g.st = st; g.lv = +r[8] || 0;
      if (g.down) g.st = 'down';
      if (g.down && r.length >= 12) {
        const cr = (r[11] | 0) - 1; g.hid = !!r[10];
        if (cr !== mySlot() || S.carrying !== g) { g.carrier = AF.clamp(cr, -1, 3); if (S.carrying === g) S.carrying = null; bodyAt(g, +r[2], +r[3], +r[4], +r[5]); }
      }
      if (g.path && !g.down) {
        if (!g.a.ctl) takeCtl(g);
        const stagger = !!(r[6] & 2); if (stagger && !(g.net && g.net.stagger)) AF.walkers.stagger(g.a, 0, 0);
        g.net = g.net || {}; Object.assign(g.net, { x: +r[2], y: +r[3], z: +r[4], yaw: +r[5], mv: !!(r[6] & 1), aim: +r[7] || 0, stagger }); g.a.low = !!(r[6] & 4);
      }
    }
    for (const g of z.guards) if (!seen.has(g) && !g.down && g.a && g.a.ctl && g.net) { dropCtl(g); g.net = null; g.st = 'patrol'; g.lv = 0; }
    if (Array.isArray(cams)) cams.forEach((v, i) => { if (z.cams[i]) z.cams[i].lv = +v || 0; });
    if (al && !z.alarm) S.raiseAlarm('', null, true); else if (!al && z.alarm) S.calm(true);
  };
  if (N && N.on) N.on('stealth', (m, from) => {
    if (!m || typeof m.op !== 'string') return;
    const z = typeof m.z === 'string' ? Z(m.z) : null; if (!z || S.zone !== z && !['hit', 'ko', 'kd'].includes(m.op)) return;
    const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
    switch (m.op) {
      case 'gs': if (from === S.auth && from !== mySlot() && Array.isArray(m.g) && m.g.length <= 32) ingest(z, m.g, m.c, m.al); break;
      case 'hit': if (mySlot() === 0 && int(m.i, 0, z.guards.length - 1)) {
        const g = z.guards[m.i], info = { head: !!m.h, silenced: !!m.s, dmg: AF.clamp(+m.d || 30, 1, 300) };
        if (S.zone === z) applyHit(g, m.k ? 'melee' : 'shot', +m.fx || 0, +m.fz || 0, info, from);
        else S.hit(g.a, m.k ? 'melee' : 'shot', +m.fx || 0, +m.fz || 0, info, from);
      } break;
      case 'ko': if (from === S.auth && int(m.i, 0, z.guards.length - 1)) knockOut(z.guards[m.i], +m.fx || 0, +m.fz || 1, 'remote'); break;
      case 'kd': if (from === S.auth && int(m.i, 0, z.guards.length - 1)) knockOut(z.guards[m.i], +m.fx || 0, +m.fz || 1, 'dead'); break;
      case 'act': if (S.isAuth() && ['loop', 'dark', 'dist', 'reset'].includes(m.k) && int(m.id, 0, 64)) S.act(m.k, m.id, AF.clamp(+m.s || 20, 1, 90), true); break;
      case 'actx': if (from === S.auth && ['loop', 'dark', 'dist', 'reset'].includes(m.k) && int(m.id, 0, 64)) applyAct(z, m.k, m.id, AF.clamp(+m.s || 20, 1, 90), true); break;
      case 'alarm': if (from === S.auth && !z.alarm) S.raiseAlarm(typeof m.why === 'string' ? m.why.slice(0, 80) : '', null, true); break;
      case 'calm': if (from === S.auth) S.calm(true); break;
      case 'carry': if (S.isAuth() && int(m.i, 0, z.guards.length - 1)) {
        const g = z.guards[m.i]; if (!g.down) break;
        if (m.on === 1) { if (g.carrier < 0 && !g.hid) g.carrier = from; }
        else if (g.carrier === from && [m.x, m.y, m.zz].every(Number.isFinite)) { putDown(g, m.x, m.y, m.zz, +m.yaw || 0, m.hid === 1 && !!hideNear(z, m.x, m.y, m.zz)); emit('body', g, { hid: g.hid }); }
      } break;
      case 'cpos': if (S.isAuth() && int(m.i, 0, z.guards.length - 1) && [m.x, m.y, m.zz].every(Number.isFinite)) { const g = z.guards[m.i]; if (g.down && g.carrier === from) bodyAt(g, m.x, m.y, m.zz, +m.yaw || 0); } break;
      case 'spawn': if (from === 0 && int(m.i, 0, z.guards.length - 1) && [m.x, m.y, m.zz].every(Number.isFinite)) S.spawn(z.id, m.i, m.x, m.y, m.zz, true); break;
      case 'areq': if (S.isAuth() && !z.alarm) S.raiseAlarm(typeof m.why === 'string' ? m.why.slice(0, 80) : 'Alarm'); break;
      case 'shot': if (from === S.auth && AF.health && !AF.health.dead && (AF.mode === 'walk' || AF.mode === 'cctv')) AF.health.hurt(AF.clamp(+m.d || 10, 1, 20), 'guard'); break;
      case 'fire': if (from === S.auth && int(m.i, 0, z.guards.length - 1) && [m.x, m.y, m.zz].every(Number.isFinite)) { const a = z.guards[m.i].a, CB = AF.combat; if (a && CB && CB.tracer) CB.tracer(a.x, a.y + 1.35, a.z, m.x, m.y, m.zz, false); if (AF.audio && a) AF.audio.play('rev', { x: a.x, y: a.y + 1.3, z: a.z, vol: 0.8 }); } break;
    }
  });

  // ---------------------------------------------------------------- HUD: marks, vignette, the phase tag (ALERT / EVASION / CAUTION)
  let tagTxt = '', vigOn = '';
  const hud = (force) => {
    const z = S.zone;
    const txt = !z ? '' : S.reflex ? 'Reflex \u2014 take him down!' : z.alarm ? (z.mode === 'fight' ? (z.seen ? 'Alert' : 'Evasion ' + Math.max(0, Math.ceil(45 - S.evadeT))) : 'Spotted') : S.caution > 0 ? 'Caution' : '';
    if (txt !== tagTxt || force) { tagTxt = txt; tag.textContent = txt; tag.classList.toggle('on', !!txt); tag.classList.toggle('caution', !!txt && !z.alarm && !S.reflex); }
    const v = !z ? '' : S.reflex ? 'reflex' : z.alarm && z.seen ? 'on' : '';
    if (v !== vigOn || force) { vigOn = v; vig.className = v === 'reflex' ? 'on reflex' : v; }
  };
  // fighting, but without you in sight (other clients read it off his lowered gun)
  S.lostYou = (g) => g.st === 'combat' && (S.isAuth() ? AF.clock.t - (g.seenT || 0) > 1.5 : !(g.a.aim > 0.6));
  const marks = (z) => {
    const cp = AF.camera.position;
    for (const g of z.guards) {
      const id = 'g' + z.id + g.i;
      if (g.down || !g.a || (g.lv < 0.04 && g.st !== 'alert' && g.st !== 'combat') || (g.a.x - cp.x) ** 2 + (g.a.z - cp.z) ** 2 > (S.reflex === g ? 3600 : 900)) { AF.alertMark.clear(id); continue; }
      // searching: back to an eye, half full, and no arrow at the edge of the screen: only those who have you get that
      const lost = S.lostYou(g), st = !lost && (g.st === 'alert' || g.st === 'combat') ? 2 : 1;
      AF.alertMark.set(id, g.a.x, g.a.y + 2.3, g.a.z, st === 2 ? 1 : lost ? 0.55 : g.lv, st, false, !lost);
    }
    for (const c of z.cams) { const id = 'c' + z.id + c.i; if (c.off > 0 || c.lv < 0.04) AF.alertMark.clear(id); else AF.alertMark.set(id, c.x, c.y + 0.5, c.z, c.lv, c.lv >= 1 ? 2 : 1, true); }
  };
  // camera models follow their sweep (only the active zone's, only when near)
  const camMeshes = (z) => {
    const cp = AF.camera.position;
    for (const c of z.cams) {
      const m = c.mesh; if (!m) continue;
      const near = (c.x - cp.x) ** 2 + (c.z - cp.z) ** 2 < 70 * 70; if (m.visible !== near) m.visible = near;
      if (near) { m.rotation.y = c.yaw; if (c.led) c.led.visible = c.off <= 0 && (AF.clock.t * 1.2) % 1 < 0.5; }
    }
  };

  AF.onTick('stealth', 430, (dt) => {
    const z = S.zone;
    if (!z) { if (S.carrying) S.carrying = null; if (bodyIt.g || bodyIt.y > -900) { bodyIt.g = null; bodyIt.y = -999; } if (tagTxt || vigOn) hud(true); return; }
    // only near the zone: everything sleeps when nobody is within its radius
    const cp = AF.camera.position, b = z.box;
    S.auth = authority();
    let near = cp.x > b[0] - z.radius && cp.x < b[3] + z.radius && cp.z > b[2] - z.radius && cp.z < b[5] + z.radius;
    if (!near && S.isAuth() && online() && AF.coop) for (const r of AF.coop.players.values()) if (r.seen && (r.observer || inBox(b, r.x, r.y, r.z, z.radius))) { near = true; break; }
    camMeshes(z);
    if (!near) return;
    carryTick(z, dt);
    if (S.isAuth()) retireReserves(z);
    if (S.isAuth()) for (const g of z.guards) if (g.path && g.path.enabled && !g.path.active) WK().step(g.path, g.a, dt, AF.clock.w);
    if (S.isAuth()) { senseAcc += dt; if (senseAcc >= 1 / 15) { sense(z, Math.min(0.2, senseAcc)); senseAcc = 0; } }
    motion(z, dt);
    marks(z); hud(false);
    if (online() && S.isAuth() && (syncAcc += dt) > 1 / 6) { syncAcc = 0; syncOut(z); }
  });

  // ---------------------------------------------------------------- tests
  AF.test('stealth: lifecycle snapshots cannot revive a corpse; reserve spawn is an explicit reset', () => {
    const keep = { zone: S.zone, auth: S.auth, alarm: S.alarm, reflex: S.reflex, reflexT: S.reflexT, caution: S.caution, rset: S.rset.slice() };
    const a = { x: 0, y: 60.5, z: 0, yaw: 0, ph: 0, s: 0, lag: 0, look: {} }, path = { actors: [a], points: [[0, 60.5, 0]], speed: 0, length: 0, enabled: true };
    const z = S.define('_lifecycle', { box: [-10, 55, -10, 10, 70, 10] }), g = S.guard(z.id, { path });
    try {
      S.zone = z; S.auth = mySlot(); knockOut(g, 0, 1, 'shot');
      ingest(z, [[0, 0, 42, 60.5, 42, 0, 0, 0, 0, 0, 0, 0]], [], 0); WK().step(path, a, 3600, 3600);
      const dead = g.dead && g.down && a.dead && g.st === 'down' && a.x === a.ctl.x && a.z === a.ctl.z && a.x === 0 && a.z === 0;
      S.reset(z.id); const reset = !g.dead && !g.down && !a.dead;
      knockOut(g, 0, 1, 'melee'); const asleep = g.down && !g.dead && a.unconscious;
      g.reserve = true; S.reset(z.id); const hidden = !g.live && g.down && g.hid && !path.enabled;
      SYNC.set(-99, {});
      S.spawn(z.id, 0, 1, 60.5, 2, true); S.spawn(z.id, 0, 99, 60.5, 99, true);
      const spawn = g.live && !g.down && !a.dead && !a.unconscious && a.ctl.x === 1 && a.ctl.z === 2 && a.x === 1 && a.z === 2 && !SYNC.has(-99);
      knockOut(g, 0, 1, 'shot'); g.downAt = AF.clock.t - 16; retireReserves(z);
      const cleanup = g.retired && g.hid && g.down && a.dead && !path.enabled && S.freeReserve(z.id, 1) === -1;
      g.retiredAt = AF.clock.t - 1.1; const recycled = S.freeReserve(z.id, 1) === 0;
      WK().step(path, a, 3600, 3600); const staysDead = g.down && a.dead;
      return { ok: dead && reset && asleep && hidden && spawn && cleanup && recycled && staysDead, info: `dead ${dead}, reset ${reset}, unconscious ${asleep}, reserve hidden ${hidden}, idempotent spawn ${spawn}, TTL cleanup ${cleanup}, new-life slot ${recycled}, stays dead ${staysDead}` };
    } finally { S.zones.delete(z.id); Object.assign(S, keep); }
  });
  AF.test('stealth: a torch detects only its visible cone, never the whole dark room', () => {
    const clear = AF.segClear, g = { a: { x: 0, y: 0, z: 0, yaw: 0 }, torch: { range: 9, cone: 0.8, eye: 1.35 } };
    try {
      AF.segClear = () => true;
      const front = torchSees(g, 0, 1.35, 5), back = !torchSees(g, 0, 1.35, -2), side = !torchSees(g, 4, 1.35, 2), far = !torchSees(g, 0, 1.35, 10);
      AF.segClear = () => false; const blocked = !torchSees(g, 0, 1.35, 5);
      return { ok: front && back && side && far && blocked, info: `front ${front}, behind ${back}, outside cone ${side}, range ${far}, occluded ${blocked}` };
    } finally { AF.segClear = clear; }
  });
  AF.test('stealth: twelve-field lifecycle rows keep their byte width and identical states are not resent', () => {
    if (!N || !AF.coop) return { ok: false, info: 'no co-op' };
    const keep = { role: N.role, peers: N.peers, send: N.send, players: AF.coop.players, stats: { ...S.syncStats } }, sent = [];
    const a = { x: 1, y: 0.5, z: 2, yaw: 0, aim: 0 }, g = { i: 0, st: 'down', a, lv: 0, down: true, dead: true, hid: false, carrier: -1 };
    const z = { id: 'bank', guards: [g], cams: [], alarm: false, box: [-10, -10, -10, 10, 10, 10], radius: 90 }, r = { seen: true, observer: true, x: 1000, y: 0, z: 1000 };
    try {
      N.role = 'host'; N.peers = new Map([[1, {}]]); AF.coop.players = new Map([[1, r]]); SYNC.clear();
      N.send = (type, m) => { m.t = type; m.from = 0; sent.push(JSON.stringify(m)); };
      for (let i = 0; i < 6; i++) syncOut(z);
      const row = JSON.parse(sent[0]).g[0], before = JSON.parse(sent[0]); before.g[0][9] = 1;
      const oldBytes = UTF8.encode(JSON.stringify(before)).byteLength, newBytes = UTF8.encode(sent[0]).byteLength;
      const same = row.length === 12 && row[9] === 2 && oldBytes === newBytes && sent.length === 1;
      r.observer = false; a.x = 3; syncOut(z); const culled = sent.length === 1;
      r.observer = true; syncOut(z); const resumed = sent.length === 2;
      return { ok: same && culled && resumed, info: `row ${row.length}, message ${oldBytes}->${newBytes} B, six identical ${oldBytes * 6}->${newBytes} B, far culled ${culled}, observer refresh ${resumed}` };
    } finally { N.role = keep.role; N.peers = keep.peers; N.send = keep.send; AF.coop.players = keep.players; Object.assign(S.syncStats, keep.stats); SYNC.clear(); }
  });
  AF.test('stealth: a guard sees ahead not behind, hears a sprint, investigates and walks back onto his route', () => {
    const WKs = AF.walkers; if (!WKs || !WKs.addPath) return { ok: false, info: 'no walkers' };
    let path = S._tp;
    if (!path) { path = S._tp = WKs.addPath('stealth test', [[200, 60.5, 200], [210, 60.5, 200]], { count: 1, speed: 1, mode: 'pingpong', activeRadius: 200 }); }
    const z = Z('test') || S.define('test', { box: [190, 55, 190, 225, 70, 215], mode: 'fail' });
    if (!z.guards.length) S.guard('test', { path });
    const g = z.guards[0], a = g.a, keep = S.zone, P = AF.player, k0 = { x: P.x, y: P.y, z: P.z, yaw: P.yaw }, mode = AF.mode, cam = AF.camera.position.clone();
    const fake = { x: 0, y: 60.5, z: 0 };
    try {
      S.activate('test'); S.reset('test'); AF.camera.position.set(205, 63, 205); path.active = true;
      a.x = 205; a.y = 60.5; a.z = 200; a.yaw = 0;
      // in front, 5 m: suspicion rises; behind: nothing
      PS.forEach((q) => { q.on = false; });
      const look = (x, z2, noise) => { const q = PS[0]; q.on = true; q.x = x; q.y = 60.5; q.z = z2; q.eye = 1.5; q.crouch = false; q.moving = false; q.noise = noise; };
      g.lv = 0; look(205, 205, 0); const sawFront = (() => { const ex = a.x, ey = a.y + 1.62, ez = a.z; return los(ex, ey, ez, 205, 61.7, 205); })();
      g.lv = 0; g.st = 'patrol'; senseFor(z, g, 205, 205, 0); const front = g.lv > 0;
      S.reset('test'); a.x = 205; a.y = 60.5; a.z = 200; a.yaw = 0; senseFor(z, g, 205, 195, 0); const back = g.lv === 0 && g.st === 'patrol';
      S.reset('test'); a.x = 205; a.y = 60.5; a.z = 200; a.yaw = 0; senseFor(z, g, 205, 194, 1); const heard = g.st === 'sus' && !!a.ctl;
      // investigate then return: run the motion with a big dt
      for (let i = 0; i < 400 && g.st !== 'patrol'; i++) { g.lv = Math.min(g.lv, 0.2); motion(z, 0.1); }
      const back2 = g.st === 'patrol' && !a.ctl;
      return { ok: sawFront && front && back && heard && back2, info: `los ${sawFront}, front ${front}, behind ${back}, heard ${heard}, returned ${back2}` };
    } finally { S.reset('test'); S.activate(keep ? keep.id : null); path.enabled = false; AF.camera.position.copy(cam); if (mode === 'walk') P.teleport(k0.x, k0.y, k0.z, k0.yaw); void fake; }
  });
  // test helper: one sense step against a fake local player at (x, z)
  const senseFor = (z, g, x, zz, noise) => {
    const savedMode = AF.mode, p = AF.player, keep = { x: p.x, y: p.y, z: p.z, noise: p.noise, crouch: p.crouch };
    try { AF.mode = 'walk'; p.x = x; p.y = 60.5; p.z = zz; p.noise = noise; p.crouch = false; S.auth = mySlot(); for (let i = 0; i < 4; i++) sense(z, 0.25); }
    finally { AF.mode = savedMode; Object.assign(p, keep); }
  };
}
} catch (e) { AF.partError('80-stealth.js', e); }
