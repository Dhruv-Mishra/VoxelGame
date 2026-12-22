// ================================================================ 70-player.js
try {
// ===== 70-player: AF.avatar (parametric voxel people — the player + the friends), 'aerial' orbit camera + 'walk' modes  (OWNER: player) =====
// AF.player = {x,y,z,yaw, body, mesh, visible, setVisible(b), teleport(x,y,z,yaw), setLook(look), crouch, setCrouch(on), noise, eyeH,
//              swimming, climbing}
//   swim: walk mode in water deeper than 1.25 m floats (feet 1.3 m under the surface) and swims (breaststroke, front crawl when
//   sprinting, treading water when still); weapons are holstered. AF.PL.waterAt(x, z) = water surface y there (-Infinity = none).
//   climb: Space (or swimming into an edge <= 0.8 m out of the water) next to a ledge up to 1.9 m above the water / 1.6 m above the feet plays
//   a climb and stands you on top (the ledge must be >= ~0.5 m deep with room to stand). Poses ride the replicated joints + root.
//   walk: C toggles a crouch (45 % speed, 1.1 m collider so you fit under 1.1 m+ gaps, bent-leg pose); sprinting / jumping stands you
//   up when there is headroom. noise (per frame) 0 still · 0.12 crouch-walk · ~0.35 walk · 1 sprint / hard landing; eyeH 1.55 / 0.95 m.
// AF.flyTo(pos, target, dur)  AF.interactTarget  AF.emit('interact', target)
{
  const PI = Math.PI;
  const V3 = () => new THREE.Vector3();
  const PL = AF.PL = AF.PL || {};

  // ------------------------------------------------------------------ AF.avatar: 1/16 m voxel people from a look
  // look = { skin, hair, hairStyle: 'short'|'fade'|'spiky'|'messy'|'long'|'wavy'|'bun'|'pony', glasses: hex|null, beard: hex|null, lips,
  //          top: { col, col2, style: 'tee'|'hoodie'|'cardigan'|'shirt'|'dress'|'vest', print: hex }, bottom: { col, style: 'jeans'|'joggers'|'shorts'|'skirt' },
  //          shoe, hat: null|'cap'|'straw', hatCol, female, height (1 = 1.75 m), extra: 'headphones'|'chain'|'bow'|null }
  const AV = AF.avatar = {};
  const geoCache = new Map();   // key -> { g, n } (n live avatars use it; AV.release disposes at 0 so outfit changes don't leak)
  // every avatar part is authored at 1/16 m, then doubled to 1/32 m and given a fine detail pass (see FINE below); the parts are merged
  // into one rig geometry per look (54-rig): one draw per person, cut at the elbows, knees and ankles
  AV.release = (P) => { if (!P || !P.keys) return; for (const k of P.keys) { const e = geoCache.get(k); if (e && --e.n <= 0) { e.g.dispose(); geoCache.delete(k); } } P.keys = null; if (P.mesh) P.mesh.geometry.dispose(); };
  AV.cached = () => geoCache.size;
  const up2 = (m) => { const o = new AF.Model(m.w * 2, m.h * 2, m.d * 2); for (let x = 0; x < m.w; x++) for (let y = 0; y < m.h; y++) for (let z = 0; z < m.d; z++) { const c = m.get(x, y, z); if (c) o.box(x * 2, y * 2, z * 2, x * 2 + 2, y * 2 + 2, z * 2 + 2, c); } return o; };
  const shade = (hex, k) => { const f = (s) => Math.max(0, Math.min(255, Math.round(((hex >> s) & 255) * k))); return (f(16) << 16) | (f(8) << 8) | f(0); };
  const pal = (L) => {
    const c = (h, j = 0.15, e = 0.25) => AF.col(h, { jitter: j, edge: e });
    const top = L.top || {}, bot = L.bottom || {};
    return {
      skin: c(L.skin, 0.08, 0.15), skinS: c(shade(L.skin, 0.88), 0.08, 0.15), eye: c(0x2a211c, 0, 0), white: c(0xf6f1e6, 0.05, 0.1), blush: c(shade(L.skin, 0.92) | 0x200000, 0.05, 0.1),
      mouth: c(L.lips || shade(L.skin, 0.7), 0, 0.1), hair: c(L.hair, 0.55, 0.3), hairD: c(shade(L.hair, 0.8), 0.45, 0.3), hairL: c(shade(L.hair, 1.35) + 0x0a0806, 0.35, 0.3), brow: c(shade(L.hair, 0.7), 0.05, 0.1),
      nose: c(shade(L.skin, 0.93), 0.05, 0.15), lace: c(0xf4f1ea, 0.05, 0.1),
      top: c(top.col, 0.2, 0.3), topD: c(shade(top.col, 0.78), 0.15, 0.3), topL: c(shade(top.col, 1.12), 0.2, 0.3), top2: c(top.col2 ?? 0xf2eee2, 0.08, 0.2), print: c(top.print ?? top.col2 ?? 0xffffff, 0.05, 0.1),
      bot: c(bot.col, 0.25, 0.3), botD: c(shade(bot.col, 0.82), 0.2, 0.3), shoe: c(L.shoe ?? 0x6a4028, 0.2, 0.35), sole: c(shade(L.shoe ?? 0x6a4028, 0.5), 0.1, 0.2),
      glass: L.glasses != null ? c(L.glasses, 0.05, 0.1) : 0, lens: AF.col(0xb8d6e4, { jitter: 0, edge: 0, rough: 0.12 }), beard: L.beard != null ? c(L.beard, 0.3, 0.3) : 0,
      hat: c(L.hatCol ?? 0x2d4270, 0.15, 0.3), hatD: c(shade(L.hatCol ?? 0x2d4270, 0.75), 0.1, 0.3), band: c(0xc0392b, 0.1, 0.2), gold: c(0xe8c050, 0.05, 0.2), phones: c(0x202024, 0.1, 0.2),
    };
  };
  // one straight leg at 1/32 m (8 x 24 x 12, the leg at z 2..10): sole, shoe with a low toe, hem, side seam. The rig bends it
  const legModel = (L, C, side) => {
    const st = L.bottom && L.bottom.style, skirt = st === 'skirt', shorts = st === 'shorts', m = new AF.Model(8, 24, 12);
    m.box(0, 4, 2, 8, 24, 10, skirt ? C.skin : C.bot);
    if (shorts) { m.box(0, 4, 2, 8, 14, 10, C.skin); m.box(0, 14, 2, 8, 15, 10, C.botD); m.box(0, 4, 2, 8, 6, 10, C.lace); }
    else if (!skirt) { m.box(0, 4, 2, 8, 5, 10, C.botD); m.box(side > 0 ? 7 : 0, 5, 5, side > 0 ? 8 : 1, 24, 6, C.botD); }
    m.box(0, 0, 1, 8, 1, 12, C.sole); m.box(0, 1, 1, 8, 4, 9, C.shoe); m.box(0, 1, 9, 8, 3, 12, C.shoe); m.box(2, 3, 9, 6, 4, 10, C.lace);
    return m;
  };
  const torsoModel = (L, C) => {
    const w = L.female ? 8 : 9, m = new AF.Model(w, 9, 5), T = L.top || {}, st = T.style || 'tee', cx = w >> 1;
    m.box(0, 0, 0, w, 1, 5, L.bottom && L.bottom.style === 'skirt' ? C.bot : C.botD);
    m.box(0, 1, 0, w, 8, 5, C.top); m.box(0, 7, 0, w, 8, 5, C.topL);
    if (st === 'cardigan' || st === 'vest' || st === 'shirt') { m.box(cx - 1, 4, 4, cx + 1, 8, 5, st === 'vest' ? C.skin : C.top2); m.box(cx, 1, 4, cx + 1, 5, 5, C.topD); }
    if (st === 'hoodie') { m.box(0, 7, 0, w, 9, 1, C.topD); m.box(cx - 2, 3, 4, cx + 2, 5, 5, C.topD); m.set(cx - 1, 6, 4, C.top2); m.set(cx + 1, 6, 4, C.top2); }
    if (st === 'tee' || st === 'dress') m.box(cx - 1, 7, 4, cx + 1, 8, 5, C.skinS);
    if (st === 'dress') { m.box(0, 3, 0, w, 4, 5, C.top2); }
    if (T.print != null) { m.box(cx - 1, 4, 4, cx + 1, 6, 5, C.print); if (st === 'tee' || st === 'hoodie') m.set(cx, 5, 4, C.top); }
    if (L.female) { m.box(1, 5, 4, 3, 7, 5, C.topL); m.box(w - 3, 5, 4, w - 1, 7, 5, C.topL); }
    if (L.extra === 'chain') { m.set(cx - 1, 7, 4, C.gold); m.set(cx, 6, 4, C.gold); m.set(cx + 1, 7, 4, C.gold); }
    if (L.extra === 'guitar') { for (let k = 0; k < 7; k++) { m.set(1 + k, 8 - k, 4, C.sole); m.set(1 + k, 8 - k, 0, C.sole); } m.box(w - 4, 1, 0, w, 5, 1, C.gold); m.box(w - 3, 5, 0, w - 2, 9, 1, C.sole); }
    m.box(cx - 1, 8, 1, cx + 2, 9, 4, C.skinS);
    return m;
  };
  // one arm at 1/32 m (6 x 18 x 7): sleeve, cuff, bare forearm, a thumb on the front of the hand
  const armModel = (L, C, side) => {
    const st = (L.top && L.top.style) || 'tee', m = new AF.Model(6, 18, 7), bare = st === 'vest' || (st === 'dress' && !L.top.sleeves);
    const to = st === 'tee' || st === 'dress' ? 12 : 4;
    m.box(0, 0, 0, 6, 18, 6, C.skin); m.box(side > 0 ? 0 : 3, 1, 6, side > 0 ? 3 : 6, 4, 7, C.skin);
    if (!bare) { m.box(0, to, 0, 6, 18, 6, C.top); m.box(0, to, 0, 6, to + 1, 6, C.topD); m.box(0, 16, 0, 6, 18, 6, C.topL); }
    return m;
  };
  const headModel = (L, C) => {
    // skin cube x1..7, y4..10, z1..7 (y0..4 = long hair hanging below the jaw)
    const m = new AF.Model(10, 15, 10), Y = 4, hs = L.hairStyle || 'short', H = C.hair;
    const X = (x) => x + 1;
    m.box(X(1), Y, 2, X(7), Y + 6, 8, C.skin); m.box(X(1), Y, 2, X(7), Y + 1, 3, C.skinS);
    m.set(X(0), Y + 2, 5, C.skinS); m.set(X(0), Y + 3, 5, C.skinS); m.set(X(7), Y + 2, 5, C.skinS); m.set(X(7), Y + 3, 5, C.skinS);
    m.set(X(2), Y + 3, 7, C.eye); m.set(X(5), Y + 3, 7, C.eye); m.set(X(2), Y + 4, 7, H); m.set(X(5), Y + 4, 7, H);
    m.set(X(3), Y + 2, 8, C.skinS); m.set(X(4), Y + 2, 8, C.skinS);
    m.set(X(3), Y + 1, 7, C.mouth); m.set(X(4), Y + 1, 7, C.mouth);
    if (L.female) { m.set(X(1), Y + 2, 7, C.blush); m.set(X(6), Y + 2, 7, C.blush); m.set(X(1), Y + 4, 7, C.eye); m.set(X(6), Y + 4, 7, C.eye); }
    // hair
    const cap = (y0) => { m.box(X(1), y0, 2, X(7), Y + 7, 8, H); m.box(X(1), Y + 7, 3, X(7), Y + 8, 7, H); };
    if (hs === 'fade') { m.box(X(1), Y + 5, 2, X(7), Y + 7, 8, H); m.box(X(1), Y + 2, 2, X(7), Y + 5, 3, C.hairD); m.box(X(1), Y + 4, 2, X(2), Y + 5, 5, C.hairD); m.box(X(6), Y + 4, 2, X(7), Y + 5, 5, C.hairD); }
    else if (hs === 'spiky') { cap(Y + 5); m.box(X(1), Y + 2, 2, X(7), Y + 5, 3, H); for (let x = 1; x < 7; x += 2) m.box(X(x), Y + 8, 3 + (x % 3), X(x + 1), Y + 9, 5 + (x % 3), H); }
    else if (hs === 'messy') { cap(Y + 5); m.box(X(1), Y + 2, 2, X(7), Y + 5, 3, H); m.box(X(0), Y + 4, 3, X(1), Y + 7, 7, H); m.box(X(7), Y + 4, 3, X(8), Y + 7, 7, H); m.box(X(2), Y + 5, 8, X(6), Y + 6, 9, H); m.set(X(3), Y + 8, 5, H); m.set(X(5), Y + 8, 3, H); }
    else if (hs === 'long' || hs === 'wavy') {
      cap(Y + 5); m.box(X(1), Y + 5, 7, X(7), Y + 6, 8, H);                                   // fringe line
      m.box(X(0), Y - 3, 2, X(1), Y + 7, 7, H); m.box(X(7), Y - 3, 2, X(8), Y + 7, 7, H);   // sides down past the jaw
      m.box(X(1), Y - 4, 1, X(7), Y + 7, 3, H);                                              // back, to the shoulders
      if (hs === 'wavy') for (let y = Y - 3; y < Y + 5; y += 2) { m.set(X(0) - 1, y, 4, H); m.set(X(8), y, 4, H); }
      if (L.bangs) m.box(X(1), Y + 4, 8, X(7), Y + 6, 9, H);
    } else if (hs === 'bun') { cap(Y + 5); m.box(X(1), Y + 2, 2, X(7), Y + 5, 3, H); m.box(X(2), Y + 8, 3, X(6), Y + 11, 6, H); m.box(X(0), Y + 3, 3, X(1), Y + 6, 6, H); m.box(X(7), Y + 3, 3, X(8), Y + 6, 6, H); }
    else if (hs === 'pony') { cap(Y + 5); m.box(X(1), Y + 2, 2, X(7), Y + 5, 3, H); m.box(X(3), Y - 2, 0, X(5), Y + 6, 2, H); }
    else { cap(Y + 5); m.box(X(1), Y + 2, 2, X(7), Y + 5, 3, H); m.box(X(1), Y + 2, 2, X(2), Y + 5, 5, H); m.box(X(6), Y + 2, 2, X(7), Y + 5, 5, H); }
    // beard
    if (C.beard) { m.box(X(1), Y, 7, X(7), Y + 2, 8, C.beard); m.box(X(1), Y, 2, X(2), Y + 3, 7, C.beard); m.box(X(6), Y, 2, X(7), Y + 3, 7, C.beard); m.set(X(3), Y + 1, 8, C.mouth); m.set(X(4), Y + 1, 8, C.mouth); m.box(X(2), Y + 2, 8, X(6), Y + 2, 8, C.beard); m.set(X(2), Y + 2, 8, C.beard); m.set(X(5), Y + 2, 8, C.beard); }
    // glasses: frames round each eye + a bridge + arms to the ears
    if (C.glass) {
      for (const ex of [2, 5]) { m.set(X(ex - 1), Y + 3, 8, C.glass); m.set(X(ex + 1) - (ex === 5 ? 0 : 0), Y + 3, 8, C.glass); m.set(X(ex), Y + 4, 8, C.glass); m.set(X(ex), Y + 2, 8, C.glass); m.set(X(ex), Y + 3, 8, C.lens); }
      m.set(X(0), Y + 4, 7, C.glass); m.set(X(7), Y + 4, 7, C.glass); m.box(X(0), Y + 4, 3, X(1), Y + 5, 7, C.glass); m.box(X(7), Y + 4, 3, X(8), Y + 5, 7, C.glass);
    }
    // hats
    if (L.hat === 'cap') { m.box(X(1), Y + 5, 2, X(7), Y + 7, 8, C.hat); m.box(X(2), Y + 7, 3, X(6), Y + 8, 7, C.hat); m.box(X(1), Y + 5, 8, X(7), Y + 6, 10, C.hatD); m.set(X(3), Y + 7, 4, C.band); }
    if (L.hat === 'straw') { m.box(X(-1), Y + 6, 0, X(9), Y + 7, 10, C.hat); m.box(X(1), Y + 7, 2, X(7), Y + 9, 8, C.hat); m.box(X(1), Y + 7, 2, X(7), Y + 8, 8, C.band); }
    if (L.extra === 'headphones') { m.box(X(0), Y + 2, 4, X(1), Y + 4, 6, C.phones); m.box(X(7), Y + 2, 4, X(8), Y + 4, 6, C.phones); m.box(X(0), Y + 7, 4, X(8), Y + 8, 5, C.phones); }
    if (L.extra === 'bow') { m.box(X(2), Y + 7, 5, X(6), Y + 9, 6, C.band); }
    return m;
  };
  const skirtModel = (L, C) => {
    const m = new AF.Model(12, 7, 8);
    for (let y = 0; y < 7; y++) { const f = Math.floor((6 - y) / 3); m.box(2 - f, y, 1 - f, 10 + f, y + 1, 7 + f, y === 0 ? C.botD : C.bot); }
    return m;
  };
  // ---- fine detail passes (coordinates in 1/32 m cells of the doubled models)
  const FINE = {
    head(m, L, C) {
      // a few light strands across the crown and a dark parting line instead of per-voxel noise (the hair colour's own jitter does the rest)
      const crown = (y) => { for (const [x0, x1, z] of [[5, 9, 7], [9, 14, 10], [6, 11, 13]]) for (let x = x0; x < x1; x++) if (m.get(x, y, z) === C.hair && !m.get(x, y + 1, z)) m.set(x, y, z, C.hairL); };
      if (!L.hat) for (let y = 23; y > 18; y--) crown(y);
      const F = 15;   // front face layer
      // eyes: white on the outer column, iris inside, a catch-light on top
      for (const [wx, ix] of [[6, 7], [13, 12]]) { m.set(wx, 14, F, C.white); m.set(wx, 15, F, C.white); m.set(ix, 14, F, C.eye); m.set(ix, 15, F, C.eye); m.set(ix, 16, F, C.skin); m.set(wx, 16, F, C.skin); }
      // brows: a thin arched line
      for (const [a, b] of [[5, 8], [12, 15]]) for (let x = a; x < b; x++) m.set(x, 17, F, C.brow);
      if (L.female) { m.set(5, 15, F, C.eye); m.set(14, 15, F, C.eye); m.set(4, 16, F, C.skin); m.set(4, 17, F, C.skin); m.set(15, 16, F, C.skin); m.set(15, 17, F, C.skin); }
      // nose: a narrow bridge with a shaded tip
      for (let x = 8; x < 12; x++) for (let y = 12; y < 14; y++) { m.set(x, y, F + 1, 0); m.set(x, y, F + 2, 0); }
      m.set(9, 13, F + 1, C.skin); m.set(10, 13, F + 1, C.skin); m.set(9, 12, F + 1, C.nose); m.set(10, 12, F + 1, C.nose);
      // mouth: a small smile (not under a beard)
      if (!C.beard) { for (let x = 8; x < 12; x++) { m.set(x, 11, F, C.skin); m.set(x, 10, F, C.skin); } m.set(9, 10, F, C.mouth); m.set(10, 10, F, C.mouth); m.set(8, 11, F, C.mouth); m.set(11, 11, F, C.mouth); }
    },
    torso(m, L, C) {
      const T = L.top || {}, st = T.style || 'tee', w = m.w, cx = w >> 1, F = m.d - 1;
      // a waist: the lower half of the trunk is a voxel narrower each side; hem line; belt buckle (trousers only)
      if (st !== 'hoodie' && st !== 'cardigan') { m.box(0, 2, 0, 1, 9, m.d, 0); m.box(w - 1, 2, 0, w, 9, m.d, 0); }
      for (let x = 0; x < w; x++) if (m.get(x, 2, F) === C.top) m.set(x, 2, F, C.topD);
      if (!(L.bottom && L.bottom.style === 'skirt')) m.box(cx - 1, 0, F, cx + 1, 2, F + 1, C.gold);
      if (st === 'shirt' || st === 'cardigan') for (let y = 4; y < 14; y += 3) m.set(cx, y, F, st === 'cardigan' ? C.gold : C.topD);
      if (st === 'shirt') { m.set(cx - 3, 15, F, C.top2); m.set(cx + 2, 15, F, C.top2); m.set(cx - 2, 14, F, C.top2); m.set(cx + 1, 14, F, C.top2); }
      if (st === 'hoodie') { m.box(cx - 2, 9, F, cx - 1, 14, F + 1, C.top2); m.box(cx + 1, 9, F, cx + 2, 14, F + 1, C.top2); m.set(cx - 2, 8, F, C.gold); m.set(cx + 1, 8, F, C.gold); m.box(cx - 4, 10, F, cx + 4, 11, F + 1, C.topD); }
      if (st === 'tee' && T.print == null) for (let x = cx - 2; x < cx + 2; x++) m.set(x, 14, F, C.topD);
    },
  };
  // the player's body: hips 0.75 m, 1.75 m tall at height 1. R = the character's own right (-x), where the gun goes
  const bodyM = (L) => { const sh = 1.23, s = L.female ? 0.33 : 0.36; return AF.rig.metrics({ hip: 0.75, knee: 0.125 + 9 / 32, hipX: L.female ? 0.11 : 0.125, sh, shX: s, elbow: sh - 10 / 32, hand: sh - 18 / 32, neck: 1.29, top: 1.29 + 0.44 }); };
  const PARTS = (L, C) => {
    const G = (m, anchor) => AF.meshModel(m, { vs: 1 / 32, anchor, flat: true }), fine = (m, fn) => { const o = up2(m); if (fn) fn(o, L, C); return o; }, M = bodyM(L), out = [];
    out.push({ g: G(fine(torsoModel(L, C), FINE.torso), [0.5, 0, 0.5]), at: [0, M.hip, 0], bone: 'torso' }, { g: G(fine(headModel(L, C), FINE.head), [0.5, 4 / 15, 0.5]), at: [0, M.neck, -0.03], bone: 'head' });
    for (const s of [1, -1]) {
      out.push({ g: G(armModel(L, C, s), [0.5, 1, 3 / 7], true), at: [s * M.shX, M.sh, 0], bone: s > 0 ? 'armL' : 'armR' });
      out.push({ g: G(legModel(L, C, s), [0.5, 1, 0.5], true), at: [s * M.hipX, M.hip, 0], bone: s > 0 ? 'legL' : 'legR' });
    }
    if (L.bottom && L.bottom.style === 'skirt') out.push({ g: G(fine(skirtModel(L, C)), [0.5, 1, 0.5], true), at: [0, M.hip + 0.02, 0], bone: 'torso', skirt: true });
    return { parts: out, M };
  };
  // a joint as the poses see it: rotation.x / y / z (set()), position; no scene object behind it
  class Rot { constructor() { this.x = this.y = this.z = 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
  class Joint { constructor() { this.rotation = new Rot(); this.position = new Rot(); } }
  const JN = ['hips', 'chest', 'head', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR', 'footL', 'footR'];
  const O3U = THREE.Object3D.prototype.updateMatrixWorld;
  // { root (Group), mesh (the one draw), hips / chest / head / arm / fore / leg / shin / foot joints, gun (Object3D in the right hand: held
  // things go there), fig (rig pose + metrics), sitting, bent }. The joints reach the instance buffer when the mesh's matrix updates
  AV.build = (L) => {
    const RG = AF.rig, C = pal(L), key = 'av' + JSON.stringify(L), keys = [];
    let e = geoCache.get(key); if (!e) { const { parts, M } = PARTS(L, C); e = { g: RG.geo(parts, M), M, n: 0 }; geoCache.set(key, e); } e.n++; keys.push(key);
    const root = new THREE.Group(); root.name = 'avatar'; root.scale.setScalar(L.height || 1);
    const P = { root, keys, sitting: false, bent: false, gunFree: false, wide: 1 };
    for (const j of JN) P[j] = new Joint(); P.hips.position.y = 0.75;
    const one = RG.solo(e.g), mesh = P.mesh = one.mesh; mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'avatar-body'; root.add(mesh);
    P.fig = new RG.Fig(L, e.M, null); P.tris = e.g.index.count / 3;
    const gun = P.gun = new THREE.Group(); gun.name = 'avatar-hand'; gun.matrixAutoUpdate = false; root.add(gun);
    mesh.updateMatrixWorld = function (force) { AV.sync(P, one); O3U.call(this, force); };
    AV.toJoints(P);
    return P;
  };
  // joints -> instance attributes (only what changed is uploaded) + the hand's matrix for held things
  const HM = new THREE.Matrix4(), HE = new THREE.Euler();
  AV.sync = (P, one) => {
    const a = one.array, J = P.fig.P, R = AF.rig.J, hy = P.hips.position.y - 0.75;
    const put = (i, v) => { if (a[i] !== Math.fround(v)) { a[i] = v; put.ch = true; } }; put.ch = false;
    J[R.THL] = P.legL.rotation.x; J[R.KNL] = P.shinL.rotation.x; J[R.THR] = P.legR.rotation.x; J[R.KNR] = P.shinR.rotation.x; J[R.FTL] = P.footL.rotation.x; J[R.FTR] = P.footR.rotation.x; J[R.SPR] = (P.legL.rotation.z - P.legR.rotation.z) * 0.5;
    J[R.ALX] = P.armL.rotation.x; J[R.ALZ] = P.armL.rotation.z; J[R.ALT] = P.armL.rotation.y; J[R.ELL] = P.foreL.rotation.x; J[R.ARX] = P.armR.rotation.x; J[R.ARZ] = P.armR.rotation.z; J[R.ART] = P.armR.rotation.y; J[R.ELR] = P.foreR.rotation.x;
    J[R.TX] = P.chest.rotation.x; J[R.TY] = P.chest.rotation.y; J[R.TZ] = P.chest.rotation.z; J[R.HX] = P.head.rotation.x; J[R.HD] = P.head.rotation.y; J[R.HY] = hy;
    for (let i = 0; i < 20; i++) if (i !== R.HY) put(8 + i, J[i]);
    put(8 + R.HY, Math.floor((hy + 2) * 1000 + 0.5) + AF.clamp(J[R.SPR] + 0.5, 0.002, 0.998));
    put(5, P.wide); if (put.ch) one.dirty();
    if (P.gun.children.length) {
      const M = P.fig.M, g = P.gun; HM.makeRotationFromEuler(HE.set(J[R.TX], J[R.TY], J[R.TZ], 'XYZ')); HM.elements[13] = M.hip + hy; AF.rig.handLocal(J, M, true, g.matrix);
      if (!P.gunFree) { const m = g.matrix.elements, x = m[12], y = m[13], z = m[14]; g.matrix.makeRotationFromEuler(HE.set(P.gun.rotation.x - PI / 2, P.gun.rotation.y, 0, 'YXZ')); g.matrix.setPosition(x, y, z); }
      g.matrix.premultiply(HM); g.matrixWorldNeedsUpdate = true;
    }
  };
  // rig pose -> joints (after a pose writer ran on P.fig.P)
  AV.toJoints = (P) => {
    const J = P.fig.P, R = AF.rig.J; P.hips.position.y = 0.75 + J[R.HY];
    P.legL.rotation.set(J[R.THL], 0, J[R.SPR]); P.legR.rotation.set(J[R.THR], 0, -J[R.SPR]); P.shinL.rotation.x = J[R.KNL]; P.shinR.rotation.x = J[R.KNR]; P.footL.rotation.x = J[R.FTL]; P.footR.rotation.x = J[R.FTR];
    P.armL.rotation.set(J[R.ALX], J[R.ALT], J[R.ALZ]); P.armR.rotation.set(J[R.ARX], J[R.ART], J[R.ARZ]); P.foreL.rotation.x = J[R.ELL]; P.foreR.rotation.x = J[R.ELR];
    P.chest.rotation.set(J[R.TX], J[R.TY], J[R.TZ]); P.head.rotation.set(J[R.HX], J[R.HD], 0);
  };
  // feet level with the ground whatever the legs do (remote players: the ankles aren't on the wire)
  AV.autoFeet = (P) => { P.footL.rotation.x = AF.clamp(-(P.legL.rotation.x + P.shinL.rotation.x), -1, 1); P.footR.rotation.x = AF.clamp(-(P.legR.rotation.x + P.shinR.rotation.x), -1, 1); };
  // sit / stand: hips on a seat (seatH = seat height above the feet), thighs level, shins down
  AV.sit = (P, on, seatH = 0.75) => {
    if (P.sitting === on && P.seatH === seatH) return; P.sitting = on; P.seatH = seatH; P.bent = false; P.wide = 1;
    if (on) { AF.rig.sit(P.fig.P, P.fig.M, 0, 0, null, (seatH + 0.12) / (P.root.scale.y || 1)); P.fig.P[AF.rig.J.HY] = (seatH + 0.12) / (P.root.scale.y || 1) - 0.75; } else { P.fig.P.fill(0); }
    AV.toJoints(P);
  };
  // the first-person pieces of a look: slimmer, longer arms with real hands (1/44 m: sleeve or bare forearm, cuff, four fingers, a
  // thumb) posed in eye space, and the trunk + legs you see looking down
  const fpArm = (L, C, side) => {
    const st = (L.top && L.top.style) || 'tee', bare = st === 'vest' || (st === 'dress' && !L.top.sleeves), short = bare || st === 'tee' || st === 'dress', m = new AF.Model(6, 34, 7), t = side > 0 ? 0 : 4;
    m.box(1, 0, 1, 5, 4, 5, C.skin); m.box(1, 4, 1, 5, 7, 6, C.skin); for (let x = 2; x < 5; x += 2) m.box(x, 0, 5, x + 1, 4, 6, C.skin); m.box(1, 0, 5, 2, 4, 6, C.skin); m.box(3, 0, 5, 4, 4, 6, C.skinS);   // fingers + palm
    m.box(t, 3, 4, t + 2, 7, 6, C.skin); m.box(t, 1, 5, t + 1, 4, 6, C.skin);   // thumb
    m.box(1, 7, 1, 5, 9, 5, C.skin);
    if (short) { m.box(0, 9, 1, 5, 34, 6, C.skin); if (!bare) { m.box(0, 26, 0, 6, 34, 7, C.top); m.box(0, 26, 0, 6, 27, 7, C.topD); } }
    else { m.box(0, 9, 0, 6, 34, 6, C.top); m.box(0, 9, 0, 6, 11, 6, st === 'shirt' || st === 'cardigan' || st === 'suit' ? C.top2 : C.topD); }
    if (L.extra === 'chain' && side > 0) m.box(1, 8, 1, 5, 9, 5, C.gold);
    return m;
  };
  AV.fpGeo = (L) => {
    const C = pal(L), RG = AF.rig, { parts, M } = PARTS(L, C), V = 1 / 44, sh = 1.24, A = RG.metrics({ hip: 0.75, knee: 0.4, hipX: 0.1, sh, shX: 0.235, elbow: sh - 17 * V, hand: sh - 34 * V, neck: 1.3, top: 1.7 }), arms = [];
    for (const s of [1, -1]) arms.push({ g: AF.meshModel(fpArm(L, C, s), { vs: V, anchor: [0.5, 1, 3 / 7], flat: true }), at: [s * A.shX, sh, 0], bone: s > 0 ? 'armL' : 'armR' });
    return { A, M, arms: RG.geo(arms, A), body: RG.geo(parts.filter((q) => q.bone === 'torso' || q.bone === 'legL' || q.bone === 'legR'), M) };
  };
  AV.crouchLegs = (P, on) => { P.bent = on; };
  const bentLegs = AV.crouchLegs;
  // idle / walk / run / crouch / jump / land / sit, shared by the player, the friends and the title. st = { phase (cycles), speed, air, t,
  // land, crouch (0..1) }; optional lookYaw, typing, fwd (-1..1 = heading · travel), side, id, turn. Springs carry starts, stops and landings
  const GO = {};
  AV.animate = (P, st, dt, hs, onGround) => {
    const RG = AF.rig, F = P.fig, J = F.P, R = RG.J, M = F.M, o = Object.assign(GO, RG.O);
    st.t += dt; const v0 = st.speed || 0; st.speed = AF.lerp(v0, hs, 1 - Math.exp(-dt * 11)); if (hs < 0.05 && st.speed < 0.03) st.speed = 0;
    const s = st.speed, sc = P.root.scale.y || 1, id = st.id == null ? (st.id = Math.random() * 9) : st.id, d1 = Math.max(dt, 1e-3);
    if (P.sitting) {
      RG.sit(J, M, st.t, id, st, ((P.seatH ?? 0.75) + 0.12) / sc); J[R.HY] = ((P.seatH ?? 0.75) + 0.12) / sc - 0.75; if (st.lookYaw != null) J[R.HD] = st.lookYaw;
      AV.toJoints(P); return;
    }
    const fwd = st.fwd == null || !isFinite(st.fwd) ? 1 : AF.clamp(st.fwd, -1, 1), back = fwd < -0.25;
    st.dirS = AF.lerp(st.dirS == null ? 1 : st.dirS, back ? -1 : 1, 1 - Math.exp(-dt * 9));
    st.phase = ((st.phase || 0) + s / sc * dt * RG.cpm(s / sc, M)) % 1;
    const yaw = P.root.rotation.y; if (st.yaw0 == null) st.yaw0 = yaw; const tr = AF.angDiff(st.yaw0, yaw) / d1; st.yaw0 = yaw; st.turn = AF.lerp(st.turn || 0, Math.abs(tr) > 12 ? 0 : tr, 1 - Math.exp(-dt * 7));
    st.acc = AF.lerp(st.acc || 0, AF.clamp((s - v0) / d1, -25, 25) * (back ? -1 : 1), 1 - Math.exp(-dt * 7));
    // landing: a critically damped squash; a jump tucks the legs up, a fall reaches down with them
    if (st.land > 0) { st.sqV = (st.sqV || 0) - st.land * 1.9; st.land = 0; }
    st.sqV = (st.sqV || 0) + (-(st.sq || 0) * 150 - (st.sqV || 0) * 20) * dt; st.sq = AF.clamp((st.sq || 0) + st.sqV * dt, -0.3, 0.05);
    st.air = AF.lerp(st.air || 0, onGround ? 0 : 1, 1 - Math.exp(-dt * (onGround ? 16 : 10)));
    o.v = s / sc * (st.dirS < 0 ? -1 : 1); o.k = AF.smooth(0.05, 0.8, s) * Math.abs(st.dirS); o.ph = st.phase; o.side = 1 - Math.abs(fwd); o.crouch = st.crouch || 0; o.t = st.t; o.id = id; o.lean = AF.clamp(st.acc * 0.011, -0.16, 0.2); o.turn = st.turn;
    RG.gait(J, M, o);
    const sq = st.sq || 0;
    if (sq < -0.004) { J[R.HY] += sq; const y = -(M.L + J[R.HY]), k = Math.max(0, 1 - o.k); if (k > 0) { RG.leg(J, R.THL, M, 0.04, y, 0); RG.leg(J, R.THR, M, -0.03, y, 0); } J[R.TX] -= sq * 1.5; J[R.HX] += sq; }
    const a = st.air;
    if (a > 0.01) {
      const vy = st.vy || 0, up = AF.clamp(0.5 + vy * 0.09, 0, 1), k = a;
      RG.leg(ST_Q, R.THL, M, 0.2 * up + 0.06, -(M.L * (0.98 - 0.3 * up)), 0.35); RG.leg(ST_Q, R.THR, M, -0.2 * up - 0.02, -(M.L * (0.97 - 0.12 * up)), 0.5);
      for (const i of LEGI) J[i] = AF.lerp(J[i], ST_Q[i], k);
      const fl = Math.sin(st.t * 11) * 0.12 * (1 - up);
      J[R.ALX] = AF.lerp(J[R.ALX], -0.9 * up - 0.35 + fl, k); J[R.ARX] = AF.lerp(J[R.ARX], -0.45 * up - 0.3 - fl, k); J[R.ALZ] = AF.lerp(J[R.ALZ], 0.5 + 0.5 * (1 - up), k); J[R.ARZ] = -J[R.ALZ];
      J[R.ELL] = AF.lerp(J[R.ELL], -0.9, k); J[R.ELR] = AF.lerp(J[R.ELR], -0.9, k); J[R.TX] = AF.lerp(J[R.TX], 0.1 + 0.08 * (1 - up), k); J[R.HY] = AF.lerp(J[R.HY], 0, k);
    }
    J[R.HD] += st.lookYaw != null ? st.lookYaw : Math.sin(st.t * 0.37 + id) * 0.3 * (1 - o.k) * (1 - o.k);
    if (st.gesture) { st.gK = AF.lerp(st.gK || 0, st.gesture.on ? 1 : 0, 1 - Math.exp(-dt * 6)); if (st.gK > 0.01) RG.gesture[st.gesture.id](J, M, st.t, st.gK, id); }
    P.bent = o.crouch > 0.5; AV.toJoints(P);
  };
  const ST_Q = new Float32Array(32), LEGI = [0, 1, 2, 3, 18, 19];
  AV.DEFAULT = { skin: 0xe9b48c, hair: 0x6b4226, hairStyle: 'short', top: { col: 0xb8322c, col2: 0xf2eee2, style: 'cardigan' }, bottom: { col: 0x3f5f8f, style: 'jeans' }, shoe: 0x6a4028, hat: 'cap', hatCol: 0x2d4270 };

  // ------------------------------------------------------------------ the player
  const body = { x: 0, y: 0.25, z: 28, vy: 0, r: 0.3, h: 1.7, onGround: true };
  const AN = { phase: 0, speed: 0, air: 0, t: 0, land: 0, crouch: 0 };
  const STAND_H = 1.7, CROUCH_H = 1.1, EYE_STAND = 1.55, EYE_CROUCH = 0.95;
  const player = AF.player = {
    x: 0, y: 0.25, z: 28, yaw: PI, body, mesh: null, visible: true, parts: null, look: AV.DEFAULT,
    // stance (KeyC on foot): crouch = toggled state; noise = how loud the player is this frame (0 still, ~0.12 crouch-walk, ~0.35 walk,
    // 1 sprint or a hard landing); eyeH = head height above the feet (the stealth line-of-sight target)
    crouch: false, noise: 0, eyeH: EYE_STAND,
    // walk mode in deep water floats + swims (PL.swim); climbing = a ledge climb / mantle is playing (PL.climb, ~0.6-0.85 s)
    swimming: false, climbing: false,
    // false (and stays crouched) when there is no headroom to stand up
    setCrouch(on) {
      on = !!on; if (on === player.crouch) return true;
      if (!on && AF.boxBlocked && AF.boxBlocked(body.x, body.y, body.z, body.r, STAND_H)) return false;
      player.crouch = on; body.h = on ? CROUCH_H : STAND_H; AF.emit('crouch', on); return true;
    },
    setVisible(b) { player.visible = !!b; showBody(); },
    teleport(x, y, z, yaw) {
      if (!isFinite(x) || !isFinite(z)) return;
      const yy = isFinite(y) ? y : 60;
      const s = AF.surfaceBelow ? AF.surfaceBelow(x, z, yy + 0.6, isFinite(y) ? 3 : 80) : yy;
      body.x = x; body.z = z; body.y = isFinite(s) ? (isFinite(y) ? Math.max(s, y - 0.6) : s) : yy; body.vy = 0; body.onGround = true;
      if (isFinite(yaw)) { player.yaw = yaw; WK.camYaw = yaw + PI; }
      player.x = body.x; player.y = body.y; player.z = body.z;
      WK.boom = 0.5; WK.blend = 1; LS.ok = false;
      if (player.mesh) { player.mesh.position.set(body.x, body.y, body.z); player.mesh.rotation.y = player.yaw; }
    },
    setLook(look) {
      player.look = look || AV.DEFAULT;
      const vis = player.mesh ? player.mesh.visible : true;
      if (player.mesh) AF.scene.remove(player.mesh);
      AV.release(player.parts);
      const P = AV.build(player.look);
      // the player is always near the camera: keep it out of the distance cull
      P.root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      player.parts = P; player.mesh = P.root; P.root.name = 'player';
      P.root.position.set(body.x, body.y, body.z); P.root.rotation.y = player.yaw; P.root.visible = vis;
      AF.scene.add(P.root); fpLook(player.look);
      AF.emit('look', P);
    },
  };

  // third person: drawn; first person (PL.fpBody): only its shadow is (layer 1, the sun's shadow pass); PL.hideMesh: neither
  let bodyLayer = 0;
  const showBody = () => {
    const m = player.mesh, P = player.parts; if (!m) return; const v = player.visible && !PL.hideMesh; if (m.visible !== v) m.visible = v;
    const l = PL.fpBody ? AF.rig.SHADE : 0; if (l !== bodyLayer || P.layer !== l) { bodyLayer = P.layer = l; P.mesh.layers.set(l); }
    for (const c of P.gun.children) if (c.layers.mask !== 1 << l) c.traverse((o) => o.layers.set(l));
  };
  PL.showBody = showBody;
  // ------------------------------------------------------------------ helpers
  const groundAt = (x, z) => (AF.W && AF.W.groundY ? AF.W.groundY(x, z) : 0);
  const solid = (x, y, z) => AF.solidAt ? AF.solidAt(x, y, z) : y < groundAt(x, z);
  const cam = () => AF.camera;
  const inModal = () => !!(AF.ui && AF.ui.modalOpen && AF.ui.modalOpen());
  const onPanel = () => !!(AF.ui && AF.ui.pointerOnPanel);
  const markInput = () => { AE.lastInput = AF.clock.t; };

  // ------------------------------------------------------------------ AERIAL
  const AE = PL.aerial = {
    focus: new THREE.Vector3(10, 0, -10), dist: 300, yaw: 0, pitch: 0.4,
    f: new THREE.Vector3(10, 0, -10), d: 300, y: 0, p: 0.4,
    lastInput: 0, fly: null, spin: 0, started: false,
  };
  const MIN_P = 12 * PI / 180, MAX_P = 85 * PI / 180, MIN_D = 15, MAX_D = 1900;
  const orbitFrom = (pos, target) => {
    const dx = pos[0] - target[0], dy = pos[1] - target[1], dz = pos[2] - target[2];
    const d = Math.max(MIN_D, Math.min(MAX_D, Math.hypot(dx, dy, dz)));
    return { f: new THREE.Vector3(target[0], target[1], target[2]), d, yaw: Math.atan2(dx, dz), pitch: AF.clamp(Math.asin(AF.clamp(dy / Math.hypot(dx, dy, dz), -1, 1)), MIN_P, MAX_P) };
  };
  const setOrbit = (o, snap) => {
    AE.focus.copy(o.f); AE.dist = o.d; AE.yaw = o.yaw; AE.pitch = o.pitch;
    if (snap) { AE.f.copy(o.f); AE.d = o.d; AE.y = o.yaw; AE.p = o.pitch; }
  };
  const applyAerialCamera = () => {
    const c = cam(), cp = Math.cos(AE.p);
    const px = AE.f.x + Math.sin(AE.y) * cp * AE.d, pz = AE.f.z + Math.cos(AE.y) * cp * AE.d;
    let py = Math.max(AE.f.y + Math.sin(AE.p) * AE.d, groundAt(px, pz) + 2.0);
    let k = 0; while (k++ < 40 && solid(px, py, pz)) py += 0.5;
    c.position.set(px, py, pz);
    AF.camTarget.copy(AE.f);
    c.lookAt(AE.f);
    AF.shadowFocus.set(AE.f.x, 0, AE.f.z);
    AF.shadowRadius = Math.round(AF.clamp(AE.d * 0.5, 70, 220) / 10) * 10;
  };
  AF.flyTo = (pos, target, dur) => {
    if (!pos || !target) return;
    const o = orbitFrom(pos, target);
    if (AF.mode !== 'aerial') AF.setMode('aerial', { keep: true, noSnap: true });
    const travel = Math.hypot(o.f.x - AE.f.x, o.f.z - AE.f.z);
    // long hops take a little longer: the streamers load the destination (AF.stream.focus) while the camera is on its way
    AE.fly = { t: 0, dur: dur || AF.clamp(1.4 + travel / 150, 1.6, 5), f0: AE.f.clone(), d0: AE.d, y0: AE.y, p0: AE.p, o, bump: Math.max(0, travel * 0.55 - Math.max(AE.d, o.d) * 0.3) };
    AF.stream.focus = { x: o.f.x, z: o.f.z };
    markInput();
  };
  PL.lookView = { pos: [150, 128, -300], target: [10, 8, -10] };
  PL.stopCine = () => {};

  AF.modes.aerial = {
    enter(opts = {}, from) {
      const c = cam();
      if (opts.pos && opts.target) setOrbit(orbitFrom(opts.pos, opts.target), !opts.glide);
      else if (from === 'walk' || opts.focusPlayer) {
        const o = { f: new THREE.Vector3(body.x, body.y, body.z), d: 46, yaw: WK.camYaw, pitch: 0.62 };
        AE.f.set(body.x, body.y + 1.5, body.z); AE.d = Math.max(4, c.position.distanceTo(AE.f)); AE.y = WK.camYaw; AE.p = AF.clamp(WK.camPitch, MIN_P, MAX_P);
        setOrbit(o, false);
      } else if (opts.keep || opts.noSnap) {
        const t = AF.camTarget && AF.camTarget.lengthSq() > 0 ? AF.camTarget : new THREE.Vector3(0, 0, 0);
        setOrbit(orbitFrom([c.position.x, c.position.y, c.position.z], [t.x, t.y, t.z]), true);
      } else if (!AE.started || from == null) {
        const v = AF.PLAN.views[0];
        setOrbit(orbitFrom(v.pos, v.target), true);
      }
      AE.started = true; AE.lastInput = AF.clock.t; AE.lockY = !!(opts.pos && opts.target);
      PL.fpBody = PL.hideMesh = false; showBody();
      AF.interactTarget = null;
      applyAerialCamera();
    },
    exit() { AE.fly = null; AF.stream.focus = null; },
    update(dt) {
      const I = AF.input, m = I.mouse, modal = inModal();
      const shift = I.key('ShiftLeft') || I.key('ShiftRight');
      const titleUp = !!(AF.ui && AF.ui.titleOpen && AF.ui.titleOpen());
      if (!modal && !titleUp) {
        if (onPanel()) { /* dragging a UI control */ }
        else if ((m.buttons & 2) || ((m.buttons & 1) && shift) || (m.buttons & 4)) {
          if (m.dx || m.dy) {
            const k = AE.dist * 0.0016, cy = Math.cos(AE.yaw), sy = Math.sin(AE.yaw), sp = Math.max(0.35, Math.sin(AE.pitch));
            AE.focus.x += (-m.dx * cy - m.dy * sy / sp) * k;
            AE.focus.z += (m.dx * sy - m.dy * cy / sp) * k; AE.lockY = false;
            markInput(); AE.fly = null;
          }
        } else if (m.buttons & 1) {
          if (m.dx || m.dy) { AE.yaw -= m.dx * 0.0055; AE.pitch = AF.clamp(AE.pitch + m.dy * 0.004, MIN_P, MAX_P); markInput(); AE.fly = null; }
        }
        if (m.wheel) {
          if (m.wheel < 0 && AE.dist <= MIN_D * 1.35 && AF.modes.walk) { AE.zin = (AE.zin || 0) - m.wheel; if (AE.zin > 120) { AE.zin = 0; AF.setMode('walk', { x: body.x, y: body.y, z: body.z, yaw: player.yaw }); return; } }
          else AE.zin = 0;
          AE.dist = AF.clamp(AE.dist * Math.exp(m.wheel * 0.0011), MIN_D, MAX_D); markInput(); AE.fly = null;
        }
        let fx = 0, fz = 0;
        if (I.key('KeyW') || I.key('ArrowUp')) fz -= 1;
        if (I.key('KeyS') || I.key('ArrowDown')) fz += 1;
        if (I.key('KeyA') || I.key('ArrowLeft')) fx -= 1;
        if (I.key('KeyD') || I.key('ArrowRight')) fx += 1;
        if (fx || fz) {
          const sp = AE.dist * (shift ? 1.8 : 0.9) * dt, cy = Math.cos(AE.yaw), sy = Math.sin(AE.yaw);
          AE.focus.x += (fx * cy + fz * sy) * sp; AE.focus.z += (-fx * sy + fz * cy) * sp; AE.lockY = false;
          markInput(); AE.fly = null;
        }
        if (I.key('KeyQ')) { AE.yaw += dt * 1.3; markInput(); AE.fly = null; }
        if (I.key('KeyE')) { AE.yaw -= dt * 1.3; markInput(); AE.fly = null; }
        if (I.key('Equal') || I.key('NumpadAdd')) { AE.dist = AF.clamp(AE.dist * Math.exp(-dt * 1.5), MIN_D, MAX_D); markInput(); }
        if (I.key('Minus') || I.key('NumpadSubtract')) { AE.dist = AF.clamp(AE.dist * Math.exp(dt * 1.5), MIN_D, MAX_D); markInput(); }
        if (I.hit('Tab')) { AF.setMode('walk', { x: body.x, y: body.y, z: body.z, yaw: player.yaw }); return; }
      }
      const bounds = AF.PLAN.world.play;
      AE.focus.x = AF.clamp(AE.focus.x, bounds.x0, bounds.x1); AE.focus.z = AF.clamp(AE.focus.z, bounds.z0, AF.PLAN.world.bounds.z1);
      const idleFor = AF.clock.t - AE.lastInput;
      const spinT = (idleFor > 25 || titleUp) && !AE.fly ? 1 : 0;
      AE.spin = AF.lerp(AE.spin, spinT, 1 - Math.exp(-dt * 0.6));
      AE.yaw += dt * 0.035 * AE.spin;
      if (AE.fly) {
        const F = AE.fly; F.t += dt;
        const u = AF.clamp(F.t / F.dur, 0, 1), e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        AE.f.lerpVectors(F.f0, F.o.f, e);
        AE.d = Math.exp(AF.lerp(Math.log(F.d0), Math.log(F.o.d), e)) + Math.sin(u * PI) * F.bump;
        AE.y = F.y0 + AF.angDiff(F.y0, F.o.yaw) * e;
        AE.p = AF.lerp(F.p0, F.o.pitch, e);
        AE.focus.copy(AE.f); AE.dist = F.o.d; AE.yaw = AE.y; AE.pitch = F.o.pitch;
        if (u >= 1) { AE.fly = null; AE.yaw = F.o.yaw; AE.y = F.o.yaw; AE.lockY = true; if (F.then) F.then(); }
      } else {
        const k = 1 - Math.exp(-dt * 6);
        const gy = groundAt(AE.focus.x, AE.focus.z);
        if (!AE.lockY) AE.focus.y = AF.lerp(AE.focus.y, Math.max(0, gy), 1 - Math.exp(-dt * 3));
        AE.f.lerp(AE.focus, k);
        AE.d = Math.exp(AF.lerp(Math.log(AE.d), Math.log(AE.dist), k));
        AE.y += AF.angDiff(AE.y, AE.yaw) * k;
        AE.p = AF.lerp(AE.p, AE.pitch, k);
      }
      if (!AE.fly && AF.stream.focus) AF.stream.focus = null;
      applyAerialCamera();
      player.x = body.x; player.y = body.y; player.z = body.z;
      if (player.parts) AV.animate(player.parts, AN, dt, 0, true);
    },
  };

  // ray pick: march the voxel world (heightmap + solid voxels + colliders) from the camera through the pointer
  const RC = new THREE.Raycaster(), NDC = new THREE.Vector2();
  AF.pickWorld = (clientX, clientY, maxD = 1400) => {
    const cv = AF.renderer.domElement, r = cv.getBoundingClientRect();
    NDC.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    RC.setFromCamera(NDC, cam());
    const o = RC.ray.origin, d = RC.ray.direction;
    let t = 0.5, step = 0.5;
    for (; t < maxD; t += step) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      const bounds = AF.PLAN.world.bounds;
      if (x < bounds.x0 || x > bounds.x1 || z < bounds.z0 || z > bounds.z1) { if (t > 50 && y < -20) break; continue; }
      if (solid(x, y, z)) {
        let a = t - step, b = t;
        for (let i = 0; i < 8; i++) { const mm = (a + b) / 2; if (solid(o.x + d.x * mm, o.y + d.y * mm, o.z + d.z * mm)) b = mm; else a = mm; }
        return { x: o.x + d.x * a, y: o.y + d.y * a, z: o.z + d.z * a, t: a };
      }
      step = t > 200 ? 1.0 : 0.5;
      if (y < -16) break;
    }
    return null;
  };
  const landingFor = (p) => {
    const gy = groundAt(p.x, p.z);
    const b = AF.buildingAt && AF.buildingAt(p.x, Math.min(p.y, gy + 1.2), p.z) || (p.y > gy + 2.5 && AF.buildings.find((B) => p.x >= B.box[0] && p.x <= B.box[3] && p.z >= B.box[2] && p.z <= B.box[5]));
    if (b && p.y > gy + 2.5 && b.doors && b.doors.length) {
      const d = b.doors[0];
      return { x: d.x - Math.sin(d.yaw || 0) * 1.5, y: (d.y ?? 0.25) + 0.3, z: d.z - Math.cos(d.yaw || 0) * 1.5, yaw: d.yaw || 0 };
    }
    return { x: p.x, y: AF.surfaceBelow ? AF.surfaceBelow(p.x, p.z, p.y + 0.6, 6) : gy, z: p.z, yaw: AE.y + PI };
  };
  PL.flyDownTo = (p) => {
    const L = landingFor(p), back = AE.y;
    AF.flyTo([L.x + Math.sin(back) * 9, L.y + 6, L.z + Math.cos(back) * 9], [L.x, L.y + 1, L.z], 1.5);
    if (AE.fly) AE.fly.then = () => AF.setMode('walk', { x: L.x, y: L.y, z: L.z, yaw: back + PI });
  };
  document.getElementById('cv').addEventListener('dblclick', (e) => {
    if (!AF.ready || AF.mode !== 'aerial' || inModal()) return;
    const p = AF.pickWorld(e.clientX, e.clientY); if (p) PL.flyDownTo(p);
  });

  // ------------------------------------------------------------------ WALK (third person + first person)
  const WK = PL.walk = { camYaw: 0, camPitch: 0.22, boom: 3, near: 3, fp: false, blend: 1, from: V3(), fromQ: new THREE.Quaternion(), lastMouse: 0, indoor: 0 };
  const TMP = V3(), LOOK = V3(), QT = new THREE.Quaternion();
  const WALK = 5.8, RUN = 9.5, CROUCH_K = 0.45;
  const NZ = { land: 0, landK: 0 };
  const vel = { x: 0, z: 0 };
  // knockback (hits, explosions, cars): adds to the walk velocity; vy > 0 throws the body up
  PL.push = (vx, vz, vy) => { vel.x += vx; vel.z += vz; if (vy) { body.vy = vy; body.onGround = false; } };
  // nearest usable interaction; entries may supply dist(px,pz) (e.g. distance to a car's body, not its centre)
  const findInteract = () => {
    let best = null, bd = 1e9;
    const px = body.x, pz = body.z, py = body.y + 1.0;
    for (const it of AF.interacts) {
      const dy = (it.y ?? py) - py;
      if (Math.abs(dy) > 2.4) continue;
      const dx = it.x - px, dz = it.z - pz, r = it.r ?? 2.2;
      if (dx * dx + dz * dz > (r + 4) * (r + 4)) continue;
      let d = it.dist ? it.dist(px, pz) : Math.hypot(dx, dz);
      if (d > r) continue;
      d -= it.prio || 0;
      if (d >= bd) continue;
      let ok = true; if (it.can) { try { ok = !!it.can(); } catch (e) { ok = false; } }
      if (!ok) continue;
      bd = d; best = it;
    }
    return best;
  };
  // boom ray (third person): 0.21 m strides with a five-probe cross, then a bisection back to ~3 cm (a third of the probes of the
  // old 7 cm march); BR holds the frame's ray so nothing is allocated per frame
  const BR = { px: 0, py: 0, pz: 0, dx: 0, dy: 0, dz: 0, rx: 0, rz: 0, max: 0 }, BOOM_LIFTS = [0.35, 0.7, 1.05], BOOM_MARGIN = 0.28;
  const boomHit = (t, lift) => {
    const x = BR.px + BR.dx * t, y = BR.py + lift + BR.dy * t, z = BR.pz + BR.dz * t, ox = BR.rx * 0.14, oz = BR.rz * 0.14;
    return solid(x, y, z) || solid(x, y + 0.14, z) || solid(x, y - 0.14, z) || solid(x + ox, y, z + oz) || solid(x - ox, y, z - oz);
  };
  const boomMarch = (lift) => {
    let prev = 0.1;
    for (let t = 0.1; t <= BR.max + BOOM_MARGIN; t += 0.21) {
      if (boomHit(t, lift)) {
        let a = prev, b = t;
        for (let i = 0; i < 3; i++) { const m = (a + b) / 2; if (boomHit(m, lift)) b = m; else a = m; }
        return Math.max(0.12, a - BOOM_MARGIN);
      }
      prev = t;
    }
    return BR.max;
  };
  const walkCamera = (dt) => {
    const c = cam();
    // pivot height eases over steps and kerbs (a 0.55 m step-up no longer jolts the view); teleports and jumps > 1.5 m snap
    const eyeY = body.y + (1.58 - (EYE_STAND - EYE_CROUCH) * AN.crouch) * (player.look.height || 1);
    if (!Number.isFinite(WK.py) || Math.abs(eyeY - WK.py) >= 1.5 || WK.blend < 1) WK.py = eyeY;
    else WK.py += (eyeY - WK.py) * (1 - Math.exp(-dt * (body.onGround ? 16 : 30)));
    const hx = body.x, hy = PL.scope ? eyeY : WK.fp ? AF.clamp(WK.py, eyeY - 0.28, eyeY + 0.08) : WK.py, hz = body.z;
    // first person, or looking through a sniper scope (PL.scope, 77-combat): the lens at the eye
    if (WK.fp || PL.scope) {
      c.position.set(hx, hy + 0.04, hz);
      const p = -WK.camPitch, yaw = WK.camYaw + PI;
      LOOK.set(hx + Math.sin(yaw) * Math.cos(p) * 10, hy + 0.04 + Math.sin(p) * 10, hz + Math.cos(yaw) * Math.cos(p) * 10);
      c.lookAt(LOOK);
      PL.hideMesh = !!PL.scope; PL.fpBody = !PL.scope; showBody();
    } else {
      const cp = Math.cos(WK.camPitch), dx = Math.sin(WK.camYaw) * cp, dy = Math.sin(WK.camPitch), dz = Math.cos(WK.camYaw) * cp;
      const rx = Math.cos(WK.camYaw), rz = -Math.sin(WK.camYaw);
      // indoors (a ceiling overhead or inside a building box): re-tested only after moving 0.4 m (the building scan is linear)
      if (!(Math.abs(hx - WK.inX) + Math.abs(hz - WK.inZ) + Math.abs(body.y - WK.inY) < 0.4)) {
        WK.inX = hx; WK.inZ = hz; WK.inY = body.y; WK.inside = false;
        for (let y = hy + 0.4; y < hy + 2.5; y += 0.3) if (solid(hx, y, hz)) { WK.inside = true; break; }
        if (!WK.inside) WK.inside = !!(AF.buildingAt && AF.buildingAt(hx, body.y + 1, hz));
      }
      WK.indoor = AF.lerp(WK.indoor, WK.inside ? 1 : 0, 1 - Math.exp(-dt * 4));
      // AF.view near / far; aiming (PL.aim, 77-combat) pulls in over the shoulder
      const tele = PL.aim ? AF.clamp((44 - (PL.aimFov || 40)) / 22, 0, 1) : 0, zoom = PL.aim ? 0.45 + 0.13 * tele : AF.view.dist[AF.view.i];   // a longer lens stands further back and further out
      const maxBoom = AF.lerp(5.4 * zoom, 2.8 * Math.min(1.2, zoom), WK.indoor);
      WK.shK = AF.lerp(WK.shK ?? 0, PL.aim ? 1 : 0, 1 - Math.exp(-dt * 9)); let shoulder = AF.lerp(AF.lerp(0.6, 0.46, WK.indoor), AF.lerp(0.74, 0.6, WK.indoor) + 0.22 * tele, WK.shK) * Math.min(1, c.aspect);   // an upright phone keeps you in the middle
      for (let s = 0.1; s <= shoulder; s += 0.1) if (solid(hx + rx * (s + 0.12), hy, hz + rz * (s + 0.12))) { shoulder = Math.max(0, s - 0.2); break; }
      shoulder = WK.sh = Math.min(shoulder + 0.1, AF.lerp(WK.sh ?? shoulder, shoulder, 1 - Math.exp(-dt * 12)));   // a doorpost slides the view over, it doesn't jerk it
      const px = hx + rx * shoulder, py = hy, pz = hz + rz * shoulder;
      BR.px = px; BR.py = py; BR.pz = pz; BR.dx = dx; BR.dy = dy; BR.dz = dz; BR.rx = rx; BR.rz = rz; BR.max = maxBoom;
      let want = boomMarch(0), wantLift = 0;
      if (want < maxBoom * 0.8) {
        const need = Math.min(maxBoom * 0.8, want + 1.2);
        for (const L of BOOM_LIFTS) {
          if (solid(hx, hy + L + 0.3, hz)) break;
          const w = boomMarch(L);
          if (w >= need) { want = w; wantLift = L; break; }
        }
      }
      // whiskers either side of the boom (one a frame): the camera starts to close in before a corner reaches it, so walls never pop it
      WK.wh = !WK.wh; { const o = WK.wh ? 0.22 : -0.22, c0 = Math.cos(o), s0 = Math.sin(o); BR.dx = dx * c0 + dz * s0; BR.dz = dz * c0 - dx * s0; const w = boomMarch(wantLift); BR.dx = dx; BR.dz = dz; if (WK.wh) WK.whL = w; else WK.whR = w; }
      const side = Math.max(Math.min(WK.whL ?? maxBoom, WK.whR ?? maxBoom), want * 0.76);
      WK.lift = AF.lerp(WK.lift || 0, wantLift, 1 - Math.exp(-dt * (wantLift > (WK.lift || 0) ? 9 : 3)));
      const hard = WK.lift > 0.02 ? (Math.abs(WK.lift - wantLift) < 0.01 ? want : boomMarch(WK.lift)) : (wantLift ? boomMarch(0) : want);
      const tgt = Math.min(want, hard, AF.lerp(maxBoom, side, 0.65));
      WK.boom = AF.lerp(WK.boom, tgt, 1 - Math.exp(-dt * (tgt < WK.boom ? (hard < WK.boom ? 16 : 5) : 2.6)));
      WK.boom = Math.min(WK.boom, hard + 0.12);
      let cx = px + dx * WK.boom, cy = py + WK.lift + dy * WK.boom, cz = pz + dz * WK.boom;
      // swimming: the camera stays above the surface (looking up from low no longer dives the lens under the water)
      if (SW.on && cy < SW.wy + 0.3) cy = SW.wy + 0.3;
      // squeezed against the back: look over the shoulder instead of through the head
      const tight = 1 - AF.smooth(0.55, 1.25, WK.boom); if (tight > 0.01) { const u = 0.2 * tight; if (!solid(cx, cy + u + 0.12, cz)) cy += u; }
      for (let k = 0; k < 8 && solid(cx, cy, cz); k++) { const u = WK.boom * (1 - (k + 1) / 8); cx = px + dx * u; cy = py + WK.lift + dy * u; cz = pz + dz * u; if (k === 7) { cx = hx; cy = hy + 0.1; cz = hz; } }
      WK.near = Math.hypot(cx - hx, cy - hy, cz - hz);
      TMP.set(cx, cy, cz);
      LOOK.set(px - dx * 8, py - dy * 8 + 0.55, pz - dz * 8);
      if (WK.blend < 1) {
        WK.blend = Math.min(1, WK.blend + dt / 0.45);
        const e = 1 - Math.pow(1 - WK.blend, 4);
        c.position.lerpVectors(WK.from, TMP, e);
        c.lookAt(LOOK); QT.copy(c.quaternion); c.quaternion.slerpQuaternions(WK.fromQ, QT, e);
      } else { c.position.copy(TMP); c.lookAt(LOOK); }
      PL.fpBody = false; PL.hideMesh = WK.near < 0.62; showBody();
    }
    // a running stride widens the view a touch (eased, outdoors only); aiming narrows it (a rifle scope further, and quicker)
    const fov = PL.aim ? PL.aimFov || 40 : WK.fp ? 62 : (c.aspect < 1 ? 62 : 50) + (WK.running ? 4 * (1 - WK.indoor) : 0);
    WK.fov = AF.lerp(WK.fov || 50, fov, 1 - Math.exp(-dt * (PL.scope || (WK.fov || 50) < 24 ? 14 : 4)));
    if (Math.abs(c.fov - WK.fov) > 0.02) { c.fov = WK.fov; c.updateProjectionMatrix(); }
    AF.camTarget.set(hx, hy, hz);
    AF.shadowFocus.set(body.x, 0, body.z); AF.shadowRadius = 70;
  };

  // ------------------------------------------------------------------ WATER: surfaces, swimming, ledge climbs
  // Surfaces: every water mesh but the sea, rasterised into 1 m cells as it is added (02 releases the arrays after upload; 16 m tiles of
  // Float32 heights, NaN = dry, ~0.5 MB), the harbour south of the quay, and the outland's lakes / rivers / sea (07 O.waterY).
  const HBR = AF.PLAN.harbour, WTILE = new Map();
  let wCells = 0;
  const tKey = (ix, iz) => ((ix >> 4) + 1024) * 2048 + ((iz >> 4) + 1024);
  const wGet = (ix, iz) => { const T = WTILE.get(tKey(ix, iz)); return T ? T[((ix & 15) << 4) | (iz & 15)] : NaN; };
  const wSet = (ix, iz, y) => {
    const k = tKey(ix, iz); let T = WTILE.get(k); if (!T) { T = new Float32Array(256).fill(NaN); WTILE.set(k, T); }
    const i = ((ix & 15) << 4) | (iz & 15), o = T[i]; if (o !== o) { wCells++; T[i] = y; } else if (y > o) T[i] = y;
  };
  const waterCells = (geo) => {
    const ud = geo && geo.userData, pa = geo && geo.attributes && geo.attributes.position;
    if (!ud || ud.sea || !pa || !pa.array || pa.isInterleavedBufferAttribute || pa.itemSize !== 3) return;
    const A = pa.array, ix = geo.index ? geo.index.array : null, n = ix ? ix.length : pa.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const a = (ix ? ix[t] : t) * 3, b = (ix ? ix[t + 1] : t + 1) * 3, c = (ix ? ix[t + 2] : t + 2) * 3;
      const ax = A[a], az = A[a + 2], bx = A[b], bz = A[b + 2], cx = A[c], cz = A[c + 2], y = (A[a + 1] + A[b + 1] + A[c + 1]) / 3;
      const d = (bx - ax) * (cz - az) - (bz - az) * (cx - ax); if (Math.abs(d) < 1e-9) continue;
      const x0 = Math.floor(Math.min(ax, bx, cx)), x1 = Math.floor(Math.max(ax, bx, cx)), z0 = Math.floor(Math.min(az, bz, cz)), z1 = Math.floor(Math.max(az, bz, cz));
      if ((x1 - x0 + 1) * (z1 - z0 + 1) > 250000) continue;
      for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) {
        const px = i + 0.5, pz = k + 0.5;
        const w0 = ((bx - px) * (cz - pz) - (bz - pz) * (cx - px)) / d, w1 = ((cx - px) * (az - pz) - (cz - pz) * (ax - px)) / d;
        if (w0 < -1e-6 || w1 < -1e-6 || 1 - w0 - w1 < -1e-6) continue;
        wSet(i, k, y);
      }
    }
  };
  { const add0 = AF.addWater; AF.addWater = (geo, mat) => { try { waterCells(geo); } catch (e) { AF.warnOnce('player: water cells', e); } return add0(geo, mat); }; }
  try { for (const w of (AF.world && AF.world.water) || []) waterCells(w.geo); } catch (e) { /* arrays already released */ }
  // water surface y at (x, z), -Infinity where there is none
  const waterAt = PL.waterAt = (x, z) => {
    let y = -Infinity;
    const v = wGet(Math.floor(x), Math.floor(z)); if (v === v) y = v;
    if (AF.W.col(x, z) < 0) { const O = AF.outland, o = O && O.waterY ? O.waterY(x, z) : null; if (o != null && o > y) y = o; }
    else if (z >= HBR.coastZ && HBR.waterY > y) y = HBR.waterY;
    return y;
  };
  PL.waterCells = () => wCells;

  // swim: feet SINK under the surface; starts where the bottom is SWIM_IN below the surface, ends (stand up) above SWIM_OUT
  const SINK = 1.3, SWIM_IN = 1.25, SWIM_OUT = 1.05, SWIM = 2.3, SWIM_RUN = 3.7, CLIMB_WATER = 1.9;   // quays: 1.5 m + a 0.25 m coping
  const SW = PL.swim = { on: false, wy: -Infinity, floor: 0, vy: 0, w: 0, crawl: 0, pb: 0, pc: 0, t: 0, bob: 0, push: 0, wall: false, busy: false, hid: null, posed: false, sT: 0 };
  const CL = PL.climb = { on: false, t: 0, dur: 0.7, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, water: false };
  const MB_WALK = { step: 0.55 }, MB_SWIM = { step: 0.55, fly: true }, SND = { vol: 1, rate: 1 };
  // Depenetration. moveBody's landing samples the footprint at 9 points (0.29 m apart, voxels are 0.25 m) and falls without a box
  // test, so a jump can come down around a post / thin collider and end up inside it. Resolve the overlap: lift onto it first
  // (the missed surface), else slide out sideways along a clear line (never through a wall), else back to the last safe spot.
  const LS = { x: 0, y: 0, z: 0, ok: false };
  const RING_X = [1, 0.7071, 0, -0.7071, -1, -0.7071, 0, 0.7071], RING_Z = [0, 0.7071, 1, 0.7071, 0, -0.7071, -1, -0.7071];
  // order: a small lift (the missed landing surface), a short sideways slide along a clear line, a taller lift (spawns only),
  // then the last safe spot along a clear line
  // segClear from a point that may sit INSIDE the solid being escaped: rayHit counts a start inside a box / voxel as a hit at 0,
  // so walk out of that solid first (≤ maxIn metres, 0.05 m steps), then the rest of the line must be clear (a second wall blocks)
  const exitClear = (x0, y0, z0, x1, y1, z1, maxIn) => {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = Math.hypot(dx, dy, dz);
    if (L < 1e-6) return !AF.solidAt(x0, y0, z0);
    const ux = dx / L, uy = dy / L, uz = dz / L, lim = Math.min(maxIn, L);
    let s = 0;
    while (s <= lim && AF.solidAt(x0 + ux * s, y0 + uy * s, z0 + uz * s)) s += 0.05;
    if (s > lim) return false;
    // the walk stops ON the exit face (solidAt is half-open, rayHit's slab test counts a start on a face as a hit): step past it
    if (s > 0) { s = Math.min(s + 0.02, L); if (s >= L) return true; }
    return AF.segClear(x0 + ux * s, y0 + uy * s, z0 + uz * s, x1, y1, z1);
  };
  const freeSpot = (maxLift) => {
    const B = AF.boxBlocked, x = body.x, y = body.y, z = body.z, r = body.r, h = body.h, lo = Math.min(maxLift, 0.6);
    for (let up = 0.05; up <= lo + 1e-6; up += 0.05) if (!B(x, y + up, z, r, h)) { body.y = y + up; return true; }
    // sideways: the nearest ring first = the shallowest way out (minimum translation), out to 1.2 m for a centre inside a wide object
    const my = y + Math.min(1, h * 0.6);
    for (let rad = 0.15; rad <= 1.21; rad += 0.15) for (let i = 0; i < 8; i++) {
      const cx = x + RING_X[i] * rad, cz = z + RING_Z[i] * rad;
      if (!B(cx, y, cz, r, h) && exitClear(x, my, z, cx, my, cz, rad)) { body.x = cx; body.z = cz; return true; }
    }
    for (let up = lo + 0.05; up <= maxLift + 1e-6; up += 0.05) if (!B(x, y + up, z, r, h)) { body.y = y + up; return true; }
    // last safe spot: only when near AND the line back is open at knee and chest height past the solid we are in (never through
    // a second wall / floor)
    if (LS.ok && Math.abs(LS.x - x) + Math.abs(LS.z - z) + Math.abs(LS.y - y) < 3 && !B(LS.x, LS.y, LS.z, r, h)) {
      const k = Math.min(0.5, h * 0.3), c = Math.min(1.2, h * 0.7);
      if (exitClear(x, y + k, z, LS.x, LS.y + k, LS.z, 1.2) && exitClear(x, y + c, z, LS.x, LS.y + c, LS.z, 1.2)) { body.x = LS.x; body.y = LS.y; body.z = LS.z; return true; }
    }
    return false;
  };
  const depenetrate = () => {
    if (!AF.boxBlocked) return;
    if (AF.boxBlocked(body.x, body.y, body.z, body.r, body.h)) {
      const y0 = body.y;
      if (freeSpot(0.6) && body.y > y0) { body.vy = Math.min(body.vy, 0); body.onGround = true; }
    } else if (body.onGround) { LS.x = body.x; LS.y = body.y; LS.z = body.z; LS.ok = true; }
  };
  const sfx = (id, vol, rate) => { if (!AF.audio || !AF.audio.play) return; SND.vol = vol; SND.rate = rate; AF.audio.play(id, SND); };
  // deep enough to swim at (x, z) with the feet at y? Leaves the surface in SW.wy, the bottom under it in SW.floor
  const deepAt = (x, z, y, need) => {
    const wy = SW.wy = waterAt(x, z);
    if (wy === -Infinity) return false;
    SW.floor = AF.surfaceBelow(x, z, wy + 0.05, 40);
    if (y > wy - 0.3 || SW.floor > wy - need) return false;
    return !(AF.liner && AF.liner.where && AF.liner.where(x, y + 1, z));
  };
  const splash = (x, z, k) => {
    const P = AF.fx && AF.fx.smoke; if (!P) return;
    const n = Math.round((6 + k * 6) * (AF.MOBILE ? 0.5 : 1)), L = 0.94 - 0.66 * ((AF.time && AF.time.night) || 0);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * PI * 2, r = Math.random(), out = 0.8 + k * 0.5 + r;
      P.spawn(x + Math.sin(a) * 0.4, SW.wy + 0.05, z + Math.cos(a) * 0.4, Math.sin(a) * out, 1.4 + k * 0.6 + r * 1.6, Math.cos(a) * out, 0.5 + r * 0.4, 0.25, 0.9, -9.8, 0.86 * L, 0.91 * L, 0.95 * L);
    }
  };
  const startSwim = (vy0, quiet) => {
    SW.on = true; player.swimming = true; SW.vy = AF.clamp(vy0 || 0, -7, 0) * 0.45; SW.w = 0; SW.crawl = 0; SW.push = 0; SW.sT = 0.8;
    if (player.crouch) { player.crouch = false; body.h = STAND_H; AF.emit('crouch', false); }
    AN.crouch = 0; if (player.parts) bentLegs(player.parts, false);
    body.vy = 0; body.onGround = true; vel.x *= 0.5; vel.z *= 0.5;
    if (!quiet) { const imp = -(vy0 || 0); splash(body.x, body.z, Math.min(4, imp * 0.35)); sfx(imp > 4 ? 'splash' : 'step_water', Math.min(1, 0.4 + imp * 0.08), 0.9 + Math.random() * 0.2); }
    AF.emit('swim', true);
  };
  const stopSwim = () => { if (!SW.on) return; SW.on = false; player.swimming = false; body.vy = 0; body.onGround = true; AF.emit('swim', false); };

  // ledge in direction (dx, dz): the first column within 0.4-0.8 m whose top is in [minTop, maxTop], with a stand spot >= 0.25 m past
  // it at the same height (so not a fence or a railing), room to stand there, and headroom straight up + halfway across
  const LG = { x: 0, y: 0, z: 0 };
  const ledgeDir = (dx, dz, minTop, maxTop) => {
    const r = body.r;
    for (let d = 0.4; d < 0.9; d += 0.2) {
      const cx = body.x + dx * d, cz = body.z + dz * d;
      const top = AF.surfaceBelow(cx, cz, maxTop + 0.01, maxTop - minTop + 0.5);
      if (!(top >= minTop && top <= maxTop + 0.01) || AF.solidAt(cx, top + 0.12, cz)) continue;
      for (let e = d + 0.45; e > d + 0.2; e -= 0.2) {
        const sx = body.x + dx * e, sz = body.z + dz * e, s2 = AF.surfaceBelow(sx, sz, top + 0.3, 0.6);
        if (!(Math.abs(s2 - top) <= 0.3) || AF.boxBlocked(sx, s2 + 0.02, sz, r, STAND_H)) continue;
        if (AF.boxBlocked(body.x, s2 + 0.02, body.z, r, STAND_H) || AF.boxBlocked((body.x + sx) * 0.5, s2 + 0.02, (body.z + sz) * 0.5, r, STAND_H)) continue;
        LG.x = sx; LG.y = s2; LG.z = sz; return true;
      }
      return false;
    }
    return false;
  };
  const startClimb = (yaw, water) => {
    CL.on = true; player.climbing = true; CL.t = 0; CL.water = water;
    CL.x0 = body.x; CL.y0 = body.y; CL.z0 = body.z; CL.x1 = LG.x; CL.y1 = LG.y; CL.z1 = LG.z;
    CL.dur = AF.clamp(0.42 + (CL.y1 - CL.y0) * 0.16, 0.55, 0.85);
    player.yaw = yaw; vel.x = vel.z = 0; body.vy = 0; body.onGround = true;
    if (player.crouch) { player.crouch = false; body.h = STAND_H; AF.emit('crouch', false); }
    if (SW.on) { stopSwim(); sfx('step_water', 0.7, 0.8); }
    AF.emit('climb', water ? 'water' : 'ledge');
  };
  // the ledge straight ahead, else 25 degrees either side
  const tryClimb = (dx, dz, minTop, maxTop, water) => {
    if (!(maxTop > minTop)) return false;
    const a0 = Math.atan2(dx, dz);
    for (let k = 0; k < 3; k++) {
      const a = a0 + (k === 1 ? 0.45 : k === 2 ? -0.45 : 0);
      if (ledgeDir(Math.sin(a), Math.cos(a), minTop, maxTop)) { startClimb(a, water); return true; }
    }
    return false;
  };
  // pull up first (hands on the edge), then over it: kinematic, the path was checked clear when the climb started
  const climbStep = (dt) => {
    CL.t += dt; const u = Math.min(1, CL.t / CL.dur), uy = AF.smooth(0, 0.55, u), uh = AF.smooth(0.45, 1, u);
    body.x = AF.lerp(CL.x0, CL.x1, uh); body.z = AF.lerp(CL.z0, CL.z1, uh); body.y = AF.lerp(CL.y0, CL.y1, uy);
    body.vy = 0; body.onGround = true; vel.x = vel.z = 0;
    if (u >= 1) { CL.on = false; player.climbing = false; AN.land = 0.5; sfx(CL.water ? 'step_water' : 'step_concrete', 0.6, 0.9); }
  };
  const swimMove = (dt, moving, dx, dz) => {
    AF.moveBody(body, vel.x * dt, vel.z * dt, dt, MB_SWIM);
    if (!deepAt(body.x, body.z, body.y, SWIM_OUT)) {
      // found your feet (a beach, a ramp, a shelf): stand on the bottom; off the water entirely: walking takes over
      stopSwim();
      if (SW.wy > -Infinity && SW.floor > body.y && SW.floor < body.y + 0.6 && !AF.boxBlocked(body.x, SW.floor, body.z, body.r, body.h)) body.y = SW.floor;
      return;
    }
    // float: a spring to SINK under the surface (a dip after jumping in), never through the bottom or into a ceiling
    const target = SW.wy - SINK;
    SW.vy += ((target - body.y) * 28 - SW.vy * 7) * dt;
    let y = body.y + SW.vy * dt;
    if (y > body.y && AF.boxBlocked(body.x, y, body.z, body.r, body.h)) { y = body.y; SW.vy = 0; }
    if (y < SW.floor) { y = SW.floor; SW.vy = Math.max(0, SW.vy); }
    body.y = y; body.vy = 0; body.onGround = true;
    // a wall ahead turns you upright; swimming on into an edge <= 0.8 m out of the water (pontoons, ramps, low decks) climbs out
    SW.wall = AF.solidAt(body.x + dx * 0.75, SW.wy - 0.15, body.z + dz * 0.75) || AF.solidAt(body.x + dx * 1.1, SW.wy - 0.15, body.z + dz * 1.1);
    if (moving && (body.hitWall || SW.wall)) { if ((SW.push += dt) > 0.18) { SW.push = 0; tryClimb(dx, dz, SW.wy - 0.4, SW.wy + 0.8, true); } }
    else SW.push = 0;
  };

  // ---- poses (after combat's arm overlay; everything rides the replicated root pose + joints, so co-op peers see it as is)
  const angLerp = (a, b, t) => a + AF.angDiff(a, b) * t;
  const bump = (u, a, b) => (u <= a || u >= b ? 0 : Math.sin((u - a) / (b - a) * PI));
  // breaststroke keys: u, arm x, arm abduction, legs x, elbow, knee (reach / out-sweep / in-sweep + knees drawn / shoot forward + kick / glide)
  const BK = [0, -2.95, 0.1, 0.05, -0.08, 0.1, 0.4, -1.9, 1.0, 0.1, -0.5, 0.25, 0.55, -1.55, 0.35, -0.95, -1.9, 1.95, 0.72, -2.8, 0.1, 0.1, -0.5, 0.2, 1, -2.95, 0.1, 0.05, -0.08, 0.1];
  const BS = { ax: 0, az: 0, lx: 0, el: 0, kn: 0 };
  const breast = (u) => {
    let i = 0; while (i < 18 && BK[i + 6] < u) i += 6;
    const e0 = AF.clamp((u - BK[i]) / (BK[i + 6] - BK[i]), 0, 1), e = e0 * e0 * (3 - 2 * e0);
    BS.ax = AF.lerp(BK[i + 1], BK[i + 7], e); BS.az = AF.lerp(BK[i + 2], BK[i + 8], e); BS.lx = AF.lerp(BK[i + 3], BK[i + 9], e); BS.el = AF.lerp(BK[i + 4], BK[i + 10], e); BS.kn = AF.lerp(BK[i + 5], BK[i + 11], e);
  };
  const poseSwim = (P, dt) => {
    const S = SW, hs = WK.speed || 0, moving = hs > 0.35 && !S.wall;
    S.t += dt;
    S.w += ((moving ? 1 : 0) - S.w) * (1 - Math.exp(-dt * 3.5));
    S.crawl += ((moving && WK.running ? 1 : 0) - S.crawl) * (1 - Math.exp(-dt * 3));
    const pb0 = S.pb, pc0 = S.pc;
    S.pb = (S.pb + dt * (0.45 + hs * 0.17)) % 1;
    S.pc = (S.pc + dt * (0.35 + hs * 0.13)) % 1;
    const w = S.w, cw = S.crawl, t = S.t;
    // treading water: upright, forearms sculling in front, a slow eggbeater kick, looking around
    let aLx = -0.75 + Math.sin(t * 3.4) * 0.16, aRx = -0.75 + Math.sin(t * 3.4 + 0.4) * 0.16, azL = 0.75 + Math.sin(t * 3.4 + 1.2) * 0.2, azR = 0.75 + Math.sin(t * 3.4 + 1.6) * 0.2, eL = -0.75 + Math.sin(t * 3.4 + 2) * 0.25, eR = -0.75 + Math.sin(t * 3.4 + 2.4) * 0.25;
    let lL = -0.45 + Math.sin(t * 2.6) * 0.35, lR = -0.45 - Math.sin(t * 2.6) * 0.35, kL = 0.85 + Math.sin(t * 2.6 + 1.2) * 0.5, kR = 0.85 - Math.sin(t * 2.6 + 1.2) * 0.5, pitch = 0.1, roll = 0, hx = -0.05, hy = Math.sin(t * 0.45) * 0.5, cx = 0.05 + Math.sin(t * 1.7) * 0.03;
    if (w > 0.01) {
      breast(S.pb);
      let sLx = BS.ax, sRx = BS.ax, sLz = BS.az, sRz = BS.az, sLl = BS.lx, sRl = BS.lx, sEl = BS.el, sEr = BS.el, sKl = BS.kn, sKr = BS.kn, sp = 1.18 - 0.28 * bump(S.pb, 0.3, 0.68), sroll = 0, shy = 0;
      if (cw > 0.01) {
        // front crawl: each arm a full circle (pull under the body, recover high-elbowed over the back), flutter kick from the hips with
        // loose knees, the body rolls, a breath to the side every cycle
        const L = S.pc, R = (S.pc + 0.5) % 1;
        const cLx = AF.angDiff(0, -PI + L * 2 * PI), cRx = AF.angDiff(0, -PI + R * 2 * PI), rL = L > 0.5 ? Math.sin((L - 0.5) * 2 * PI) : 0, rR = R > 0.5 ? Math.sin((R - 0.5) * 2 * PI) : 0;
        const f = S.pc * 2 * PI * 3, fl = Math.sin(f) * 0.3;
        sLx = angLerp(sLx, cLx, cw); sRx = angLerp(sRx, cRx, cw); sLz = AF.lerp(sLz, 0.14 + rL * 0.5, cw); sRz = AF.lerp(sRz, 0.14 + rR * 0.5, cw);
        sEl = AF.lerp(sEl, -0.12 - 1.25 * rL - 0.55 * bump(L, 0.12, 0.5), cw); sEr = AF.lerp(sEr, -0.12 - 1.25 * rR - 0.55 * bump(R, 0.12, 0.5), cw);
        sLl = AF.lerp(sLl, 0.04 + fl, cw); sRl = AF.lerp(sRl, 0.04 - fl, cw); sKl = AF.lerp(sKl, 0.22 + 0.2 * Math.sin(f - 0.9), cw); sKr = AF.lerp(sKr, 0.22 - 0.2 * Math.sin(f - 0.9), cw);
        sp = AF.lerp(sp, 1.3, cw); sroll = Math.sin(S.pc * 2 * PI) * -0.38 * cw; shy = bump(R, 0.55, 0.95) * -0.9 * cw;
      }
      aLx = angLerp(aLx, sLx, w); aRx = angLerp(aRx, sRx, w); azL = AF.lerp(azL, sLz, w); azR = AF.lerp(azR, sRz, w); eL = AF.lerp(eL, sEl, w); eR = AF.lerp(eR, sEr, w);
      lL = AF.lerp(lL, sLl, w); lR = AF.lerp(lR, sRl, w); kL = AF.lerp(kL, sKl, w); kR = AF.lerp(kR, sKr, w); pitch = AF.lerp(pitch, sp, w); roll = sroll * w;
      hx = AF.lerp(hx, -sp * 0.85, w); hy = AF.lerp(hy, shy, w); cx = AF.lerp(cx, 0, w);
    }
    P.armL.rotation.set(aLx, 0, azL); P.armR.rotation.set(aRx, 0, -azR); P.foreL.rotation.x = eL; P.foreR.rotation.x = eR;
    const sprd = 0.05 + (1 - w) * 0.12 + (1 - cw) * w * bump(S.pb, 0.45, 0.8) * 0.35;
    P.legL.rotation.set(lL, 0, sprd); P.legR.rotation.set(lR, 0, -sprd); P.shinL.rotation.x = kL; P.shinR.rotation.x = kR; P.footL.rotation.x = P.footR.rotation.x = 0.35 + 0.45 * w;
    P.chest.rotation.set(cx, 0, 0); P.head.rotation.set(hx, hy, 0); P.hips.position.y = 0.75;
    // the root pivots at the feet: shift it back so the body lies over the collider, shoulders just under the (bobbing) surface
    const s = player.look.height || 1, yaw = player.yaw, back = 0.8 * s * Math.sin(pitch);
    S.bob = Math.sin(t * 1.7) * 0.035 + Math.sin(t * 0.63 + 1) * 0.02;
    P.root.position.set(body.x - Math.sin(yaw) * back, body.y + SINK + S.bob - 1.23 * s * Math.cos(pitch) + 0.03, body.z - Math.cos(yaw) * back);
    P.root.rotation.set(pitch, yaw, roll, 'YXZ');
    // strokes: a hand entering (crawl), the kick (breaststroke), the odd slosh treading water
    if (w > 0.5) {
      if (cw > 0.5) { if ((pc0 < 0.5 && S.pc >= 0.5) || S.pc < pc0) sfx('step_water', 0.35, 1.05 + Math.random() * 0.15); }
      else if (pb0 < 0.6 && S.pb >= 0.6) sfx('step_water', 0.45, 0.8 + Math.random() * 0.1);
    } else if ((S.sT -= dt) <= 0) { S.sT = 1.8 + Math.random(); sfx('step_water', 0.18, 0.7); }
  };
  // climb: reach up onto the edge, pull (elbows close, knees up), press down as the hips clear it, a knee onto the edge, stand
  const poseClimb = (P) => {
    const u = Math.min(1, CL.t / CL.dur), e1 = AF.smooth(0, 0.22, u), e2 = AF.smooth(0.22, 0.58, u), e3 = AF.smooth(0.6, 1, u), mix = (a, b, c, d) => AF.lerp(AF.lerp(AF.lerp(a, b, e1), c, e2), d, e3);
    const ax = mix(-0.4, -2.8, -0.55, 0.1), az = mix(0.1, 0.16, 0.3, 0.08), el = mix(-0.4, -0.25, -0.75, -0.2) - 1.3 * bump(u, 0.18, 0.62), pitch = mix(0.02, 0.12, 0.5, 0);
    P.armL.rotation.set(ax, 0, az); P.armR.rotation.set(ax, 0, -az); P.foreL.rotation.x = P.foreR.rotation.x = el;
    P.legL.rotation.set(mix(0, -0.5, -1.7, 0), 0, 0.04); P.shinL.rotation.x = mix(0.1, 0.9, 1.9, 0.05); P.legR.rotation.set(mix(0.05, 0.05, 0.1, 0), 0, -0.04); P.shinR.rotation.x = mix(0.1, 0.35, 0.7, 0.05);
    AV.autoFeet(P); P.footR.rotation.x = mix(0.2, 0.6, 0.5, 0);
    P.chest.rotation.set(AF.lerp(0.1 * e1, 0.35, e2) * (1 - e3), 0, 0); P.head.rotation.set(AF.lerp(-0.5 * e1, -0.15, e2) * (1 - e3), 0, 0);
    P.hips.position.y = 0.75 - 0.07 * bump(u, 0.5, 1);
    // leaning in pivots on the feet: until the body is over the edge, hold the shoulders back at the wall
    const back = 0.95 * Math.sin(pitch) * (1 - AF.smooth(0.25, 0.5, u));
    P.root.position.set(body.x - Math.sin(player.yaw) * back, body.y, body.z - Math.cos(player.yaw) * back); P.root.rotation.set(pitch, player.yaw, 0, 'YXZ');
  };
  // weapons are holstered in the water and while climbing: combat (151) sees PL.busy, the held item hides
  AF.onTick('player-water-busy', 150.5, () => { if (AF.mode === 'walk' && (SW.on || CL.on) && !PL.busy) { PL.busy = true; SW.busy = true; } });
  AF.onTick('player-water-pose', 151.5, (dt) => {
    if (SW.busy) { SW.busy = false; PL.busy = false; }
    const P = player.parts;
    if (!P || AF.mode !== 'walk' || !(SW.on || CL.on)) {
      if (SW.hid) { SW.hid.visible = true; SW.hid = null; }
      if (SW.posed && P) { SW.posed = false; P.root.rotation.set(0, player.yaw, 0); if (!P.sitting) P.hips.position.y = 0.75; }
      return;
    }
    const CB = AF.combat; if (CB && CB.held && CB.held.visible) { CB.held.visible = false; SW.hid = CB.held; }
    SW.posed = true;
    if (CL.on) poseClimb(P); else poseSwim(P, dt);
  });

  // ------------------------------------------------------------------ FIRST PERSON: arms + weapon in eye space, your own body below
  // Drawn 0.4x the size right in front of the eye (the same picture, but nothing ever reaches into a wall); lit like everything else.
  // Eye space = the rig's: x + left, y up, z ahead, metres. Hands are placed by IK from the shoulders; the gun is a second mesh of the
  // held model. State comes from 77-combat (raise, sprint, reload, recoil, swing) and the swim / climb code above.
  const FV = PL.fpv = { grp: null, body: null, arms: null, gun: null, gunId: null, fig: null, K: 0.4, on: false, muz: new THREE.Vector3(-0.14, -0.12, 0.6), sx: 0, sy: 0, sr: 0, yaw: 0, pit: 0, kz: 0, kzv: 0, kp: 0, kpv: 0, shot: -9, draw: 1, dy: 0, wall: 0, up: 0, y: 0 };
  const EY = 1.43, EZ = -0.1, GS = 0.5;   // the eye in the arms' rest pose; the held models are chunky for third person
  // per class: hip [x, y, z, pitch (down +), yaw (left +), roll], how far along the barrel the left hand sits, aimed z
  const FPH = {
    pistol: { hip: [-0.135, -0.165, 0.44, -0.02, 0.05, 0], fore: 0, z: 0.5, lx: 0.05, ly: -0.05 }, smg: { hip: [-0.155, -0.19, 0.38, -0.02, 0.06, 0], fore: 0.23, z: 0.38, lx: 0.02, ly: -0.045 },
    rifle: { hip: [-0.155, -0.185, 0.38, -0.02, 0.055, 0], fore: 0.27, z: 0.38, lx: 0.015, ly: -0.04 }, shotgun: { hip: [-0.155, -0.185, 0.38, -0.02, 0.055, 0], fore: 0.25, z: 0.38, lx: 0.015, ly: -0.04 },
    lmg: { hip: [-0.175, -0.235, 0.38, -0.02, 0.06, 0], fore: 0.22, z: 0.37, lx: 0.03, ly: -0.01 }, launcher: { hip: [-0.21, -0.16, 0.36, 0, 0.025, 0], fore: 0.16, z: 0.36, lx: 0.09, ly: -0.05 },
  };
  const fpLook = (L) => {
    const G = AV.fpGeo(L), RG = AF.rig;
    if (!FV.grp) { FV.grp = new THREE.Group(); FV.grp.name = 'fp-view'; FV.grp.visible = false; FV.gun = new THREE.Group(); FV.grp.add(FV.gun); AF.scene.add(FV.grp); }
    for (const k of ['arms', 'body']) { const o = FV[k]; if (o) { o.mesh.removeFromParent(); o.mesh.geometry.dispose(); } const s = FV[k] = RG.solo(G[k]); s.mesh.frustumCulled = false; s.mesh.castShadow = false; s.mesh.receiveShadow = true; s.mesh.name = 'fp-' + k; }
    FV.grp.add(FV.arms.mesh); FV.body.mesh.visible = false; FV.body.mesh.matrixAutoUpdate = true; AF.scene.add(FV.body.mesh);
    FV.fig = new RG.Fig(L, G.A, null);
  };
  // the muzzle of the first-person gun in the world, at its true (unscaled) distance: flashes, smoke and tracers start there
  PL.fpMuzzle = (out) => { const c = cam(); return out.set(-FV.muz.x, FV.muz.y, -FV.muz.z).applyQuaternion(c.quaternion).add(c.position); };
  const spring = (o, x, v, to, w, dt) => { const n = Math.min(4, Math.ceil(dt * 90)) || 1, h = dt / n; for (let i = 0; i < n; i++) { o[v] += (-(o[x] - to) * w * w - o[v] * 2 * w * 0.82) * h; o[x] += o[v] * h; } };
  const FH = { rx: 0, ry: 0, rz: 0, lx: 0, ly: 0, lz: 0 };   // hand targets this frame
  const mixHand = (rx, ry, rz, lx, ly, lz, k) => { FH.rx = AF.lerp(FH.rx, rx, k); FH.ry = AF.lerp(FH.ry, ry, k); FH.rz = AF.lerp(FH.rz, rz, k); FH.lx = AF.lerp(FH.lx, lx, k); FH.ly = AF.lerp(FH.ly, ly, k); FH.lz = AF.lerp(FH.lz, lz, k); };
  const F3 = V3(), FE = new THREE.Euler(), FQ = new THREE.Quaternion(), FQ2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), PI);
  AF.onTick('fp-view', 886, (dt) => {
    const G = FV.grp; if (!G) return;
    const P = player.parts, on = AF.mode === 'walk' && WK.fp && !PL.scope && player.visible && !AF.paused && !!P;
    if (!on) { if (FV.on) { FV.on = false; G.visible = false; FV.body.mesh.visible = false; FV.up = 0; } return; }
    const c = cam(), RG = AF.rig, CB = AF.combat, J = FV.fig.P, R = RG.J, M = FV.fig.M, t = AF.clock.t, first = !FV.on, speed = WK.speed || 0; FV.on = true;
    // look sway: the hands trail the view a little and settle
    const dyaw = first ? 0 : AF.angDiff(FV.yaw, WK.camYaw), dp = first ? 0 : WK.camPitch - FV.pit; FV.yaw = WK.camYaw; FV.pit = WK.camPitch; const ek = 1 - Math.exp(-dt * 11);
    FV.sx += (AF.clamp(dyaw / Math.max(dt, 1e-3) * 0.012, -0.05, 0.05) - FV.sx) * ek; FV.sy += (AF.clamp(dp / Math.max(dt, 1e-3) * 0.012, -0.04, 0.04) - FV.sy) * ek; FV.sr += (AF.clamp(dyaw / Math.max(dt, 1e-3) * 0.03, -0.12, 0.12) - FV.sr) * ek;
    const id = CB && !CB.gallery ? CB.gun() : CB && CB.gallery ? 'rifle' : null, W = id && CB.GUNS[id], water = SW.on || CL.on, cls = W && !water ? (FPH[W.cls] ? W.cls : 'rifle') : null;
    if (id !== FV.gunId && !(FV.draw < 0.02 && !cls)) {   // switching: the old one drops out of view, the next comes up
      FV.draw = Math.max(0, FV.draw - dt * 7); if (FV.draw <= 0 || !FV.gunId) { for (const o of FV.gun.children.slice()) FV.gun.remove(o); FV.gunId = id; FV.draw = 0; const g = id && CB.fpGeo(id); if (g) { const m = AF.modelMesh(g); m.castShadow = false; m.frustumCulled = false; m.scale.setScalar(GS); m.name = 'fp-gun'; FV.gun.add(m); } }
    } else FV.draw = Math.min(1, FV.draw + dt * 4.5);
    const drawE = 1 - AF.smooth(0, 1, FV.draw);
    // recoil: each shot kicks a spring back and up
    if (CB && CB.lastShot !== FV.shot) { if (CB.lastShot > FV.shot && t - CB.lastShot < 0.2 && W) { const k = AF.clamp(W.kick / 0.05, 0.3, 1.8); FV.kzv += 1.5 * k; FV.kpv += 4.2 * k; } FV.shot = CB.lastShot; }
    spring(FV, 'kz', 'kzv', 0, 20, dt); spring(FV, 'kp', 'kpv', 0, 17, dt);
    // a wall right ahead: weapon and hands pull in
    c.getWorldDirection(F3); const rng = 0.95, hit = AF.rayHit(c.position.x, c.position.y - 0.12, c.position.z, F3.x, F3.y, F3.z, 0.05, rng); FV.wall += ((hit < rng ? AF.clamp((rng - hit) / 0.6, 0, 1) : 0) - FV.wall) * (1 - Math.exp(-dt * 10));
    const aim = cls && PL.aim ? 1 : 0; FV.a = AF.lerp(FV.a || 0, aim, 1 - Math.exp(-dt * 14)); const a = AF.smooth(0, 1, FV.a), wall = FV.wall * (1 - 0.3 * a), spr = (CB && CB.spr || 0) * (1 - a), rk = CB && CB.rk || 0;
    const ph = AN.phase * PI * 2, mv = AF.clamp(speed / 5.8, 0, 1.3) * (body.onGround ? 1 : 0.2); FV.mv = AF.lerp(FV.mv || 0, mv, 1 - Math.exp(-dt * 8)); const b = FV.mv * (1 - 0.8 * a);
    const bx = Math.cos(ph) * 0.012 * b, by = -Math.abs(Math.sin(ph)) * 0.02 * b + Math.sin(t * 1.5) * 0.0025, sq = (AN.sq || 0) * 0.35 + (body.onGround ? 0 : AF.clamp(body.vy * 0.004, -0.04, 0.03)); FV.y = AF.lerp(FV.y, sq, 1 - Math.exp(-dt * 14));
    J.fill(0); let up = 0;
    if (cls) {
      const S = FPH[cls], H = S.hip, geo = FV.gun.children[0] && FV.gun.children[0].geometry, bb = geo && (geo.boundingBox || (geo.computeBoundingBox(), geo.boundingBox)), top = geo && geo.userData.sight != null ? geo.userData.sight * GS : bb ? bb.max.z * GS : 0.1, far = cls === 'launcher';
      let gx = AF.lerp(H[0], far ? -0.15 : 0, a), gy = AF.lerp(H[1], far ? -0.17 : -top - 0.004, a), gz = AF.lerp(H[2], S.z, a), gp = AF.lerp(H[3], 0, a), gw = AF.lerp(H[4], 0, a), gr = 0;
      gx += bx + FV.sx * (1 - 0.6 * a); gy += by + FV.y - FV.sy * (1 - 0.6 * a); gr += FV.sr * (1 - 0.7 * a) + bx * 1.5;
      // sprint: across the chest, muzzle up and to the left; pistols point down
      if (cls === 'pistol') { gp += 0.75 * spr; gy -= 0.05 * spr; } else { gw += 0.95 * spr; gp -= 0.35 * spr; gx += 0.05 * spr; gy -= 0.05 * spr; gr -= 0.25 * spr; }
      gy += Math.sin(ph * 2) * 0.012 * spr; gx += Math.cos(ph) * 0.03 * spr;
      // reload: tilted up in front of the face, the left hand to the magazine, the belt and back
      const u = CB.reloadT > 0 && W ? 1 - CB.reloadT / W.reload : 1, slap = Math.max(0, 1 - Math.abs(u - 0.74) * 14) * rk;
      gp -= 0.42 * rk; gr -= 0.5 * rk; gx += 0.07 * rk; gy += 0.035 * rk + slap * 0.018; gz -= 0.03 * rk;
      gz -= FV.kz * (0.75 + 0.25 * a) + 0.2 * wall; gp -= FV.kp * (a > 0.5 ? 0.45 : 1); gy -= 0.05 * wall + 0.34 * drawE; gp += 0.7 * drawE + (cls === 'pistol' ? -0.5 : 0.35) * wall; gw += (cls === 'pistol' ? 0 : 0.7) * wall;
      FV.gun.position.set(gx, EY + gy, gz + EZ); FV.gun.rotation.set(gp - PI / 2, gw, 0, 'YXZ'); FQ.setFromAxisAngle(F3.set(0, 1, 0), -gr); FV.gun.quaternion.multiply(FQ);   // roll about the barrel (the model's own -y)
      const cp = Math.cos(gp), dx = Math.sin(gw) * cp, dy = -Math.sin(gp), dz = Math.cos(gw) * cp, tip = geo && geo.userData.tip;
      if (tip) FV.muz.set(tip[0], tip[1], tip[2]).multiplyScalar(GS).applyQuaternion(FV.gun.quaternion).add(FV.gun.position); else FV.muz.copy(FV.gun.position); FV.muz.y -= EY; FV.muz.z -= EZ;
      RG.arm(J, M, true, gx - 0.012, EY + gy - 0.045, gz - 0.02 + EZ, -0.5, -0.85, -0.3);
      const one = cls === 'pistol' && (spr > 0.5 || PL.phoneHand);
      let ax = S.lx, ay = S.ly, al = S.fore, lk = 0; if (rk > 0.01) { const q = u < 0.18 ? AF.smooth(0, 0.18, u) * 0.5 : u < 0.42 ? 0.5 + 0.5 * AF.smooth(0.18, 0.42, u) : u < 0.68 ? 1 - 0.5 * AF.smooth(0.42, 0.68, u) : u < 0.86 ? 0.5 : 0.5 * (1 - AF.smooth(0.86, 1, u)); lk = Math.max(0, q * 2 - 1) * rk; al = AF.lerp(al, cls === 'pistol' ? 0 : 0.1, Math.min(1, q * 2) * rk); ay -= 0.05 * Math.min(1, q * 2) * rk; }
      RG.arm(J, M, false, gx + dx * al + ax + 0.12 * lk + (one ? 0.3 : 0), EY + gy + dy * al + ay - 0.32 * lk - (one ? 0.4 : 0), gz + dz * al - 0.02 - 0.1 * lk + EZ, 0.55, -0.85, -0.2);
      up = 1;
    } else {
      // bare hands: out of view at rest; guard + punches, the pumping arms of a sprint, swimming strokes, hands on a ledge
      const gk = CB && !water ? CB.gk || 0 : 0, sp = !water ? AF.smooth(6.4, 8.5, speed) * (1 - gk) * (WK.running ? 1 : 0) : 0; FV.sp = AF.lerp(FV.sp || 0, sp, 1 - Math.exp(-dt * 6));
      FH.rx = -0.2; FH.lx = 0.2; FH.ry = FH.ly = -0.62; FH.rz = FH.lz = 0.22;
      if (FV.sp > 0.01) { const s = Math.cos(ph); mixHand(-0.19 + s * 0.03, -0.27 - s * 0.05, 0.31 + s * 0.13, 0.19 + s * 0.03, -0.27 + s * 0.05, 0.31 - s * 0.13, FV.sp); up = Math.max(up, FV.sp); }
      if (gk > 0.01) {
        const k = CB.swing > 0 ? 1 - CB.swing / CB.swingDur : 1, e = k < 0.3 ? -0.4 * AF.smooth(0, 0.3, k) : k < 0.5 ? AF.lerp(-0.4, 1, 1 - (1 - (k - 0.3) / 0.2) ** 3) : 1 - AF.smooth(0.55, 1, k), x = Math.max(0, e), bk = Math.min(0, e) * 0.18, rt = !!CB.side, br = Math.sin(t * 5) * 0.006;
        mixHand(rt ? AF.lerp(-0.17, -0.015, x) : -0.16, rt ? AF.lerp(-0.2, -0.05, x) : -0.17 + br, rt ? AF.lerp(0.4, 0.74, x) + bk : 0.36, rt ? 0.15 : AF.lerp(0.16, 0.015, x), rt ? -0.16 - br : AF.lerp(-0.19, -0.05, x), rt ? 0.42 : AF.lerp(0.44, 0.74, x) + bk, gk); up = Math.max(up, gk);
      }
      if (SW.on) {
        const q = SW.pb, w = SW.w, out = bump(q, 0.18, 0.62), z = q < 0.4 ? AF.lerp(0.62, 0.34, AF.smooth(0, 0.4, q)) : q < 0.55 ? AF.lerp(0.34, 0.24, (q - 0.4) / 0.15) : AF.lerp(0.24, 0.62, AF.smooth(0.55, 0.85, q)), yy = -0.24 - 0.08 * out;
        const s = Math.sin(t * 3.4) * 0.05; mixHand(AF.lerp(-0.34 + s, -0.07 - 0.4 * out, w), AF.lerp(-0.3 + s * 0.3, yy, w), AF.lerp(0.4, z, w), AF.lerp(0.34 - s, 0.07 + 0.4 * out, w), AF.lerp(-0.3 - s * 0.3, yy, w), AF.lerp(0.4, z, w), 1);
        if (SW.crawl > 0.01) { const A = SW.pc * 2 * PI, h = (o) => [Math.sin(A + o), Math.cos(A + o)], [r1, r2] = h(0), [l1, l2] = h(PI); mixHand(-0.15, -0.16 + 0.3 * -r1, 0.4 + 0.3 * r2, 0.15, -0.16 + 0.3 * -l1, 0.4 + 0.3 * l2, SW.crawl); }
        up = 1;
      }
      if (CL.on) { const u = Math.min(1, CL.t / CL.dur), h = AF.clamp(CL.y1 + 0.05 - c.position.y, -0.5, 0.45), k = AF.smooth(0, 0.18, u) * (1 - AF.smooth(0.6, 0.85, u)); mixHand(-0.2, h, 0.42, 0.2, h, 0.42, k); up = Math.max(up, k); }
      RG.arm(J, M, true, FH.rx + FV.sx + bx, EY + FH.ry - FV.sy + by + FV.y, FH.rz + EZ, -0.6, -0.85, -0.2); RG.arm(J, M, false, FH.lx + FV.sx + bx, EY + FH.ly - FV.sy + by + FV.y, FH.lz + EZ, 0.6, -0.85, -0.2);
    }
    const A = FV.arms.array; let ch = false; for (let i = 0; i < 20; i++) { const v = i === R.HY ? 2000.5 : J[i]; if (A[8 + i] !== Math.fround(v)) { A[8 + i] = v; ch = true; } } if (ch) FV.arms.dirty();
    const vis = up > 0.02; if (G.visible !== vis) G.visible = vis;
    if (FV.gun.visible !== !!cls) FV.gun.visible = !!cls;
    // eye space onto the camera, shrunk about the eye
    c.updateMatrixWorld(); G.quaternion.copy(c.quaternion).multiply(FQ2); G.scale.setScalar(FV.K); F3.set(0, -EY * FV.K, -EZ * FV.K).applyQuaternion(G.quaternion); G.position.copy(c.position).add(F3);
    // the body under you, a little behind the eye so the chest never fills the view; swimming and climbing hide it
    const B = FV.body.mesh, bv = !water && WK.camPitch > 0.12; if (B.visible !== bv) B.visible = bv;
    if (bv) {
      const r = P.root, s = r.scale.y, back = 0.07 + 0.14 * AN.crouch; B.scale.setScalar(s); B.position.set(r.position.x - Math.sin(player.yaw) * back, r.position.y, r.position.z - Math.cos(player.yaw) * back); B.rotation.set(0, player.yaw, 0);
      const Q = FV.body.array, S = P.mesh.geometry.attributes.rgA.data.array; let d = false; for (let i = 8; i < 28; i++) if (Q[i] !== S[i]) { Q[i] = S[i]; d = true; } const lean = Math.min(S[8 + R.TX], 0.12); if (Q[8 + R.TX] !== Math.fround(lean)) { Q[8 + R.TX] = lean; d = true; } if (d) FV.body.dirty();
    }
  });
  void FE;

  AF.modes.walk = {
    enter(opts = {}, from) {
      const s = AF.PLAN.spawn;
      let x = opts.x, y = opts.y, z = opts.z, yaw = opts.yaw;
      if (!isFinite(x) || !isFinite(z)) { x = s.x; z = s.z; y = s.y; if (!isFinite(yaw)) yaw = s.yaw; }
      if (!isFinite(yaw)) yaw = player.yaw;
      player.teleport(x, isFinite(y) ? y : undefined, z, yaw);
      if (AF.boxBlocked && AF.boxBlocked(body.x, body.y, body.z, body.r, body.h)) freeSpot(4);   // on failure stay put: moveBody walks out
      // camera: snap behind the player on spawn / title / map travel / far cameras (a long sweep from the title point streams
      // the whole path in and out); a nearby vehicle / seat exit keeps the current view direction and settles in quickly
      const c = cam(), far = c.position.distanceToSquared(TMP.set(body.x, body.y, body.z)) > 625;
      const snap = !!opts.snap || from == null || from === 'cine' || from === 'aerial' || from === 'dead' || far;
      WK.boom = 0.6;
      if (snap) { WK.camYaw = yaw + PI; WK.camPitch = 0.2; }
      else {
        c.getWorldDirection(TMP);
        WK.camYaw = Math.atan2(-TMP.x, -TMP.z); WK.camPitch = AF.clamp(Math.asin(AF.clamp(-TMP.y, -1, 1)), -0.75, 1.25);
      }
      WK.from.copy(c.position); WK.fromQ.copy(c.quaternion); WK.blend = snap ? 1 : 0;
      vel.x = vel.z = 0;
      player.crouch = false; body.h = STAND_H; AN.crouch = 0; player.eyeH = EYE_STAND; player.noise = 0; NZ.land = 0;
      // started in deep water (off a jet ski, a boat, a checkpoint at sea): float straight away, never sink to the bottom
      CL.on = false; player.climbing = false; SW.on = false; player.swimming = false; SW.vy = 0;
      if (deepAt(body.x, body.z, body.y, SWIM_IN)) { startSwim(0, true); body.y = Math.max(SW.floor, SW.wy - SINK); }
      if (player.parts) AV.sit(player.parts, false);
      player.setVisible(true);
      AF.emit('hint', '');
    },
    exit() { stopSwim(); CL.on = false; player.climbing = false; AF.interactTarget = null; PL.hideMesh = PL.fpBody = false; player.noise = 0; if (player.crouch) { player.crouch = false; body.h = STAND_H; AF.emit('crouch', false); } AN.crouch = 0; if (player.parts) bentLegs(player.parts, false); player.eyeH = EYE_STAND; showBody(); const c = cam(); WK.fov = 50; if (c.fov !== 50) { c.fov = 50; c.updateProjectionMatrix(); } },
    update(dt) {
      const I = AF.input, m = I.mouse, modal = inModal() || !!PL.busy;
      const locked = !!document.pointerLockElement;
      const talking = !!(AF.ui && AF.ui.dialogueOpen && AF.ui.dialogueOpen());
      WK.fp = AF.view.fp();
      if (!modal) {
        // mouse / touch look: pointer lock (click the view) or drag
        if ((locked || ((m.buttons & 3) && !onPanel())) && (m.dx || m.dy) && !PL.wheel) {
          // aiming slows the look; through a scope it scales with the zoom so the reticle moves the same across the view
          const ks = AF.lookSens() * (PL.aim ? (PL.scope ? 0.6 * Math.min(1, (WK.fov || 50) / 40) : 0.6) : 1); WK.camYaw -= m.dx * 0.0045 * ks; WK.camPitch = AF.clamp(WK.camPitch + m.dy * 0.0035 * ks, -0.75, 1.25); WK.lastMouse = AF.clock.t;
        }
        if (!locked && m.clicked && !onPanel()) I.requestLock();
        if (I.hit('Tab')) { AF.setMode('aerial', { focusPlayer: true }); return; }
      }
      // movement (keys, or the analog stick on touch screens: AF.input.stick = {x, y} in -1..1)
      let ix = 0, iz = 0;
      if (!modal && !PL.still) {
        if (I.key('KeyW') || I.key('ArrowUp')) iz += 1;
        if (I.key('KeyS') || I.key('ArrowDown')) iz -= 1;
        if (I.key('KeyA') || I.key('ArrowLeft')) ix -= 1;
        if (I.key('KeyD') || I.key('ArrowRight')) ix += 1;
        if (I.stick && (I.stick.x || I.stick.y)) { ix += I.stick.x; iz += I.stick.y; }
      }
      const mag = Math.min(1, Math.hypot(ix, iz)), analog = !!(I.stick && (I.stick.x || I.stick.y));
      const shiftSprint = I.key('ShiftLeft') || I.key('ShiftRight');
      let run = shiftSprint || (!!(I.stick && I.stick.run) && !player.crouch);
      // KeyC toggles the crouch; keyboard sprint or jumping stands you up (when there is headroom: else you stay low and can't sprint)
      if (!modal && I.hit('KeyC') && !SW.on && !CL.on) { if (!player.setCrouch(!player.crouch)) AF.emit('toast', 'No room to stand up here.'); }
      if (player.crouch && shiftSprint && (ix || iz) && !player.setCrouch(false)) run = false;
      if (player.crouch && !modal && I.hit('Space') && !player.setCrouch(false)) I.pressed.delete('Space');
      const fx = -Math.sin(WK.camYaw), fz = -Math.cos(WK.camYaw), rx = -fz, rz = fx;
      let wx = fx * iz + rx * ix, wz = fz * iz + rz * ix;
      const wl = Math.hypot(wx, wz), swim = SW.on && !CL.on;
      const sp = (CL.on ? 0 : swim ? (run ? SWIM_RUN : SWIM) : player.crouch ? WALK * CROUCH_K : run ? RUN : WALK) * (analog ? mag : 1);
      WK.running = run && wl > 0 && !CL.on;
      const dirX = wl > 0 ? wx / wl : Math.sin(player.yaw), dirZ = wl > 0 ? wz / wl : Math.cos(player.yaw);
      if (wl > 0) { wx = wx / wl * sp; wz = wz / wl * sp; }
      const acc = 1 - Math.exp(-dt * (swim ? 4 : body.onGround ? 18 : 3));
      vel.x = AF.lerp(vel.x, wx, acc); vel.z = AF.lerp(vel.z, wz, acc);
      // Space: climb onto a ledge in front (<= 1.9 m above the water, 1.6 m above the feet), else jump (on land)
      const space = !modal && !CL.on && I.hit('Space');
      if (space && swim) tryClimb(dirX, dirZ, Math.max(body.y + 0.6, SW.wy - 0.4), SW.wy + CLIMB_WATER, true);
      else if (space && body.onGround && !tryClimb(dirX, dirZ, body.y + 0.6, Math.max(body.y, waterAt(body.x, body.z)) + 1.6, false)) { body.vy = 7.2; body.onGround = false; }
      const wasAir = !body.onGround, vy0 = body.vy;
      const ox = body.x, oz = body.z;
      let landed = false;
      if (CL.on) climbStep(dt);
      else if (swim) swimMove(dt, wl > 0, dirX, dirZ);
      else {
        AF.moveBody(body, vel.x * dt, vel.z * dt, dt, MB_WALK);
        depenetrate();
        landed = wasAir && body.onGround;
        // out of your depth (walked off a pier, fell or jumped in, waded too far): swim; the water breaks the fall
        if (deepAt(body.x, body.z, body.y, SWIM_IN)) { startSwim(wasAir ? vy0 : 0, false); landed = false; }
      }
      const bounds = AF.PLAN.world.play, margin = AF.PLAN.world.margin;
      body.x = AF.clamp(body.x, bounds.x0 - margin, bounds.x1 + margin);
      body.z = AF.clamp(body.z, bounds.z0 - margin, AF.PLAN.world.bounds.z1 - margin);
      if (landed) { AN.land = AF.clamp(-vy0 / 9, 0.25, 1.7) * 1.9; AF.emit('land', -vy0); if (-vy0 > 8.5) { NZ.land = 0.3; NZ.landK = 1; } else if (-vy0 > 5) { NZ.land = 0.2; NZ.landK = 0.5; } }
      const hs = Math.hypot(body.x - ox, body.z - oz) / Math.max(dt, 1e-4);
      WK.speed = hs;
      AN.crouch += ((player.crouch ? 1 : 0) - AN.crouch) * (1 - Math.exp(-dt * 12));
      player.eyeH = EYE_STAND - (EYE_STAND - EYE_CROUCH) * AN.crouch;
      NZ.land = Math.max(0, NZ.land - dt);
      player.noise = Math.max(NZ.land > 0 ? NZ.landK : 0, !body.onGround || hs < 0.4 ? 0 : player.crouch ? 0.12 : hs > 7 ? 1 : 0.35 * Math.min(1, hs / 4));
      if (SW.on) player.noise = hs > 0.4 ? (WK.running ? 0.35 : 0.22) : 0.05; else if (CL.on) player.noise = 0.3;
      if (body.hitWall) { vel.x *= 0.6; vel.z *= 0.6; }
      if (CL.on) { /* facing the ledge */ }
      else if (WK.fp || PL.aim) player.yaw = WK.camYaw + PI;
      else if (wl > 0) player.yaw += AF.angDiff(player.yaw, Math.atan2(wx, wz)) * (1 - Math.exp(-dt * (SW.on ? 5 : 12)));
      if (!WK.fp && !locked && wl > 0 && iz > 0 && AF.clock.t - WK.lastMouse > 4) WK.camYaw += AF.angDiff(WK.camYaw, player.yaw + PI) * (1 - Math.exp(-dt * 0.9));
      if (body.y < -14 || !isFinite(body.y)) { const s = AF.PLAN.spawn; player.teleport(s.x, s.y, s.z, s.yaw); AF.emit('toast', 'Whoops \u2014 back to safe ground.'); }
      player.x = body.x; player.y = body.y; player.z = body.z;
      if (player.mesh) { player.mesh.position.set(body.x, body.y, body.z); player.mesh.rotation.y = player.yaw; }
      // swimming / climbing poses are set after combat's overlay (player-water-pose)
      // what's in hand (77) + how the travel lines up with the facing, for the carry / strafe / backpedal poses
      const cb = AF.combat;
      let hold = 0;
      AN.vy = body.vy; if (cb) { const g = cb.gallery ? 'g' : cb.gun ? cb.gun() : null; if (g) { const d = g !== 'g' && cb.GUNS && cb.GUNS[g]; hold = d && d.cls === 'pistol' ? 1 : 2; } else if (cb.held) hold = 3; }
      AN.hold = hold; AN.aimK = PL.aim ? 1 : 0;
      AN.fwd = hs > 0.2 ? AF.clamp(((body.x - ox) * Math.sin(player.yaw) + (body.z - oz) * Math.cos(player.yaw)) / (hs * Math.max(dt, 1e-4)), -1, 1) : 1;
      if (player.parts && !SW.on && !CL.on) AV.animate(player.parts, AN, dt, hs, body.onGround);
      // interactions
      // interactions: the scan over every interact (hundreds of cars, doors, counters) runs at ~15 Hz, and at once on E / F
      const press = I.hit('KeyE') || I.hit('KeyF');
      if ((WK.itT = (WK.itT || 0) - dt) <= 0 || press || modal || CL.on) { WK.itT = 1 / 15; WK.it = modal || CL.on ? null : findInteract(); }
      const it = WK.it;
      AF.interactTarget = it;
      if (it && press && !talking) {
        try { it.act && it.act(); } catch (e) { console.error('[af] interact', e); }
        AF.emit('interact', it);
      }
      walkCamera(dt);
    },
  };

  // ------------------------------------------------------------------ build + idle tick
  AF.onBuild('player', 800, () => {
    player.setLook(player.look);
    const s = AF.PLAN.spawn;
    player.teleport(s.x, s.y, s.z, s.yaw);
    const v = AF.PLAN.views[0]; setOrbit(orbitFrom(v.pos, v.target), true);
  });
  // walk camera: people who step between the camera and the player are not drawn right at the lens (54-rig Fig.draw)
  AF.onTick('player-nearfade', 3, () => { AF.rig.near = AF.mode === 'walk' ? (WK.fp || PL.scope ? 0.42 : 1.15) : 0; });
  // outside walk/aerial (driving, flying, riding): the vehicle owner may seat the avatar via PL.seat = {x,y,z,yaw,roll,pitch,bike}
  AF.onTick('player-idle', 160, (dt) => {
    if (AF.mode !== 'walk') player.noise = 0;
    if (!player.mesh || AF.mode === 'walk' || AF.mode === 'aerial' || AF.mode === 'skydive' || AF.mode === 'row' || AF.mode === 'dead') return;
    const S = PL.seat;
    if (S && player.parts) {
      // standing aboard (the heist's gunners in the armoured car's open back): feet on the bed, gun at the shoulder, facing S.yaw
      if (S.stand) {
        AV.sit(player.parts, false);
        player.mesh.position.set(S.x, S.y, S.z); player.mesh.rotation.set(0, S.yaw, 0, 'YXZ');
        AV.animate(player.parts, AN, dt, 0, true);   // braced, knees soft; 77-combat puts the hands on the gun
        return;
      }
      AV.sit(player.parts, true, S.seatH ?? 0.62);
      player.mesh.position.set(S.x, S.y, S.z); player.mesh.rotation.set(S.pitch || 0, S.yaw, S.roll || 0, 'YXZ');
      const P = player.parts, q = P.fig.P, M = P.fig.M, R = AF.rig.J, st = S.steer || 0, w = S.wide ?? 0.17;
      AF.rig.sit(q, M, 0, 0, null, ((S.seatH ?? 0.62) + 0.12) / (P.root.scale.y || 1)); q[R.HY] = ((S.seatH ?? 0.62) + 0.12) / (P.root.scale.y || 1) - 0.75; q[R.TX] = S.lean ?? 0.25; q[R.HX] = -0.12 - (S.lean ?? 0.25) * 0.5; q[R.HD] = 0; 
      if (S.bike) { q[R.SPR] = 0.3; q[R.KNR] = PI / 2 - 0.35; q[R.FTR] = 0.2; } else { q[R.THL] = -1.58; q[R.THR] = -1.54; q[R.KNL] = 0.38; q[R.KNR] = 0.3; q[R.FTL] = 0.15; q[R.FTR] = 0.3; } P.wide = S.bike ? 1 : 0.84;   // in a cabin the legs reach for the pedals, over the floor
      // hands on the wheel / bars
      const ex = S.bike ? 0.6 : 0.12; AF.rig.arm(q, M, true, -w, M.sh - 0.26 - st * 0.07, 0.42, -ex, -0.8, -0.1); AF.rig.arm(q, M, false, w, M.sh - 0.26 + st * 0.07, 0.42, ex, -0.8, -0.1); AV.toJoints(P);
      return;
    }
    player.mesh.rotation.set(0, player.yaw, 0);
    player.mesh.position.set(body.x, body.y, body.z);
    if (player.parts) AV.animate(player.parts, AN, dt, 0, true);
  });
  AF.on('mode', (m) => { if (m === 'walk' || m === 'aerial') { PL.seat = null; if (player.parts) AV.sit(player.parts, false); if (player.mesh) player.mesh.rotation.set(0, player.yaw, 0); } });
  AF.toast = AF.toast || ((msg) => AF.emit('toast', msg));

  AF.test('player: C crouches (lower eye, small collider, quiet steps), standing up needs headroom', () => {
    const was = AF.mode, I = AF.input, S = AF.ui && AF.ui.state, title = S && S.title; if (S) S.title = false; if (AF.mode !== 'walk') AF.setMode('walk', {});
    const step = (n) => { for (let i = 0; i < n; i++) AF.modes.walk.update(1 / 30); };
    try {
      I.pressed.add('KeyC'); step(1); I.pressed.clear(); step(20);
      const low = player.crouch && body.h === CROUCH_H && player.eyeH < 1.05 && player.noise === 0 && !!player.parts.bent;
      I.down.add('KeyW'); step(20); const sneak = Math.abs(player.noise - 0.12) < 0.01 && WK.speed < WALK * 0.6;
      I.down.delete('KeyW'); I.pressed.add('KeyC'); step(1); I.pressed.clear(); I.down.add('KeyW'); step(20);
      const walk = !player.crouch && body.h === STAND_H && player.noise > 0.25 && player.noise < 0.45 && player.eyeH > 1.45;
      I.down.add('ShiftLeft'); step(20); const sprint = player.noise === 1;
      return { ok: low && sneak && walk && sprint, info: `crouch ${low}, sneak ${sneak} (${player.noise}), walk ${walk}, sprint ${sprint}` };
    } finally { I.down.delete('KeyW'); I.down.delete('ShiftLeft'); I.pressed.clear(); player.setCrouch(false); if (S) S.title = title; if (was && was !== AF.mode) AF.setMode(was); }
  });
  AF.test('player: deep water swims, Space at the quay climbs out, running off the quay swims again unhurt', () => {
    const was = AF.mode, I = AF.input, S = AF.ui && AF.ui.state, title = S && S.title; if (S) S.title = false;
    const step = (n) => { for (let i = 0; i < n; i++) AF.modes.walk.update(1 / 30); };
    const sea = HBR.waterY, H = AF.health, hp = H ? H.v : 0, x0 = body.x, y0 = body.y, z0 = body.z, yaw0 = player.yaw;
    try {
      // the harbour 3 m off the quay wall (z 210: top 0.25 + a 0.25 m coping; water -1.25, bed -4)
      AF.setMode('walk', { x: -100, y: sea, z: 213, yaw: PI, snap: true });
      const float = SW.on && Math.abs(body.y - (sea - SINK)) < 0.05;
      I.down.add('KeyW'); step(45); I.down.delete('KeyW');
      const swam = SW.on && body.z < 211 && Math.abs(body.y - (sea - SINK)) < 0.2;
      I.pressed.add('Space'); step(1); I.pressed.clear(); const climb = CL.on;
      step(40); const out = !CL.on && !SW.on && body.y > 0.2 && body.z < 210;
      AF.setMode('walk', { x: -40, y: 0.25, z: 205.5, yaw: 0, snap: true });
      I.down.add('KeyW'); I.down.add('ShiftLeft'); step(60);
      const back = SW.on && (!H || H.v >= hp);
      return { ok: float && swam && climb && out && back, info: `float ${float}, swam ${swam}, climb ${climb}, out ${out} (${body.y.toFixed(2)}), back in ${back}, ${wCells} water cells in ${WTILE.size} tiles` };
    } finally { I.down.delete('KeyW'); I.down.delete('ShiftLeft'); I.pressed.clear(); stopSwim(); CL.on = false; player.climbing = false; player.teleport(x0, y0, z0, yaw0); if (S) S.title = title; if (was && was !== AF.mode) AF.setMode(was); }
  });
}

// mouse-look sensitivity (saved per browser)
AF.lookSens = () => { if (AF._lookSens == null) { let v = NaN; try { v = parseFloat(localStorage.getItem('portSolace.lookSens')); } catch (e) {} AF._lookSens = isFinite(v) ? v : 0.45; } return AF._lookSens; };
AF.setLookSens = (v) => { AF._lookSens = AF.clamp(+v || 0.45, 0.05, 2); try { localStorage.setItem('portSolace.lookSens', String(AF._lookSens)); } catch (e) {} };

} catch (e) { AF.partError('70-player.js', e); }
