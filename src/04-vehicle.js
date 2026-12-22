// ================================================================ 04-vehicle.js
try {
// ===== AF.Vehicle: what every player-rideable vehicle shares (cars / bikes 50, planes 52, jet skis 44-island)
// - pose fields x, y, z, yaw, pitch, roll, v (m/s along the heading) and a name
// - ONE boarding prompt that follows the vehicle wherever it was left (attach / sync), so it can always be ridden again
// - Vehicle.input(): keyboard + touch stick read once into a shared object (no per-frame allocation): thr -1..1, steer -1..1 (right +),
//   brake, boost, exit (E/F pressed), modal (a menu is open: everything zero)
// - Vehicle.Chase: the chase camera (rigid position, smoothed heading / height / boom, mouse orbit, pulled in front of walls); AF.view picks
//   first person (eye = seat offset) / near / far for every camera owner (walk, chase, planes) — V cycles it (C is crouch on foot);
//   Vehicle.aim (drive-by, 77-combat) pulls the boom in over the rider's shoulder and holds the look where the mouse put it
// - Vehicle.seat(v, local, o): seats the player avatar at a local offset of a vehicle (AF.PL.seat, read by 70-player); passenger seats are
//   indexed in 80-coop (AF.coop.seats / seatOf: driver, front, rear left, rear right; a pillion on bikes and jet skis)
// - Vehicle.landing(x, z, ...): nearest dry, unblocked spot to hop off onto
// - Vehicle.all: every vehicle, for central queries
{
  // one camera distance setting for every mode: 0 first person, 1 third person near, 2 third person far (saved per browser)
  const VIEW = AF.view = { i: 1, names: ['First person', 'Third person \u00b7 near', 'Third person \u00b7 far'], dist: [0, 0.72, 1.4] };
  try { const s = localStorage.getItem('portSolace.view'), v = +s; if (s != null && s !== '' && v >= 0 && v <= 2) VIEW.i = v | 0; } catch (e) { /* storage blocked */ }
  VIEW.cycle = () => { VIEW.i = (VIEW.i + 1) % 3; try { localStorage.setItem('portSolace.view', String(VIEW.i)); } catch (e) { /* storage blocked */ } AF.emit('toast', VIEW.names[VIEW.i]); };
  VIEW.fp = () => VIEW.i === 0;
  AF.onTick('view-key', 148, () => { if (AF.input.hit('KeyV') && AF.mode !== 'photo' && !(AF.ui && AF.ui.modalOpen && AF.ui.modalOpen())) VIEW.cycle(); });
  const LOCAL_POINTS = new Float64Array([1, 1, -1, 1, 0, 1, 1, -1, -1, -1, 0, -1, 1, 0, -1, 0, 1, 0.5, -1, 0.5, 1, -0.5, -1, -0.5]);
  const PTS_BUF = new Float64Array(24), CONTACT_BUF = new Float64Array(3), AXES_BUF = new Float64Array(8);
  class Vehicle {
    constructor(o = {}) {
      this.name = o.name || 'vehicle'; this.x = o.x ?? 0; this.y = o.y ?? 0; this.z = o.z ?? 0; this.yaw = o.yaw ?? 0;
      this.pitch = 0; this.roll = 0; this.v = 0; this.vx = 0; this.vz = 0; this.steer = 0; this.spin = 0;
      this.interact = null; this.lift = 0.6; this.active = true;
      this.halfL = o.halfL ?? 2.2; this.halfW = o.halfW ?? 0.9; this.height = o.height ?? 1.5;
      this.bob = 0; this.bobV = 0; this.sway = 0; this.dmg = 0;
      // the same on every client for vehicles built at boot or unparked from the same kerb spot (80-coop matches on it)
      this.netKey = this.name + '@' + Math.round(this.x * 4) + ',' + Math.round(this.z * 4);
      Vehicle.all.push(this);
    }
    // the boarding prompt; dist(px, pz) may measure to the body instead of the centre; reach(vehicle) may widen r (e.g. left off its berth)
    attach(o) {
      this.lift = o.lift ?? this.lift; this.reach = o.reach || null;
      this.interact = AF.addInteract({ x: this.x, y: this.y + this.lift, z: this.z, r: o.r ?? 2.2, label: o.label, prio: o.prio ?? 0.1, dist: o.dist, can: o.can, act: o.act });
      this.r0 = this.interact.r;
      return this.interact;
    }
    sync() {
      const it = this.interact; if (!it) return;
      it.x = this.x; it.z = this.z; it.y = this.y + this.lift;
      if (this.reach) { const r = this.reach(this); it.r = r || this.r0; if (r) it.y = undefined; }   // a wide reach ignores height (a beach above a ski)
    }
    placeMesh() {
      const m = this.mesh; if (!m) return;
      m.position.set(this.x, this.y + (this.bob || 0), this.z);
      m.rotation.set(this.pitch || 0, this.yaw || 0, this.roll || 0, 'YXZ');
      m.updateMatrix();
    }
    bodyDist(px, pz) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), rx = px - this.x, rz = pz - this.z;
      const lx = rx * c - rz * s, lz = rx * s + rz * c;
      return Math.hypot(Math.max(0, Math.abs(lx) - this.halfW), Math.max(0, Math.abs(lz) - this.halfL));
    }
    pts(x = this.x, z = this.z, yaw = this.yaw, inset = 0) {
      const s = Math.sin(yaw), c = Math.cos(yaw), hl = this.halfL - 0.1 - inset, hw = this.halfW - 0.08 - inset;
      for (let index = 0; index < 24; index += 2) {
        const lx = LOCAL_POINTS[index] * hw, lz = LOCAL_POINTS[index + 1] * hl;
        PTS_BUF[index] = x + lx * c + lz * s; PTS_BUF[index + 1] = z - lx * s + lz * c;
      }
      return PTS_BUF;
    }
    worldHits(x = this.x, z = this.z, yaw = this.yaw) {
      const feet = this.y + 0.5, h = Math.min(1.2, (this.height || 1.5) - 0.6);
      const pts = this.pts(x, z, yaw); let hits = 0;
      for (let index = 0; index < 24; index += 2) if (AF.boxBlocked(pts[index], feet, pts[index + 1], 0.12, h)) hits++;
      return hits;
    }
    overlap(other, x = this.x, z = this.z, yaw = this.yaw) {
      const sine = Math.sin(yaw), cosine = Math.cos(yaw), os = Math.sin(other.yaw), oc = Math.cos(other.yaw);
      AXES_BUF[0] = cosine; AXES_BUF[1] = -sine; AXES_BUF[2] = sine; AXES_BUF[3] = cosine;
      AXES_BUF[4] = oc; AXES_BUF[5] = -os; AXES_BUF[6] = os; AXES_BUF[7] = oc;
      const dx = x - other.x, dz = z - other.z;
      let depth = Infinity, normalX = 0, normalZ = 0;
      for (let index = 0; index < 8; index += 2) {
        const ax = AXES_BUF[index], az = AXES_BUF[index + 1], distance = dx * ax + dz * az;
        const radius = this.halfW * Math.abs(cosine * ax - sine * az) + this.halfL * Math.abs(sine * ax + cosine * az)
          + other.halfW * Math.abs(oc * ax - os * az) + other.halfL * Math.abs(os * ax + oc * az);
        const penetration = radius - Math.abs(distance);
        if (penetration <= 0) { CONTACT_BUF[2] = 0; return 0; }
        if (penetration < depth) { depth = penetration; const sign = distance < 0 ? -1 : 1; normalX = ax * sign; normalZ = az * sign; }
      }
      CONTACT_BUF[0] = normalX; CONTACT_BUF[1] = normalZ; CONTACT_BUF[2] = depth;
      return depth;
    }
  }
  Vehicle.contact = CONTACT_BUF;
  Vehicle.all = [];
  Vehicle.aim = false;   // set each frame by 77-combat while the seated player aims a gun (the chase camera pulls in and holds its look)
  Vehicle.aimK = 1;      // look-speed factor while aiming (77-combat: < 1 through a sniper scope)

  const IN = Vehicle.IN = { thr: 0, steer: 0, brake: false, boost: false, exit: false, modal: false };
  Vehicle.input = () => {
    const I = AF.input, S = I.stick, modal = !!(AF.ui && AF.ui.modalOpen && AF.ui.modalOpen());
    IN.modal = modal;
    if (modal) { IN.thr = IN.steer = 0; IN.brake = IN.boost = IN.exit = false; return IN; }
    IN.thr = (I.key('KeyW') || I.key('ArrowUp') ? 1 : 0) - (I.key('KeyS') || I.key('ArrowDown') ? 1 : 0);
    IN.steer = (I.key('KeyD') || I.key('ArrowRight') ? 1 : 0) - (I.key('KeyA') || I.key('ArrowLeft') ? 1 : 0);
    // touch stick: analog throttle past a dead zone, and a soft (squared) steering curve so a wobbling thumb doesn't twitch
    if (S && (S.x || S.y)) {
      IN.thr = S.y > 0.18 ? Math.min(1, 0.35 + (S.y - 0.18) / 0.55) : S.y < -0.4 ? -1 : 0;
      const ax = Math.max(0, Math.abs(S.x) - 0.14) / 0.72, st = Math.min(1, ax * ax * 0.6 + ax * 0.4);
      IN.steer = S.x < 0 ? -st : st;
    }
    IN.brake = I.key('Space'); IN.boost = I.key('ShiftLeft') || I.key('ShiftRight');
    IN.exit = I.hit('KeyE') || I.hit('KeyF');
    return IN;
  };

  // chase camera: follows the vehicle's position rigidly; only heading, height and boom length are smoothed (a world-space lerp lagged
  // metres behind at speed and stuttered whenever the frame time varied). floor(x, z) = lowest camera height there. First person: the
  // eye of the seat in the vehicle's frame, the head giving a little to acceleration, looking into the turn, following only part of the
  // body's pitch and roll (o.lean). slip (set per frame by the owner) turns the boom part of the way toward where a sliding car is going.
  const HEADROOM = 0.3;
  class Chase {
    constructor(o = {}) { this.want = new THREE.Vector3(); this.look = new THREE.Vector3(); this.pose = new THREE.Euler(); this.eyeP = new THREE.Euler(); this.set(o); }
    set(o = {}) {
      this.dist0 = o.dist ?? 8.5; this.height = o.height ?? 1.3; this.ahead = o.ahead ?? 1.5; this.floor = o.floor || null; this.radius = o.shadow ?? 60;
      this.eye = o.eye || [0, 1.15, 0.2];   // first-person eye: [right, up, forward] from the vehicle origin
      this.tilt = o.tilt ?? -0.06; this.lean = o.lean ?? 0.7; this.fov = o.fov ?? 62; this.slip = 0;
      this.orbit = 0; this.orbitP = 0; this.dragT = 0; this.init = false; this.yaw0 = null; this.wasFp = null;
      this.hx = this.hz = this.hr = this.sp = this.yr = this.into = 0; this.px = NaN; this.ck = 0;
      return this;
    }
    // the lens: a wider one inside (never a letterbox sliver on an upright phone), the usual 50 degrees outside. 77 / 04-camfx zoom on top
    lens(fp) {
      const cam = AF.camera; let f = 50; if (fp) { f = this.fov; const h = Math.tan(f * Math.PI / 360) * cam.aspect; if (h < 0.62) f = Math.min(88, Math.atan(0.62 / cam.aspect) * 360 / Math.PI); }
      if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); }
    }
    // how far the boom may reach from the pivot along (dx, dy, dz): walls stop it, a lamp post or wire between does not
    reach(x, y, z, dx, dy, dz, d) {
      const t = AF.rayHit(x, y, z, dx, dy, dz, 0.2, d + HEADROOM); if (t === Infinity) return d;
      const l = Math.hypot(dx, dz) || 1, sx = -dz / l * 0.45, sz = dx / l * 0.45, a = AF.rayHit(x + sx, y, z + sz, dx, dy, dz, 0.2, d + HEADROOM), b = AF.rayHit(x - sx, y, z - sz, dx, dy, dz, 0.2, d + HEADROOM);
      if (a === Infinity && b === Infinity && t < d - 0.8) return d;
      return Math.max(0.9, Math.min(d, t - HEADROOM));
    }
    update(dt, x, y, z, yaw, pitch = 0, roll = 0) {
      const m = AF.input.mouse, fp = VIEW.fp(), cam = AF.camera, aim = Vehicle.aim;
      // aiming from the seat (77-combat drive-by): the boom pulls in and the look holds where it was put instead of easing back behind
      this.dist = this.dist0 * (VIEW.dist[VIEW.i] || 1) * (aim ? 0.62 : 1) * (AF.camera.aspect < 1 ? 1.35 : 1);
      if (!AF.PL.wheel && (document.pointerLockElement || (m.buttons & 1)) && (m.dx || m.dy)) { const k = aim ? 0.7 * (Vehicle.aimK || 1) : 1; this.orbit = (this.orbit - m.dx * 0.006 * k) % (Math.PI * 2); this.orbitP = AF.clamp(this.orbitP + m.dy * 0.004 * k, fp ? -0.6 : aim ? -0.9 : -0.25, 0.9); this.dragT = 1.5; }
      else if (aim || AF.PL.wheel) this.dragT = 1.5;
      else if ((this.dragT -= dt) < 0) { this.orbit = AF.angDiff(0, this.orbit) * Math.exp(-dt * 2.2); this.orbitP *= Math.exp(-dt * 2.2); }
      if (AF.player && AF.player.mesh) AF.player.mesh.visible = AF.player.visible && !fp;
      AF.shadowFocus.set(x, y, z); AF.shadowRadius = this.radius;
      if (this.wasFp !== fp) { this.wasFp = fp; this.lens(fp); this.init = false; this.orbit = 0; this.orbitP = 0; } else this.lens(fp);
      // what the vehicle is doing, from its own movement (smoothed): speed along the heading, turn rate
      const vx = dt > 0 ? (x - this.px) / dt : 0, vz = dt > 0 ? (z - this.pz) / dt : 0, still = !(Math.abs(vx) + Math.abs(vz) < 140);
      const s = Math.sin(yaw), c = Math.cos(yaw), v = still ? this.sp : vx * s + vz * c, ax = still || !(dt > 0) ? 0 : AF.clamp((v - this.sp) / dt, -18, 18), wr = still || !(dt > 0) ? 0 : AF.clamp(AF.angDiff(this.pyaw, yaw) / dt, -4, 4);
      this.px = x; this.pz = z; this.pyaw = yaw; this.sp = v;
      // aiming: the look stays put in the world while the vehicle turns under it (a target behind stays behind)
      if (fp) {
        const k = 1 - Math.exp(-dt * 6); this.yr += (wr - this.yr) * k;
        this.hz += (AF.clamp(-ax * 0.0045, -0.05, 0.06) - this.hz) * k; this.hx += (AF.clamp(-v * this.yr * 0.0042, -0.05, 0.05) - this.hx) * k; this.hr += (AF.clamp(v * this.yr * 0.0022, -0.03, 0.03) - this.hr) * k;
        this.into += (((aim || Math.abs(this.orbit) > 0.3 ? 0 : AF.clamp(this.yr * 0.16, -0.17, 0.17)) - this.into)) * (1 - Math.exp(-dt * 4));
        if (aim && this.yaw0 != null) this.orbit = AF.angDiff(0, this.orbit - AF.angDiff(this.yaw0, yaw));
        this.yaw0 = yaw;
        this.pose.set(pitch, yaw, roll, 'YXZ');
        const e = this.eye; cam.position.set(e[0] + this.hx, e[1] - Math.abs(this.hx) * 0.2, e[2] + this.hz).applyEuler(this.pose).add(this.want.set(x, y, z));
        const p = -this.orbitP * 0.8 + this.tilt * Math.max(0, Math.cos(this.orbit)), o = this.orbit + this.into;
        this.eyeP.set(pitch * this.lean, yaw, roll * this.lean + this.hr, 'YXZ');
        this.look.set(Math.sin(o) * Math.cos(p), Math.sin(p), Math.cos(o) * Math.cos(p)).applyEuler(this.eyeP).multiplyScalar(10).add(cam.position);
        cam.up.set(0, 1, 0).applyEuler(this.eyeP); cam.lookAt(this.look); cam.up.set(0, 1, 0);
        if (AF.camTarget) AF.camTarget.copy(this.look);
        this.init = false; return;
      }
      const first = !this.init;
      if (first) { this.cyaw = yaw; this.cy = y; this.cd = this.dist; this.ck = 0; }
      const cy0 = this.cyaw, sl = aim ? 0 : AF.clamp(this.slip || 0, -0.9, 0.9) * 0.45;
      this.cyaw += AF.angDiff(this.cyaw, yaw + sl) * (1 - Math.exp(-dt * 4.5));
      if (aim) this.orbit = AF.angDiff(0, this.orbit - (this.cyaw - cy0));
      this.yaw0 = null;
      this.cy += (y - this.cy) * (1 - Math.exp(-dt * 7)); this.cy = AF.clamp(this.cy, y - 1.2, y + 1.2);
      // the boom stretches a little with speed and gives under acceleration
      this.ck += ((aim ? 0 : AF.smooth(8, 34, Math.abs(v)) * 0.12) - this.ck) * (1 - Math.exp(-dt * 1.6));
      const a = this.cyaw + this.orbit, camP = 0.2 + this.orbitP + this.dist * 0.004, cp = Math.cos(camP), sp = Math.sin(camP);
      // aiming: pivot over the vehicle (not ahead of it) and a little right of the line of sight, so the rider doesn't hide the crosshair
      this.ak = (this.ak || 0) + ((aim ? 1 : 0) - (this.ak || 0)) * (1 - Math.exp(-dt * 8));
      const ah = this.ahead * (1 - this.ak), sh = 0.6 * this.ak;
      const tx = x + s * ah + Math.cos(a) * sh, ty = this.cy + this.height, tz = z + c * ah - Math.sin(a) * sh, D = this.dist * (1 + this.ck);
      // keep the camera out of walls: in at once, ease back out
      const d = this.reach(tx, ty, tz, -Math.sin(a) * cp, sp, -Math.cos(a) * cp, D);
      this.cd = first || d < this.cd - 0.6 ? d : this.cd + (d - this.cd) * (1 - Math.exp(-dt * (d < this.cd ? 18 : 2.5)));
      this.init = true;
      cam.position.set(tx - Math.sin(a) * cp * this.cd, ty + sp * this.cd, tz - Math.cos(a) * cp * this.cd);
      const low = this.floor ? this.floor(cam.position.x, cam.position.z) : AF.W.groundY(cam.position.x, cam.position.z) + 0.4;
      if (cam.position.y < low && low < ty + 3) cam.position.y = low;
      this.look.set(tx, ty, tz);
      // aiming: look along the boom's own pitch even when the floor lifted the camera, so the crosshair can still rise to the horizon and above
      if (this.ak > 0.01) { const k = this.ak; this.look.set(AF.lerp(tx, cam.position.x + Math.sin(a) * cp * 20, k), AF.lerp(ty, cam.position.y - sp * 20, k), AF.lerp(tz, cam.position.z + Math.cos(a) * cp * 20, k)); }
      cam.up.set(0, 1, 0); cam.lookAt(this.look);
      if (AF.camTarget) AF.camTarget.copy(this.look);
    }
  }
  Vehicle.Chase = Chase;
  // the player avatar sits at local [right, up, forward] of a vehicle pose (one shared seat object, no allocation)
  const SEAT = { x: 0, y: 0, z: 0, yaw: 0, roll: 0, pitch: 0, seatH: 0.45, lean: 0.25 };
  Vehicle.seat = (v, l, o) => {
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    SEAT.x = v.x + c * l[0] + s * l[2]; SEAT.y = v.y + (v.bob || 0) + l[1]; SEAT.z = v.z - s * l[0] + c * l[2];
    SEAT.yaw = v.yaw; SEAT.roll = v.roll || 0; SEAT.pitch = v.pitch || 0; SEAT.seatH = o ? o.seatH : 0.45; SEAT.lean = o ? o.lean : 0.25;
    AF.PL.seat = SEAT; return SEAT;
  };

  // nearest spot within maxR of (x, z) whose surface is above minY and leaves room to stand (rings of 16 directions)
  const RINGS = [2, 3.5, 5, 6.5, 8, 10], SPOT = { x: 0, y: 0, z: 0, r: 0 };
  Vehicle.landing = (x, z, minY, top = 8, maxR = 10) => {
    let found = false;
    for (const r of RINGS) {
      if (r > maxR) break;
      for (let a = 0; a < 16; a++) {
        const px = x + Math.sin(a / 16 * Math.PI * 2) * r, pz = z + Math.cos(a / 16 * Math.PI * 2) * r;
        if (Vehicle.noLand && Vehicle.noLand(px, pz)) continue;   // e.g. the liner's hull: never hop off through it
        const gy = AF.surfaceBelow(px, pz, top, 12);
        if (Number.isFinite(gy) && gy > minY && !AF.boxBlocked(px, gy + 0.3, pz, 0.3, 1.5)) { SPOT.x = px; SPOT.y = gy; SPOT.z = pz; SPOT.r = r; found = true; break; }
      }
      if (found) return SPOT;
    }
    return null;
  };
  Vehicle.hud = (v, name, extra = '') => { const kmh = Math.abs(v) * 3.6; AF.emit('hud', { mode: 'drive', speed: Math.round(kmh / 1.609), unit: 'mph', kmh: Math.round(kmh), car: name + extra, gear: v < -0.3 ? 'R' : 'D' }); };
  AF.Vehicle = Vehicle;
}
} catch (e) { AF.partError('04-vehicle.js', e); }
