// ================================================================ 54-steer.js
try {
// ===== 54-steer: AF.nav (walkable ground + a time-sliced local A*) and AF.steer (one step around obstacles), for everybody who isn't on a
// timetable: guards, goons, cops, engaged peds, pets. All of it is local to whoever simulates the actor; the ambient crowd never uses it =====
// AF.nav.floor(x, z, y)         the floor a person at height y would stand on there, NaN when it is blocked, too high a step or a drop
// AF.nav.way(x0, y0, z0, x1, z1)  can a body walk straight there?
// AF.nav.path(owner, from, to, done)  a route on a 0.5 m grid (56 m window), string-pulled; done(points, reached) some frames later.
//                               One search at a time, NAV.ms per frame; a new request of the same owner replaces the old one
// AF.steer(m, x, y, z, tx, tz, step, dt, others)  the next position toward (tx, tz): goes round what is in the way, keeps to the side it
//                               chose, turns at a human rate, gives other actors room. m = AF.steer.mover() (per actor); m.stuck = seconds
//                               without getting closer: the caller asks for a path, then gives the errand up
{
  const NAV = AF.nav = { ms: AF.MOBILE ? 0.5 : 0.8, stats: { paths: 0, failed: 0, cells: 0, waiting: 0 } };
  const R = 0.24, UP = 0.62, DOWN = 1.15, LEG = 0.56;   // body half width, step up, drop, clearance under the knees (a step ahead isn't a wall)
  const floor = NAV.floor = (x, z, y) => {
    const f = AF.surfaceBelow(x, z, y + UP, UP + DOWN + 0.3);
    if (!(f <= y + UP && f >= y - DOWN) || AF.boxBlocked(x, f + LEG, z, R, 1.05)) return NaN;
    const w = AF.PL && AF.PL.waterAt; return w && w(x, z) > f + 0.7 ? NaN : f;   // nobody wades out of their depth
  };
  // moving is judged with a slimmer body than planning, so nobody hangs on the very edge of what the plan calls free; whoever already
  // stands in something may always leave it
  const slim = (x, z, y, free) => { const f = AF.surfaceBelow(x, z, y + UP, UP + DOWN + 0.3); return f <= y + UP && f >= y - DOWN && (free || !AF.boxBlocked(x, f + LEG, z, 0.18, 1.0)) ? f : NaN; };
  // a point near (x, z) people can stand on: out = { x, y, z } or null
  NAV.spot = (x, y, z, out, r = 2.5) => {
    let f = floor(x, z, y); if (f === f) { out.x = x; out.y = f; out.z = z; return out; }
    for (let d = 0.5; d <= r; d += 0.5) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + d, nx = x + Math.sin(a) * d, nz = z + Math.cos(a) * d; f = floor(nx, nz, y); if (f === f) { out.x = nx; out.y = f; out.z = nz; return out; } }
    return null;
  };
  NAV.way = (x0, y0, z0, x1, z1) => {
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), n = Math.ceil(L / 0.32); let y = y0; NAV.endY = y0;
    for (let i = 1; i <= n; i++) { y = floor(x0 + dx * i / n, z0 + dz * i / n, y); if (y !== y) return false; }
    NAV.endY = y; return true;
  };

  // ---------------------------------------------------------------- A* over a window of cells centred between start and goal
  const N = 112, C = 0.5, G = new Float32Array(N * N), Y = new Float32Array(N * N), P = new Int32Array(N * N), S = new Uint8Array(N * N), E = new Uint32Array(N * N), HK = new Float32Array(N * N * 2), HI = new Int32Array(N * N * 2);
  let gen = 0, hn = 0, job = null; const queue = [];
  const push = (k, i) => { if (hn >= HI.length) return; let q = hn++; while (q > 0) { const p = (q - 1) >> 1; if (HK[p] <= k) break; HK[q] = HK[p]; HI[q] = HI[p]; q = p; } HK[q] = k; HI[q] = i; };
  const pop = () => { const top = HI[0], k = HK[--hn], i = HI[hn]; let q = 0; for (;;) { let c = q * 2 + 1; if (c >= hn) break; if (c + 1 < hn && HK[c + 1] < HK[c]) c++; if (HK[c] >= k) break; HK[q] = HK[c]; HI[q] = HI[c]; q = c; } HK[q] = k; HI[q] = i; return top; };
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1], DL = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];
  NAV.path = (owner, from, to, done) => {
    if (job && job.owner === owner) job = null;
    for (const q of queue) if (q.owner === owner) { q.x0 = from.x; q.y0 = from.y; q.z0 = from.z; q.x1 = to.x; q.y1 = to.y; q.z1 = to.z; q.done = done; return; }
    if (queue.length > 24) queue.shift();
    queue.push({ owner, x0: from.x, y0: from.y, z0: from.z, x1: to.x, y1: to.y, z1: to.z, done });
  };
  NAV.cancel = (owner) => { if (job && job.owner === owner) job = null; for (let i = queue.length - 1; i >= 0; i--) if (queue[i].owner === owner) queue.splice(i, 1); };
  NAV.pending = (owner) => !!(job && job.owner === owner) || queue.some((q) => q.owner === owner);
  const begin = (q) => {
    job = q; gen++; hn = 0; q.n = 0; q.best = -1; q.bh = 1e9;
    // a goal outside the window is brought back along the line: the first leg is still the right way to set off
    let dx = q.x1 - q.x0, dz = q.z1 - q.z0; const L = Math.hypot(dx, dz), mx = N * C * 0.5 * 0.9; q.cut = L > mx; if (q.cut) { q.x1 = q.x0 + dx / L * mx; q.z1 = q.z0 + dz / L * mx; dx = q.x1 - q.x0; dz = q.z1 - q.z0; }
    q.ox = Math.floor((q.x0 + dx / 2) / C) - (N >> 1); q.oz = Math.floor((q.z0 + dz / 2) / C) - (N >> 1);
    q.gi = Math.floor(q.x1 / C) - q.ox; q.gk = Math.floor(q.z1 / C) - q.oz;
    const i = Math.floor(q.x0 / C) - q.ox, k = Math.floor(q.z0 / C) - q.oz, c = i * N + k; E[c] = gen; S[c] = 1; G[c] = 0; Y[c] = q.y0; P[c] = -1; push(0, c);
  };
  const heur = (q, i, k) => { const a = Math.abs(i - q.gi), b = Math.abs(k - q.gk); return Math.max(a, b) + 0.4142 * Math.min(a, b); };
  const finish = (q, c) => {
    const pts = []; let reached = c >= 0; if (c < 0) c = q.best;
    for (let u = c; u >= 0; u = P[u]) pts.push({ x: ((u / N | 0) + q.ox + 0.5) * C, y: Y[u], z: (u % N + q.oz + 0.5) * C });
    pts.reverse(); if (pts.length) { pts[0].x = q.x0; pts[0].y = q.y0; pts[0].z = q.z0; if (reached && !q.cut && floor(q.x1, q.z1, pts[pts.length - 1].y) === floor(q.x1, q.z1, pts[pts.length - 1].y)) { pts[pts.length - 1].x = q.x1; pts[pts.length - 1].z = q.z1; } }
    // string pulling: from each corner straight to the furthest point a body can walk to
    const out = []; let i = 0; while (i < pts.length - 1) { let j = Math.min(pts.length - 1, i + 28); while (j > i + 1 && !NAV.way(pts[i].x, pts[i].y, pts[i].z, pts[j].x, pts[j].z)) j = j - i > 8 ? j - 4 : j - 1; out.push(pts[j]); i = j; }
    if (!out.length && pts.length) out.push(pts[pts.length - 1]);
    if (reached || out.length > 1) NAV.stats.paths++; else NAV.stats.failed++;
    job = null; try { q.done(out, reached); } catch (e) { AF.warnOnce('nav done', e); }
  };
  const run = NAV.run = (ms) => {
    const end = performance.now() + ms;
    while (job || queue.length) {
      if (!job) begin(queue.shift()); const q = job;
      for (let n = 0; ; n++) {
        if (!hn || q.n > 3600) { finish(q, -1); break; }
        const c = pop(); if (S[c] === 2) continue; S[c] = 2; q.n++; NAV.stats.cells++;
        const i = c / N | 0, k = c % N, h = heur(q, i, k); if (h < q.bh) { q.bh = h; q.best = c; }
        if (h < 1.5 && Math.abs(Y[c] - q.y1) < 1.6) { finish(q, c); break; }
        for (let d = 0; d < 8; d++) {
          const a = i + DX[d], b = k + DZ[d]; if (a < 0 || b < 0 || a >= N || b >= N) continue; const v = a * N + b;
          if (E[v] === gen && S[v] >= 2) continue;
          if (d > 3) { const s1 = a * N + k, s2 = i * N + b; if ((E[s1] === gen && S[s1] === 3) || (E[s2] === gen && S[s2] === 3)) continue; }   // no cutting corners
          if (E[v] !== gen) { E[v] = gen; const f = floor((a + q.ox + 0.5) * C, (b + q.oz + 0.5) * C, Y[c]); if (f !== f) { S[v] = 3; continue; } S[v] = 0; Y[v] = f; G[v] = 1e9; }
          else if (Math.abs(Y[v] - Y[c]) > UP) continue;
          const g = G[c] + DL[d] + Math.abs(Y[v] - Y[c]) * 0.8; if (g >= G[v]) continue;
          G[v] = g; P[v] = c; S[v] = 1; push(g + heur(q, a, b) * 1.05, v);
        }
        if ((n & 7) === 7 && performance.now() > end) return;
      }
      if (performance.now() > end) return;
    }
  };
  AF.onTick('nav', 146, () => { NAV.stats.waiting = queue.length + (job ? 1 : 0); if (job || queue.length) run(NAV.ms); });

  // ---------------------------------------------------------------- one step around whatever is in the way
  const OUT = { x: 0, y: 0, z: 0, yaw: 0, moved: 0 }, FREE = { x: 0, y: 0, z: 0 }, TRY = [0, 0.42, 0.84, 1.3, 1.9, 2.5];
  const steer = AF.steer = (m, x, y, z, tx, tz, step, dt, others) => {
    let dx = tx - x, dz = tz - z; const d = Math.hypot(dx, dz) || 1e-4; dx /= d; dz /= d;
    // progress toward this target; a new target starts afresh
    if (Math.abs(m.tx - tx) + Math.abs(m.tz - tz) > 0.8) { m.tx = tx; m.tz = tz; m.best = d; m.stuck = 0; } else if (d < m.best - 0.12) { m.best = d; m.stuck = 0; } else m.stuck += dt;
    if (others) for (const o of others) {
      const q = o.a ? o.a.ctl || o.a : o; if (o === m.self || q === m.self || o.down) continue; const ox = x - q.x, oz = z - q.z; if (ox > 0.95 || ox < -0.95 || oz > 0.95 || oz < -0.95 || Math.abs(q.y - y) > 1.2) continue;
      const l = Math.hypot(ox, oz); if (l > 0.95 || l < 1e-3) continue; const k = (0.95 - l) * 1.7; dx += ox / l * k - oz / l * k * 0.6 * m.side; dz += oz / l * k + ox / l * k * 0.6 * m.side;
    }
    const want = Math.atan2(dx, dz), ahead = Math.min(d, 0.55) + 0.05; let pick = NaN; m.sideT -= dt;
    for (let i = 0; i < TRY.length && pick !== pick; i++) for (let s = 0; s < (i ? 2 : 1); s++) {
      if (s && m.sideT > 0 && i < 4) continue;   // committed to a side for a moment: no dithering in front of a wall
      const a = want + TRY[i] * (s ? -m.side : m.side), px = Math.sin(a), pz = Math.cos(a), f = floor(x + px * ahead, z + pz * ahead, y);
      let mid = f; if (ahead > 0.4) mid = floor(x + px * ahead * 0.5, z + pz * ahead * 0.5, y);
      if (f === f && mid === mid) { pick = a; if (i) { if (s) m.side = -m.side; m.sideT = 0.7; } break; }
    }
    OUT.x = x; OUT.y = y; OUT.z = z; OUT.yaw = m.hd; OUT.moved = 0;
    if (pick !== pick) {
      m.stuck += dt; m.sideT = 0; m.side = -m.side;
      if (floor(x, z, y) !== floor(x, z, y) && NAV.spot(x, y, z, FREE, 1.6)) {   // standing inside something (a chair, a counter): straight out of it
        const fx = FREE.x - x, fz = FREE.z - z, l = Math.hypot(fx, fz) || 1, k = Math.min(l, step); OUT.x = x + fx / l * k; OUT.z = z + fz / l * k; OUT.y = k === l ? FREE.y : y; OUT.yaw = Math.atan2(fx, fz); OUT.moved = k;
      }
      return OUT;
    }
    if (m.hd !== m.hd) m.hd = pick; const turn = AF.angDiff(m.hd, pick); m.hd += Math.sign(turn) * Math.min(Math.abs(turn), dt * 9);
    const free = slim(x, z, y) !== slim(x, z, y);
    let a = Math.abs(turn) > 1.4 ? pick : m.hd, nx = x + Math.sin(a) * step, nz = z + Math.cos(a) * step, f = slim(nx, nz, y, free);
    if (f !== f) { nx = x + Math.sin(pick) * step; nz = z + Math.cos(pick) * step; f = slim(nx, nz, y, free); m.hd = pick; }
    if (f !== f) { f = slim(nx, z, y); if (f === f && Math.abs(nx - x) > step * 0.3) nz = z; else { f = slim(x, nz, y); if (f === f && Math.abs(nz - z) > step * 0.3) nx = x; else { m.stuck += dt; return OUT; } } }
    OUT.x = nx; OUT.y = f; OUT.z = nz; OUT.yaw = m.hd; OUT.moved = Math.hypot(nx - x, nz - z); return OUT;
  };
  steer.mover = (self) => ({ self: self || null, side: Math.random() < 0.5 ? 1 : -1, sideT: 0, hd: NaN, tx: 1e9, tz: 1e9, best: 1e9, stuck: 0 });
  steer.reset = (m) => { m.tx = 1e9; m.stuck = 0; m.best = 1e9; m.sideT = 0; };

  AF.test('steer: a body walks round a wall and out of a pocket; the local path finds the way through', () => {
    // an open, level 10 x 14 m patch somewhere in the city
    const cols = []; let X = NaN, Z0 = NaN, y = NaN;
    for (let gx = -600; gx < 280 && X !== X; gx += 17) for (let gz = -280; gz < 280; gz += 17) { const h = AF.W.groundY(gx, gz); if (!(h > 0.1)) continue; let ok = true; for (let i = -5; i <= 5 && ok; i++) for (let k = -3; k <= 10; k++) if (!(Math.abs(floor(gx + i, gz + k, h) - h) < 0.12)) { ok = false; break; } if (ok) { X = gx; Z0 = gz; y = h; break; } }
    const wall = (x0, z0, x1, z1) => cols.push(AF.addCollider(x0, y - 0.2, z0, x1, y + 2.6, z1, 'steer-test'));
    try {
      if (y !== y) return { ok: false, info: 'no open ground' };
      wall(X - 3, Z0 + 3, X + 1.5, Z0 + 3.3);   // a wall across the way, longer on one side
      const m = steer.mover(); let x = X, z = Z0, h = y, t = 0; for (; t < 14 && Math.hypot(X - x, Z0 + 7 - z) > 0.4; t += 1 / 30) { const o = steer(m, x, h, z, X, Z0 + 7, 1.6 / 30, 1 / 30); x = o.x; h = o.y; z = o.z; }
      const round = Math.hypot(X - x, Z0 + 7 - z) <= 0.4;
      wall(X - 3, Z0 - 1, X - 2.7, Z0 + 3.3); wall(X + 1.2, Z0 - 1, X + 1.5, Z0 + 3.3);   // now a pocket open to the back
      let route = null, ok = false; NAV.path('steer-test', { x: X - 0.7, y, z: Z0 + 2 }, { x: X, y, z: Z0 + 7 }, (r, reached) => { route = r; ok = reached; }); for (let i = 0; i < 400 && !route; i++) run(5);
      let walked = false; if (route && route.length) { x = X - 0.7; z = Z0 + 2; h = y; let i = 0; const m2 = steer.mover(); for (let q = 0; q < 1200 && i < route.length; q++) { const p = route[i]; if (Math.hypot(p.x - x, p.z - z) < 0.35) { i++; continue; } const o = steer(m2, x, h, z, p.x, p.z, 0.06, 1 / 30); x = o.x; h = o.y; z = o.z; } walked = Math.hypot(X - x, Z0 + 7 - z) < 0.8; }
      return { ok: round && ok && walked, info: `at ${X}, ${Z0}: round the wall ${round} (${t.toFixed(1)} s), path ${ok} (${route ? route.length : 0} legs), walked out ${walked}` };
    } finally { for (const c of cols) AF.removeCollider(c); }
  });
}
} catch (e) { AF.partError('54-steer.js', e); }
