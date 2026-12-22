// ================================================================ 74-map.js
try {
// ===== 74-map: the world map (M, or tap the minimap) and the minimap  (OWNER: ui) =====
// Base: three baked images (node tools/map-bake.mjs reads UI.map.layers for their bounds) kept as ImageBitmaps; streets, buildings, rail and
//   names are vectors on top, so they stay sharp at any zoom. A missing image falls back to shapes from AF.PLAN, never an empty box.
// The map runs its own frame loop while open (drag with inertia, pinch, wheel, keys) and holds the 3D renderer: it covers the screen.
// Places: map.places(fn) adds a provider -> [{ cat, icon, name, what, x, z, arrival?, door?, view?, min?, go?() }]; cat is a key of CATS (the filter row).
//   Moving things draw themselves: map.overlays (g) and map.miniOverlays (g, to(x, z), half) call map.pin(g, x, y, icon, colour, r[, place]).
// map.worldToScreen / screenToWorld · map.open(place) shows its card · map.revision++ redraws · map.focus() = what the map follows
{
  const UI = AF.ui, S = UI.state, P = AF.PLAN, W = AF.W, root = document.getElementById('ui'), { el, add, button, svg } = UI, TAU = Math.PI * 2;
  const isle = P.world.island, key = P.world.key, play = P.world.play, clamp = AF.clamp;
  const B = { x0: play.x0 - 100, x1: play.x1 + 100, z0: play.z0 - 80, z1: isle.cz + isle.rz + 110 };
  const CATS = {
    mission: ['flag', '#ffc45c', 'Missions'], friends: ['home', '#ff9fc4', 'Friends'], jobs: ['job', '#8accff', 'Jobs'], shops: ['shop', '#7edb9f', 'Shops'], guns: ['gun', '#ff8d80', 'Guns'], transport: ['train', '#c3d2dc', 'Transport'], fun: ['ride', '#cfa8ff', 'Things to do'],
  };
  const RANK = ['mission', 'friends', 'transport', 'jobs', 'guns', 'shops', 'fun', 'place'];
  // px per metre at which a category's pins open up from dots, and at which their dots appear
  const OPEN = { mission: 0, friends: 0.75, transport: 0.6, jobs: 0.95, guns: 0.8, shops: 1, fun: 0.8, place: 3.2 }, DOT = { mission: 0, friends: 0.25, transport: 0.2, jobs: 0.45, guns: 0.4, shops: 0.45, fun: 0.3, place: 2 };
  const layer = (name, x0, z0, x1, z1, px) => ({ name, src: 'assets/map-' + name + '.webp', x0, z0, x1, z1, px, img: null });
  const LAYERS = [layer('mainland', B.x0, B.z0, B.x1, play.z1 + 120, 0.8), layer('islands', isle.cx - isle.rx - 60, isle.cz - isle.rz - 70, key.cx + key.rx + 60, B.z1, 1.2), layer('city', P.bounds.x0, P.bounds.z0, P.bounds.x1, P.bounds.z1, 1.5)];
  const SEA = '#1f3a4a';

  // ------------------------------------------------------------------ DOM
  document.head.append(el('style', '', `
    #ui #m-map{position:absolute;inset:0;z-index:10;display:none;background:${SEA}} #ui #m-map.open{display:block}
    #ui #m-map canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;outline:none} #ui #m-map canvas:active{cursor:grabbing}
    #ui #m-map .bar{position:absolute;left:var(--sl);top:var(--st);display:flex;gap:2px;padding:4px;border-radius:28px;background:rgba(8,19,28,.86)}
    #ui #m-map .bar button{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;color:#0f1d28} #ui #m-map .bar button .i{width:20px;height:20px} #ui #m-map .bar button:before{content:'';position:absolute;width:34px;height:34px;border-radius:50%;background:var(--c);z-index:-1} #ui #m-map .bar button{position:relative;z-index:0}
    #ui #m-map .bar button[aria-pressed=false]{color:var(--dim)} #ui #m-map .bar button[aria-pressed=false]:before{background:var(--fill)}
    #ui #m-map .x{position:absolute;right:var(--sr);top:var(--st);width:52px;height:52px;background:rgba(8,19,28,.86)}
    #ui #m-map .zm{position:absolute;right:var(--sr);bottom:var(--sb);display:grid;gap:8px} #ui #m-map .zm button{background:rgba(8,19,28,.86)} #ui.touch #m-map .zm button:not(.me){display:none}
    #ui #m-map .card{position:absolute;left:50%;bottom:var(--sb);transform:translateX(-50%);display:none;width:min(420px,calc(100% - var(--sl) - var(--sr)));padding:14px 14px 14px 16px;border-radius:var(--r3);background:var(--panel);animation:mpIn .16s ease-out} #ui #m-map .card.on{display:block} @keyframes mpIn{from{opacity:0;transform:translate(-50%,10px)}}
    #ui #m-map .card .h{display:flex;align-items:center;gap:12px} #ui #m-map .card .pinb{display:grid;place-items:center;flex:none;width:42px;height:42px;border-radius:50%;color:#0f1d28} #ui #m-map .card .tx{flex:1;min-width:0} #ui #m-map .card b{display:block;font-size:16px;line-height:1.25} #ui #m-map .card small{font-size:13px;color:var(--dim)}
    #ui #m-map .card p{margin:8px 2px 0;font-size:14px;color:#dbe5eb} #ui #m-map .card .r{display:flex;gap:8px;margin-top:12px} #ui #m-map .card .r .btn{flex:1}
    @media(orientation:portrait){#ui.touch #m-map .zm{bottom:calc(var(--sb) + 4px)} #ui.touch #m-map .card.on~.zm{display:none} #ui #m-map .bar{right:calc(var(--sr) + 58px);justify-content:space-between} #ui #m-map .bar button{width:auto;flex:1}}
    @media(max-height:520px) and (orientation:landscape){#ui #m-map .card{left:var(--sl);transform:none;width:min(360px,46%);animation:uiIn .16s ease-out}}`));
  const cv = el('canvas'), g = cv.getContext('2d', { alpha: false }), chips = el('div', 'bar'), card = el('div', 'card'), closeB = button('ibtn x', 'close', 'Close map');
  const zm = el('div', 'zm', [button('ibtn', 'plus', 'Zoom in'), button('ibtn', 'minus', 'Zoom out'), button('ibtn me', 'me', 'Find me')]);
  const pane = add('div', 'm-map', 'pe', [cv, chips, closeB, card, zm]); pane.setAttribute('role', 'dialog'); pane.setAttribute('aria-modal', 'true'); pane.setAttribute('aria-label', 'World map'); cv.tabIndex = 0; cv.setAttribute('aria-label', 'World map');
  const off = new Set((UI.store('mapOff') || '').split(',').filter((k) => CATS[k]));
  for (const k in CATS) { const b = button('', CATS[k][0], CATS[k][2]); b.dataset.k = k; b.style.setProperty('--c', CATS[k][1]); b.setAttribute('aria-pressed', !off.has(k)); chips.append(b); }

  // ------------------------------------------------------------------ state
  const map = UI.map = { layers: LAYERS, bounds: B, ready: false, revision: 0, x: 0, z: 0, scale: 1, width: 1, height: 1, overlays: [], miniOverlays: [], list: [] };
  // what the map follows: the aerial camera's target, the car / plane being driven, else wherever the avatar actually is. Riding modes
  // (jet ski, launch, ferry, passenger, skydive, rowing, rides) move the avatar mesh but not AF.player's walk body, which stays where the
  // ride began (the minimap froze out at sea and around the islands)
  const FOC = { x: 0, z: 0, yaw: 0 }, DIR = new THREE.Vector3();
  const focus = map.focus = () => {
    const m = AF.mode === 'photo' && AF.photo && AF.photo.prev ? AF.photo.prev : AF.mode, p = AF.player;
    if (m === 'aerial') return AF.camTarget;
    if (m === 'drive' && AF.vehicles.player) return AF.vehicles.player;
    if (m === 'fly' && AF.planes.cur) return AF.planes.cur;
    if (!p) return AF.camTarget;
    if (m === 'walk' || m === 'cctv' || !p.mesh) return p;
    const ride = m === 'jetski' ? AF.island && AF.island.jetski && AF.island.jetski.cur : m === 'row' ? AF.east && AF.east.cur : null;
    if (ride && Number.isFinite(ride.x)) return ride;
    const q = p.mesh.position; if (!Number.isFinite(q.x) || !Number.isFinite(q.z)) return p;
    FOC.x = q.x; FOC.z = q.z; FOC.yaw = AF.PL && AF.PL.seat ? AF.PL.seat.yaw : p.mesh.rotation.y;
    return FOC;
  };
  const heading = (src) => { if (AF.mode === 'aerial') { AF.camera.getWorldDirection(DIR); return Math.atan2(DIR.x, DIR.z); } return src.yaw || 0; };
  map.worldToScreen = (x, z) => ({ x: (x - map.x) * map.scale + map.width / 2, y: (z - map.z) * map.scale + map.height / 2 });
  map.screenToWorld = (x, y) => ({ x: (x - map.width / 2) / map.scale + map.x, z: (y - map.height / 2) / map.scale + map.z });

  // ------------------------------------------------------------------ base images: loaded behind the boot veil, retried, never waited for
  const fetchLayer = async (L, n = 0) => {
    try {
      const img = new Image(); img.src = L.src + (n ? '?r=' + n : ''); await img.decode();
      // an ImageBitmap keeps its decoded pixels: a plain <img> was decoded again on the first map open (75 ms)
      L.img = typeof createImageBitmap === 'function' ? await createImageBitmap(img).catch(() => img) : img; map.revision++;
    } catch (e) { if (n < 3) { await new Promise((r) => setTimeout(r, 1200 * 3 ** n)); return fetchLayer(L, n + 1); } AF.warnOnce('map image ' + L.src, e); }
  };
  let loading = null;
  const load = map.finish = () => loading || (loading = Promise.all(LAYERS.map((L) => fetchLayer(L))).then(() => { map.ready = LAYERS.every((L) => L.img); map.revision++; }));
  AF.on('ready', load);

  // ------------------------------------------------------------------ the chart: shared by the map and the minimap (css px, centre cx / cz, s px per metre)
  const ROADS = P.roads.concat(P.world.roads).map((r) => {
    const pts = r.points || [r.a, r.b], q = { name: r.name, w: r.w || 10, trail: r.surface === 'trail', major: (r.w || 10) >= 14 || !!r.ring, pts, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
    for (const [x, z] of pts) { q.x0 = Math.min(q.x0, x); q.x1 = Math.max(q.x1, x); q.z0 = Math.min(q.z0, z); q.z1 = Math.max(q.z1, z); } return q;
  }).sort((a, b) => a.major - b.major);
  const RAIL = []; for (let d = 0; d <= P.rail.length; d += 6) { const p = P.railPoint(d); RAIL.push(p.x, p.z); }
  let HOUSES = null;
  const houses = () => { const out = new Map(); for (const b of AF.buildings) { const q = b.box; if (!q || b.kind === 'zoo') continue; const x0 = Math.min(q[0], q[3]), x1 = Math.max(q[0], q[3]), z0 = Math.min(q[2], q[5]), z1 = Math.max(q[2], q[5]); if (x1 - x0 > 2 && z1 - z0 > 2) out.set(x0 + ',' + z0 + ',' + x1, [x0, z0, x1, z1]); } return [...out.values()]; };
  const oval = (c, x, z, rx, rz, fill) => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, z, rx, rz, 0, 0, TAU); c.fill(); };
  const sketch = (c, L) => {   // the layer's image is missing: land, lakes and river from the plan (world units)
    c.fillStyle = L.name === 'city' ? '#4a5b5f' : '#3d5a4e';
    if (L.name === 'islands') { oval(c, isle.cx, isle.cz, isle.rx, isle.rz, '#3d5a4e'); oval(c, key.cx, key.cz, key.rx, key.rz, '#3d5a4e'); return; }
    if (L.name === 'city') { c.fillRect(L.x0, L.z0, L.x1 - L.x0, P.harbour.coastZ - L.z0); const K = P.park, Z = P.west.zoo; c.fillStyle = '#3f6a4f'; c.fillRect(K.x0, K.z0, K.x1 - K.x0, K.z1 - K.z0); c.fillRect(Z.x0, Z.z0, Z.x1 - Z.x0, Z.z1 - Z.z0); oval(c, P.lake.cx, P.lake.cz, P.lake.rx, P.lake.rz, SEA); c.fillStyle = SEA; c.fillRect(377, L.z0, 14, P.harbour.coastZ - L.z0); return; }
    c.fillRect(play.x0 - 60, L.z0, play.x1 - play.x0 + 120, 240 - L.z0); const K = P.world.lake; oval(c, K.cx, K.cz, K.rx, K.rz, SEA);
  };
  const strokeRoads = (c, s, x0, z0, x1, z1, trail, casing) => {
    for (const r of ROADS) {
      if (r.trail !== trail || r.x1 < x0 || r.x0 > x1 || r.z1 < z0 || r.z0 > z1) continue;
      const w = trail ? Math.max(1.2 / s, 2) : Math.max((r.major ? 2.4 : 1.3) / s, r.w * 0.86);
      c.beginPath(); c.moveTo(r.pts[0][0], r.pts[0][1]); for (let i = 1; i < r.pts.length; i++) c.lineTo(r.pts[i][0], r.pts[i][1]);
      c.lineWidth = casing ? w + 2 / s : w; c.strokeStyle = casing ? '#172833' : trail ? 'rgba(232,214,170,.75)' : r.major ? '#c9d6de' : '#93a8b5'; c.stroke();
    }
  };
  const chart = (c, cx, cz, s, w, h) => {
    const hw = w / 2 / s, hh = h / 2 / s, x0 = cx - hw, x1 = cx + hw, z0 = cz - hh, z1 = cz + hh;
    c.fillStyle = SEA; c.fillRect(0, 0, w, h);
    c.save(); c.translate(w / 2, h / 2); c.scale(s, s); c.translate(-cx, -cz); c.lineCap = c.lineJoin = 'round';
    // the grid: 500 m squares, a sense of scale out at sea
    c.beginPath(); for (let x = Math.ceil(x0 / 500) * 500; x < x1; x += 500) { c.moveTo(x, z0); c.lineTo(x, z1); } for (let z = Math.ceil(z0 / 500) * 500; z < z1; z += 500) { c.moveTo(x0, z); c.lineTo(x1, z); } c.strokeStyle = 'rgba(196,220,238,.07)'; c.lineWidth = 1 / s; c.stroke();
    if (z1 > 262) { const F = isle.ferry; c.beginPath(); c.moveTo(F.cityPier[0], F.cityPier[1]); c.lineTo(F.islandPier[0], F.islandPier[1]); c.setLineDash([9 / s, 8 / s]); c.strokeStyle = 'rgba(196,220,238,.4)'; c.lineWidth = 1.5 / s; c.stroke(); c.setLineDash([]); }
    for (const L of LAYERS) { if (L.x1 < x0 || L.x0 > x1 || L.z1 < z0 || L.z0 > z1) continue; if (L.img) c.drawImage(L.img, L.x0, L.z0, L.x1 - L.x0, L.img.height * (L.x1 - L.x0) / L.img.width); else sketch(c, L); }
    if (s > 0.7) {
      if (!HOUSES || HOUSES.n !== AF.buildings.length) { HOUSES = houses(); HOUSES.n = AF.buildings.length; }
      c.beginPath(); for (const b of HOUSES) if (b[2] > x0 && b[0] < x1 && b[3] > z0 && b[1] < z1) c.rect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
      c.fillStyle = 'rgba(158,182,197,' + (0.42 * clamp((s - 0.7) / 0.6, 0, 1)).toFixed(2) + ')'; c.fill();
    }
    if (s > 0.25) strokeRoads(c, s, x0, z0, x1, z1, true, false);
    strokeRoads(c, s, x0, z0, x1, z1, false, true); strokeRoads(c, s, x0, z0, x1, z1, false, false);
    if (s > 0.6 && x1 > -165 && x0 < 165 && z1 > -165 && z0 < 165) { c.beginPath(); c.moveTo(RAIL[0], RAIL[1]); for (let i = 2; i < RAIL.length; i += 2) c.lineTo(RAIL[i], RAIL[i + 1]); c.closePath(); c.strokeStyle = 'rgba(20,38,50,.55)'; c.lineWidth = Math.max(1.2 / s, 0.8); c.setLineDash([5 / s, 4 / s]); c.stroke(); c.setLineDash([]); }
    // the baked canopy hides the Treetop Trail's decks and rope bridge
    const tree = P.west.zoo.treetop;
    if (tree && s > 1.4 && Math.abs(tree.T.x - cx) < hw + 26 && Math.abs(tree.T.z - cz) < hh + 21) {
      const { T, F, ramp, deck } = tree; c.beginPath(); c.moveTo(ramp.x, ramp.z); c.lineTo(deck.x - 0.5, ramp.z); c.lineTo(deck.x - 0.5, T.z); c.lineTo(F.x, F.z); c.strokeStyle = '#d9bd88'; c.lineWidth = 2; c.stroke();
      oval(c, T.x, T.z, 7, 7, '#d9bd88'); oval(c, F.x, F.z, 4, 4, '#d9bd88'); oval(c, T.x, T.z, 2.5, 2.5, '#3f6a4f');
    }
    c.restore();
  };

  // ------------------------------------------------------------------ pins: one sprite per (icon, colour, size), made once
  const dpr = () => Math.min(3, devicePixelRatio || 1), sprites = new Map(); let spriteDpr = 0;
  const pin = map.pin = (c, x, y, icon, colour, r = 13, place = null) => {
    const k = dpr(); if (k !== spriteDpr) { sprites.clear(); spriteDpr = k; }
    const id = icon + colour + r; let q = sprites.get(id);
    if (!q) {
      q = document.createElement('canvas'); const n = Math.ceil((r + 4) * 2 * k); q.width = q.height = n; const d = q.getContext('2d'); d.scale(k, k); d.translate(r + 4, r + 4);
      d.beginPath(); d.arc(0, 1, r + 1.5, 0, TAU); d.fillStyle = 'rgba(6,16,24,.5)'; d.fill(); d.beginPath(); d.arc(0, 0, r, 0, TAU); d.fillStyle = colour; d.fill();
      if (icon) { const u = r * 1.3 / 24; d.scale(u, u); d.translate(-12, -12); d.lineWidth = 2.3; d.lineCap = d.lineJoin = 'round'; d.strokeStyle = '#0f1d28'; d.stroke(UI.iconPath(icon)); }
      sprites.set(id, q);
    }
    c.drawImage(q, x - r - 4, y - r - 4, (r + 4) * 2, (r + 4) * 2);
    if (!place || c !== g) return;
    hit(place, x, y, Math.max(22, r + 6)); block(x - r, y - r, x + r, y + r);
    if (place.cat === 'mission' || place.cat === 'friends' && place.go) { g.font = FONT(12, 700); g.textAlign = 'center'; g.textBaseline = 'top'; const w = g.measureText(place.name).width; halo(g, place.name, x, y + r + 3); block(x - w / 2 - 3, y + r + 2, x + w / 2 + 3, y + r + 17); }
  };
  const you = (c, x, y, yaw, k = 1) => {
    c.save(); c.translate(x, y); c.rotate(Math.PI - yaw); c.scale(k, k);
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 34, -Math.PI * 0.67, -Math.PI * 0.33); c.closePath(); c.fillStyle = 'rgba(244,247,248,.22)'; c.fill();
    c.beginPath(); c.moveTo(0, -11); c.lineTo(8, 9); c.lineTo(0, 4.5); c.lineTo(-8, 9); c.closePath(); c.strokeStyle = '#0f1d28'; c.lineWidth = 4; c.lineJoin = 'round'; c.stroke(); c.fillStyle = '#fff'; c.fill(); c.restore();
  };
  const FONT = (px, wt = 600) => wt + ' ' + px + 'px system-ui,-apple-system,"Segoe UI",sans-serif';
  const halo = (c, t, x, y, colour = '#f4f7f8') => { c.lineWidth = 3.5; c.lineJoin = 'round'; c.strokeStyle = 'rgba(8,19,28,.85)'; c.strokeText(t, x, y); c.fillStyle = colour; c.fillText(t, x, y); };

  // ------------------------------------------------------------------ places
  const providers = [];
  map.places = (fn) => { providers.push(fn); map.revision++; };
  const collect = () => { const L = []; for (const fn of providers) { try { for (const p of fn() || []) if (p && Number.isFinite(p.x)) L.push(p); } catch (e) { AF.warnOnce('map places', e); } } L.sort((a, b) => RANK.indexOf(a.cat) - RANK.indexOf(b.cat)); map.list = L; map.listRev = map.revision; };
  const AREAS = [['Solace Range', -420, -800, 0, 1.2], ['Westmoor', -1000, -150, 0, 1.2], ['Eastwood', 800, -330, 0, 1.2], ['Ochre Flats', 930, 75, 0.2, 1.6], ['Tamsin Jungle', 715, -375, 0.3, 1.6], ['Lake Tamsin', P.world.lake.cx, P.world.lake.cz, 0.25, 2], [isle.name, isle.cx, isle.cz + 20, 0, 1.4], [key.name, key.cx, key.cz + 22, 0, 1.4],
    ['Solace Bay', 330, 900, 0, 0.9], ['The Sound', 150, 2300, 0, 0.9], ['Port Solace', 0, 0, 0, 0.34], ['Downtown', 78, -45, 0.34, 1.7], ['Theatre Row', 0, 122, 0.55, 1.9], ['Old Town', -200, -45, 0.34, 1.7], ['The Harbour', 60, 196, 0.34, 1.7], ['Central Park', -40, -200, 0.34, 2.2], ['Eastside', 202, -115, 0.45, 1.7], ['Eastport', 408, -120, 0.34, 1.7], ['New Friends Colony', -372, -205, 0.34, 1.7], ['Solace Zoo', -549, -150, 0.34, 1.3], ['Westgate Airfield', -479, 130, 0.34, 1.7]];
  // city landmarks worth a pin of their own; every other named place is a quiet label once you zoom in
  const SIGHTS = [['City Hall', 'landmark', 'Under the dome, the mayor\u2019s rotunda'], ['Public Library', 'read', 'A reading room behind stone lions'], ['City Museum', 'landmark', 'Dinosaurs, a whale and a planetarium'], ['The Paragon', 'star', 'The picture palace on Theatre Row'], ['Solace Tower', 'view', 'The tallest roof in town'], ['The Big Wheel', 'ride', 'Two dollars for the best view of the bay'], ['Sea Serpent Coaster', 'ride', 'Hold on to your hat'], ['The Great Banyan', 'tree', 'Rope bridges above the lions'], ['The Bandshell', 'music', 'Music in the park'], ['Crater Lookout', 'view', 'The rim of Serena\u2019s volcano'], ['Serena Falls', 'swim', 'A waterfall down to the beach'], ['Eastwood Lookout', 'view', 'The desert from above'], ['Swan Lake Boathouse', 'boat', 'Boats on the park lake'], ['Tamsin Lodge', 'tree', 'A lodge on the mountain lake'], ['Westmoor Vineyard', 'food', 'Vines on the western hills']];
  const inBox = (x, z, a) => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1;
  map.places(() => {
    const L = [], put = (cat, icon, name, what, x, z, o) => L.push(Object.assign({ cat, icon, name, what, x, z }, o)), named = new Map(), door = (b) => b && b.doors && b.doors[0];
    for (const b of AF.buildings) if (b.name && b.label !== false && !named.has(b.name)) named.set(b.name, b);
    for (const id in P.west.homes || {}) { const h = P.west.homes[id], who = AF.friends.cast.filter((c) => c.home === id).map((c) => c.name).join(' & '), b = [...named.values()].find((q) => q.kind === 'house' && h.spawn && inBox(h.spawn.x, h.spawn.z, { x0: q.box[0], x1: q.box[3], z0: q.box[2], z1: q.box[5] })); if (h.spawn) put('friends', 'home', b ? b.name : who + '\u2019s house', AF.friends.current && AF.friends.current.home === id ? 'Your place. Change clothes at the wardrobe' : 'Drop in on ' + who, h.spawn.x, h.spawn.z, { door: door(b) }); }
    for (const s of P.rail.stations) put('transport', 'train', s.name, 'The streetcar loops through downtown', s.x, s.z);
    const F = isle.ferry; put('transport', 'ship', 'Solace Belle', 'The ferry to Serena Isle', F.cityPier[0], F.cityPier[1] - 6); put('transport', 'ship', 'Solace Belle', 'The ferry back to the city', F.islandPier[0], F.islandPier[1] + 6);
    if (AF.liner) { put('transport', 'ship', 'Queen\u2019s launch', 'Runs out to the casino liner', -230, 262); put('fun', 'cards', 'SS Solace Queen', 'A casino liner at anchor', AF.liner.x, AF.liner.z, { min: 0.12 }); }
    for (const q of (AF.planes && AF.planes.list) || []) if (!q.net) put('transport', 'plane', q.name, 'Take her up', q.home ? q.home.x : q.x, q.home ? q.home.z : q.z, { min: 1.2 });
    put('transport', 'plane', 'Westgate Airfield', 'Planes to fly, flights to watch', -470, 100); put('transport', 'plane', 'Serena Airstrip', 'A runway under the volcano', isle.airstrip.x0 + 60, isle.airstrip.z); put('transport', 'plane', 'Corsair Key', 'A private strip', key.airstrip.x0 + 60, key.airstrip.z);
    const J = AF.island && AF.island.jetski, sk = J && (J.skis || J.list); if (sk && sk.length) { const q = sk[0].home || sk[0]; put('transport', 'ski', 'Jet skis', 'Open water, full throttle', q.x, q.z); }
    for (const b of (AF.east && AF.east.boats) || []) put('fun', 'boat', 'Boat hire', 'Row up the Solace River', b.x, b.z, { min: 1.2 });
    { const b = named.get('Paws & Claws'); if (b) put('shops', 'paw', b.name, 'Adopt a pet, buy treats', (b.box[0] + b.box[3]) / 2, (b.box[2] + b.box[5]) / 2, { door: door(b) }); }
    put('fun', 'paw', 'Solace Zoo', 'Five trails, open 8 am to 10 pm', -548, -4);
    for (const [name, icon, what] of SIGHTS) { const b = named.get(name), l = b ? null : AF.labels.find((q) => q.name === name); if (b || l) put('fun', icon, name, what, b ? (b.box[0] + b.box[3]) / 2 : l.x, b ? (b.box[2] + b.box[5]) / 2 : l.z, { door: door(b), arrival: l && l.arrival }); }
    // jobs: where a cab, a van or the fire engine stands; ranks close together share a pin
    const V = AF.vehicles, groups = [], job = (T) => (T && !T.noDrive ? (T.cab ? 'cab' : T.id === 'firetruck' ? 'fire' : T.id === 'bus' ? 'bus' : T.kind === 'van' ? 'van' : null) : null);
    const JOB = { cab: ['car', 'Taxi rank', 'Take a cab and pick up fares'], van: ['box', 'Delivery van', 'Drop crates around town'], fire: ['flame', 'Engine Co. 7', 'Take the engine and answer fire calls'], bus: ['bus', 'Bus', 'Drive a route, stop to stop'] };
    const near = (c) => { const k = job(c.type); if (!k || c.ai || c.temp || c.net != null || c.noDrive || (k === 'van' && P.lotAt(c.x, c.z)?.id === 'w-airfield')) return; const q = groups.find((o) => o.k === k && Math.hypot(o.x - c.x, o.z - c.z) < 150); if (!q) groups.push({ k, x: c.x, z: c.z }); };
    if (V) { for (const c of V.cars) near(c); for (const c of V.parkedStatic || []) near(c); }
    for (const q of groups) put('jobs', JOB[q.k][0], JOB[q.k][1], JOB[q.k][2], q.x, q.z, { quiet: q.k !== 'fire', min: q.k === 'van' ? 1.5 : undefined });
    const taken = new Set(L.map((p) => p.name)), kind = { shop: 'Shop', civic: 'City building', home: 'Homes', diner: 'Diner', theatre: 'Theatre', hotel: 'Hotel', church: 'Chapel', school: 'School', bar: 'Bar', club: 'Club' };
    for (const l of AF.labels) if (l.kind !== 'street' && !taken.has(l.name)) { taken.add(l.name); const b = l.kind === 'building' ? named.get(l.name) : null; L.push({ cat: 'place', icon: 'pin', name: l.name, what: (b && kind[b.kind]) || '', x: l.x, z: l.z, door: door(b), arrival: l.arrival }); }
    return L;
  });

  // ------------------------------------------------------------------ drawing the map
  const hits = [], BOX = new Float32Array(4 * 400); let nHit = 0, nBox = 0, sel = null, route = null, dirty = true;
  const hit = (place, x, y, r) => { const h = hits[nHit] || (hits[nHit] = {}); h.p = place; h.x = x; h.y = y; h.r = r; nHit++; };
  const free = (x0, y0, x1, y1) => { for (let i = 0; i < nBox; i++) { const k = i * 4; if (x0 < BOX[k + 2] && x1 > BOX[k] && y0 < BOX[k + 3] && y1 > BOX[k + 1]) return false; } return true; };
  const block = (x0, y0, x1, y1) => { if (nBox < 400) BOX.set([x0, y0, x1, y1], nBox++ * 4); };
  const visible = [], NUDGE = [0, -24, 24, -44, 44];
  const streets = (s, w, h) => {
    g.font = FONT(clamp(s * 6.4, 10, 13)); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const r of ROADS) {
      if (r.trail || !r.name || r.w * s < 13) continue;
      const tw = r.tw || (r.tw = g.measureText(r.name).width / parseFloat(g.font.split(' ')[1]) ), px = parseFloat(g.font.split(' ')[1]);
      for (let i = 1; i < r.pts.length; i++) {
        let ax = (r.pts[i - 1][0] - map.x) * s + w / 2, ay = (r.pts[i - 1][1] - map.z) * s + h / 2, bx = (r.pts[i][0] - map.x) * s + w / 2, by = (r.pts[i][1] - map.z) * s + h / 2; const L = Math.hypot(bx - ax, by - ay); if (L < tw * px + 40) continue;
        const ux = (bx - ax) / L, uy = (by - ay) / L; let ang = Math.atan2(uy, ux); if (ang > Math.PI / 2 + 0.01 || ang < -Math.PI / 2 + 0.01) ang += Math.PI;
        for (let m = 120; m * s < L - tw * px / 2 - 8; m += 240) {   // city blocks are 80 m: the middle of every third one
          const x = ax + ux * m * s, y = ay + uy * m * s; if (x < -40 || x > w + 40 || y < -40 || y > h + 40) continue; g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = '#132531'; g.fillText(r.name, 0, 0.5); g.restore(); }
      }
    }
  };
  const draw = () => {
    const w = map.width, h = map.height, s = map.scale, k = cv.width / w;
    g.setTransform(k, 0, 0, k, 0, 0); chart(g, map.x, map.z, s, w, h); if (s > 1.15) streets(s, w, h);
    nHit = nBox = 0;
    for (const fn of map.overlays) { try { fn(g, map); } catch (e) { AF.warnOnce('map overlay', e); } }
    // pins, most important first: an open pin where there is room, a dot where there is not
    visible.length = 0;
    for (const p of map.list) {
      if (off.has(p.cat)) continue; const on = p === sel, open = p.min ?? OPEN[p.cat]; if (!on && s < (p.min ? p.min * 0.45 : DOT[p.cat])) continue;
      const x = (p.x - map.x) * s + w / 2, y = (p.z - map.z) * s + h / 2; if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue;
      p.sx = x; p.sy = y; const place = p.cat === 'place';
      p.big = on || (!place && s >= open && free(x - 12, y - 12, x + 12, y + 12)); if (p.big) block(x - 13, y - 13, x + 13, y + 13);
      visible.push(p);
    }
    for (let i = visible.length - 1; i >= 0; i--) {
      const p = visible[i], C = CATS[p.cat];
      if (p.big) pin(g, p.sx, p.sy, p.icon, C ? C[1] : '#dbe5eb', p === sel ? 17 : 13, p); else { g.beginPath(); g.arc(p.sx, p.sy, C ? 4 : 2.5, 0, TAU); g.fillStyle = C ? C[1] : 'rgba(219,229,235,.8)'; g.fill(); if (C) { g.lineWidth = 1.5; g.strokeStyle = 'rgba(8,19,28,.7)'; g.stroke(); } hit(p, p.sx, p.sy, 14); }
    }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = 0.92;
    for (const a of AREAS) {   // area names take the free spot nearest their anchor
      if (s < a[3] || s > a[4]) continue; const x = (a[1] - map.x) * s + w / 2; let y = (a[2] - map.z) * s + h / 2; if (x < -80 || x > w + 80 || y < -20 || y > h + 20) continue;
      g.font = FONT(s < 0.34 ? 13 : 15, 700); const tw = g.measureText(a[0]).width / 2 + 4; for (const o of NUDGE) if (free(x - tw, y + o - 9, x + tw, y + o + 9)) { y += o; break; }
      block(x - tw, y - 9, x + tw, y + 9); halo(g, a[0], x, y, '#d5e2ea');
    }
    g.globalAlpha = 1; g.textBaseline = 'top';
    for (const p of visible) {
      const place = p.cat === 'place'; if (p !== sel && (p.quiet || s < (place ? OPEN.place : (p.min ?? OPEN[p.cat]) * 1.5 + 0.35)) || !place && !p.big) continue;
      g.font = FONT(12, place ? 500 : 600); const tw = p.tw || (p.tw = g.measureText(p.name).width), y0 = p.sy + (place ? 5 : p === sel ? 21 : 16);
      if (p !== sel && !free(p.sx - tw / 2 - 3, y0, p.sx + tw / 2 + 3, y0 + 14)) continue; block(p.sx - tw / 2 - 3, y0, p.sx + tw / 2 + 3, y0 + 15); halo(g, p.name, p.sx, y0, place ? '#c9d7e0' : '#f4f7f8');
    }
    const src = focus(); you(g, (src.x - map.x) * s + w / 2, (src.z - map.z) * s + h / 2, heading(src));
    dirty = false;
  };

  // ------------------------------------------------------------------ moving around it
  let minS = 0.1, raf = 0, last = 0, redraw = 0, lastX = NaN, lastZ = NaN, lastYaw = NaN, lastRev = -1;
  const M = { ts: 1, ax: 0, ay: 0, wx: 0, wz: 0, fly: null, vx: 0, vz: 0 };
  // the further out, the less it strays: zoomed right out the whole world sits centred
  const keep = (v, a, b, h) => { const k = h * Math.min(1, 2 * h / (b - a)); return a + k > b - k ? (a + b) / 2 : clamp(v, a + k, b - k); };
  const hold = () => { map.x = keep(map.x, B.x0, B.x1, map.width / 2 / map.scale); map.z = keep(map.z, B.z0, B.z1, map.height / 2 / map.scale); dirty = true; };
  const zoomTo = (ts, ax = map.width / 2, ay = map.height / 2) => { M.fly = null; M.ts = clamp(ts, minS, 7); M.ax = ax; M.ay = ay; const p = map.screenToWorld(ax, ay); M.wx = p.x; M.wz = p.z; };
  map.zoom = (f, x, y) => zoomTo(M.ts * f, x, y); map.pan = (dx, dz) => { M.fly = null; map.x += dx; map.z += dz; hold(); };
  const flyTo = (x, z, s) => { M.fly = { x, z, s: clamp(s, minS, 7) }; M.vx = M.vz = 0; };
  const home = () => Math.min(2, Math.max(0.95, Math.min(map.width, map.height) / 420));
  const step = (dt) => {
    if (M.fly) {
      const k = 1 - Math.exp(-dt * 9), f = M.fly; map.x += (f.x - map.x) * k; map.z += (f.z - map.z) * k; map.scale *= (f.s / map.scale) ** k; M.ts = map.scale;
      if (Math.abs(f.x - map.x) + Math.abs(f.z - map.z) < 0.4 / map.scale && Math.abs(f.s / map.scale - 1) < 0.002) M.fly = null; hold(); return;
    }
    if (Math.abs(M.ts / map.scale - 1) > 0.001) { map.scale *= (M.ts / map.scale) ** (1 - Math.exp(-dt * 16)); map.x = M.wx - (M.ax - map.width / 2) / map.scale; map.z = M.wz - (M.ay - map.height / 2) / map.scale; hold(); }
    if (!ptr.size && (M.vx || M.vz)) { map.x -= M.vx * dt / map.scale; map.z -= M.vz * dt / map.scale; const k = Math.exp(-dt * 4.2); M.vx *= k; M.vz *= k; if (Math.hypot(M.vx, M.vz) < 8) M.vx = M.vz = 0; hold(); }
  };
  const loop = (now) => {
    if (!S.map) { raf = 0; return; }
    raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; step(dt);
    // standing still it redraws at 10 Hz, and only for something that moved
    if ((redraw += dt) > 0.1) { redraw = 0; const src = focus(), yaw = heading(src); if (map.listRev !== map.revision) { collect(); dirty = true; } if (src.x !== lastX || src.z !== lastZ || yaw !== lastYaw || map.revision !== lastRev) { lastX = src.x; lastZ = src.z; lastYaw = yaw; lastRev = map.revision; dirty = true; } }
    if (dirty) draw();
  };
  const size = () => {
    map.width = Math.max(1, root.clientWidth || innerWidth); map.height = Math.max(1, root.clientHeight || innerHeight);
    const k = Math.min(dpr(), 2.5, Math.sqrt(3.4e6 / (map.width * map.height))), cw = Math.round(map.width * k), ch = Math.round(map.height * k); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    minS = Math.min(map.width / (B.x1 - B.x0), map.height / (B.z1 - B.z0)); dirty = true;
  };
  addEventListener('resize', () => { miniSize(); if (S.map) { size(); hold(); draw(); } });
  UI.toggleMap = (on, resume = true) => {
    const was = S.map; S.map = on ?? !S.map; pane.classList.toggle('open', S.map); root.classList.toggle('mapping', S.map);
    if (S.map === was) return;
    if (S.map) {
      load(); UI.toggleMenu(false, false); if (S.help) UI.toggleHelp(false); AF.input.releaseLock(); size(); collect(); choose(null);
      const f = focus(); map.x = f.x; map.z = f.z; map.scale = M.ts = home(); M.fly = null; M.vx = M.vz = 0; hold(); draw(); cv.focus({ preventScroll: true });
      AF.stream.hold++; last = performance.now(); if (!raf) raf = requestAnimationFrame(loop);
    } else { AF.stream.hold--; ptr.clear(); if (resume) AF.input.requestLock(); }
  };

  // ------------------------------------------------------------------ the card
  const far = (p) => { const f = focus(), d = Math.hypot(p.x - f.x, p.z - f.z); return d < 995 ? Math.round(d / 5) * 5 + ' m' : (d / 1000).toFixed(1) + ' km'; };
  const travel = (p, walk) => {
    let { x, z } = p, yaw = 0, y = null; const d = p.door, a = p.arrival;
    if (d) { yaw = d.yaw || 0; x = d.x - Math.sin(yaw) * 1.4; z = d.z - Math.cos(yaw) * 1.4; }
    if (walk && a) { x = a.x; z = a.z; yaw = a.yaw; y = a.y; }
    UI.toggleMap(false);
    if (!walk) { AF.flyTo([x + 70, W.groundY(x, z) + 65, z + 90], [x, W.groundY(x, z) + 2, z]); return; }
    if (AF.noTravel && AF.noTravel()) { AF.emit('toast', { text: 'No fast travel during a job.', kind: 'warn' }); return; }
    if (p.go) p.go(); else AF.stream.travel({ label: p.name, go: () => AF.setMode('walk', { x, y: y ?? W.groundY(x, z), z, yaw, snap: true }) });
  };
  const choose = map.open = (p) => {
    sel = p; dirty = true; card.classList.toggle('on', !!p); if (!p) return;
    const C = CATS[p.cat], mi = AF.mission, routed = !!(mi && mi.way && mi.way.x === p.x && mi.way.z === p.z), pinb = el('span', 'pinb', svg(p.icon || 'pin')); pinb.style.background = C ? C[1] : '#dbe5eb';
    const r = button('btn' + (routed ? '' : ' primary'), routed ? 'close' : 'route', '', routed ? 'Clear route' : 'Route'); r.addEventListener('click', () => { mi.setRoute(routed ? null : { x: p.x, z: p.z, label: p.name }); if (routed) choose(p); else UI.toggleMap(false); });
    const v = button('ibtn', 'view', 'Look from above'); v.addEventListener('click', () => travel(p, false));
    const t = button('btn', 'travel', '', 'Travel'); t.addEventListener('click', () => travel(p, true));
    const locked = !!(AF.noTravel && AF.noTravel()), x = button('ibtn', 'close', 'Close'); x.addEventListener('click', () => choose(null));
    card.replaceChildren(el('div', 'h', [pinb, el('div', 'tx', [el('b', '', p.name), el('small', '', far(p) + (C ? ' \u00b7 ' + C[2] : ''))]), x]), p.what ? el('p', '', p.what) : '', el('div', 'r', [mi && mi.setRoute ? r : null, locked ? null : t, locked ? null : v]));
    card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
    // slide the map so the card never covers what it describes
    const q = map.worldToScreen(p.x, p.z), C2 = card.getBoundingClientRect(), side = C2.left < 40 && C2.width < map.width * 0.6;
    const under = side ? q.x < C2.right + 40 && q.y > C2.top - 40 : q.y > C2.top - 50 && Math.abs(q.x - map.width / 2) < C2.width / 2 + 30, outside = q.x < 30 || q.x > map.width - 30 || q.y < 80 || q.y > map.height - 30;
    if (under || outside) flyTo(outside || side ? p.x - (side ? (C2.right + map.width) / 2 - map.width / 2 : 0) / map.scale : map.x, outside || !side ? p.z - (side ? 0 : (C2.top + 60) / 2 - map.height / 2) / map.scale : map.z, map.scale);
  };
  const tap = (x, y) => {
    let best = null, bd = 1e9; for (let i = 0; i < nHit; i++) { const h = hits[i], d = Math.hypot(h.x - x, h.y - y); if (d < h.r && d < bd) { bd = d; best = h.p; } }
    if (!best) {
      if (sel) { choose(null); return; }
      const p = map.screenToWorld(x, y), tree = P.west.zoo.treetop; if (p.x < B.x0 || p.x > B.x1 || p.z < B.z0 || p.z > B.z1) return;
      if (tree && Math.hypot(p.x - tree.T.x, p.z - tree.T.z) <= 7) best = map.list.find((q) => q.arrival === tree.deck);
      best = best || { cat: '', icon: 'pin', name: UI.placeAt(p.x, p.z) || 'Here', what: '', x: p.x, z: p.z };
    }
    choose(best);
  };

  // ------------------------------------------------------------------ input
  chips.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; if (off.has(k)) off.delete(k); else off.add(k); b.setAttribute('aria-pressed', !off.has(k)); UI.store('mapOff', [...off].join()); if (sel && off.has(sel.cat)) choose(null); dirty = true; });
  closeB.addEventListener('click', () => UI.toggleMap(false));
  zm.addEventListener('click', (e) => { const i = [...zm.children].indexOf(e.target.closest('button')); if (i === 0) map.zoom(1.7); else if (i === 1) map.zoom(1 / 1.7); else if (i === 2) { const f = focus(); flyTo(f.x, f.z, Math.max(map.scale, home())); } });
  const ptr = new Map(); let moved = false, lastTap = 0, tx = 0, ty = 0;
  cv.addEventListener('wheel', (e) => { e.preventDefault(); const f = Math.exp(-clamp(e.deltaY, -240, 240) * (e.ctrlKey ? 0.008 : 0.0022)); zoomTo(M.ts * f, e.clientX, e.clientY); }, { passive: false });
  cv.addEventListener('pointerdown', (e) => { ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: e.timeStamp }); moved = ptr.size > 1; M.fly = null; M.ts = map.scale; M.vx = M.vz = 0; try { cv.setPointerCapture(e.pointerId); } catch (er) { /* synthetic */ } });
  cv.addEventListener('pointermove', (e) => {
    const p = ptr.get(e.pointerId); if (!p) return;
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 6) moved = true;
    if (ptr.size === 1) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y, dt = Math.max(4, e.timeStamp - p.t) / 1000; if (moved) { map.x -= dx / map.scale; map.z -= dy / map.scale; M.vx += (dx / dt - M.vx) * 0.35; M.vz += (dy / dt - M.vz) * 0.35; hold(); }
    } else if (ptr.size === 2) {
      let q = null; for (const [id, o] of ptr) if (id !== e.pointerId) q = o;
      const d0 = Math.hypot(p.x - q.x, p.y - q.y), d1 = Math.hypot(e.clientX - q.x, e.clientY - q.y), cx = (p.x + q.x) / 2, cy = (p.y + q.y) / 2, at = map.screenToWorld(cx, cy), nx = (e.clientX + q.x) / 2, ny = (e.clientY + q.y) / 2;
      if (d0 > 8) map.scale = M.ts = clamp(map.scale * d1 / d0, minS, 7); map.x = at.x - (nx - map.width / 2) / map.scale; map.z = at.z - (ny - map.height / 2) / map.scale; hold();
    }
    p.x = e.clientX; p.y = e.clientY; p.t = e.timeStamp;
  });
  const up = (e) => {
    const p = ptr.get(e.pointerId); if (!p) return; ptr.delete(e.pointerId);
    if (e.timeStamp - p.t > 60 || ptr.size) M.vx = M.vz = 0;   // paused before letting go: no throw
    if (e.type !== 'pointerup' || moved || ptr.size) return;
    const now = performance.now(), x = e.clientX, y = e.clientY;
    if (now - lastTap < 300 && Math.hypot(x - tx, y - ty) < 26) { zoomTo(M.ts * 2, x, y); lastTap = 0; } else { tap(x, y); lastTap = now; tx = x; ty = y; }
  };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) cv.addEventListener(t, up);
  cv.addEventListener('keydown', (e) => { const d = 70 / map.scale, c = e.code; if (c === 'Equal' || c === 'NumpadAdd') map.zoom(1.5); else if (c === 'Minus' || c === 'NumpadSubtract') map.zoom(1 / 1.5); else if (c === 'ArrowLeft') map.pan(-d, 0); else if (c === 'ArrowRight') map.pan(d, 0); else if (c === 'ArrowUp') map.pan(0, -d); else if (c === 'ArrowDown') map.pan(0, d); else return; e.preventDefault(); });

  // ------------------------------------------------------------------ the minimap: north up, 10 Hz, only when something moved
  const mini = document.querySelector('#h-mini canvas'), mg = mini.getContext('2d', { alpha: false }), D = AF.touch ? 84 : 136, MP = { x: 0, y: 0, cx: 0, cz: 0, s: 1 };
  const miniSize = () => { const n = Math.round(D * dpr()); if (mini.width !== n) { mini.width = mini.height = n; mRev = -1; } };
  const to = (x, z) => { MP.x = (x - MP.cx) * MP.s + D / 2; MP.y = (z - MP.cz) * MP.s + D / 2; return MP; };
  let miniT = 0, mx = NaN, mz = NaN, my = NaN, ms = 0, mRev = -1; miniSize();
  const drawMini = (src, yaw, span) => {
    const k = mini.width / D, s = D / span; mg.setTransform(k, 0, 0, k, 0, 0); chart(mg, src.x, src.z, s, D, D); MP.cx = src.x; MP.cz = src.z; MP.s = s;
    const r = span / 2 + 6; for (const p of map.list) { if (p.cat !== 'shops' && p.cat !== 'guns' && p.cat !== 'jobs' && p.cat !== 'transport' || off.has(p.cat) || Math.abs(p.x - src.x) > r || Math.abs(p.z - src.z) > r) continue; const q = to(p.x, p.z); mg.beginPath(); mg.arc(q.x, q.y, 3.6, 0, TAU); mg.fillStyle = CATS[p.cat][1]; mg.fill(); mg.lineWidth = 1.2; mg.strokeStyle = 'rgba(8,19,28,.8)'; mg.stroke(); }
    for (const fn of map.miniOverlays) { try { fn(mg, to, D / 2); } catch (e) { AF.warnOnce('minimap overlay', e); } }
    you(mg, D / 2, D / 2, yaw, 0.72);
  };
  AF.onTick('map', 951, (dt) => {
    if (S.title || S.map || (miniT += dt) < 0.1) return; miniT = 0;
    if (S.menu || S.help || AF.mode === 'photo') return;
    if (!map.list.length || map.listRev !== map.revision && performance.now() - (map.listAt || 0) > 4000) { map.listAt = performance.now(); collect(); }
    const src = focus(), yaw = Math.round(heading(src) * 50) / 50, span = AF.mode === 'aerial' ? clamp(AF.PL.aerial.d * 1.4, 160, 700) : AF.mode === 'fly' ? 560 : AF.mode === 'drive' ? 230 : 150;
    if (Math.abs(src.x - mx) + Math.abs(src.z - mz) < 0.05 && yaw === my && span === ms && map.revision === mRev) return;
    mx = src.x; mz = src.z; my = yaw; ms = span; mRev = map.revision; drawMini(src, yaw, span);
  });
  map.memory = () => LAYERS.reduce((n, L) => n + (L.img ? L.img.width * L.img.height * 4 : 0), 0) + (mini.width * mini.height + cv.width * cv.height) * 4;
  map.stats = () => ({ bytes: map.memory(), ready: map.ready, layers: LAYERS.map((L) => L.name + (L.img ? ' ' + L.img.width + 'x' + L.img.height : ' missing')), places: map.list.length });

  AF.test('map: the baked images load and line up with their layers', async () => {
    await map.finish(); const fit = LAYERS.every((L) => L.img && Math.abs(L.img.width / L.img.height - (L.x1 - L.x0) / (L.z1 - L.z0)) < 0.02);
    return { ok: fit && map.memory() < 40 * 1024 * 1024, info: JSON.stringify(map.stats()) };
  });
  AF.test('map: M opens it at once with places, filters and a card; it lets the renderer go again', () => {
    const title = S.title, hook = AF.hooks.tick.find((i) => i.name === 'ui'), h0 = AF.stream.hold; S.title = false; const press = () => { AF.input.tap('KeyM'); hook.fn(0); AF.input.pressed.delete('KeyM'); };
    try {
      const t0 = performance.now(); press(); const ms = performance.now() - t0, open = S.map && AF.stream.hold === h0 + 1; const cats = new Set(map.list.map((p) => p.cat)), n = nHit, all = ['friends', 'jobs', 'shops', 'guns', 'transport', 'fun', 'place'].filter((c) => !cats.has(c));
      choose(map.list.find((p) => p.cat === 'guns')); const shown = card.classList.contains('on') && /Route/.test(card.textContent); press(); const shut = !S.map && AF.stream.hold === h0;
      return { ok: open && shut && shown && !all.length && n > 5, info: `open ${open} in ${ms.toFixed(0)} ms, ${map.list.length} places, missing ${all.join() || 'none'}, ${n} on screen, card ${shown}, shut ${shut}` };
    } finally { if (S.map) UI.toggleMap(false, false); S.title = title; }
  });
  AF.test('map: zoom pan player projection round trip', () => {
    const was = [map.x, map.z, map.scale], src = focus(); let err = 0;
    for (const s of [0.2, 1, 3]) { map.x = -200; map.z = 100; map.scale = s; const a = map.worldToScreen(src.x, src.z), b = map.screenToWorld(a.x, a.y); err = Math.max(err, Math.hypot(b.x - src.x, b.z - src.z)); }
    [map.x, map.z, map.scale] = was; return { ok: err < 1e-8, info: 'error ' + err };
  });
}
} catch (e) { AF.partError('74-map.js', e); }
