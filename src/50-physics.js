// ================================================================ 50-physics.js
try {
// ===== 50-physics: how every driven car, truck and motorbike moves (the player's, squad cars, the heist's chasers)
// - VV.physics(car, dt, inp): inp = { up, down, left 0..1, right 0..1, brake (handbrake), thr 0..1 }. Splits dt into steps of at most
//   1/120 s (1/60 s for cars nobody sits in), so 30, 60 and 144 fps drive the same. Writes car.x/y/z/yaw/pitch/roll/bob, vx, vz, v, steer
//   (the fields the co-op snapshots carry) + slide 0..1 (tyres sliding), landed (m/s of the last landing), air (s off the ground)
// - engine: constant pull, then constant power, against rolling + air drag: PHYS per type (mass, top speed, pull, brakes, grip, steering)
// - tyres: a friction circle. The velocity only turns as fast as the tyres can pull it round (grip shared with braking / pulling away),
//   the handbrake unloads the rear: the tail comes round, and it gathers itself up again when released
// - body: springs in pitch, roll and heave driven by the acceleration, over wheels that each follow the ground at a limited rate
// - contacts: walls push out along the shallowest direction and take only the speed into them (slide along with friction, nose turned
//   parallel); cars exchange momentum by mass (traffic keeps its shared lane state: only its body is shoved, 51)
const VV = AF.vehicles = AF.vehicles || { cars: [], player: null, models: {}, parked: [], ai: [] };
const G0 = 9.8;
// VV.SPEED_K: every vehicle runs a little slower than its rated top speed (more time for the streamers ahead of it)
VV.SPEED_K = 0.82;
const MASS = { car: 1500, van: 2500, bus: 9500, truck: 11000, bike: 260, cart: 900 }, MASS_ID = { armored: 5200, sidecar: 420, pickup: 2400, wagon: 1850, speedster: 1300, arrow: 950 };
const massOf = VV.massOf = (T) => MASS_ID[T.id] || MASS[T.kind] || 1500;
// tuning per type, built once: m mass, top m/s, pull m/s2 (constant up to uk, then constant power), c2 air drag, rr rolling, brk foot
// brake, hand handbrake, grip m/s2, lock rad (full steering lock), yawK how fast the nose answers, pk / rk body pitch / roll per m/s2
const physOf = VV.physOf = (T) => {
  if (T.phys) return T.phys;
  const big = !!T.big, van = T.kind === 'van', bike = T.kind === 'bike', solo = bike && !!T.solo, acc = T.acc || 7.5, lux = acc >= 9, armored = T.id === 'armored';
  const top = (T.vmax || 27) * (big ? 0.72 : van ? 0.92 : 1) * VV.SPEED_K * 0.92, pull = acc * (big ? 0.55 : van ? 0.78 : 0.88), uk = top * 0.36, rr = 0.55;
  return (T.phys = {
    m: massOf(T), top, pull, uk, rr, c2: (pull * uk / top - rr) / (top * top), rev: big ? 4.5 : 7,
    brk: big ? 7.5 : van ? 9 : lux ? 12 : 10.5, hand: big ? 5.5 : 6.5,
    grip: big ? 6.8 : armored ? 9 : van ? 8.6 : solo ? 11 : bike ? 9 : lux ? 12.5 : 10.5,
    lock: big ? 0.66 : solo ? 0.5 : 0.62, yawK: big ? 5 : van ? 7.5 : solo ? 12 : lux ? 11 : 9,
    pk: solo ? 0.004 : big ? 0.0035 : van ? 0.0045 : lux ? 0.0028 : 0.0042, rk: solo ? 0 : big ? 0.0062 : van ? 0.0068 : lux ? 0.0036 : 0.0055, solo,
  });
};

// ---------------------------------------------------------------- footprints: 12 points round the body, oriented boxes against each other
const POINTS = new Float64Array(24), LOCAL_POINTS = new Float64Array([1, 1, -1, 1, 0, 1, 1, -1, -1, -1, 0, -1, 1, 0, -1, 0, 1, 0.5, -1, 0.5, 1, -0.5, -1, -0.5]);
const CONTACT = new Float64Array(3), AXES = new Float64Array(8), HITP = { x: 0, z: 0 };
const worldHits = VV.worldHits = (car, x, z, yaw) => {
  const feet = car.y + 0.5, h = Math.min(1.2, (car.height || 1.5) - 0.6), s = Math.sin(yaw), c = Math.cos(yaw), hl = car.halfL - 0.1, hw = car.halfW - 0.08;
  let hits = 0, mx = 0, mz = 0;
  for (let index = 0; index < 24; index += 2) {
    const lx = LOCAL_POINTS[index] * hw, lz = LOCAL_POINTS[index + 1] * hl, px = POINTS[index] = x + lx * c + lz * s, pz = POINTS[index + 1] = z - lx * s + lz * c;
    if (AF.boxBlocked(px, feet, pz, 0.12, h)) { hits++; mx += px - x; mz += pz - z; }
  }
  if (hits) { HITP.x = mx / hits; HITP.z = mz / hits; }
  return hits;
};
const overlap = VV.overlap = (car, x, z, yaw, other) => {
  const sine = Math.sin(yaw), cosine = Math.cos(yaw), os = Math.sin(other.yaw), oc = Math.cos(other.yaw);
  AXES[0] = cosine; AXES[1] = -sine; AXES[2] = sine; AXES[3] = cosine;
  AXES[4] = oc; AXES[5] = -os; AXES[6] = os; AXES[7] = oc;
  const dx = x - other.x, dz = z - other.z;
  let depth = Infinity, normalX = 0, normalZ = 0;
  for (let index = 0; index < 8; index += 2) {
    const ax = AXES[index], az = AXES[index + 1], distance = dx * ax + dz * az;
    const radius = car.halfW * Math.abs(cosine * ax - sine * az) + car.halfL * Math.abs(sine * ax + cosine * az)
      + other.halfW * Math.abs(oc * ax - os * az) + other.halfL * Math.abs(os * ax + oc * az);
    const penetration = radius - Math.abs(distance);
    if (penetration <= 0) { CONTACT[2] = 0; return 0; }
    if (penetration < depth) { depth = penetration; const sign = distance < 0 ? -1 : 1; normalX = ax * sign; normalZ = az * sign; }
  }
  CONTACT[0] = normalX; CONTACT[1] = normalZ; CONTACT[2] = depth;
  return depth;
};
// VV.hideTraffic (81-heist's car chase): the shared fleet keeps its schedule (co-op clients must agree) but is neither drawn nor solid
VV.hideTraffic = false;
VV.ghost = (c) => VV.hideTraffic && !!c.ai;
const nearby = (car, x, z, other, pad = 1) => other !== car && other.active !== false && !(VV.hideTraffic && other.ai) && Math.abs(other.x - x) < car.halfL + other.halfL + pad && Math.abs(other.z - z) < car.halfL + other.halfL + pad && Math.abs((other.y || 0) - car.y) < 2;
VV.carBlocked = (car, x, z, yaw) => {
  if (worldHits(car, x, z, yaw)) return 'world';
  for (const o of VV.cars) if (nearby(car, x, z, o) && overlap(car, x, z, yaw, o)) return o;
  return null;
};
// the cars worth testing this call (fixed pool: more than a dozen bodies never touch one car)
const NEAR = new Array(24).fill(null); let nearN = 0;
const gather = (car, pad) => {
  nearN = 0;
  for (const o of VV.cars) if (nearN < 24 && nearby(car, car.x, car.z, o, pad)) NEAR[nearN++] = o;
  for (const o of VV.parkedStatic) if (nearN < 24 && nearby(car, car.x, car.z, o, pad)) NEAR[nearN++] = o;
};

// ---------------------------------------------------------------- a shoved car (traffic, parked): slides to a stop
const PUSH_POS = { x: 0, z: 0, dx: 0, dz: 1 };
const stepPush = VV.stepPush = (car, dt) => {
  if (car.player || !(car.pushLife > 0)) return;
  car.pushLife = Math.max(0, car.pushLife - dt);
  const steps = Math.max(1, Math.ceil(Math.hypot(car.pushX || 0, car.pushZ || 0) * dt / 0.2)), slice = dt / steps;
  for (let index = 0; index < steps; index++) {
    const nx = car.x + (car.pushX || 0) * slice, nz = car.z + (car.pushZ || 0) * slice, yaw = car.yaw + (car.pushSpin || 0) * slice;
    if (!worldHits(car, nx, nz, yaw)) { car.x = nx; car.z = nz; car.yaw = yaw; }
    else { car.pushX = car.pushZ = car.pushSpin = 0; break; }
  }
  const decay = Math.exp(-dt * 3);
  car.pushX *= decay; car.pushZ *= decay; car.pushSpin *= decay;
  if (car.ai) {
    VV.pieceAt(car.ai.piece, car.ai.s, PUSH_POS);
    const side = car.ai.side || 0; car.ai.offsetX = car.x - PUSH_POS.x - PUSH_POS.dz * side; car.ai.offsetZ = car.z - PUSH_POS.z + PUSH_POS.dx * side;
    car.ai.pushYaw = AF.angDiff(Math.atan2(PUSH_POS.dx, PUSH_POS.dz), car.yaw);
  } else car.v = (car.pushX || 0) * Math.sin(car.yaw) + (car.pushZ || 0) * Math.cos(car.yaw);
  if (car.interact) car.sync();
  VV.placeMesh(car);
};

// ---------------------------------------------------------------- contacts
// turn a push (world direction n, speed dv) at body offset (ox, oz) into spin
const spinBy = (car, ox, oz, nx, nz, dv) => { car.yr = AF.clamp((car.yr || 0) + (oz * nx - ox * nz) * dv * 0.42 / (0.6 + car.halfL * car.halfL * 0.42), -2.6, 2.6); };
const DIRS = new Float64Array([1, 0, -1, 0, 0, 1, 0, -1, 0.7071, 0.7071, 0.7071, -0.7071, -0.7071, 0.7071, -0.7071, -0.7071]), REACH = new Float64Array([0.03, 0.08, 0.16, 0.28, 0.42]);
const HIT = { dv: 0, other: null };   // the hardest knock of this call
const knock = (dv, other) => { if (dv > HIT.dv) { HIT.dv = dv; HIT.other = other; } };
// move to (nx, nz, nyaw); against a wall: out along the shortest clear way, losing the speed into it, scraping along, nose swung parallel
function moveTo(car, nx, nz, nyaw, h) {
  const h1 = worldHits(car, nx, nz, nyaw);
  if (!h1) { car.x = nx; car.z = nz; car.yaw = nyaw; return; }
  const ox = HITP.x, oz = HITP.z, h0 = worldHits(car, car.x, car.z, car.yaw);
  if (h1 < h0) { car.x = nx; car.z = nz; car.yaw = nyaw; return; }   // already in something: any way out is fine
  const sp = Math.hypot(car.vx, car.vz) || 1; let bx = 0, bz = 0, bd = 0, best = -2;
  for (let r = 0; r < REACH.length && best < -1.5; r++) for (let d = 0; d < 16; d += 2) {
    if (d === 8 && best > -1.5) break;   // square on to the wall if that clears it, diagonally only out of a corner
    const dx = DIRS[d], dz = DIRS[d + 1], px = nx + dx * REACH[r], pz = nz + dz * REACH[r], q = worldHits(car, px, pz, nyaw);
    if (q && !(h0 && q < h0)) continue;
    const score = -(car.vx * dx + car.vz * dz) / sp;
    if (score > best) { best = score; bx = dx; bz = dz; bd = REACH[r]; }
  }
  if (best > -1.5) {
    car.x = nx + bx * bd; car.z = nz + bz * bd; car.yaw = nyaw;
    const vn = car.vx * bx + car.vz * bz;
    if (vn < 0) {
      car.vx -= bx * vn * 1.12; car.vz -= bz * vn * 1.12; knock(-vn, null);
      const tx = -bz, tz = bx, vt = car.vx * tx + car.vz * tz, f = Math.min(Math.abs(vt), -vn * 0.22 + 1.6 * h) * Math.sign(vt); car.vx -= tx * f; car.vz -= tz * f;
      // a glancing hit swings the nose along the wall and the tyres let it slide: it scrapes by instead of grinding to a halt
      const s = Math.sin(nyaw), c = Math.cos(nyaw), into = -(s * bx + c * bz) * (car.vx * s + car.vz * c < 0 ? -1 : 1);
      if (into > 0.01 && into < 0.85) { const turn = (c * bx - s * bz > 0 ? 1 : -1) * (car.vx * s + car.vz * c < 0 ? -1 : 1) * Math.min(Math.asin(into) + 0.02, (0.9 + sp * 0.2) * h); if (!worldHits(car, car.x + bx * 0.02, car.z + bz * 0.02, nyaw + turn)) { car.x += bx * 0.02; car.z += bz * 0.02; car.yaw = nyaw + turn; } car.yr *= 0.5; car.scrape = 0.12; }
      else spinBy(car, ox, oz, bx, bz, -vn);
    }
    return;
  }
  // no way round: try the turn and the move on their own, else stop dead
  if (!worldHits(car, nx, nz, car.yaw)) { car.x = nx; car.z = nz; car.yr = 0; return; }
  if (!worldHits(car, car.x, car.z, nyaw)) car.yaw = nyaw; else car.yr = 0;
  knock(sp, null); car.vx *= -0.12; car.vz *= -0.12;
}
const clearAt = (car, x, z) => { const q = worldHits(car, x, z, car.yaw); return !q || q < worldHits(car, car.x, car.z, car.yaw); };
function carContacts(car, P) {
  for (let index = 0; index < nearN; index++) {
    const other = NEAR[index]; if (other === car) continue;
    const depth = overlap(car, car.x, car.z, car.yaw, other); if (!depth) continue;
    const nx = CONTACT[0], nz = CONTACT[1], fixed = other.static || other.dead && other.type.big, foreign = other.net != null;
    const os = Math.sin(other.yaw), oc = Math.cos(other.yaw), ov = other.static ? 0 : other.v || 0;
    const ovx = other.pushLife > 0 && !other.ai ? other.pushX || 0 : os * ov + (other.pushX || 0), ovz = other.pushLife > 0 && !other.ai ? other.pushZ || 0 : oc * ov + (other.pushZ || 0);
    const m2 = fixed ? 1e9 : massOf(other.type), k1 = m2 / (P.m + m2), k2 = 1 - k1, vn = (car.vx - ovx) * nx + (car.vz - ovz) * nz;
    if (vn < 0) {
      const dv = -vn * 1.15, d1 = dv * k1, d2 = dv * k2;
      car.vx += nx * d1; car.vz += nz * d1; knock(d1, other); car.hitT = (car.hitT || 0) + 1;
      const tx = -nz, tz = nx, vt = (car.vx - ovx) * tx + (car.vz - ovz) * tz, f = Math.min(Math.abs(vt), dv * 0.18) * Math.sign(vt) * k1; car.vx -= tx * f; car.vz -= tz * f;
      const ax = (other.x - car.x) * 0.5, az = (other.z - car.z) * 0.5; spinBy(car, ax, az, nx, nz, d1);
      if (!fixed && !foreign && dv > 0.05) {
        if (VV.onImpact) VV.onImpact(other, d2, car);
        const px = other.player ? 0 : 1;   // the player's own car moves itself: it meets this one in its own step
        if (px) {
          other.pushX = AF.clamp((other.pushX || 0) - nx * d2, -14, 14); other.pushZ = AF.clamp((other.pushZ || 0) - nz * d2, -14, 14);
          other.pushSpin = AF.clamp((other.pushSpin || 0) - (-az * nx + ax * nz) * d2 * 0.42 / (0.6 + other.halfL * other.halfL * 0.42), -1.6, 1.6);
          other.pushLife = 2; if (other.ai) other.ai.pushT = 0.35;
        } else { other.vx -= nx * d2; other.vz -= nz * d2; }
      }
      if (car.player && d1 > 6 && !(car.crunchCd > 0)) { car.crunchCd = 1.2; AF.emit('toast', 'Crunch! Easy there.'); }
    }
    // part the bodies: the lighter one gives way more, each only where the world lets it
    const gap = depth + 0.012; let mine = gap;
    if (!fixed && !foreign && !other.player) {
      const theirs = Math.min(gap * k2, 0.3), qx = other.x - nx * theirs, qz = other.z - nz * theirs;
      if (theirs > 0.002 && clearAt(other, qx, qz)) { other.x = qx; other.z = qz; mine = gap - theirs; if (other.ai || other.parked) { other.pushLife = Math.max(other.pushLife || 0, 0.3); stepPush(other, 0); } }
    }
    mine = Math.min(mine, 0.45); const qx = car.x + nx * mine, qz = car.z + nz * mine;
    if (clearAt(car, qx, qz)) { car.x = qx; car.z = qz; }
  }
}

// ---------------------------------------------------------------- the ground under each wheel: [left front, right front, left rear, right rear]
function wheelGround(car, au, h) {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw), hb = car.wheelbase / 2, hw = Math.max(0.1, car.halfW - 0.2), top = car.y + 0.6;
  const G = car.gh || (car.gh = new Float64Array(4)), fresh = !(Math.abs((G[0] + G[1] + G[2] + G[3]) / 4 - car.y) < 1.6);
  const up = (1.4 + au * 0.42) * h, down = (3 + au * 0.42) * h; let raw = 0;
  for (let index = 0; index < 4; index++) {
    const lx = index % 2 ? -hw : hw, lz = index < 2 ? hb : -hb; let y = AF.surfaceBelow(car.x + lx * c + lz * s, car.z - lx * s + lz * c, top, 3);
    if (!Number.isFinite(y)) y = car.y; raw += y; G[index] = fresh ? y : G[index] + AF.clamp(y - G[index], -down, up);
  }
  return raw / 4;
}

// ---------------------------------------------------------------- one step
function step(car, h, inp, P) {
  let s = Math.sin(car.yaw), c = Math.cos(car.yaw);
  let u = car.vx * s + car.vz * c, w = car.vx * c - car.vz * s;   // forward, and to the left
  const au = Math.abs(u), wb = car.wheelbase, hand = !!inp.brake, air = car.air > 0;
  // steering: the lock shrinks with speed to what the tyres can use, a little past it so full lock always finds the limit
  const lim = Math.min(P.lock, Math.atan(wb * P.grip * 1.1 / Math.max(1, u * u)) + 0.012) * (hand && au > 4 ? 1.35 : 1);
  const want = ((inp.left || 0) - (inp.right || 0)) * Math.min(P.lock, lim);
  car.steer += (want - car.steer) * (1 - Math.exp(-h * (Math.abs(want) > Math.abs(car.steer) ? 8 : 13)));
  let ax = 0, r = car.yr || 0, latA = 0;
  if (!air) {
    // --- along the car
    const idle = !hand && !inp.up && !inp.down; let tyre = 0;
    if (hand) tyre = -Math.sign(u) * P.hand;
    else if (inp.up) tyre = u < -0.3 ? P.brk : (u < P.uk ? P.pull : P.pull * P.uk / u) * (inp.thr ?? 1);
    else if (inp.down) tyre = u > 0.3 ? -P.brk : -4.2 * Math.max(0, 1 + u / P.rev);
    else tyre = -Math.sign(u) * (0.75 + au * 0.035);   // engine braking
    const drag = P.c2 * u * au + P.rr * Math.sign(u) * Math.min(1, au), slope = G0 * Math.sin(car.gp || 0) * 0.75;
    const stopping = hand || idle || (inp.down && u > 0.3) || (inp.up && u < -0.3);
    let nu = u + (tyre - drag + slope) * h;
    if (stopping && (nu > 0) !== (u > 0)) nu = 0;
    if (stopping && au < 0.4 && Math.abs(slope) < 3) nu = u * Math.exp(-h * 9);
    ax = (nu - u) / h; u = nu;
    // --- the nose: a bicycle model that runs wide as the grip runs out, tail-happy on the handbrake
    const used = Math.min(0.92, Math.abs(tyre) / P.grip * 0.55); let lat = P.grip * Math.sqrt(1 - used * used); if (hand && au > 3) lat *= 0.42; if (car.scrape > 0) { car.scrape -= h; lat *= 0.35; }
    let rt = u * Math.tan(car.steer) / wb; const rMax = lat * (hand ? 3.4 : 1.08) / Math.max(2, au), rt0 = rt; rt = rMax * Math.tanh(rt / rMax);
    if (au < 5) rt += (rt0 - rt) * (1 - au / 5);
    r += (rt - r) * (1 - Math.exp(-h * (au < 3 ? 20 : hand ? P.yawK * 0.75 : P.yawK)));
    // self-aligning: a sliding car's nose is pulled round to where it is going
    if (au > 3) { const beta = Math.atan2(w, au) * Math.sign(u); r += beta * (hand ? 1.2 : 7) * h; if (Math.abs(beta) > 0.75) r *= Math.exp(-h * 4); }
    // --- across the car: the tyres pull the velocity round, no harder than their grip
    latA = lat;
  } else r *= Math.exp(-h * 0.8);
  car.yr = r;
  const yaw = car.yaw + r * h, vx = s * u + c * w, vz = c * u - s * w; s = Math.sin(yaw); c = Math.cos(yaw);
  u = vx * s + vz * c; w = vx * c - vz * s;
  let ay = 0;
  if (!air) { const dw = AF.clamp(-w * (1 - Math.exp(-h * 16)), -latA * h, latA * h); ay = dw / h; w += dw; if (au > 2) u -= Math.sign(u) * Math.min(au, Math.abs(w) * 0.35 * h); }
  car.vx = s * u + c * w; car.vz = c * u - s * w;
  // --- move
  moveTo(car, car.x + car.vx * h, car.z + car.vz * h, yaw, h);
  if (nearN) carContacts(car, P);
  // --- height: wheels follow the ground at a limited rate, the car falls once it drops away
  const raw = wheelGround(car, au, h), G = car.gh, yT = (G[0] + G[1] + G[2] + G[3]) / 4;
  if (car.air > 0) {
    car.vy -= 20 * h; car.y += car.vy * h; car.air += h;
    if (car.y <= Math.max(raw, yT)) { const hit = -car.vy; car.y = Math.max(raw, yT); car.air = 0; car.sv = car.vy = 0; if (hit > 1.5) { car.landed = hit; car.bobV = (car.bobV || 0) - Math.min(1.6, hit * 0.22); } }
  } else if (raw < car.y - 0.42) { car.air = h; car.vy = AF.clamp(car.sv || 0, -3, 4.5); }
  else { const y0 = car.y; car.y += (yT - car.y) * (1 - Math.exp(-h * 26)); car.sv = (car.sv || 0) + ((car.y - y0) / h - (car.sv || 0)) * (1 - Math.exp(-h * 6)); car.vy = 0; }
  // --- body: ground attitude + springs in pitch, roll and heave
  const gp = Math.atan2((G[2] + G[3] - G[0] - G[1]) / 2, wb), gr = P.solo ? 0 : Math.atan2((G[0] + G[2] - G[1] - G[3]) / 2, Math.max(0.4, car.halfW * 2 - 0.4)), k = 1 - Math.exp(-h * 16);
  if (car.air > 0) { car.gp = (car.gp || 0) + (AF.clamp(-car.vy * 0.03, -0.25, 0.35) - (car.gp || 0)) * (1 - Math.exp(-h * 1.5)); }
  else { car.gp = (car.gp || 0) + (gp - (car.gp || 0)) * k; car.gr = (car.gr || 0) + (gr - (car.gr || 0)) * k; }
  const W2 = 110, D2 = 12.5;   // spring rate and damping: ~1.7 Hz, a touch of overshoot
  const fp = AF.clamp(-ax * P.pk, -0.05, 0.055), fr = AF.clamp(u * r * P.rk, -0.075, 0.075);
  car.bpV = (car.bpV || 0) + ((fp - (car.bp || 0)) * W2 - (car.bpV || 0) * D2) * h; car.bp = (car.bp || 0) + car.bpV * h;
  car.brV = (car.brV || 0) + ((fr - (car.br || 0)) * W2 - (car.brV || 0) * D2) * h; car.br = (car.br || 0) + car.brV * h;
  car.bobV = (car.bobV || 0) + ((-(car.bob || 0)) * 160 - car.bobV * 13) * h + (AF.noise2(car.x * 0.8, car.z * 0.8) - 0.5) * Math.min(au, 20) * 0.05 * h;
  car.bob = AF.clamp((car.bob || 0) + car.bobV * h, -0.09, 0.05);
  car.pitch = car.gp + car.bp;
  if (P.solo) { const lean = AF.clamp(-Math.atan(u * r / G0) * 0.92, -0.85, 0.85) - (au < 1 ? 0.06 : 0); car.roll += (lean - car.roll) * (1 - Math.exp(-h * 7)); }
  else car.roll = car.gr + car.br;
  const sl = AF.smooth(1, 3.8, Math.abs(w)); car.slide = (car.slide || 0) + (sl - (car.slide || 0)) * (1 - Math.exp(-h * 14));
}
VV.physics = (car, dt, inp) => {
  if (!(dt > 0)) return;
  const P = physOf(car.type), sp = Math.hypot(car.vx, car.vz), n = Math.min(24, Math.max(1, Math.ceil(Math.max(dt * (car.player ? 120 : 60), sp * dt / 0.24) - 1e-3))), h = dt / n;
  car.crunchCd = Math.max(0, (car.crunchCd || 0) - dt); car.landed = 0; HIT.dv = 0; HIT.other = null;
  gather(car, sp * dt + 1.5);
  for (let index = 0; index < n; index++) step(car, h, inp, P);
  car.v = car.vx * Math.sin(car.yaw) + car.vz * Math.cos(car.yaw);
  // a sudden loss of speed (wall, car, a hard landing) is an impact: 77-combat turns it into damage
  if (car.landed > 8) knock((car.landed - 6) * 0.8, null);
  if (HIT.dv > 0) { car.lastHit = HIT.other; if (HIT.dv > 2.5 && VV.onImpact) VV.onImpact(car, HIT.dv, HIT.other); }
};
// a fresh start (boarding, a teleport): no spin, no body motion left over
VV.settle = (car) => { car.yr = car.bp = car.bpV = car.br = car.brV = car.bobV = car.bob = car.sv = car.vy = car.air = car.slide = car.landed = car.scrape = 0; car.gp = 0; car.gr = 0; car.gh = null; };

// ---------------------------------------------------------------- getting out: beside the driver's door, else the other side, the ends, then
// the nearest open ground. Never through a wall, onto a roof, under the ground, into another car or (if there is a dry side) into the water
const OUT = { x: 0, y: 0, z: 0 }, SPOTS = new Float64Array([1, 0.7, 0.35, 1, 0.7, -0.6, -1, -0.7, 0.35, -1, -0.7, -0.6, 0, 0, -1, 0, 0, 1, 1, 1.6, -1.4, -1, -1.6, -1.4]);
const standable = (car, x, z) => {
  const y = AF.surfaceBelow(x, z, car.y + 1.1, 3.2); if (!Number.isFinite(y) || Math.abs(y - car.y) > 1.6 || AF.boxBlocked(x, y + 0.05, z, 0.32, 1.7)) return NaN;
  if (AF.PL && AF.PL.waterAt && AF.PL.waterAt(x, z) > y + 0.9) return NaN;
  if (!AF.segClear(car.x, car.y + 1.3, car.z, x, y + 1.3, z)) return NaN;
  for (const o of VV.cars) if (o !== car && nearby(car, x, z, o, 0) && VV.bodyDist(o, x, z) < 0.36) return NaN;
  for (const o of VV.parkedStatic) if (nearby(car, x, z, o, 0) && VV.bodyDist(o, x, z) < 0.36) return NaN;
  return y;
};
VV.exitSpot = (car) => {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
  for (let i = 0; i < SPOTS.length; i += 3) {
    const end = !SPOTS[i], lx = SPOTS[i] * car.halfW + SPOTS[i + 1], lz = end ? SPOTS[i + 2] * (car.halfL + 0.8) : SPOTS[i + 2];
    const x = car.x + lx * c + lz * s, z = car.z - lx * s + lz * c, y = standable(car, x, z);
    if (y === y) { OUT.x = x; OUT.y = y; OUT.z = z; return OUT; }
  }
  for (let r = car.halfL + 1.2; r < 14; r += 1.6) for (let a = 0; a < 16; a++) {
    const x = car.x + Math.sin(a / 8 * Math.PI) * r, z = car.z + Math.cos(a / 8 * Math.PI) * r, y = standable(car, x, z);
    if (y === y) { OUT.x = x; OUT.y = y; OUT.z = z; return OUT; }
  }
  const spot = AF.Vehicle.landing(car.x, car.z, -60, car.y + 3, 10);
  if (spot) { OUT.x = spot.x; OUT.y = spot.y; OUT.z = spot.z; return OUT; }
  OUT.x = car.x; OUT.y = car.y + (car.height || 1.8) + 0.1; OUT.z = car.z; return OUT;   // walled in on every side: up onto the roof
};
} catch (e) { AF.partError('50-physics.js', e); }
