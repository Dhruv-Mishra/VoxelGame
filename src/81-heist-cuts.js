// ================================================================ 81-heist-cuts.js
try {
// ===== 81-heist-cuts: the Harbour Trust Job's cutscenes — staging and cameras only (OWNER: game) =====
// AF.heistCuts.make(name, K) -> { title, sub, shots, pose, ... } for 73's cutscene player; 81-heist decides when each one plays and
// what is true afterwards (nothing a scene does here may matter if it is skipped). K = 81-heist's side: places (A), the cast, the crew's
// marks (pose(at)), Vera's car (car / carOn), props.
// Grammar: a scene opens on who is there (a two-shot or over a shoulder), cuts on a line or a thought, alternates sides across the
// same line of eyes, puts the speaker on a third with room to look into, and every camera drifts a little (eased by the player).
{
  const HC = AF.heistCuts = { scenes: {} }, PI = Math.PI;
  const rel = (o, yaw, fwd, right, up) => [o.x + Math.sin(yaw) * fwd - Math.cos(yaw) * right, o.y + up, o.z + Math.cos(yaw) * fwd + Math.sin(yaw) * right];
  const on = (o, h) => ({ x: o.x, y: o.y, z: o.z, h: h ?? 1.5 });
  const subj = (n, h) => ({ of: n, h: h ?? 1.5 });   // a person: their own body never counts as being in the way
  const face = (n, p) => { if (!n || !p) return; n.yaw = Math.atan2(p.x - n.x, p.z - n.z); if (n.root) n.root.rotation.y = n.yaw; };
  // a medium close-up from a little off the eye line: side 1 = from the actor's right (they look to the right of the picture)
  const close = (n, vo, o = {}) => {
    const s = o.side || 1, d = o.d || 2.15, r = (o.r ?? 0.62) * s, h = o.h ?? 1.62, y = n.yaw || 0;
    return Object.assign({ cam: rel(n, y, d, r, h), cam2: rel(n, y, d * 0.88, r * 0.94, h - 0.03), look: rel(n, y, 0, 0, 1.52), on: subj(n), frame: [-0.27 * s, 0.1], vo, d: 3, who: n, plain: true, fit: 0.72 }, o.x);
  };
  // both people, side on
  const two = (a, b, vo, o = {}) => {
    if (AF.camera.aspect < 0.85) return over(a, b, vo, { side: -(o.side || 1), back: 1.7, x: o.x });   // a phone held upright: too narrow for two people side on
    const s = o.side || 1, mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, d = Math.max(o.d || 3.5, l * 1.05 + 1.5), px = dz / l * s, pz = -dx / l * s, sl = (o.slide ?? 0.5);
    return Object.assign({ cam: [mx + px * d - dx / l * sl, a.y + (o.h ?? 1.55), mz + pz * d - dz / l * sl], cam2: [mx + px * d * 0.9 + dx / l * sl * 0.4, a.y + (o.h ?? 1.55), mz + pz * d * 0.9 + dz / l * sl * 0.4],
      look: [mx, a.y + 1.3, mz], on: { x: mx, y: a.y, z: mz, h: 1.35 }, over: true, vo, d: 3, who: a, plain: true, fit: 1.15 }, o.x);
  };
  // over b's shoulder onto a
  const over = (a, b, vo, o = {}) => {
    const s = o.side || 1, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l, back = o.back ?? 1.45, lat = (o.lat ?? 0.92) * s;
    // b faces a: b's right hand is (fz, -fx)
    const c = (k) => [b.x + fx * back * k + fz * lat, b.y + (o.h ?? 1.88), b.z + fz * back * k - fx * lat];
    return Object.assign({ cam: c(1.12), cam2: c(0.94), look: [a.x, a.y + 1.45, a.z], on: subj(a), over: true, frame: [0.2 * s, 0.1], vo, d: 3, who: a, plain: true, fit: 0.9 }, o.x);
  };
  // over the player's shoulder at a place
  const behind = (p, t, vo, o = {}) => {
    const dx = t.x - p.x, dz = t.z - p.z, l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l, s = o.side || 1, b = o.back ?? 2.1, r = (o.lat ?? 0.85) * s;
    return Object.assign({ cam: [p.x - fx * b - fz * r, p.y + (o.h ?? 1.95), p.z - fz * b + fx * r], cam2: [p.x - fx * b * 0.8 - fz * r, p.y + (o.h ?? 1.95) - 0.05, p.z - fz * b * 0.8 + fx * r], look: [t.x, t.y + (o.up ?? 1.5), t.z], over: true, on: on(p, 1.7), vo, d: 3, frame: [0.12 * s, 0.05] }, o.x);
  };
  const shot = (cam, look, vo, d = 3, x) => Object.assign({ cam, look, vo, d }, x);
  const P = () => AF.player;
  // a camera beside a moving car (K.carOn(run, t) puts Vera's car there and returns it): side / ahead / height in the car's frame, eased
  const track = (K, run, vo, o) => {
    const at = { x: 0, y: 0, z: 0, yaw: null };
    const step = (t) => { const c = K.carOn(run, t); if (!c) return null; const k = at.yaw == null ? 1 : 0.06; at.yaw = at.yaw == null ? c.yaw : at.yaw + AF.angDiff(at.yaw, c.yaw) * k; at.x = c.x; at.y = c.y; at.z = c.z; return c; };
    return Object.assign({
      cam: (u, t, out) => {
        if (!step(t)) return out;
        const f = o.ahead + (o.ahead2 != null ? (o.ahead2 - o.ahead) * u : 0), s = Math.sin(at.yaw), c = Math.cos(at.yaw), x = at.x + s * f - c * o.side, z = at.z + c * f + s * o.side, g = AF.surfaceBelow(x, z, at.y + 6, 14);
        out[0] = x; out[1] = Math.max(at.y + o.h, (Number.isFinite(g) ? g : at.y) + 0.9); out[2] = z; return out;
      },
      look: (u, t, out) => { out[0] = at.x; out[1] = at.y + 1.0; out[2] = at.z; return out; }, vo, d: 3,
    }, o.x);
  };

  // ---------------------------------------------------------------- the pitch: outside the Blue Heron, the desert road, the depot
  HC.scenes.drive = (K) => {
    const { A } = K, v = K.vera(), ho = K.depot(), kerb = K.street, me = K.pose(A.c0);
    if (v) face(v, me);
    const shots = [v ? over(v, me, 'vera.b1', { side: -1, x: { d: 4 } }) : shot([A.c0.x + 4, 2, A.c0.z + 4], [A.c0.x, 1.4, A.c0.z], 'vera.b1', 4)];
    // everyone gets in: Vera's car pulls away from the kerb, past the camera (the crew is already on its way to the depot)
    const away = kerb && { pts: [[kerb.x, kerb.y, kerb.z], [kerb.x, kerb.y, kerb.z + 30]], s: 6.2, ease: 1 };
    if (away && ho) shots.push({ cam: [kerb.x + 5.6, kerb.y + 1.25, kerb.z + 15], look: (u, t, out) => { const c = K.carOn(away, Math.max(0, t - 0.9)); out[0] = c ? c.x : kerb.x; out[1] = kerb.y + 0.95; out[2] = c ? c.z : kerb.z; return out; }, vo: 'vera.d1', d: 5.4, plain: true, fade: true,
      act: () => { K.car(kerb.x, kerb.y, kerb.z, 0); if (v) K.hideVera(true); K.sendCrew(ho.door, 1.6); } });
    if (ho && ho.drive && ho.drive.length > 2) {
      const run = { pts: ho.drive.slice(), s: 11.6, ease: 0 }, r = ho.road, far = { x: ho.at.x, z: ho.at.z };
      shots.push(track(K, run, 'vera.d2', { side: 6.2, ahead: 5.5, ahead2: 1.5, h: 1.7, x: { hold: 5.4, plain: true, fade: true, far, fov: 40 } }));
      shots.push({ cam: [r.x - 9.5, r.y + 1.7, r.z + 5.5], cam2: [r.x - 8.6, r.y + 2.0, r.z + 6.8], look: (u, t, out) => { const c = K.carOn(run, 5.4 + t); out[0] = c ? c.x : r.x; out[1] = (c ? c.y : r.y) + 1.1; out[2] = c ? c.z : r.z; return out; }, cont: true, d: 4.6, plain: true });
    }
    if (ho) {
      const d = ho.door, vp = { x: d.x + 0.9, y: d.y, z: d.z - 0.5, yaw: PI };
      shots.push(shot([ho.park.x + 3.4, d.y + 2.5, d.z - 11.5], [d.x + 0.2, d.y + 1.6, d.z], 'vera.d3', 5, { cam2: [d.x + 1.9, d.y + 1.75, d.z - 6.2], plain: true, far: { x: ho.at.x, z: ho.at.z }, on: on(d, 1.6), over: true, fit: 1.3,
        act: () => { K.car(ho.park.x, ho.park.y, ho.park.z, ho.park.yaw || 0); K.vera(vp); K.hideVera(false); K.sendCrew({ x: d.x - 0.9, y: d.y, z: d.z - 2.4, yaw: Math.atan2(1.8, 1.9) }, 0); } }));
    }
    return { title: 'The Harbour Trust Job', sub: 'Prologue \u00b7 The pitch', shots, pose: me };
  };
  // ---------------------------------------------------------------- the briefing: who has the keys, who takes the money, who comes after you
  HC.scenes.brief = (K) => {
    const ho = K.depot(), t = ho.table, v = K.vera(ho.vera), b = ho.board, by = b.yaw || 0, bx = Math.sin(by), bz = Math.cos(by), me = ho.crew[K.slot() & 3];
    const pin = (k) => (ho.pins && ho.pins[k]) || t, photo = (k) => (ho.photos && ho.photos[k]) || b;
    // the photo sits above the subtitle, the camera slides along the string towards it
    const back = () => K.hideVera(false), pic = (k, slide, vo, x) => { const q = photo(k), c = (d, s) => [q.x + bx * d - bz * s, q.y + 0.03, q.z + bz * d + bx * s]; return Object.assign({ cam: c(1.55, slide), cam2: c(1.25, slide * 0.25), look: [q.x + bz * slide * -0.12, q.y, q.z], frame: [0, 0.14], vo, d: 3, plain: true, fit: 0.8, act: back }, x); };
    // the map from the crew's side of the table: Vera stays out of the picture
    const map = (k, vo, x) => { const p = pin(k); return Object.assign({ cam: [p.x + 0.75, p.y + 1.02, p.z - 1.25], cam2: [p.x + 0.42, p.y + 0.72, p.z - 0.86], look: [p.x, p.y + 0.04, p.z], vo, d: 3, plain: true, fit: 0.95, frame: [0, 0.1], act: () => K.hideVera(true) }, x); };
    return { title: 'Dry Creek Depot', sub: 'The briefing', pose: me, unarmed: true, shots: [
      shot([t.x - 3.6, t.y + 1.25, t.z - 2.4], [t.x + 0.25, t.y + 0.25, t.z + 0.6], 'vera.b2', 3, { cam2: [t.x - 2.7, t.y + 1.05, t.z - 2.05], hold: 4.8, plain: true, who: v, fit: 1.35, on: on({ x: t.x, y: t.y, z: t.z + 1.5 }, 0.55), over: true }),
      close(v, null, { side: -1, d: 2.3, x: { cont: true } }),
      pic('kit', -0.5, 'vera.w1', { hold: 5.4 }), pic('vault', 0.35, null, { cont: true }),
      map('island', 'vera.b3'),
      pic('prescott', 0.5, 'vera.w2', { hold: 5.9 }), map('liner', null, { cont: true }),
      pic('silas', -0.45, 'vera.w3', { hold: 3.4 }), map('key', null, { cont: true }),
      pic('tony', 0.4, 'vera.w4', { hold: 6.6 }), close(v, null, { side: 1, d: 1.95, x: { cont: true } }),
    ] };
  };
  // ---------------------------------------------------------------- Kit on the hotel's Sky Terrace: a nervous man with a key
  HC.scenes.kitcut = (K) => {
    const { A } = K, k = K.npc('kit'), me = K.pose(A.kitMeet), mouth = A.tunnelEntry;
    face(k, me);
    return { title: 'Serena Isle', sub: 'Act II', pose: me, unarmed: true, shots: [
      two(k, me, 'kit.k1', { side: -1, d: 3.3 }),
      close(k, 'kit.k2', { side: 1, x: { act: () => K.sfx('click_metal') } }),
      over(k, me, 'kit.k3', { side: -1 }),
      close(k, 'kit.k4', { side: 1, d: 1.9, x: { hold: 2.6 } }),
      shot([mouth.x + 34, mouth.y + 15, mouth.z - 46], [mouth.x - 16, mouth.y + 12, mouth.z + 14], null, 4, { cam2: [mouth.x + 24, mouth.y + 11, mouth.z - 36], cont: true, plain: true, fade: true, far: { x: mouth.x, z: mouth.z } }),
    ] };
  };
  // ---------------------------------------------------------------- Silas Crane in his office: a generous offer
  HC.scenes.silascut = (K) => {
    const { A } = K, s = K.npc('silas'), me = K.pose(A.silasMeet), c5 = A.c5, L = AF.liner || { x: -225, z: 1450 };
    face(s, me);
    return { title: 'The Solace Queen', sub: 'Act III', pose: me, unarmed: true, shots: [
      over(s, me, 'silas.s1', { side: 1, x: { d: 3.5 } }),
      close(s, 'silas.s2', { side: -1, x: { hold: 5.6 } }), two(s, me, null, { side: -1, d: 2.6, x: { cont: true } }),
      close(s, 'silas.s3', { side: 1, d: 1.75, x: { d: 4 } }),
      shot([L.x - 104, 13, L.z - 92], [L.x - 12, 12, L.z], null, 4.2, { cam2: [L.x - 120, 9, L.z - 108], say: ['', 'Silas\u2019s launch runs the crew ashore.'], fade: true, act: () => K.sendCrew(c5, 0) }),
      shot([c5.x - 7.5, 1.4, c5.z + 11], [c5.x, c5.y + 1.5, c5.z - 1], null, 3.6, { cam2: [c5.x - 5.5, 1.6, c5.z + 8], fade: true, far: { x: c5.x, z: c5.z }, fit: 1.1 }),
    ] };
  };
  // ---------------------------------------------------------------- Act IV: the army stash
  HC.scenes.armycut = (K) => {
    const { A } = K, a = A.army, c = A.armyCrate || a, g = A.armyGate || a, s = Math.sign(g.z - a.z) || -1, p = P();
    p.yaw = Math.atan2(a.x - p.x, a.z - p.z); if (p.mesh) p.mesh.rotation.y = p.yaw;
    return { title: 'The Ochre Flats', sub: 'Act IV \u00b7 The army stash', shots: [
      shot([a.x - 34, a.y + 15, a.z + s * 44], [a.x, a.y + 1, a.z], 'vera.army2', 5, { cam2: [a.x - 20, a.y + 9.5, a.z + s * 36], hold: 6.2, fit: 1.3 }),
      shot([c.x + 4.4, c.y + 1.9, c.z + s * 4.6], [c.x, c.y + 0.5, c.z], null, 3, { cam2: [c.x + 3.2, c.y + 1.4, c.z + s * 3.5], cont: true, on: on(c, 1.2), frame: [-0.2, 0] }),
      behind(p, a, 'vera.army3', { back: 2.3, up: 1.2, x: { hold: 3.6, frame: [0.2, 0.06] } }),
      shot([g.x + 5, g.y + 1.5, g.z + s * 7], [c.x, c.y + 1, c.z], null, 3, { cam2: [g.x + 2.2, g.y + 1.45, g.z + s * 1.5], cont: true, fit: 1.1 }),
    ] };
  };
  HC.scenes.farmcut = (K) => {
    const { A } = K, d = A.farmDrop, f = A.farm, car = A.armor, y = car.yaw || 0, G = AF.heistSets.farmG || [], g = G[0] && G[0].a, p = P();
    p.yaw = Math.atan2(f.x - p.x, f.z + 8 - p.z); if (p.mesh) p.mesh.rotation.y = p.yaw;
    return { title: 'Southfield Farm', sub: 'Act IV \u00b7 Moretti\u2019s armoured car', shots: [
      behind(p, { x: f.x, y: f.y, z: f.z + 10 }, 'vera.army5', { side: -1, up: 2.6, x: { d: 4.5, act: () => K.dropCrate(true) } }),
      shot(rel(car, y, 7.2, 4.6, 1.5), [car.x, car.y + 1.3, car.z], 'vera.farm2', 5, { cam2: rel(car, y, 6.0, 5.0, 1.7), hold: 4.4, on: on(rel2(car, y, 2.8, 0), 1.6), over: true }),
      { cam: rel(car, y, 9.5, 1.2, 1.55), on: on(rel2(car, y, 3, 1), 1.4), over: true, look: (u, t, out) => { const q = g || car; out[0] = car.x + (q.x - car.x) * 0.75; out[1] = q.y + 1.25; out[2] = car.z + (q.z - car.z) * 0.75; return out; }, cont: true, d: 3, fov: 44 },
      shot(rel(car, y, 5.4, 2.9, 1.15), rel(car, y, 1.4, 0, 1.6), 'vera.farm5', 5, { cam2: rel(car, y, 4.2, 2.0, 1.4), on: on(rel2(car, y, 2.8, 0), 1.6), over: true }),
    ] };
  };
  const rel2 = (o, yaw, fwd, right) => { const q = rel(o, yaw, fwd, right, 0); return { x: q[0], y: o.y, z: q[2] }; };
  // ---------------------------------------------------------------- Dusty's Respray: in as Moretti's, out as nobody's
  HC.scenes.paintcut = (K) => {
    const { A } = K, g = A.garage, o = A.garageDoor || g, s = Math.sign(o.z - g.z) || 1;
    return { title: 'Dusty\u2019s Respray', sub: 'Act IV \u00b7 New paint', pose: K.pose(A.garageSide || g), shots: [
      shot([g.x + 5.4, g.y + 1.9, o.z + s * 7.5], [g.x, g.y + 1.5, g.z + s * 3], 'vera.garage2', 3, { cam2: [g.x + 3.2, g.y + 1.7, o.z + s * 3.5], hold: 2.9, act: () => K.sfx('latch') }),
      shot([g.x + 3.2, g.y + 3.1, g.z + s * 4.9], [g.x - 0.2, g.y + 1.1, g.z - s * 0.8], null, 4, { cam2: [g.x + 0.6, g.y + 2.7, g.z + s * 5.3], cont: true, fov: 58, act: () => K.spray() }),
      shot([o.x - 6.5, o.y + 1.5, o.z + s * 6], [g.x, g.y + 1.4, g.z + s * 4], 'vera.paint2', 5.5, { cam2: [o.x - 4.2, o.y + 1.4, o.z + s * 3.6], fade: true, act: () => K.carOut() }),
    ] };
  };
  HC.scenes.nightcut = (K) => {
    const L = K.HB.ladder, c = K.HB.rifle || L;
    return { title: 'Midnight', sub: 'Act IV \u00b7 The roof watch', pose: K.pose(L), shots: [
      shot([-64, 31, -60], [26, 34, -124], 'vera.n1', 6, { cam2: [-34, 25, -88], hold: 6.4, fit: 1.2 }),
      shot([c.x + 2.9, c.y + 1.5, c.z + 2.8], [c.x, c.y + 0.35, c.z], null, 3, { cam2: [c.x + 2.0, c.y + 1.0, c.z + 1.9], cont: true, fade: true, frame: [0.15, 0], far: { x: c.x, z: c.z }, over: true }),
    ] };
  };
  // ---------------------------------------------------------------- Corsair Key: everybody is where they said they would be, and one more
  HC.scenes.betray = (K) => {
    const { A } = K, s = A.stash, v = K.npc('vera2'), c = K.npc('silas2'), k = K.npc('kit2'), t = K.npc('tony'), me = K.pose(A.finaleMeet);
    for (const n of [v, c, k]) face(n, me);
    if (t) face(t, me);
    return { title: 'Corsair Key', sub: 'Act VI', pose: me, shots: [
      shot([s.x - 13, s.y + 6.5, s.z - 15], [s.x + 1, s.y + 1.6, s.z + 2], 'silas.k1', 3.4, { cam2: [s.x - 8, s.y + 3.6, s.z - 10], plain: true, fit: 1.2 }),
      over(c, me, 'silas.k2', { side: 1 }),
      close(k, 'kit.t1', { side: -1 }),
      close(c, 'silas.k3', { side: 1, d: 1.8 }),
      close(k, 'kit.t2', { side: -1, d: 1.7 }),
      // Tony Moretti walks into the light
      close(t, 'tony.k1', { side: -1, d: 2.3, h: 1.2, x: { d: 3.6, act: () => { K.show('tony', true); K.sfx('gun_reload'); } } }),
      close(v, 'vera.k2', { side: -1 }),
    ] };
  };
  // ---------------------------------------------------------------- first light: four bags, a borrowed plane
  HC.scenes.finale = (K) => {
    const { A } = K, s = A.stash, v = K.npc('vera2'), me = K.pose(A.finaleMeet), pl = AF.key && AF.key.plane, b = A.lootSpot || s;
    face(v, me);
    return { title: 'First light', sub: 'Corsair Key', pose: me, unarmed: true, shots: [
      two(v, me, 'vera.f1', { side: 1, d: 3.6, x: { d: 3.5 } }),
      shot([b.x - 2.9, b.y + 0.95, b.z - 4.3], [b.x, b.y + 0.72, b.z], 'vera.f2', 4, { cam2: [b.x - 2.1, b.y + 0.85, b.z - 3.5], hold: 2.9, plain: true, over: true, on: on(b, 0.9), act: () => K.sfx('money') }),
      pl ? shot([pl.x - 9, pl.y + 1.7, pl.z - 9], [pl.x, pl.y + 1.4, pl.z], null, 3, { cam2: [pl.x - 7, pl.y + 2.0, pl.z - 9.5], cont: true, plain: true }) : close(v, null, { side: 1, x: { cont: true } }),
      close(v, 'vera.f3', { side: -1 }),
      shot([s.x - 9, s.y + 3.2, s.z - 13], [s.x + 5, s.y + 2.5, s.z + 8], null, 5.5, { cam2: [s.x - 34, s.y + 30, s.z - 46], fit: 1.3 }),
    ] };
  };
  HC.make = (name, K) => (HC.scenes[name] ? HC.scenes[name](K) : null);
}
} catch (e) { AF.partError('81-heist-cuts.js', e); }
