// ================================================================ 51-traffic.js
try {
const VV = AF.vehicles, VP = AF.PLAN, rnd = AF.rng(1952), PP = { x: 0, z: 0, dx: 0, dz: 1 };
const G = VV.graph = { nodes: [], lanes: [], conns: [], pieces: [] }, routes = VV.routes = [];
function piece(pts, opts) {
  const cum = [0]; for (let index = 2; index < pts.length; index += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[index] - pts[index - 2], pts[index + 1] - pts[index - 1]));
  const pc = Object.assign({ id: G.pieces.length, pts, cum, len: cum[cum.length - 1], next: [], head: null, tail: null, stops: [] }, opts); G.pieces.push(pc); return pc;
}
const pieceAt = VV.pieceAt = (pc, s, out) => {
  let index = 1; while (index < pc.cum.length - 1 && pc.cum[index] < s) index++;
  const start = (index - 1) * 2, dx = pc.pts[start + 2] - pc.pts[start], dz = pc.pts[start + 3] - pc.pts[start + 1], length = pc.cum[index] - pc.cum[index - 1] || 1, fraction = AF.clamp((s - pc.cum[index - 1]) / length, 0, 1);
  out.x = pc.pts[start] + dx * fraction; out.z = pc.pts[start + 1] + dz * fraction; out.dx = dx / length; out.dz = dz / length; return out;
};
function buildGraph() {
  const roads = VP.roads, points = [];
  const node = (x, z) => { let found = points.find(point => Math.hypot(point.x - x, point.z - z) < 0.05); if (!found) { found = { id: points.length, x, z, inL: [], outL: [], w: 10, occ: [], clash: null, nc: 0, light: null }; points.push(found); } return found; };
  for (const road of roads) { node(...road.a); node(...road.b); }
  for (let index = 0; index < roads.length; index++) for (let other = index + 1; other < roads.length; other++) {
    const first = roads[index], second = roads[other], dx = first.b[0] - first.a[0], dz = first.b[1] - first.a[1], ex = second.b[0] - second.a[0], ez = second.b[1] - second.a[1], cross = dx * ez - dz * ex;
    if (Math.abs(cross) < 0.001) continue;
    const rx = second.a[0] - first.a[0], rz = second.a[1] - first.a[1], along = (rx * ez - rz * ex) / cross, across = (rx * dz - rz * dx) / cross;
    if (along >= 0 && along <= 1 && across >= 0 && across <= 1) node(first.a[0] + dx * along, first.a[1] + dz * along);
  }
  G.nodes = points;
  for (const point of points) {
    point.light = AF.trafficLight?.lights.find(light => Math.hypot(point.x - light.x, point.z - light.z) < 0.1) || null;
    for (const road of roads) {
      const dx = road.b[0] - road.a[0], dz = road.b[1] - road.a[1], length = Math.hypot(dx, dz), s = ((point.x - road.a[0]) * dx + (point.z - road.a[1]) * dz) / length;
      if (s >= -0.05 && s <= length + 0.05 && Math.abs((point.x - road.a[0]) * dz - (point.z - road.a[1]) * dx) / length < 0.05) point.w = Math.max(point.w, road.w);
    }
  }
  for (const road of roads) {
    const dx = road.b[0] - road.a[0], dz = road.b[1] - road.a[1], length = Math.hypot(dx, dz), cuts = [];
    for (const point of points) { const s = ((point.x - road.a[0]) * dx + (point.z - road.a[1]) * dz) / length; if (s >= -0.05 && s <= length + 0.05 && Math.abs((point.x - road.a[0]) * dz - (point.z - road.a[1]) * dx) / length < 0.05) cuts.push({ point, s }); }
    cuts.sort((first, second) => first.s - second.s);
    for (let index = 1; index < cuts.length; index++) for (let direction = 0; direction < 2; direction++) {
      const A = cuts[index - 1 + direction].point, B = cuts[index - direction].point, length = Math.hypot(B.x - A.x, B.z - A.z); if (length < 0.1 || A.outL.some(lane => lane.B === B)) continue;
      const ux = (B.x - A.x) / length, uz = (B.z - A.z) / length, off = road.w >= 20 ? 6.5 : road.w >= 14 ? 3.2 : 2.2, sa = Math.min(length * 0.25, A.w / 2 + 4.5), sb = Math.min(length * 0.25, B.w / 2 + 4.5);
      const pc = piece([A.x + ux * sa - uz * off, A.z + uz * sa + ux * off, B.x - ux * sb - uz * off, B.z - uz * sb + ux * off], { kind: 'lane', A, B, dx: ux, dz: uz, axis: Math.abs(ux) > Math.abs(uz) ? 'x' : 'z', name: road.name, off, twin: null, opp: null, passN: 0 }); A.outL.push(pc); B.inL.push(pc); G.lanes.push(pc);
    }
  }
  for (const point of points) for (const from of point.inL) for (const to of point.outL) {
    const uturn = to.B === from.A; if (uturn && point.outL.length > 1) continue;
    const dot = from.dx * to.dx + from.dz * to.dz, turn = uturn ? 'u' : dot > 0.9 ? 'straight' : from.dx * to.dz - from.dz * to.dx > 0 ? 'right' : 'left';
    const sx = from.pts[2], sz = from.pts[3], ex = to.pts[0], ez = to.pts[1], bend = uturn ? 4 : Math.hypot(ex - sx, ez - sz) * 0.5, pts = [], samples = turn === 'straight' ? 1 : 12;
    for (let index = 0; index <= samples; index++) { const fraction = index / samples, rest = 1 - fraction; const r3 = rest * rest * rest, f3 = fraction * fraction * fraction; pts.push(r3 * sx + 3 * rest * rest * fraction * (sx + from.dx * bend) + 3 * rest * fraction * fraction * (ex - to.dx * bend) + f3 * ex, r3 * sz + 3 * rest * rest * fraction * (sz + from.dz * bend) + 3 * rest * fraction * fraction * (ez - to.dz * bend) + f3 * ez); }
    const pc = piece(pts, { kind: 'conn', node: point, from, to, turn, turnV: turn === 'straight' ? 12 : uturn ? 3 : 5, next: [to] }); G.conns.push(pc);
    // the last few metres of a road that simply ends (the avenues' east ends) are no place to turn round in: traffic takes another way
    if (!(to.len < 24 && to.B.outL.length < 2 && from.B.outL.some(lane => lane !== to && lane.B !== from.A && (lane.len >= 24 || lane.B.outL.length > 1)))) from.next.push(pc);
  }
  for (const lane of G.lanes) {
    lane.twin = lane.B.outL.find(other => other.B === lane.A) || null;
    lane.opp = lane.B.inL.find(other => other !== lane && other.dx * lane.dx + other.dz * lane.dz < -0.9) || null;
  }
  // which ways through a junction touch: two cars may be inside together only on paths that stay a car's width apart. Ways out of the
  // same lane follow one another, ways into the same lane always clash
  const at = { x: 0, z: 0, dx: 0, dz: 1 };
  for (const point of points) {
    const ways = G.conns.filter(conn => conn.node === point), n = ways.length; point.nc = n; point.clash = new Uint8Array(n * n); point.fork = new Float32Array(n * n);
    const samples = ways.map((conn, index) => { conn.ni = index; const out = []; for (let s = 0; s <= conn.len + 0.01; s += 1) { pieceAt(conn, s, at); out.push(at.x, at.z); } return out; });
    for (let first = 0; first < n; first++) for (let second = 0; second < n; second++) {
      if (first === second) continue;
      if (ways[first].from === ways[second].from) {   // out of one lane: metres until the two ways are a car's width apart
        const p = samples[first], q = samples[second]; let i = 0; while (i < p.length && i < q.length && (p[i] - q[i]) * (p[i] - q[i]) + (p[i + 1] - q[i + 1]) * (p[i + 1] - q[i + 1]) < 7) i += 2; point.fork[first * n + second] = i / 2; continue;
      }
      let hit = ways[first].to === ways[second].to ? 1 : 0; const p = samples[first], q = samples[second];
      for (let i = 0; i < p.length && hit !== 1; i += 2) for (let j = 0; j < q.length; j += 2) { const d = (p[i] - q[j]) * (p[i] - q[j]) + (p[i + 1] - q[j + 1]) * (p[i + 1] - q[j + 1]); if (d < 7) { hit = 1; break; } if (d < 14) hit = 2; }
      point.clash[first * n + second] = hit;   // 2: only when one of them is long (a bus, a truck or a cart cuts its corners)
    }
  }
  for (const lane of G.lanes) { for (const stop of AF.busStops || []) bindStop(lane, stop, 'bus', 7, 4.5); for (const stop of VV.cabDrops || []) bindStop(lane, stop, 'cab', 6, 9); lane.stops.sort((first, second) => first.s - second.s); }
}
function bindStop(lane, stop, kind, dwell, radius) { const dx = stop.x - lane.pts[0], dz = stop.z - lane.pts[1], s = dx * lane.dx + dz * lane.dz, lateral = dz * lane.dx - dx * lane.dz; if (s > 1 && s < lane.len - 6 && lateral > 0.5 && lateral < radius) lane.stops.push({ s, dwell, kind, target: stop }); }
// turns are seeded per car and per turn (AF.world.seed), never from a shared stream: the same on every co-op client
function pickNext(pc, car) {
  if (!pc.next.length) return null;
  const A = car && car.ai, n = A ? (A.turns = (A.turns || 0) + 1) : 0, r1 = car ? AF.whash(car.id, n, 51) : rnd(), r2 = car ? AF.whash(car.id, n, 52) : rnd();
  if (r1 < 0.55) for (const option of pc.next) if (option.turn === 'straight') return option;
  return pc.next[Math.floor(r2 * pc.next.length)];
}
// shared state of an AI car (everything else is derived): piece, s, v, next, wait, dwell, served, cd, turns, node (its junction
// reservation), side (metres left of the lane centre), pass / passW (overtaking: s where it ends, the side it needs), blk (seconds held
// up by something slow), still (seconds without moving, red lights and stops aside), rev (backing up to make room to pull out). Continuous values are kept as float32, so the
// base64 state a co-op guest receives reproduces them exactly.
const f32 = Math.fround;
function attach(car, pc, s, speed = 9) {
  speed *= VV.SPEED_K;
  car.parked = false; car.active = true; car.ai = { piece: pc, s: f32(s), v: 0, v0: speed, next: null, ahead: null, behind: null, wait: 0, dwell: 0, served: -1, cd: 0, node: null, turns: 0, side: 0, pass: 0, passW: 0, blk: 0, still: 0, rev: false, turn: 0 };
  car.ai.next = pickNext(pc, car);
  VV.ai.push(car); pieceAt(pc, s, PP); car.x = PP.x; car.z = PP.z; car.yaw = Math.atan2(PP.dx, PP.dz);
}
function unlink(car) {
  const A = car.ai, pc = A.piece;
  if (A.behind) A.behind.ai.ahead = A.ahead; else if (pc.tail === car) pc.tail = A.ahead;
  if (A.ahead) A.ahead.ai.behind = A.behind; else if (pc.head === car) pc.head = A.behind;
  A.ahead = A.behind = null;
}
function enqueue(car) {
  const A = car.ai, pc = A.piece; let behind = pc.head; while (behind && behind.ai.s > A.s) behind = behind.ai.behind;
  A.behind = behind; A.ahead = behind ? behind.ai.ahead : pc.tail;
  if (A.ahead) A.ahead.ai.behind = car; else pc.head = car;
  if (behind) behind.ai.ahead = car; else pc.tail = car;
}
// junction reservations: node.occ = the cars allowed into (or still inside) the junction, on paths that never touch (conflict table)
const vacate = (node, car) => { const i = node.occ.indexOf(car); if (i >= 0) node.occ.splice(i, 1); };
VV.detachTraffic = car => { if (!car.ai) return; unlink(car); if (car.ai.node) vacate(car.ai.node, car); };
const PERIOD = 1 / 15;
// ---------------------------------------------------------------- obstacles: oriented boxes every client agrees on (players on foot or
// driving, remote players, cars a player has driven), wherever the viewer is: the crowd and tram passengers are left out (their exact
// places are local), kerb cars a player merely walked past are unparked on that client alone, residents yield at the crossings themselves
const OB_N = 192, obX = new Float64Array(OB_N), obZ = new Float64Array(OB_N), obY = new Float64Array(OB_N), obS = new Float64Array(OB_N), obC = new Float64Array(OB_N), obL = new Float64Array(OB_N), obW = new Float64Array(OB_N), obV = new Float64Array(OB_N), obP = new Uint8Array(OB_N);
let obN = 0, frame = 0, players = 0;
function obstacle(x, y, z, yaw, halfL, halfW, v, person) {
  if (obN === OB_N || !Number.isFinite(x + z)) return;
  const i = obN++; obX[i] = x; obZ[i] = z; obY[i] = y || 0; obS[i] = Math.sin(yaw || 0); obC[i] = Math.cos(yaw || 0); obL[i] = halfL; obW[i] = halfW; obV[i] = v || 0; obP[i] = person ? 1 : 0;
}
function rebuild() {
  obN = 0; const player = AF.player; if (player && AF.mode === 'walk') obstacle(player.x, player.y, player.z, 0, 0.4, 0.4, 0, true);
  const CP = AF.coop && AF.coop.players; if (CP) for (const r of CP.values()) if (r.seen && !r.veh && r.P && r.P.root.visible) obstacle(r.x, r.y, r.z, 0, 0.4, 0.4, 0, true);
  players = obN;
  for (const car of VV.cars) if (!car.ai && car.active !== false && (car.player || car.moved || car.net != null)) obstacle(car.x, car.y, car.z, car.yaw, car.halfL, car.halfW, car.player || car.net != null ? car.v : 0, false);
  for (const pc of G.pieces) { pc.head = pc.tail = null; pc.passN = 0; pc.claim = 0; }
  for (const car of VV.ai) if (car.ai && car.active !== false) { const A = car.ai; A.ahead = A.behind = null; enqueue(car); if (A.side > 0.5) A.piece.passN++; if (A.blk > 8 && !A.pass && A.piece.twin) { const t = A.piece.twin, at = Math.max(0.1, t.len - A.s - 26); t.claim = t.claim ? Math.min(t.claim, at) : at; } }
  for (const point of G.nodes) for (let i = point.occ.length - 1; i >= 0; i--) { const car = point.occ[i]; if (!car.ai || car.active === false || car.ai.node !== point) point.occ.splice(i, 1); }
}
// ---------------------------------------------------------------- junctions
const lightOf = pc => pc.B.light ? AF.trafficLight.stateAt(pc.B.light, pc.axis, simW) : 'green';
// free metres at the start of a lane once everybody already let through to it has arrived
function exitRoom(car, to, node) {
  // (nor past a gap being kept clear for somebody waiting to come round an obstruction: lane.claim)
  const tail = to.tail; let room = to.claim && !(tail && tail.ai.s - tail.halfL > to.claim) ? to.claim : 1e9; if (tail && tail !== car) room = Math.min(room, tail.ai.s - tail.halfL + tail.ai.v * tail.ai.v / 9);
  for (const other of node.occ) if (other !== car && (other.ai.piece.kind === 'conn' ? other.ai.piece.to : other.ai.next && other.ai.piece.kind === 'lane' && other.ai.piece.B === node ? other.ai.next.to : null) === to) room -= other.halfL * 2 + 2;
  return room;
}
const crosses = (node, a, b, p, q) => { const k = node.clash[a.ni * node.nc + b.ni]; return k === 1 || (k === 2 && (p.halfL > 3 || q.halfL > 3)); };
const connOf = (car) => car.ai.piece.kind === 'conn' ? car.ai.piece : car.ai.next;
function clashes(node, car, conn) {
  for (const other of node.occ) if (other !== car) { const q = connOf(other); if (q && q.node === node && crosses(node, conn, q, car, other)) return true; }
  return false;
}
// a left turn waits for traffic coming the other way that will reach the junction within ~3 s
function oncoming(lane, conn, me) {
  const opp = lane.opp; if (!opp || !opp.head) return false;
  let n = 0; for (let car = opp.head; car && n < 3; car = car.ai.behind, n++) {
    const A = car.ai, q = A.next; if (!q || q.turn === 'left' || q.turn === 'u' || A.dwell > 0 || !crosses(lane.B, conn, q, me, car)) continue;
    if (exitRoom(car, q.to, lane.B) < car.halfL * 2 + 2) return false;   // stuck itself: turn in front of it
    if (opp.len - A.s - car.halfL < Math.max(3, A.v) * 2.8) return true;
  }
  return false;
}
const CAND = [];
const before = (p, q) => { const a = p.ai, b = q.ai, l = (a.next.turn === 'left' && a.wait < 14 ? 1 : 0) - (b.next.turn === 'left' && b.wait < 14 ? 1 : 0); return l ? l < 0 : a.wait !== b.wait ? a.wait > b.wait : p.id < q.id; };
function selectBoxes(dt) {
  for (const node of G.nodes) {
    const occ = node.occ; CAND.length = 0;
    for (const lane of node.inL) {
      const light = lane.head ? lightOf(lane) : '', green = light === 'green';
      let n = 0, last = false; for (let car = lane.head; car && n < 6; car = car.ai.behind, n++) {
        const A = car.ai, d = lane.len - A.s - car.halfL;
        if (last) { if (A.node === node) { vacate(node, car); A.node = null; } continue; }   // nobody keeps a place behind a car that has none
        if (d > 26) { last = true; continue; }
        if (d < 12) A.wait = f32(A.wait + dt);
        if (A.node === node) {   // reserved but the light changed while it can still stop, or it is held up short of the line: give it back
          if (d > 0.1 && ((!green && d > A.v * A.v / 7) || (A.v < 0.05 && A.blk > 3))) { vacate(node, car); A.node = null; } else continue;
        }
        last = true;
        if (!A.next || A.dwell > 0 || d > A.v * A.v / 4.4 + 5) continue;
        // every way out of here is full: after a while take any turn that has room (this is what dissolves a ring of full blocks)
        if (A.wait > 12 && green && exitRoom(car, A.next.to, node) < car.halfL * 2 + 2) for (const option of lane.next) if (exitRoom(car, option.to, node) >= car.halfL * 2 + 2) { A.next = option; break; }
        const amberLeft = light === 'amber' && A.next.turn === 'left' && d < 2.5 && A.wait > 3;
        if (!(green || amberLeft) || exitRoom(car, A.next.to, node) < car.halfL * 2 + 2) continue;
        if (A.next.turn === 'left' && green && A.wait < 14 && oncoming(lane, A.next, car)) continue;
        let i = CAND.length; CAND.push(car); while (i > 0 && before(car, CAND[i - 1])) { CAND[i] = CAND[i - 1]; i--; } CAND[i] = car;
        continue;
      }
    }
    if (!CAND.length) continue;
    // whoever has waited longest at a busy junction holds it: nobody crosses its path until it is through
    let hold = null; for (const car of CAND) if (car.ai.wait > 9 && (!hold || car.ai.wait > hold.ai.wait || (car.ai.wait === hold.ai.wait && car.id < hold.id))) hold = car;
    for (const car of CAND) {
      const A = car.ai, conn = A.next;
      if (occ.length >= 8 || clashes(node, car, conn) || (hold && hold !== car && hold.ai.node !== node && crosses(node, conn, hold.ai.next, car, hold)) || exitRoom(car, conn.to, node) < car.halfL * 2 + 2) continue;
      occ.push(car); A.node = node;
    }
  }
}
// ---------------------------------------------------------------- following, overtaking
// the nearest thing ahead that matters to this car: LG.g = bumper distance (m), LG.v = its speed along the lane, LG.st = the gap kept at
// rest, and BK = the nearest one worth going round (slow leader, stopped bus, a car or person left in the lane)
const LG = { g: 1e9, v: 0, st: 1.6 }, BK = { on: false, s: 0, hl: 0, lat: 0, hw: 0, v: 0, wait: 1, slow: 9 };
const follow = (g, v, st) => { if (g - st < LG.g - LG.st) { LG.g = g; LG.v = v; LG.st = st; } };
const LP = { x: 0, z: 0, dx: 0, dz: 1 };
let passNeed = 0;   // how far out the car has to go this time (canPass)
const SLOPE = 0.42;   // sideways metres per metre driven while pulling out
// will the car's own sideways move have cleared something at lateral lat (half width hw) by the time it gets there?
const clearBy = (car, A, g, v, lat, hw) => {
  const need = car.halfW + hw + 0.12; if (Math.abs(A.side - lat) >= need) return true;
  if (!A.pass || A.passW - lat < need) return false;
  const vr = Math.max(A.v, 4); return A.side + SLOPE * Math.max(0, g) * vr / Math.max(1, vr - v) >= lat + need - 0.1;
};
const block = (s, hl, lat, hw, v, wait, slow) => { if (!BK.on || s - hl < BK.s - BK.hl) { BK.on = true; BK.s = s; BK.hl = hl; BK.lat = lat; BK.hw = hw; BK.v = v; BK.wait = wait; BK.slow = slow; } };
function lookAhead(car, A, pc, remaining) {
  LG.g = 1e9; LG.v = 0; LG.st = 1.6; BK.on = false; passNeed = 0;
  const lane = pc.kind === 'lane';
  let L = A.ahead, n = 0;
  for (; L && n < 4; L = L.ai.ahead, n++) {
    const B = L.ai, g = B.s - A.s - car.halfL - L.halfL, lat = B.side || 0;
    if (lane && !B.pass && (B.dwell > 1.5 || B.v0 < 3.4)) block(B.s, L.halfL, lat, L.halfW, B.v, 0.8, 9);
    if (clearBy(car, A, g, B.v, lat, L.halfW)) continue;
    follow(g, B.v, 1.6); break;
  }
  if (!L && A.next) {
    // nobody left on this piece: the cars already on the turn, on the lane beyond it, and one that left by another turn but still hangs
    // back over the stop line
    const nx = A.next, t = nx.tail;
    if (t && t !== car) follow(remaining + t.ai.s - t.halfL - car.halfL, t.ai.v, 1.6);
    if (lane) {
      const e = nx.to && nx.to.tail; if (!t && e && e !== car) follow(remaining + nx.len + e.ai.s - e.halfL - car.halfL, e.ai.v, 1.6);
      for (const option of pc.next) { let q = option.tail; if (q && q !== car && option !== nx && q.ai.s - q.halfL < pc.B.fork[nx.ni * pc.B.nc + option.ni]) follow(remaining + q.ai.s - q.halfL - car.halfL, q.ai.v, 1.6); }
    } else if (pc.kind === 'conn') for (const option of pc.from.next) {   // still side by side with one that left the same lane another way
      if (option !== pc) for (let q = option.tail; q; q = q.ai.ahead) if (q.ai.s > A.s && q.ai.s - q.halfL < pc.node.fork[pc.ni * pc.node.nc + option.ni]) { follow(q.ai.s - q.halfL - A.s - car.halfL, q.ai.v, 1.6); break; }
    }
  }
  // somebody overtaking toward us on the other side of the road
  const twin = pc.twin; if (twin && twin.passN) for (let t = twin.head; t; t = t.ai.behind) {
    const B = t.ai; if (!(B.side > 0.5)) continue; const s = pc.len - B.s, g = s - A.s - car.halfL - t.halfL;
    if (g > -1 && 2 * pc.off - B.side - t.halfW < A.side + car.halfW + 0.1) follow(Math.max(0, g), 0, 3);
  }
  // obstacles in the way, measured from the shared lane position (never the local, shoved body)
  if (obN) {
    pieceAt(pc, A.s, LP); const hx = LP.dx, hz = LP.dz, y = car.y;
    for (let i = 0; i < obN; i++) {
      const rx = obX[i] - LP.x, rz = obZ[i] - LP.z, along = rx * hx + rz * hz;
      if (along < -2 || along > 32 || Math.abs(obY[i] - y) > 2.2) continue;
      const cs = Math.abs(obS[i] * hx + obC[i] * hz), sn = Math.abs(obS[i] * hz - obC[i] * hx), hl = obL[i] * cs + obW[i] * sn, hw = obL[i] * sn + obW[i] * cs, lat = rx * hz - rz * hx;
      if (along + hl < -car.halfL * 0.5 || Math.abs(lat - A.side) > car.halfW + hw + 3) continue;
      const g = along - hl - car.halfL, v = obV[i] * (obS[i] * hx + obC[i] * hz), slow = Math.abs(v) < 1;
      if (Math.abs(lat) >= car.halfW + hw - 0.08 && !A.pass && A.side < 0.2) continue;   // parked at the kerb: not in the lane
      if (slow && along > 0) block(A.s + along, hl, lat, hw, 0, obP[i] ? 3.5 : 1.6, 5.5);
      if (along <= 0 || clearBy(car, A, g, v, lat, hw)) continue;
      follow(g, Math.max(0, v), slow ? AF.clamp((lat + hw + car.halfW) / SLOPE + 0.4, 3, 8.5) : 2);   // far enough back to swing out round it
    }
  }
}
// may this car pull out round BK now? Everything it needs to know is shared state (lanes, reservations, obstacles)
function canPass(car, A, pc) {
  let need = BK.lat + BK.hw + car.halfW + 0.38, end = BK.s + BK.hl + car.halfL + 1.2;
  if (obN) {   // everything else standing where it would drive: round that as well, in one go
    pieceAt(pc, A.s, LP); const hx = LP.dx, hz = LP.dz; let clear = false;
    for (let round = 0; round < 4 && !clear; round++) {
      clear = true;
      for (let i = 0; i < obN; i++) {
        const rx = obX[i] - LP.x, rz = obZ[i] - LP.z, along = rx * hx + rz * hz, lat = rx * hz - rz * hx, cs = Math.abs(obS[i] * hx + obC[i] * hz), sn = Math.abs(obS[i] * hz - obC[i] * hx), r = obL[i] * cs + obW[i] * sn, w = obL[i] * sn + obW[i] * cs;
        const vo = obV[i] * (obS[i] * hx + obC[i] * hz); if (along < -4 || A.s + along - r - Math.max(0, -vo) * 6 > end || Math.abs(obY[i] - car.y) > 2.2 || Math.abs(lat - need) >= car.halfW + w + 0.15) continue;
        if (Math.abs(vo) > 1 || along <= 0) return false;
        need = Math.max(need + 0.05, lat + w + car.halfW + 0.38); end = Math.max(end, A.s + along + r + car.halfL + 1.2); clear = false;
      }
    }
    if (!clear) return false;
  }
  if (need < 0.05 || !pc.twin || need > 2 * pc.off + 0.4) return false;
  passNeed = need;
  const vp = Math.max(4, Math.min(A.v0, BK.slow) * 0.85), run = need / SLOPE; if (BK.v > 0) end += BK.v * (end - A.s) / Math.max(1.5, vp - BK.v);
  if (end + run * 0.7 > pc.len - car.halfL - 1 && (BK.v > 0 || A.blk < 5 || end > pc.len + 6)) return false;
  // still room to swing out in front of it?
  if (BK.v < 0.5 && (BK.s - BK.hl - A.s - car.halfL) * SLOPE < need - A.side - 0.35) return false;
  const T = (end + run - A.s) / vp + 0.6;
  if (need + car.halfW + 0.2 > 2 * pc.off - 0.95) {   // into the oncoming lane: it has to be empty for as long as this takes
    for (let t = pc.twin.head; t; t = t.ai.behind) { const p = pc.len - t.ai.s; if (p > A.s - 5 && p - t.halfL - (t.ai.dwell > T ? 0 : t.ai.v * (A.blk > 8 ? 0.6 : 1.3) + t.ai.v * t.ai.v / 5) < end + 2.5) return false; }   // those further off see it coming and hold back
    if (end + 14 > pc.len) { for (const c of pc.B.occ) { const q = connOf(c); if (q && q.to === pc.twin) return false; } }
  }
  if (pc.twin.passN) return false;
  A.pass = f32(end); A.passW = f32(need); return true;
}
// a car nothing can free any more (its road is walled off): once no player is near it, it starts again on an empty stretch picked by the
// shared clock, so every client moves the same car to the same place
function reseed(car) {
  const A = car.ai; pieceAt(A.piece, A.s, LP);
  for (let i = 0; i < obN; i++) if ((i < players || obV[i]) && (obX[i] - LP.x) * (obX[i] - LP.x) + (obZ[i] - LP.z) * (obZ[i] - LP.z) < 14400) return;
  const k = Math.round(simW / PERIOD);
  for (let n = 0; n < 12; n++) {
    const lane = G.lanes[Math.floor(AF.whash(car.id, k, 60 + n) * G.lanes.length)]; if (lane === A.piece || lane.len < 30 || lane.head) continue;
    pieceAt(lane, lane.len * 0.5, LP); let near = false; for (let i = 0; i < obN && !near; i++) if ((obX[i] - LP.x) * (obX[i] - LP.x) + (obZ[i] - LP.z) * (obZ[i] - LP.z) < 14400) near = true;
    if (near) continue;
    unlink(car); if (A.node) { vacate(A.node, car); A.node = null; }
    A.piece = lane; A.s = f32(lane.len * 0.5); A.v = A.side = A.pass = A.passW = A.blk = A.still = A.wait = A.dwell = 0; A.served = -1; A.next = pickNext(lane, car); enqueue(car);
    A.offsetX = A.offsetZ = 0; pieceAt(lane, A.s, LP); car.x = car.prevX = LP.x; car.z = car.prevZ = LP.z; car.y = car.prevY = AF.surfaceBelow(car.x, car.z, car.y + 2.5, 6); VV.reseeds = (VV.reseeds || 0) + 1; return;
  }
}
const ACC = 2.6, DEC = 3.2, HEAD_T = 1.05;
const v0stop = (v) => v * v / 9;   // metres a hard stop takes
const stopV = (g, b) => Math.sqrt(2 * b * Math.max(0, g));   // the speed from which a car stops within g metres at b m/s2
function aiStep(car, dt) {
  const A = car.ai; let pc = A.piece, remaining = pc.len - A.s, changed = false, cap = A.v0, held = false;
  const lane = pc.kind === 'lane';
  if (A.pushT > 0) A.pushT = Math.max(0, A.pushT - dt);   // a shove only moves the body (offset below), never the shared lane state
  lookAhead(car, A, pc, remaining);
  // --- speed limits: the turn ahead, the stop line without a reservation, a stop to serve, the end of a dead road
  if (pc.kind === 'conn') cap = Math.min(cap, pc.turnV);
  else if (A.next && lane) {
    cap = Math.min(cap, Math.sqrt(A.next.turnV * A.next.turnV + 4.4 * Math.max(0, remaining - 1)));
    if (A.node !== pc.B) { const g = remaining - car.halfL - 0.3; cap = Math.min(cap, stopV(g, DEC)); held = g < 1; }
  }
  if (!A.next) cap = Math.min(cap, stopV(remaining, DEC));
  // someone the other way has waited long enough behind an obstruction: hold back beside it and let them come round
  if (lane && pc.claim) { const g = pc.claim - A.s - car.halfL; if (g > -0.5 && g > v0stop(A.v) - 1) { cap = Math.min(cap, stopV(g, DEC)); held = held || g < 1.5; } }
  A.cd = f32(Math.max(0, (A.cd || 0) - dt));
  if (A.dwell > 0) { A.dwell = f32(Math.max(0, A.dwell - dt)); cap = 0; held = true; }
  else for (let index = 0; index < (pc.stops?.length || 0); index++) {
    const stop = pc.stops[index]; if (index === A.served || stop.s < A.s - 0.1 || (stop.kind === 'bus' && car.type.id !== 'bus') || (stop.kind === 'cab' && (!(car.simCab || (car.dayType || car.type).cab) || A.cd > 0 || stop.target.cd > VV.clockT))) continue;
    cap = Math.min(cap, stopV(stop.s - A.s, 2.4));
    if (stop.s - A.s < 0.3 && A.v < 0.9) { A.dwell = stop.dwell; A.served = index; A.cd = stop.kind === 'cab' ? 80 : 0; if (stop.kind === 'cab') { stop.target.cd = VV.clockT + 30; riders(car, stop.target); } else if (stop.kind === 'bus') riders(car); } break;
  }
  // --- going round something slow
  if (A.pass && (A.s > A.pass || !lane)) A.pass = A.passW = 0;
  if (A.pass) cap = Math.min(cap, BK.on ? Math.max(BK.slow, 5.5) : 9);
  else if (lane && BK.on && BK.v < A.v0 * 0.5 && BK.s - BK.hl - A.s - car.halfL < 13) { A.blk = f32((A.blk || 0) + dt); if (A.blk > BK.wait && A.node !== pc.B) canPass(car, A, pc); }
  else if (A.blk) A.blk = f32(Math.max(0, A.blk - dt * 2));
  // --- accelerate toward the limit, ease off behind whatever is ahead (IDM), never harder than an emergency stop
  const v = A.v, vc = v / Math.max(0.5, cap); let acc = ACC * Math.max(0, 1 - vc * vc * 0.6);
  if (LG.g < 1e8) {
    const g = Math.max(0.05, LG.g - LG.st + 0.4), want = 0.4 + Math.max(0, v * HEAD_T + v * (v - LG.v) / 5.8);
    acc = Math.min(acc, ACC * (1 - (want / g) * (want / g))); if (LG.g < LG.st) acc = Math.min(acc, -DEC);
  }
  A.v = f32(Math.max(0, Math.min(v + Math.max(-7, acc) * dt, Math.max(cap, v - 7 * dt))));
  let room = LG.g < 1e8 ? Math.max(0, LG.g - 0.5) : 1e9; if (lane && A.next && A.node !== pc.B) room = Math.min(room, Math.max(0, remaining - car.halfL - 0.25)); if (!A.next) room = Math.min(room, Math.max(0, remaining));
  let travel = Math.min(A.v * dt, room); if (travel < A.v * dt) A.v = f32(travel / dt);
  // boxed in right behind something left in the lane: back up until there is room to swing out (and whoever is behind makes way)
  A.rev = false;
  if (lane && travel < 1e-3 && !A.pass && A.node !== pc.B && A.dwell <= 0) {
    const L = A.ahead, tight = BK.on && BK.v < 0.5 && A.blk > 3 && (BK.s - BK.hl - A.s - car.halfL) * SLOPE < Math.max(passNeed, BK.lat + BK.hw + car.halfW + 0.38) + 0.07 - (A.side || 0) - 0.35;
    if (tight || (L && L.ai.rev && L.ai.s - A.s - car.halfL - L.halfL < 2.4)) {
      A.rev = true; const B = A.behind, back = B ? A.s - B.ai.s - car.halfL - B.halfL - 0.7 : A.s - car.halfL - 0.5;
      travel = -Math.min(0.9 * dt, Math.max(0, back));
    }
  }
  A.s = f32(A.s + travel); car.v = dt > 0 ? travel / dt : A.v;
  if (car.v > 0.2 || car.v < -0.05 || held || (A.ahead && A.ahead.ai.s - A.s < 9)) A.still = 0; else A.still = f32((A.still || 0) + dt);
  if (A.still > 75 || A.wait > 150) { A.still = 45; A.wait = Math.min(A.wait, 120); reseed(car); pc = A.piece; }
  // sideways: only while rolling, back to the lane once past
  const target = A.pass ? A.passW : 0, side0 = A.side || 0; let slope = 0;
  if (target !== side0 && travel > 0) { const step = SLOPE * travel; A.side = f32(target > side0 ? Math.min(target, side0 + step) : Math.max(target, side0 - step)); slope = travel > 1e-3 ? (A.side - side0) / travel : 0; }
  while (A.next && A.s >= pc.len) {
    unlink(car); A.s = f32(A.s - pc.len); pc = A.piece = A.next; A.next = pickNext(pc, car); A.served = -1; A.wait = 0; A.pass = A.passW = 0; enqueue(car); changed = true;
  }
  // the reservation lasts through the turn, until the rear clears the entrance of the lane beyond
  if (A.node && pc.kind === 'lane' && pc.A === A.node && A.s > Math.min(car.halfL + 1, pc.len - car.halfL - 0.4)) { vacate(A.node, car); A.node = null; }
  A.turn = pc.kind === 'conn' ? (pc.turn === 'left' || pc.turn === 'u' ? 1 : pc.turn === 'right' ? -1 : 0) : A.pass ? 1 : A.next && pc.kind === 'lane' && pc.len - A.s < 24 ? (A.next.turn === 'left' ? 1 : A.next.turn === 'right' ? -1 : 0) : 0;
  place(car, A, pc, slope, travel, changed, dt);
}
// the body: both axles on the path (it turns through a bend instead of snapping from chord to chord), beside the lane while passing
const AX = { x: 0, z: 0, dx: 0, dz: 1 };
function place(car, A, pc, slope, travel, changed, dt) {
  pieceAt(pc, A.s, PP); const side = A.side || 0, near = car.renderNear;
  let x = PP.x, z = PP.z, dx = PP.dx, dz = PP.dz;
  if (near && pc.pts.length > 4) {
    const h = car.wheelbase * 0.5, loop = pc.next[0] === pc, f = A.s + h, r = A.s - h;
    if (loop || (f <= pc.len && r >= 0)) {
      pieceAt(pc, loop && f > pc.len ? f - pc.len : f, AX); const fx = AX.x, fz = AX.z; pieceAt(pc, loop && r < 0 ? r + pc.len : r, AX);
      const ex = fx - AX.x, ez = fz - AX.z, el = Math.sqrt(ex * ex + ez * ez); if (el > 0.5) { x = (fx + AX.x) / 2; z = (fz + AX.z) / 2; dx = ex / el; dz = ez / el; }
    }
  }
  const yaw = Math.atan2(dx, dz) + Math.atan(slope) * 0.8, turn = AF.angDiff(car.yaw, yaw);
  x += PP.dz * side; z -= PP.dx * side;
  car.steer = AF.clamp((car.steer || 0) * 0.5 + 0.5 * Math.atan((car.wheelbase || 2.5) * turn / Math.max(0.1, travel)), -0.6, 0.6); car.yaw = yaw;
  if (Math.abs(A.offsetX || 0) + Math.abs(A.offsetZ || 0) > 0.01) { const decay = Math.exp(-dt * 0.75), ox = x + A.offsetX * decay, oz = z + A.offsetZ * decay; if (!VV.worldHits(car, ox, oz, yaw)) { car.x = ox; car.z = oz; } A.offsetX = car.x - x; A.offsetZ = car.z - z; }
  else { car.x = x; car.z = z; }
  VV.stepPush(car, dt);
  const R = pc.route;
  if (R && R.yAt) {
    car.y = R.yAt(car.x, car.z);
    if (near) { const h = car.wheelbase * 0.5, a = R.yAt(car.x + dx * h, car.z + dz * h), b = R.yAt(car.x - dx * h, car.z - dz * h); if (Number.isFinite(a + b)) car.pitch += (Math.atan2(b - a, h * 2) - car.pitch) * 0.35; }
  } else if (changed) car.y = AF.surfaceBelow(car.x, car.z, car.y + 2.5, 6);
  else if (near && (frame + car.id) % 4 === 0) car.y += (AF.surfaceBelow(car.x, car.z, car.y + 1.2, 2.5) - car.y) * 0.5;
}
function riders(car, stop) {
  const walkers = AF.rail?.walkers, cam = AF.camera.position; if (!walkers?.spawn || (car.x - cam.x) ** 2 + (car.z - cam.z) ** 2 > 62500) return;
  const hx = Math.sin(car.yaw), hz = Math.cos(car.yaw), lateral = car.halfW + 1.8;
  const along = stop ? -0.4 : -car.halfL + 0.5, count = 1 + (rnd() < (stop ? 0.4 : 0.5) ? 1 : 0);
  for (let index = 0; index < count; index++) walkers.spawn(car.x + hx * along - hz * (car.halfW - 0.3), car.z + hz * along + hx * (car.halfW - 0.3), car.yaw, { y: car.y + (stop ? 0.3 : 0.45), path: [car.x + hx * (along - index * 0.6) - hz * lateral, car.z + hz * (along - index * 0.6) + hx * lateral, stop ? stop.x : car.x + hx * (12 + rnd() * 14) - hz * lateral, stop ? stop.z : car.z + hz * (12 + rnd() * 14) + hx * lateral, stop ? stop.ix : car.x + hx * 26 - hz * lateral, stop ? stop.iz : car.z + hz * 26 + hx * lateral], wait: 0.8 + index * 1.3, onEnd: walkers.off });
  if (!stop && rnd() < 0.55) walkers.spawn(car.x - hx * (car.halfL + 9) - hz * lateral, car.z - hz * (car.halfL + 9) + hx * lateral, car.yaw, { path: [car.x + hx * along - hz * (car.halfW + 1), car.z + hz * along + hx * (car.halfW + 1), car.x + hx * along - hz * (car.halfW - 0.6), car.z + hz * along + hx * (car.halfW - 0.6)], v: 2.6, wait: 1.5, onEnd: walkers.off });
}
VV.clockT = 0; VV.aiStep = aiStep; VV.trafficDebug = { exitRoom, clashes, oncoming, lightOf, connOf };   // for the soak harness
// ---------------------------------------------------------------- the shared fleet (01-core world clock)
// Every AI car steps at a fixed 15 Hz on W, every step, wherever the viewer is, with seeded turns and only obstacles every client
// agrees on, so co-op players drive through the same traffic. A guest takes the host's fleet on joining (trafficSave / trafficLoad),
// compares a checksum every 2 s (79-net pongs) and asks for the fleet again if it ever drifts (80-coop).
let simK = -1, simW = 0, manualT = 0;
const CHK = new Map();
const checksum = () => { let h = 0x811c9dc5; for (const car of VV.ai) { const A = car.ai; if (!A || car.active === false) continue; h = Math.imul(h ^ (car.id * 4099 + A.piece.id), 16777619) + Math.round(A.s * 4) | 0; } return h >>> 0; };
function stepAll(t) {
  simW = t; VV.clockT = t; frame++;
  if (Math.round(t / PERIOD) % 45 === 0) VV.nightCabs(t);
  rebuild(); selectBoxes(PERIOD);
  const cam = AF.camera.position;
  for (const car of VV.ai) { if (!car.ai || car.active === false) continue; car.prevX = car.x; car.prevY = car.y; car.prevZ = car.z; car.prevYaw = car.yaw; car.renderNear = (car.x - cam.x) ** 2 + (car.z - cam.z) ** 2 <= 57600; aiStep(car, PERIOD); }
  for (const car of VV.cars) if (!car.ai && !car.player && car.pushLife > 0) VV.stepPush(car, PERIOD);
  if (simK % 30 === 0) { CHK.set(simK, checksum()); VV.lastChk = { k: simK, c: CHK.get(simK) }; if (CHK.size > 16) CHK.delete(CHK.keys().next().value); }
}
VV.trafficChk = (k) => CHK.get(k);
VV.simTraffic = (dt, W) => {
  if (W === undefined) {   // harnesses: step on dt, lights on AF.clock.w
    manualT += dt; while (manualT >= PERIOD - 1e-9) { manualT -= PERIOD; stepAll(AF.clock.w); }
    VV.renderAlpha = AF.clamp(manualT / PERIOD, 0, 1); return;
  }
  const K = Math.floor(W / PERIOD);
  // a clock nudged back a little (co-op offset refinement) just waits for W to catch up: re-labelling the steps would put this
  // client's fleet a step out from everyone else's
  if (simK < 0 || Math.abs(K - simK) > 900) { if (simK >= 0 && VV.onTrafficJump) VV.onTrafficJump(); simK = K - 1; }
  // at most 12 steps a frame: a longer stall is caught up over the next frames, never dropped (dropping would put this client's
  // fleet steps behind everyone else's); a minute or more away (a background tab) starts over and co-op asks the host
  for (let n = 0; simK < K && n < 12; n++) { simK++; stepAll(simK * PERIOD); }
  VV.renderAlpha = simK > K ? 1 : AF.clamp(W / PERIOD - K, 0, 1);
};
// the whole fleet's shared state (+ the junction reservations and cab stands), as base64 for a reliable message. Lossless (the
// continuous values are float32 in the simulation itself) so the guest then steps bit-identically; fields at their usual value are left
// out: ~18 bytes a cruising car.
const SF_NEXT = 1, SF_V = 2, SF_WAIT = 4, SF_DWELL = 8, SF_CD = 16, SF_SIDE = 32, SF_PASS = 64, SF_BLK = 128, SF_REV = 256;
VV.trafficSave = () => {
  const L = VV.ai.filter((c) => c.ai && c.active !== false), drops = VV.cabDrops || []; let nOcc = 0; for (const n of G.nodes) nOcc += n.occ.length;
  const b = new DataView(new ArrayBuffer(12 + L.length * 56 + nOcc * 4 + drops.length * 8)); let o = 0;
  const f = (v) => { b.setFloat32(o, v, true); o += 4; }, u16 = (v) => { b.setUint16(o, v, true); o += 2; };
  b.setUint32(o, Math.max(0, simK) >>> 0, true); o += 4; u16(L.length); u16(nOcc); u16(drops.length); u16(0);
  for (const c of L) {
    const A = c.ai, fl = (A.next ? SF_NEXT : 0) | (A.v ? SF_V : 0) | (A.wait ? SF_WAIT : 0) | (A.dwell ? SF_DWELL : 0) | (A.cd ? SF_CD : 0) | (A.side ? SF_SIDE : 0) | (A.pass ? SF_PASS : 0) | (A.blk || A.still ? SF_BLK : 0) | (A.rev ? SF_REV : 0);
    u16(c.id); u16(A.piece.id); f(A.s); u16(fl); b.setInt16(o, A.served, true); o += 2; u16((A.turns || 0) & 0xffff);
    if (fl & SF_NEXT) u16(A.next.id);
    if (fl & SF_V) f(A.v);
    if (fl & SF_WAIT) f(A.wait);
    if (fl & SF_DWELL) f(A.dwell);
    if (fl & SF_CD) f(A.cd);
    if (fl & SF_SIDE) f(A.side);
    if (fl & SF_PASS) { f(A.pass); f(A.passW); }
    if (fl & SF_BLK) { f(A.blk || 0); f(A.still || 0); }
  }
  G.nodes.forEach((n, i) => { for (const c of n.occ) { u16(i); u16(c.id); } });
  for (const d of drops) { b.setFloat64(o, d.cd || 0, true); o += 8; }
  let s = ''; const u8 = new Uint8Array(b.buffer, 0, o); for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s);
};
VV.trafficLoad = (b64) => {
  let b; try { const s = atob(String(b64)); const u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); b = new DataView(u8.buffer); } catch (e) { return false; }
  if (b.byteLength < 12) return false;
  let o = 0; const f = () => { const v = b.getFloat32(o, true); o += 4; return v; }, u16 = () => { const v = b.getUint16(o, true); o += 2; return v; };
  const k = b.getUint32(o, true); o += 4; const n = u16(), no = u16(), nd = u16(); u16();
  // read and check everything first: a short or malformed message leaves the local fleet alone
  const cars = [], res = [], cds = [];
  try {
    for (let i = 0; i < n; i++) {
      const r = { id: u16(), pc: u16(), s: f(), f: 0, served: -1, turns: 0, next: -1, v: 0, wait: 0, dwell: 0, cd: 0, side: 0, pass: 0, passW: 0, blk: 0, still: 0 }; r.f = u16(); r.served = b.getInt16(o, true); o += 2; r.turns = u16();
      if (r.f & SF_NEXT) r.next = u16();
      if (r.f & SF_V) r.v = f();
      if (r.f & SF_WAIT) r.wait = f();
      if (r.f & SF_DWELL) r.dwell = f();
      if (r.f & SF_CD) r.cd = f();
      if (r.f & SF_SIDE) r.side = f();
      if (r.f & SF_PASS) { r.pass = f(); r.passW = f(); }
      if (r.f & SF_BLK) { r.blk = f(); r.still = f(); }
      if (![r.s, r.v, r.wait, r.dwell, r.cd, r.side, r.pass, r.passW, r.blk, r.still].every(Number.isFinite)) return false;
      cars.push(r);
    }
    for (let i = 0; i < no; i++) res.push([u16(), u16()]);
    for (let i = 0; i < nd; i++, o += 8) cds.push(b.getFloat64(o, true));
  } catch (e) { return false; }
  const byId = new Map(); for (const c of VV.ai) byId.set(c.id, c);
  for (const c of VV.ai) if (c.ai) unlink(c);
  const seen = new Set();
  for (const r of cars) {
    const c = byId.get(r.id), pc = G.pieces[r.pc]; if (!c || !c.ai || !pc) continue;
    const A = c.ai, x0 = c.x, z0 = c.z;
    A.piece = pc; A.next = r.next >= 0 ? G.pieces[r.next] || null : null; A.s = r.s; A.v = r.v; A.wait = r.wait; A.dwell = r.dwell; A.side = r.side; A.pass = r.pass; A.passW = r.passW; A.blk = r.blk; A.still = r.still; A.rev = !!(r.f & SF_REV);
    A.served = r.served; A.cd = r.cd; A.turns = r.turns; A.node = null; c.active = true; seen.add(c);
    // slide into the shared place rather than jump (the lane offset eases out)
    pieceAt(pc, A.s, PP); const px = PP.x + PP.dz * A.side, pz = PP.z - PP.dx * A.side, ex = x0 - px, ez = z0 - pz; if (ex * ex + ez * ez < 900) { A.offsetX = ex; A.offsetZ = ez; } else { A.offsetX = A.offsetZ = 0; c.x = px; c.z = pz; c.prevX = c.x; c.prevZ = c.z; }
  }
  for (const p of G.nodes) p.occ.length = 0;
  for (const [ni, id] of res) { const p = G.nodes[ni], c = byId.get(id); if (p && c && c.ai && seen.has(c)) { p.occ.push(c); c.ai.node = p; } }
  const drops = VV.cabDrops || []; cds.forEach((cd, i) => { if (drops[i] && Number.isFinite(cd)) drops[i].cd = cd; });
  // cars the host no longer has in traffic (driven off, wrecked) park where they are
  for (const c of VV.ai.slice()) if (c.ai && !seen.has(c)) { VV.detachTraffic(c); const i = VV.ai.indexOf(c); if (i >= 0) VV.ai.splice(i, 1); c.ai = null; c.parked = true; c.v = 0; if (VV.placeMesh) VV.placeMesh(c); }
  rebuild(); simK = k; if (VV.nightCabs) VV.nightCabs(Math.floor(k / 45) * 45 * PERIOD); return true;
};
VV.buildTraffic = () => {
  const initial = VV.ai.length;
  buildGraph(); const spawnRnd = AF.rng(777), lanes = G.lanes.filter(lane => lane.len > 20), types = ['taxi', 'sedan', 'bus', 'coupe', 'gullcab', 'stream', 'milk', 'sedan', 'wagon', 'police', 'taxi', 'sedan', 'beaconcab', 'icecream', 'sedan', 'mail', 'coupe', 'taxi', 'laundry', 'stream', 'pickup', 'convertible', 'sedan', 'bus', 'gullcab', 'wagon', 'sedan', 'taxi', 'coupe', 'sedan', 'cord', 'duesy', 'speedster'], cumulative = []; let total = 0, tries = 0, horses = 0, bikes = 0;
  for (const lane of lanes) cumulative.push(total += lane.len * (/Grand|Meridian/.test(lane.name) ? 6 : /Park Row|Harbour Boulevard/.test(lane.name) ? 4 : /Terminal|Lantern|Broad|Charter|Bay/.test(lane.name) ? 1.4 : 1));
  while (VV.ai.length < initial + (VV.AI_N || 150) && tries++ < 6000) {
    const roll = spawnRnd() * total; let index = 0; while (cumulative[index] < roll) index++;
    const lane = lanes[index], s = 6 + spawnRnd() * Math.max(0, lane.len - 12); pieceAt(lane, s, PP); if (VV.cars.some(car => Math.hypot(car.x - PP.x, car.z - PP.z) < car.halfL + 6)) continue;
    const cityIndex = VV.ai.length - initial, tid = cityIndex % 29 === 11 && bikes < 2 ? 'sidecar' : cityIndex % 23 === 5 && horses < 3 && !/Grand|Meridian/.test(lane.name) ? (horses === 1 ? 'icecart' : 'dairycart') : types[cityIndex % types.length];
    const type = VV.TYPES.find(type => type.id === tid), car = VV.makeCar(type.id, VV.pickPaint(type, spawnRnd), PP.x, PP.z, Math.atan2(PP.dx, PP.dz)); attach(car, lane, s, type.horse ? 3.4 : type.big ? 8 : 8.5 + spawnRnd() * 3.5); car.driver = type.kind === 'bike' ? -1 : Math.floor(spawnRnd() * 3); if (type.horse) horses++; if (type.kind === 'bike') bikes++;
  }
};
VV.addRoute = (name, points, { count = 3, loop = true, types = ['sedan', 'taxi'], stops = [], activeRadius = 240, yAt = null } = {}) => {
  if (points.length < 2 || !types.length || types.some(tid => !VV.TYPES.some(type => type.id === tid)) || !Number.isFinite(activeRadius) || activeRadius < 0 || !Number.isFinite(count)) throw new Error('Invalid traffic route');
  const pts = []; let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const point of points) { const x = point[0] ?? point.x, z = point[1] ?? point.z; if (!Number.isFinite(x) || !Number.isFinite(z)) throw new Error('Invalid traffic route point'); if (pts.length && pts[pts.length - 2] === x && pts[pts.length - 1] === z) continue; pts.push(x, z); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  if (pts.length < 4 || stops.some(stop => !Number.isFinite(stop.s) || !Number.isFinite(stop.dwell) || stop.s < 0 || stop.dwell < 0)) throw new Error('Invalid traffic route stops or length');
  if (loop && (pts[0] !== pts[pts.length - 2] || pts[1] !== pts[pts.length - 1])) pts.push(pts[0], pts[1]);
  const route = { name, cars: [], x: 0, z: 0, minX, maxX, minZ, maxZ, activeRadius, loop, yAt }, pc = piece(pts, { kind: 'route', route, name, stops: stops.map(stop => ({ s: stop.s, dwell: stop.dwell, kind: 'route' })).sort((first, second) => first.s - second.s) }); if (loop) pc.next.push(pc);
  for (const point of points) { route.x += (point[0] ?? point.x) / points.length; route.z += (point[1] ?? point.z) / points.length; } count = Math.min(Math.max(0, count | 0), Math.floor(pc.len / 14));
  for (let index = 0; index < count; index++) { const s = (index + 0.5) * pc.len / count; pieceAt(pc, s, PP); const type = VV.TYPES.find(type => type.id === types[index % types.length]); if (!type) throw new Error('Unknown traffic route vehicle'); const car = VV.makeCar(type.id, 0, PP.x, PP.z, Math.atan2(PP.dx, PP.dz)); attach(car, pc, s, type.horse ? 3.4 : 8); if (yAt) car.y = yAt(car.x, car.z); car.driver = type.kind === 'bike' ? -1 : index % 3; route.cars.push(car); }
  route.piece = pc; routes.push(route); return route;
};
function crossingCase(check) {
  const node = G.nodes.find(node => Math.abs(node.x) < 0.01 && Math.abs(node.z + 80) < 0.01), lane = node?.inL.find(lane => lane.axis === 'z'), conn = lane?.next.find(conn => conn.to.axis === 'x');
  if (!conn || !node.light) return { ok: false, info: 'missing Grand/Charter turn or signal' };
  const cars = VV.cars, ai = VV.ai, clock = AF.clock.w, owners = G.nodes.map(node => node.occ), source = cars.find(car => car.type.id === 'sedan');
  const car = Object.assign({}, source, { id: -1, interact: null, player: false, pushLife: 0, y: 0, v: 0 });
  try {
    VV.cars = [car]; VV.ai = []; for (const point of G.nodes) point.occ = [];
    attach(car, lane, lane.len - car.halfL - 0.35, 8); car.ai.next = conn;
    return check(car, lane, conn, node);
  } finally { VV.cars = cars; VV.ai = ai; AF.clock.w = clock; G.nodes.forEach((node, index) => { node.occ = owners[index]; }); rebuild(); }
}
AF.test('traffic: Grand/Charter interior crossing permits a turn', () => crossingCase((car, lane, conn, node) => {
  AF.clock.w = (lane.axis === 'x' ? 2 : 16) - node.light.off;
  VV.simTraffic(PERIOD);
  const reserved = car.ai.piece === lane && node.occ.includes(car);
  for (let index = 0; index < 300 && node.occ.includes(car); index++) VV.simTraffic(1 / 30);
  return { ok: reserved && car.ai.piece === conn.to && car.ai.s > car.halfL && !node.occ.length, info: `reserved ${reserved}, ${conn.turn}, reached ${car.ai.piece.name || car.ai.piece.kind}` };
}));
AF.test('traffic: red stops the car and green releases it', () => crossingCase((car, lane, conn, node) => {
  AF.clock.w = (lane.axis === 'x' ? 16 : 2) - node.light.off; const start = car.ai.s;
  for (let index = 0; index < 90; index++) VV.simTraffic(1 / 30);
  const stopped = car.ai.piece === lane && car.ai.s - start < 0.1 && car.v < 0.1;
  AF.clock.w = (lane.axis === 'x' ? 2 : 16) - node.light.off;
  for (let index = 0; index < 300 && car.ai.piece === lane; index++) VV.simTraffic(1 / 30);
  return { ok: stopped && car.ai.piece !== lane, info: `red stopped ${stopped}, green entered ${car.ai.piece !== lane}` };
}));
// drive the shared fleet for a while with nobody watching (the clock runs on during the test and is put back)
const soak = (seconds, each) => { const clock = AF.clock.w, cam = AF.camera.position, cx = cam.x; cam.x = 9000; try { for (let i = 0, n = Math.round(seconds / PERIOD); i < n; i++) { AF.clock.w += PERIOD; VV.simTraffic(PERIOD); if (each) each(i); } } finally { AF.clock.w = clock; cam.x = cx; } };
AF.test('traffic: ten minutes keep flowing (no gridlock, nobody stuck, junction reservations never clash)', () => {
  let speed = 0, n = 0, worstWait = 0, worstStill = 0, clash = 0, who = '';
  soak(600, (i) => {
    if (i % 15) return;
    for (const car of VV.ai) { if (car.active === false) continue; speed += Math.abs(car.v); n++; worstWait = Math.max(worstWait, car.ai.wait); if (car.ai.still > worstStill) { worstStill = car.ai.still; const A = car.ai; who = `${car.type.id} on ${A.piece.name || A.piece.kind} s ${A.s.toFixed(1)}/${A.piece.len.toFixed(0)} side ${A.side.toFixed(1)} held ${A.blk.toFixed(0)} s at ${car.x.toFixed(0)},${car.z.toFixed(0)}; obstacles ${Array.from({ length: obN }, (q, i) => (Math.hypot(obX[i] - car.x, obZ[i] - car.z) < 25 ? obX[i].toFixed(1) + ',' + obZ[i].toFixed(1) + (obP[i] ? 'p' : 'c') : '')).filter(Boolean).join(' ')}`; } }
    for (const node of G.nodes) for (const a of node.occ) for (const b of node.occ) if (a !== b && connOf(a) && connOf(b) && connOf(a).node === node && connOf(b).node === node && crosses(node, connOf(a), connOf(b), a, b)) clash++;
  });
  const mean = speed / n; return { ok: mean > 4 && worstWait < 140 && worstStill < 60 && !clash, info: `mean ${mean.toFixed(2)} m/s, longest wait at a line ${worstWait.toFixed(0)} s, longest standstill ${worstStill.toFixed(0)} s (${who}), clashes ${clash}` };
});
AF.test('traffic: a car left in the lane is driven round, one at the kerb holds nobody up', () => {
  const lane = G.lanes.find((l) => l.name === 'Bay Street' && l.len > 50 && l.twin), at = { x: 0, z: 0, dx: 0, dz: 1 }; if (!lane) return { ok: false, info: 'no lane' };
  const made = [], drop = (s, side) => { pieceAt(lane, s, at); const c = VV.makeCar('sedan', 0, at.x + at.dz * side, at.z - at.dx * side, Math.atan2(at.dx, at.dz)); c.moved = true; made.push(c); return c; };
  try {
    const passed = new Set(), before = new Set(); let stuck = 0; drop(lane.len * 0.5, 0); drop(lane.len * 0.25, -1.75);
    soak(240, () => { for (let c = lane.head; c; c = c.ai.behind) { if (c.ai.s < lane.len * 0.4) before.add(c); else if (c.ai.s > lane.len * 0.68 && before.has(c)) passed.add(c); stuck = Math.max(stuck, c.ai.blk); } });
    return { ok: passed.size >= 2 && stuck < 45, info: `${passed.size} cars went round it in 4 min, longest hold-up ${stuck.toFixed(0)} s` };
  } finally { for (const c of made) VV.removeCar(c); }
});
AF.test('traffic: a joining guest continues from the saved fleet bit for bit', () => {
  soak(20); const save = VV.trafficSave(), clock = AF.clock.w; let a, b;
  try { soak(60); a = VV.trafficSave(); const ok = VV.trafficLoad(save), same = VV.trafficSave() === save; AF.clock.w = clock; soak(60); b = VV.trafficSave(); return { ok: ok && same && a.slice(16) === b.slice(16) && save.length < 7500, info: `reload identical ${same}, 60 s later identical ${a.slice(16) === b.slice(16)}, ${save.length} characters` }; } finally { AF.clock.w = clock; }
});
AF.test('traffic: AI footprints do not overlap after 60 s AF.step', () => {
  const hooks = AF.hooks.tick, render = AF.renderer.render;
  try { AF.hooks.tick = hooks.filter(hook => hook.name === 'traffic' || hook.name === 'streets-traffic-lights'); AF.renderer.render = () => {}; AF.step(1800, 1 / 30); }
  finally { AF.hooks.tick = hooks; AF.renderer.render = render; }
  let overlaps = 0, worst = 0, pair = '';
  for (let index = 0; index < VV.ai.length; index++) for (let other = index + 1; other < VV.ai.length; other++) {
    const first = VV.ai[index], second = VV.ai[other]; if (first.active === false || second.active === false || Math.abs(first.y - second.y) > 2) continue;
    const depth = VV.overlap(first, first.x, first.z, first.yaw, second);
    if (depth > 0.02) { overlaps++; if (depth > worst) { worst = depth; const d = (c) => `${c.id} ${c.type.id} ${c.ai.piece.kind}#${c.ai.piece.id} s${c.ai.s.toFixed(1)} off${Math.hypot(c.ai.offsetX || 0, c.ai.offsetZ || 0).toFixed(2)} push${(c.pushLife || 0).toFixed(1)}`; pair = `${d(first)} / ${d(second)}`; } }
  }
  return { ok: overlaps === 0, info: `${overlaps} overlaps, max ${worst.toFixed(3)} m (${pair})` };
});
} catch (e) { AF.partError('51-traffic.js', e); }