// ================================================================ 71-ui.js
try {
// ===== 71-ui: HUD shell (minimap ring, place, speed), prompt, toasts, dialogue, speech bubbles, pause menu, controls sheet  (OWNER: ui)
//       Tokens + shared controls live in shell.html, icons in 71-icons, the title + character studio in 71-welcome, touch in 72, the map in 74.
// UI.sheet(id, title, onClose) -> { el, panel, title, body }: the panel (header, close, scrolling body) every overlay uses
// UI.slots { ring, objective, status, weapon, menu, heist, title }: where the other parts put their pieces of the HUD / menu
// UI.setQuality('auto' | 'performance' | 'balanced' | 'quality'): the one graphics setting
{
  const UI = AF.ui, root = document.getElementById('ui'), { el, svg } = UI;
  const TOUCH = AF.touch = matchMedia('(pointer: coarse)').matches || (AF.MOBILE && navigator.maxTouchPoints > 0);
  if (TOUCH) root.classList.add('touch');
  if (!AF.renderer) { const L = document.getElementById('loader'); L.classList.add('stuck'); L.querySelector('.sub').textContent = 'This browser can\u2019t draw 3D graphics (WebGL is off or missing).'; }
  // UI.store(key[, value | null]): localStorage under portSolace.*
  const store = UI.store = (k, v) => { try { if (v === undefined) return localStorage.getItem('portSolace.' + k); if (v === null) localStorage.removeItem('portSolace.' + k); else localStorage.setItem('portSolace.' + k, v); } catch (e) { /* storage blocked */ } return null; };
  const add = UI.add = (tag, id, cls, kids, parent) => { const e = el(tag, cls, kids); if (id) e.id = id; (parent || root).append(e); return e; };
  const button = UI.button = (cls, name, label, word) => { const b = el('button', cls, [name ? svg(name) : null, word || null]); b.type = 'button'; if (label) { b.setAttribute('aria-label', label); b.title = label; } return b; };

  // ------------------------------------------------------------------ style
  const css = `
  #ui.titling .hud,#ui.cine .hud,#ui.mapping .hud,#ui.paused .hud,#ui.modal .hud,#ui.photo .hud{display:none!important}
  #ui.cine #h-toasts,#ui.paused #h-toasts,#ui.mapping #h-toasts,#ui.photo #h-toasts,#ui.mapping #h-dlg,#ui.mapping .bubble,#ui.photo .bubble,#ui.modal .bubble,#ui.paused .bubble{display:none!important}
  /* wayfinding, one cluster: minimap (health ring round it), objective beside it, the feed stacked on it */
  #ui #h-nav{position:absolute;z-index:11;left:var(--sl);bottom:var(--sb);display:flex;flex-direction:column;align-items:flex-start;gap:12px;max-width:min(500px,calc(100% - var(--sl) - var(--sr)))}
  #ui #h-mm{display:flex;align-items:center;gap:12px;max-width:100%}
  #ui #h-mini{position:relative;flex:none;width:148px;height:148px;border-radius:50%;background:var(--glass)}
  #ui #h-mini canvas{position:absolute;left:6px;top:6px;width:136px;height:136px;border-radius:50%;background:#5d8796}
  #ui #h-right{position:absolute;right:var(--sr);top:var(--st);display:flex;flex-direction:column;align-items:flex-end;gap:8px}
  #ui #h-br{display:flex;flex-direction:column;align-items:flex-end;gap:6px;text-align:right} #ui #h-clock,#ui #h-speed{padding:7px 14px;border-radius:18px;background:var(--glass)}
  #ui>#h-br{position:absolute;right:var(--sr);bottom:var(--sb)}
  #ui #h-clock{opacity:0;transition:opacity .35s} #ui #h-clock.on{opacity:1}
  #ui #h-clock .p{font-size:18px;font-weight:700;letter-spacing:-.01em;line-height:1.25} #ui #h-clock .t{font-size:13px;color:#dbe5eb;font-variant-numeric:tabular-nums}
  #ui #h-speed{display:none;align-items:baseline;gap:5px;font-variant-numeric:tabular-nums} #ui #h-speed .v{font-size:38px;font-weight:700;line-height:1;letter-spacing:-.02em} #ui #h-speed small{font-size:13px;font-weight:600;color:#dbe5eb}
  #ui #h-speed .al{margin-left:10px;font-size:16px;font-weight:600}
  #ui #h-speed .th{align-self:center;width:4px;height:34px;margin-left:10px;border-radius:2px;background:rgba(244,247,248,.3);overflow:hidden} #ui #h-speed .th i{display:block;width:100%;height:100%;border-radius:2px;background:var(--accent);transform-origin:50% 100%}
  #ui #h-act{position:absolute;left:50%;bottom:calc(var(--sb) + 92px);transform:translateX(-50%);display:flex;align-items:center;gap:10px}
  #ui #h-prompt{display:none;align-items:center;gap:10px;height:48px;padding:0 20px 0 14px;border-radius:24px;background:var(--glass);font-size:15px;font-weight:600;white-space:nowrap;max-width:min(340px,calc(100vw - 32px))}
  #ui #h-prompt span{overflow:hidden;text-overflow:ellipsis} #ui #h-prompt .i{color:var(--accent)}
  #ui.talking #h-act{display:none}
  #ui #h-hint{position:absolute;left:50%;top:var(--st);transform:translateX(-50%);display:none;padding:9px 16px;border-radius:20px;background:var(--glass);font-size:14px;line-height:1.7;max-width:min(620px,calc(100% - 420px));text-align:center}
  #ui.touch #h-hint{display:none!important}
  /* the feed */
  #ui #h-toasts{display:flex;flex-direction:column;align-items:flex-start;gap:6px;max-width:100%}
  #ui .nt{display:flex;align-items:center;gap:10px;max-width:min(360px,100%);padding:9px 16px 9px 10px;border-radius:20px;background:rgba(8,19,28,.82);font-size:14px;line-height:1.35;animation:uiIn .18s ease-out;transition:opacity .25s,transform .25s}
  #ui .nt>.i{width:20px;height:20px;color:var(--nc,var(--info))} #ui .nt>.face{width:34px;height:34px;margin:-3px 0 -3px -3px}
  #ui .nt b{font-weight:700;margin-right:6px} #ui .nt .x{color:var(--dim);font-weight:700} #ui .nt .x:empty{display:none} #ui .nt div{min-width:0;overflow-wrap:anywhere}
  #ui .nt.out{opacity:0;transform:translateY(4px)} #ui .nt.k-ok,#ui .nt.k-money{--nc:var(--ok)} #ui .nt.k-warn,#ui .nt.k-mission{--nc:var(--accent)} #ui .nt.k-bad{--nc:var(--bad)}
  .face{display:block;flex:none;overflow:hidden;border-radius:50%;background:#34566b} .face img{display:block;width:100%;height:100%;object-fit:cover;opacity:0} .face img[src]{opacity:1}
  /* talk */
  #ui #h-dlg{position:absolute;left:50%;bottom:var(--sb);transform:translateX(-50%);display:none;align-items:center;gap:16px;width:min(620px,calc(100% - var(--sl) - var(--sr)));min-height:92px;padding:14px 20px 14px 16px;border-radius:var(--r3);background:rgba(8,19,28,.9);cursor:pointer}
  #ui #h-dlg .face{width:64px;height:64px} #ui #h-dlg .tx{flex:1;min-width:0} #ui #h-dlg .nm{font-weight:700;color:var(--accent)} #ui #h-dlg .rl{margin-left:8px;font-size:13px;color:var(--dim)} #ui #h-dlg .ln{font-size:16px;line-height:1.4;min-height:45px}
  #ui #h-dlg>.i{color:var(--dim)}
  #ui .bubble{position:absolute;left:0;top:0;display:none;padding:7px 12px;border-radius:14px 14px 14px 4px;background:rgba(244,247,248,.94);color:#13222e;font-size:13px;font-weight:500;line-height:1.3;width:max-content;max-width:220px;pointer-events:none;will-change:transform}
  #ui .bubble.l{border-radius:14px 14px 4px}
  /* pause menu + controls */
  #ui .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(74px,1fr));gap:8px;flex:none;padding:6px 16px 10px} #ui .tiles button{display:grid;justify-items:center;align-content:center;gap:7px;height:72px;border-radius:var(--r2);background:var(--fill);font-size:13px;font-weight:600} #ui .tiles button:active{background:var(--fill2)}
  #ui #m-menu .bd{padding:0 22px;min-height:0} #ui #m-menu .foot{display:flex;gap:8px;flex:none;padding:12px 16px 16px} #ui #m-menu .foot .btn{flex:1}
  #ui #m-menu .gq{flex-wrap:wrap;row-gap:0;padding:6px 0} #ui #m-menu .gq .seg{flex:1 1 300px}
  #ui #m-help>.panel{width:min(720px,100%)} #ui #m-help .bd{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:4px 28px;padding:4px 22px 22px}
  #ui #m-help h3{margin:10px 0 2px;font-size:15px;font-weight:700} #ui #m-help .k{display:flex;align-items:center;gap:6px;min-height:34px} #ui #m-help .k span{margin-left:6px} #ui #m-help .k .i{color:var(--accent);margin-right:8px}
  @media(hover:hover){#ui .tiles button:hover{background:var(--fill2)}}
  @media(max-height:520px) and (orientation:landscape){
    #ui #m-menu>.panel{display:grid;width:min(800px,100%);grid-template:auto 1fr auto/minmax(0,38%) minmax(0,1fr)} #ui #m-menu .hd1,#ui #m-menu .tiles,#ui #m-menu .foot{grid-column:1} #ui #m-menu .bd{grid-column:2;grid-row:1/4;padding:10px 20px;border-left:1px solid var(--line)}
    #ui #m-menu .tiles{grid-template-columns:repeat(2,1fr);align-content:start} #ui #m-menu .hmenu{grid-template-columns:repeat(3,1fr)}
  }
  /* phones + tablets: thumbs own the bottom, so the wayfinding cluster moves to the top left and the status to the top right */
  #ui.touch #h-nav{top:var(--st);bottom:auto;flex-direction:column-reverse;justify-content:flex-end;gap:8px;max-width:min(420px,56vw)} #ui.touch #h-mini{width:92px;height:92px} #ui.touch #h-mini canvas{left:4px;top:4px;width:84px;height:84px}
  #ui.touch .seg button{min-height:42px} #ui.touch .seg{border-radius:24px} #ui.touch .seg button{border-radius:21px}
  #ui.touch .nt{font-size:13px;padding:7px 14px 7px 8px} #ui #h-menu{position:absolute;right:0;top:0}
  #ui.touch #h-act{left:auto;right:var(--sr);bottom:calc(var(--sb) + 158px);transform:none;flex-direction:row-reverse}
  #ui.touch #h-speed .v{font-size:24px} #ui.touch #h-clock .p{font-size:15px} #ui.touch #h-dlg{min-height:84px}
  @media(orientation:portrait){#ui.touch #h-right{gap:4px} #ui.touch #h-nav:has(#h-obj.on)~#h-right #h-clock{display:none} #ui.touch #h-nav{max-width:calc(100% - var(--sl) - var(--sr))} #ui.touch #h-mm{flex-wrap:wrap}}
  `;
  document.head.append(el('style', '', css));
  root.addEventListener('pointerdown', (e) => { if (e.target.closest('.pe')) UI.pointerOnPanel = true; }, true);
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { UI.pointerOnPanel = false; }, true);
  addEventListener('blur', () => { UI.pointerOnPanel = false; });
  // a hidden page holds no keys (blur does not always come first)
  const drop = () => { AF.input.down.clear(); AF.input.mouse.buttons = 0; }; addEventListener('pagehide', drop); document.addEventListener('visibilitychange', () => { if (document.hidden) drop(); });
  // Safari: no page pinch, no rubber band, and the page never stays scrolled after the on-screen keyboard closes
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.cancelable && !(e.target.closest && e.target.closest('.scroll,input'))) e.preventDefault(); }, { passive: false });
  const typing = UI.typing = () => !!(document.activeElement && document.activeElement.tagName === 'INPUT');
  addEventListener('focusout', (e) => { if (e.target.tagName === 'INPUT') setTimeout(() => { if (!typing()) scrollTo(0, 0); }, 80); });

  // ------------------------------------------------------------------ state + public api
  const S = UI.state = { title: true, map: false, help: false, menu: false, dlg: null, bannerB: null, hudT: -9, hud: null, toasts: [], pick: null };
  UI.titleOpen = () => S.title;
  UI.modalOpen = () => S.map || S.help || S.menu || S.title || !!S.shop || !!S.casino || !!S.inv || !!(AF.minigame && AF.minigame.open);
  UI.dialogueOpen = () => !!S.dlg;
  const show = (e, on, disp = 'block') => { const v = on ? disp : 'none'; if (e.style.display !== v) e.style.display = v; };
  const text = (e, value) => { value = String(value); if (e.textContent !== value) e.textContent = value; };
  UI.sheet = (id, title, onClose) => {
    const h2 = el('h2', '', title), x = button('ibtn', 'close', 'Close'), body = el('div', 'bd scroll'), panel = el('div', 'panel', [el('div', 'hd1', [h2, x]), body]), s = add('div', id, 'sheet pe', panel);
    s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'true'); if (title) s.setAttribute('aria-label', title);
    s.addEventListener('click', (e) => { if (e.target === s || x.contains(e.target)) onClose(); });
    return { el: s, panel, title: h2, body };
  };

  // ------------------------------------------------------------------ HUD elements
  const nav = add('div', 'h-nav'), toasts = add('div', 'h-toasts', '', null, nav), mm = add('div', 'h-mm', 'hud', null, nav);
  toasts.setAttribute('role', 'status');
  const mini = button('pe', '', 'Map'); mini.id = 'h-mini'; mini.append(document.createElement('canvas')); mm.append(mini);
  const right = add('div', 'h-right', 'hud'), menuBtn = TOUCH ? button('ibtn glass pe', 'menu', 'Menu') : null; if (menuBtn) { menuBtn.id = 'h-menu'; right.append(menuBtn); }
  add('div', 'h-bars', '', null, right);
  const br = add('div', 'h-br', 'hud', null, TOUCH ? right : root), clock = add('div', 'h-clock', '', [el('div', 'p'), el('div', 't')], br), clockP = clock.firstChild, clockT = clock.lastChild;
  const speed = add('div', 'h-speed', '', [el('span', 'v', '0'), el('small', '', 'mph'), el('span', 'al hide'), el('span', 'th hide', el('i'))], br), [spV, , spA, spT] = speed.children;
  const act = add('div', 'h-act', 'hud'), prompt = add('div', 'h-prompt', 'pe', null, act), hint = add('div', 'h-hint', 'hud');
  UI.slots = { ring: mini, objective: mm, status: right, weapon: TOUCH ? act : right, menu: null, heist: null, title: null };
  const dlg = add('div', 'h-dlg', 'pe', [el('span', 'face'), el('div', 'tx', [el('span', 'nm'), el('span', 'rl'), el('div', 'ln')]), svg('next')]), bubbleEl = add('div', '', 'bubble');
  const canFull = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen), isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  UI.fullscreen = (on = true) => {
    if (!canFull || on === isFull()) return;
    const d = document, e = d.documentElement;
    try { const p = on ? (e.requestFullscreen || e.webkitRequestFullscreen).call(e, { navigationUI: 'hide' }) : (d.exitFullscreen || d.webkitExitFullscreen).call(d); if (p && p.catch) p.catch(() => {}); } catch (err) { /* not allowed here */ }
  };

  // ---- the feed: notify(text | { title, text, kind, look, icon, ms, key }), kinds info | ok | warn | bad | money | mission | radio | pet |
  // inv, max 3. A repeat of a visible one refreshes it (×n). 'Name: “words”' becomes a message from that person.
  const NI = { ok: 'check', warn: 'warn', bad: 'bad', money: 'cash', mission: 'flag', radio: 'talk', pet: 'paw', inv: 'bag', info: 'info' };
  const RADIO = /^([A-Z][\w .'\u2019-]{0,28}):\s*[\u201c"](.+)[\u201d"]$/;
  // things you can already see happening (or the stars, the speed, the view itself show) don't need a line
  const OBVIOUS = /^(First person|Third person|Engine running|Throttle closed|Wheels up|Wanted level up)/;
  UI.notify = (o, ms) => {
    if (!o) return;
    if (typeof o !== 'object') { if (OBVIOUS.test(o)) return; o = { text: String(o) }; }
    let title = o.title || '', body = String(o.text || ''), kind = o.kind || '', look = o.look || null;
    const m = !title && RADIO.exec(body);
    if (m) { title = m[1]; body = m[2]; kind = kind || 'radio'; }
    if (!kind) kind = /^\$|\+\$|\$\d/.test(body) ? 'money' : /^(Not enough|No |Too |Can.t|You can.t|Wait)/.test(body) ? 'warn' : 'info';
    if (kind === 'radio' && !look) { const fr = AF.friends?.byName(title); if (fr) look = fr.look; else if (UI.lookOf) look = UI.lookOf(title); }
    const key = o.key || title + '|' + body, now = performance.now(), life = o.ms || ms || AF.clamp(1800 + body.length * 42, 2600, 7500);
    const same = S.toasts.find((t) => t.key === key && !t.gone);
    if (same) { same.until = now + life; same.x.textContent = '\u00d7' + ++same.n; return; }
    const x = el('span', 'x'), e = el('div', 'nt k-' + kind, [look ? UI.face(look) : svg(UI.icons[o.icon] ? o.icon : NI[o.icon] || NI[kind] || 'info'), el('div', '', [title ? el('b', '', title) : null, body]), x]);
    toasts.append(e); S.toasts.push({ el: e, x, key, until: now + life, n: 1, gone: false });
    let live = 0; for (let i = S.toasts.length - 1; i >= 0; i--) { const t = S.toasts[i]; if (!t.gone && ++live > 3) t.until = 0; }
    if (AF.audio && AF.audio.ctxOk && AF.audio.ctxOk() && (kind === 'bad' || kind === 'mission' || kind === 'pet')) AF.audio.play(kind === 'bad' ? 'ui_alert' : 'ui_open', { vol: 0.3 });
  };
  UI.toast = UI.notify;
  AF.on('toast', (t) => UI.notify(t));
  AF.toast = (msg) => AF.emit('toast', msg);
  // ---- a line of key hints at the top (desktop): the 'hint' event of the current mode, or UI.help(text, ms); [Keys] become key caps
  // UI.tip(key): true the first two times it is asked on this browser (a control line, a minigame's rules), then never again
  let hintUntil = 0; const tips = (() => { try { return JSON.parse(store('tips')) || {}; } catch (e) { return {}; } })();
  UI.tip = (k) => { if (tips[k] >= 2) return false; tips[k] = (tips[k] || 0) + 1; store('tips', JSON.stringify(tips)); return true; };
  UI.help = (t, ms = 5000) => {
    if (t && t[0] === '[' && !UI.tip(String(t).slice(0, 40))) return;
    hint.replaceChildren(...String(t || '').split(/(\[[^\]]{1,16}\])/).filter(Boolean).map((p) => (p[0] === '[' ? el('kbd', '', p.slice(1, -1)) : p)));
    hintUntil = performance.now() + ms; show(hint, !!t);
  };
  AF.on('hint', (t) => { t = String(t || '').replace(/(^| \u00b7 )((?:[A-Z]|Space|Shift|Tab|Mouse|right mouse \/ Z|click \/ Q)(?:\/[A-Z])?)(?: \u2014)?(?= )/g, '$1[$2]').replace(/ \u00b7 /g, '  '); UI.help(AF.touch && t.includes('[') ? '' : t, 4500); });
  // ---- where you are: shown for a moment when it changes and stays changed (a building's name, else the street or area)
  const LOC = { place: '', want: '', since: 0, until: 0 };
  UI.banner = (name) => { if (name !== LOC.want) { LOC.want = name; LOC.since = performance.now(); } };
  AF.on('hud', (d) => { if (!d || (d.speed == null && d.kmh == null)) { S.hudT = -9; return; } S.hudT = AF.clock.t; S.hud = d; });

  // ------------------------------------------------------------------ dialogue (typewriter; E / click / tap to continue)
  const dF = dlg.firstChild, [dN, dR, dL] = dlg.children[1].children;
  AF.on('dialogue', (d) => {
    if (!d) { closeDlg(); return; }
    S.dlg = { lines: Array.isArray(d.lines) ? d.lines.slice() : [d.line || ''], i: 0, shown: 0, t: 0, frame: AF.clock.frame, hold: 0 };
    S.dlgFrom = AF.player ? { x: AF.player.x, z: AF.player.z } : null;
    dN.textContent = d.name || ''; dR.textContent = d.role ? String(d.role).replace(/\s*\u00b7\s*lives on .*$/i, '') : ''; dL.textContent = '';
    const fr = AF.friends?.byName(d.name), look = fr ? fr.look : d.look; dF.replaceChildren(...(look ? UI.face(look).childNodes : [])); show(dF, !!look);
    root.classList.add('talking'); show(dlg, true, 'flex'); show(bubbleEl, false); BB.cur = null; exitLock();
  });
  const closeDlg = UI.closeDialogue = () => { const open = !!S.dlg; S.dlg = null; show(dlg, false); root.classList.remove('talking'); if (open) AF.input.requestLock(); };
  const advanceDlg = () => {
    const D = S.dlg; if (!D) return;
    const line = D.lines[D.i] || '';
    if (D.shown < line.length) { D.shown = line.length; dL.textContent = line; return; }
    if (D.i < D.lines.length - 1) { D.i++; D.shown = 0; D.t = 0; D.hold = 0; dL.textContent = ''; return; }
    closeDlg();
  };
  dlg.addEventListener('click', advanceDlg);

  // ------------------------------------------------------------------ speech bubbles: friends + staff greet you, townsfolk chatter as you pass
  const BB = { cur: null, until: 0, next: 3, seen: new Set(), x: -1, y: -1 }, BV = new THREE.Vector3();
  let viewW = innerWidth, viewH = innerHeight;
  addEventListener('resize', () => { viewW = innerWidth; viewH = innerHeight; });
  const OVER = { paperboy: ['EXTRA! EXTRA! Blimp over the harbour!', 'Getcher Clarion, two cents!'], vendor: ['Getcher red-hots! Nickel a frank!', 'Hot roasted chestnuts!'], cabbie: ['Taxi, mister?', 'Harbour Cab, going anywhere!'],
    police: ['Keep it moving, folks.', 'Evening. Mind the streetcar.'], kid: ['Race you to the fountain!', 'Look, the blimp!', 'Have you been to the new zoo?'], fisherman: ['Mackerel are running tonight.'], conductor: ['All aboard for the loop!'],
    _: ['Evening!', 'Swell weather, ain\u2019t it?', 'Did you see the blimp?', 'Lovely evening for it.', 'Harbour Days on Saturday!', 'They opened a zoo out west, you know.', 'Heard you can fly planes from the new airfield!', 'Nice day for a drive.', 'Mind how you go.', 'Have we met?', 'Love the outfit!', 'You\u2019re new in town, aren\u2019t you?'] };
  AF.on('bubble', (b) => { if (!b || S.dlg) return; BB.cur = b; BB.until = AF.clock.t + (b.dur || 3.5); bubbleEl.textContent = b.text; });
  const bubbleTick = (dt) => {
    BB.next -= dt;
    if (AF.mode !== 'walk' || S.dlg || S.title || !AF.player) { show(bubbleEl, false); return; }
    const pl = AF.player, now = AF.clock.t;
    if (!BB.cur && BB.next <= 0 && AF.people) {
      BB.next = 3 + Math.random() * 3;
      let best = null, bd = 42;
      for (const q of AF.people) { if (!q || !q.root || !q.root.visible || q.hidden) continue; const d = (q.x - pl.x) ** 2 + (q.z - pl.z) ** 2; if (d < bd && d > 1.5 && Math.abs(q.y - pl.y) < 2 && !BB.seen.has(q.id)) { bd = d; best = q; } }
      if (best) {
        const k = String(best.roleKey || '').toLowerCase(), L = OVER[k] || OVER[Object.keys(OVER).find((r) => r !== '_' && k.includes(r))] || OVER._;
        AF.emit('bubble', { who: best, name: best.first || '', text: L[Math.floor(Math.random() * L.length)], dur: 3.4 });
        BB.seen.add(best.id); if (BB.seen.size > 30) BB.seen.clear();
      }
    }
    const b = BB.cur, q = b && b.who;
    if (!b || now > BB.until || !q || (q.root && !q.root.visible)) { show(bubbleEl, false); BB.cur = null; return; }
    const hgt = (q.parts && q.parts.root ? q.parts.root.scale.y : 1) * (q.parts && q.parts.sitting ? 1.7 : 2.15);
    BV.set(q.x, q.y + hgt, q.z).project(AF.camera);
    if (BV.z > 1 || Math.abs(BV.x) > 1.05 || Math.abs(BV.y) > 1.05) { show(bubbleEl, false); return; }
    const x = Math.round((BV.x + 1) / 2 * viewW), y = Math.round((1 - BV.y) / 2 * viewH);
    if (x !== BB.x || y !== BB.y) { BB.x = x; BB.y = y; const flip = x > viewW - 236; bubbleEl.classList.toggle('l', flip); bubbleEl.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(' + (flip ? '12px' : '-12px') + ',-100%)' + (flip ? ' translateX(-100%)' : ''); }
    show(bubbleEl, true);
  };

  // ------------------------------------------------------------------ settings
  // invert covers mouse, touch and flight ('portSolace.invertLook'); applied once a frame before the modes read the deltas
  let invert = store('invertLook') === '1';
  UI.setInvert = (on) => { invert = !!on; store('invertLook', invert ? '1' : '0'); store('invertPitch', invert ? '1' : '0'); if (AF.planes) AF.planes.invertPitch = invert; };
  AF.onTick('ui-invert', 1, () => { if (invert && !(AF.PL && AF.PL.wheel)) AF.input.mouse.dy = -AF.input.mouse.dy; });
  const QUALITY = ['auto', 'performance', 'balanced', 'quality'];
  UI.quality = () => { const q = store('quality'); return QUALITY.includes(q) ? q : 'auto'; };
  // the renderer's AF.gfx.setQuality(q) owns the preset; without it the tier, shadow and render-height setters stand in
  UI.setQuality = (q) => {
    if (!QUALITY.includes(q)) q = 'auto';
    store('quality', q);
    const X = AF.gfx, G = AF.GFX; if (X.setQuality) return Promise.resolve(X.setQuality(q));
    const M = AF.MOBILE, tier = { performance: 'low', balanced: 'high', quality: 'ultra' }[q];
    X.setResH((M ? { auto: 480, performance: 360, balanced: 540, quality: 720 } : { auto: 720, performance: 600, balanced: 900, quality: 1080 })[q]);
    return AF.stream.regfx(() => { if (!M) { G.auto = !tier; G.set(tier || 'lite', 'menu'); store('gfx', tier || null); } X.setShadows(M ? (q === 'quality' ? 'low' : 'off') : q === 'performance' ? 'low' : 'high'); });
  };

  // ------------------------------------------------------------------ pause menu
  const menu = UI.sheet('m-menu', 'Paused', () => toggleMenu(false)), sync = [], syncMenu = () => { for (const f of sync) f(); };
  const then = (fn) => () => { toggleMenu(false, false); fn(); };
  const tile = (name, label, fn) => { const b = button('', name, '', el('span', '', label)); b.addEventListener('click', fn); return b; };
  menu.panel.insertBefore(el('div', 'tiles', [tile('map', 'Map', then(() => UI.toggleMap(true))), tile('bag', 'Bag', then(() => AF.inv && AF.inv.open())), tile('photo', 'Photo', then(() => AF.photo && AF.photo.enter())), tile('help', 'Controls', then(() => toggleHelp(true)))]), menu.body);
  if (canFull) { const b = button('ibtn', 'full', 'Full screen'); b.addEventListener('click', () => UI.fullscreen(!isFull())); menu.title.after(b); }
  UI.slots.heist = add('div', '', '', null, menu.body);
  const row = (name, label, ctl, cls) => menu.body.append(el('div', 'row' + (cls ? ' ' + cls : ''), [svg(name), el('label', '', label), ctl]));
  const seg = el('div', 'seg', QUALITY.map((q) => { const b = button('', '', '', q[0].toUpperCase() + q.slice(1)); b.dataset.v = q; return b; })); row('graphics', 'Graphics', seg, 'gq');
  seg.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { UI.setQuality(b.dataset.v).then(syncMenu); syncMenu(); } });
  sync.push(() => { const q = UI.quality(); for (const b of seg.children) b.classList.toggle('on', b.dataset.v === q); });
  const slide = (name, label, min, max, get, set) => { const i = el('input'); Object.assign(i, { type: 'range', min, max, step: 0.05 }); i.setAttribute('aria-label', label); i.addEventListener('input', () => set(+i.value)); row(name, label, i); sync.push(() => { if (document.activeElement !== i) i.value = get(); }); };
  slide('sound', 'Sound', 0, 1, () => (AF.audio && AF.audio.on ? AF.audio.vol : 0), (v) => { const on = v > 0; if (AF.audio.on !== on) { AF.audio.setOn(on); if (AF.sfx && AF.sfx.set) AF.sfx.set(on); } if (on) AF.audio.setVolume(v); });
  slide('music', 'Music', 0, 1, () => (AF.audio ? AF.audio.musicVol : 0), (v) => AF.audio.setMusicVol(v));
  slide('look', 'Look speed', 0.1, 1.5, () => AF.lookSens(), (v) => AF.setLookSens(v));
  const flip = (name, label, get, set) => { const b = el('button', 'sw'); b.type = 'button'; b.setAttribute('role', 'switch'); b.setAttribute('aria-label', label); b.addEventListener('click', () => { set(!get()); syncMenu(); }); row(name, label, b); sync.push(() => b.setAttribute('aria-checked', get())); };
  flip('invert', 'Invert look', () => invert, UI.setInvert);
  flip('shake', 'Camera shake', () => !!(AF.camfx && AF.camfx.on), (v) => AF.camfx.setOn(v));
  UI.slots.menu = add('div', '', '', null, menu.body);
  const quit = button('btn', 'exit', '', 'Quit to title'), resume = button('btn primary', 'play', '', 'Resume'); quit.addEventListener('click', then(() => UI.showTitle())); resume.addEventListener('click', () => toggleMenu(false));
  menu.panel.append(el('div', 'foot', [quit, resume]));
  // ---- controls: what each key (or thumb) does, nothing else
  const help = UI.sheet('m-help', 'Controls', () => toggleHelp(false));
  if (TOUCH) help.body.append(...[['walk', 'Left thumb moves, push further to run'], ['look', 'Right thumb looks around'], ['hand', 'The big button does what fits the moment'], ['more', 'Everything else is behind the dots'], ['gun', 'Tap your weapon to switch, hold for all'], ['map', 'Tap the minimap for the map']].map(([i, t]) => el('div', 'k', [svg(i), t])));
  else {
    const keys = (name, list) => help.body.append(el('div', '', [el('h3', '', name), ...list.map(([k, d]) => el('div', 'k', [...k.split('+').map((c) => el('kbd', '', c)), el('span', '', d)]))]));
    keys('On foot', [['W+A+S+D', 'Walk'], ['Shift', 'Run'], ['Space', 'Jump, climb'], ['C', 'Crouch'], ['E', 'Use, talk, get in'], ['I', 'Bag'], ['J', 'Start or end a job']]);
    keys('Driving', [['W+A+S+D', 'Drive'], ['Space', 'Brake'], ['H', 'Horn'], ['E', 'Get out']]);
    keys('Flying', [['Space', 'More throttle'], ['Shift', 'Less throttle'], ['W+S', 'Nose up, down'], ['A+D', 'Turn'], ['F', 'Get out, jump']]);
    keys('Weapons', [['Click', 'Attack'], ['Right click', 'Aim'], ['R', 'Reload'], ['X', 'Next, hold for all']]);
    keys('Anywhere', [['M', 'Map'], ['V', 'Camera'], ['Tab', 'Sky view'], ['P', 'Photo'], ['Esc', 'Close, menu']]);
  }
  const exitLock = () => AF.input.releaseLock();
  const toggleMenu = UI.toggleMenu = (on, back = true) => {
    S.menu = on ?? !S.menu;
    if (S.menu) { syncMenu(); S.help = false; for (const t of S.toasts) t.until = 0; if (S.map) UI.toggleMap(false, false); help.el.classList.remove('open'); exitLock(); }
    menu.el.classList.toggle('open', S.menu); root.classList.toggle('paused', S.menu || S.help); if (!S.menu && back) AF.input.requestLock();
  };
  const toggleHelp = UI.toggleHelp = (on) => {
    S.help = on ?? !S.help; help.el.classList.toggle('open', S.help);
    if (S.help) { if (S.map) UI.toggleMap(false, false); S.menu = false; menu.el.classList.remove('open'); exitLock(); } else AF.input.requestLock();
    root.classList.toggle('paused', S.menu || S.help);
  };
  UI.resume = () => { if (S.menu) toggleMenu(false); };
  if (menuBtn) menuBtn.addEventListener('click', () => toggleMenu(true));
  mini.addEventListener('click', () => UI.toggleMap(true));
  prompt.addEventListener('click', () => AF.input.tap(AF.mode === 'ferry-ride' || AF.mode === 'tender' ? 'Space' : 'KeyE'));
  // ---- Escape: ONE action per press. With something open it only closes the topmost thing (minigame, casino, shop, bag, map,
  // controls, pause menu, dialogue, weapon wheel, photo mode, a CCTV feed, or anything registered with UI.onEscape(fn -> true
  // if it closed something)); with nothing open it opens the pause menu (pointer lock released). A press while the pointer is
  // locked reaches us as a keydown, an unrequested pointer unlock, or both (browser-dependent), so the second within 400 ms is
  // the same press and is dropped.
  const ESC = { at: -1e9, hooks: [] };
  UI.onEscape = (fn) => { ESC.hooks.push(fn); };
  const escape = () => {
    const now = performance.now(); if (now - ESC.at < 400) return; ESC.at = now;
    if (AF.minigame && AF.minigame.open) { AF.minigame.cancel(); return; }
    const CB = AF.combat, PH = AF.photo, CC = AF.cctv, hooked = () => ESC.hooks.some((fn) => fn());
    if (S.title) hooked();
    else if (S.casino) AF.casino.close();
    else if (S.shop) AF.shop.close();
    else if (S.inv && AF.inv) AF.inv.close();
    else if (S.map) UI.toggleMap(false);
    else if (S.help) toggleHelp(false);
    else if (S.menu) toggleMenu(false);
    else if (S.dlg) closeDlg();
    else if (CB && CB.wheel && CB.wheel.open) CB.wheelClose(false);
    else if (PH && PH.on) PH.exit();
    else if (CC && AF.mode === 'cctv' && !(CC.o && CC.o.locked)) CC.close();
    else if (!hooked()) toggleMenu(true);
  };
  AF.on('pointerunlock', (intentional) => {
    if (intentional || S.title) return;
    // focus lost (alt-tab, another window): pause, never close anything
    if (!document.hasFocus()) { if (!UI.modalOpen() && !S.dlg) toggleMenu(true); return; }
    escape();
  });
  AF.on('escape', escape);
  AF.test('ui: Escape closes only what is open, then opens / closes the menu; F1 (not H) is the controls sheet', () => {
    const title = S.title, I = AF.input, hook = AF.hooks.tick.find((x) => x.name === 'ui'); S.title = false;
    const press = () => { ESC.at = -1e9; AF.emit('escape'); };
    closeDlg(); if (AF.photo && AF.photo.on) AF.photo.exit(); if (S.menu) toggleMenu(false, false);
    UI.toggleMap(true, false); press(); const mapOnly = !S.map && !S.menu;
    press(); const menuOn = S.menu; press(); const menuOff = !S.menu;
    I.tap('KeyH'); hook.fn(0); I.pressed.delete('KeyH'); const hFree = !S.help;
    I.tap('F1'); hook.fn(0); I.pressed.delete('F1'); const f1 = S.help; press(); const helpOnly = !S.help && !S.menu;
    ESC.at = -1e9; S.title = title;
    return { ok: mapOnly && menuOn && menuOff && hFree && f1 && helpOnly, info: `map ${mapOnly}, menu ${menuOn}/${menuOff}, H free ${hFree}, F1 ${f1}, help ${helpOnly}, mode ${AF.mode}` };
  });

  // ------------------------------------------------------------------ place names
  const focus = () => (UI.map && UI.map.focus ? UI.map.focus() : AF.player);
  const placeNameAt = (x, z) => {
    const lot = AF.PLAN.lotAt(x, z), id = lot && lot.id, K2 = AF.PLAN.world.key;
    if (id === 'w-zoo' || id === 'w-zoo-annex') return 'Solace Zoo'; if (id === 'w-airfield') return 'Westgate Airfield';
    if (K2 && Math.abs(x - K2.cx) < K2.rx * 1.3 && Math.abs(z - K2.cz) < K2.rz * 1.3) return K2.name;
    const SI = AF.PLAN.world.island;
    if (AF.liner && Math.abs(x - AF.liner.x) < 110 && Math.abs(z - AF.liner.z) < 40) return 'SS Solace Queen';
    if (z > 300) return Math.hypot((x - SI.cx) / SI.rx, (z - SI.cz) / SI.rz) < 1.4 ? 'Serena Isle' : 'Open sea'; if (z < -300) return 'Solace Range'; if (x < -660) return 'Westmoor'; if (x > 460) return 'Eastwood';
    const nr = AF.PLAN.nearestRoad(x, z); return nr.road && nr.d < 12 ? nr.road.name : x < -300 ? 'The West Side' : 'Port Solace';
  };
  const district = (x, z) => { const K2 = AF.PLAN.world.key; if (K2 && Math.abs(x - K2.cx) < K2.rx * 1.3 && Math.abs(z - K2.cz) < K2.rz * 1.3) return 'Private island';
    return x < -300 ? (z < -10 && x > -446 ? 'New Friends Colony' : 'The West Side') : x > 300 ? 'Eastport' : z > 160 ? 'The Harbour' : z < -160 ? 'Park Side' : x > 0 && z < 0 ? 'Downtown' : x < -120 ? 'Old Town' : 'Port Solace'; };
  // the place a point is in ("Charter Street, Downtown", "Westmoor"): a named outland site within 60 m wins, then the HUD's rules
  UI.placeAt = (x, z) => {
    const SS = AF.outlandSites && AF.outlandSites.sites; if (SS) for (const s of SS) if (Math.abs(s.x - x) < 60 && Math.abs(s.z - z) < 60) return s.name;
    const n = placeNameAt(x, z), d = district(x, z), inCity = x >= -660 && x < 460 && z > -300 && z < 300;
    return inCity && n && d && n !== d && n !== 'Port Solace' ? n + ', ' + d : n || d;
  };

  // ------------------------------------------------------------------ tick
  AF.on('ready', () => { if (invert && AF.planes) AF.planes.invertPitch = true; });
  AF.on('mode', (name) => { if (name !== 'drive' && name !== 'fly') show(speed, false); });
  let frameN = 0, modal = false, tipKey = '';
  const fmt = (hrs) => { const hh = Math.floor(hrs) % 24; return ((hh + 11) % 12) + 1 + ':' + String(Math.floor((hrs - Math.floor(hrs)) * 60)).padStart(2, '0') + (hh < 12 ? ' am' : ' pm'); };
  AF.onTick('ui', 950, (dt) => {
    frameN++;
    const I = AF.input, now = performance.now();
    if (!S.title) {
      if (I.hit('KeyM')) UI.toggleMap();
      if (I.hit('F1') || I.hit('Slash')) toggleHelp();
      if (I.hit('Escape')) AF.emit('escape');
    }
    const D = S.dlg;
    if (D) {
      const line = D.lines[D.i] || '';
      if (D.shown < line.length) { D.t += dt * 45; const n = Math.min(line.length, Math.floor(D.t)); if (n !== D.shown) { D.shown = n; dL.textContent = line.slice(0, n); } }
      else { D.hold += dt; if (D.hold > 3.4 + line.length * 0.045) { if (D.i < D.lines.length - 1) { D.i++; D.shown = 0; D.t = 0; D.hold = 0; dL.textContent = ''; } else closeDlg(); } }
      if (S.dlg && I.hit('KeyE') && AF.clock.frame > D.frame) advanceDlg();
      if (S.dlg && AF.mode === 'walk' && AF.player && S.dlgFrom && Math.hypot(AF.player.x - S.dlgFrom.x, AF.player.z - S.dlgFrom.z) > 6) closeDlg();
    }
    try { bubbleTick(dt); } catch (e) { show(bubbleEl, false); }
    const mo = !S.title && UI.modalOpen(); if (mo !== modal) { modal = mo; root.classList.toggle('modal', mo); }
    const ferry = AF.mode === 'ferry-ride' || AF.mode === 'tender', it = (AF.mode === 'walk' || ferry) && !S.dlg && !mo ? AF.interactTarget : null;
    if (it) {
      const label = it.label;
      if (prompt._it !== it || prompt._l !== label) { prompt._it = it; prompt._l = label; const r = UI.interact(it); prompt.replaceChildren(TOUCH ? '' : el('kbd', '', ferry ? 'Space' : 'E'), svg(r.icon), el('span', '', r.text)); }
    }
    show(prompt, !!it, 'flex');
    for (let i = S.toasts.length - 1; i >= 0; i--) { const o = S.toasts[i]; if (now > o.until) { if (!o.gone) { o.gone = true; o.el.classList.add('out'); o.until = now; } else if (now > o.until + 260) { o.el.remove(); S.toasts.splice(i, 1); } } }
    if (hintUntil && now > hintUntil) { hintUntil = 0; show(hint, false); }
    if (frameN % 10 === 0 && !S.title) {
      const b = AF.mode === 'walk' && AF.player ? AF.buildingAt(AF.player.x, AF.player.y + 1, AF.player.z) : null, f = focus(); S.bannerB = b;
      UI.banner(b && b.name && b.label !== false ? b.name : f ? placeNameAt(f.x, f.z) : '');
      if (LOC.want !== LOC.place && now - LOC.since > (AF.mode === 'walk' ? 500 : 1400)) { LOC.place = LOC.want; LOC.until = now + 2600; text(clockP, LOC.place); const d = f ? district(f.x, f.z) : ''; text(clockT, fmt(AF.time.hours) + (d && d !== LOC.place ? ' \u00b7 ' + d : '')); }
      clock.classList.toggle('on', now < LOC.until && !!LOC.place);
      if (S.menu) syncMenu();
    }
    const d = (AF.mode === 'drive' || AF.mode === 'fly' || ferry) && AF.clock.t - S.hudT < 1 ? S.hud : null;
    show(speed, !!d, 'flex');
    if (d && frameN % 3 === 0) {
      const fly = d.mode === 'fly'; text(spV, Math.round(d.speed || 0));
      if (spA.classList.contains('hide') === fly) { spA.classList.toggle('hide', !fly); spT.classList.toggle('hide', !fly || TOUCH); }
      if (fly) {
        const th = Math.round((d.throttle || 0) * 50) / 50; text(spA, Math.round(d.alt || 0) + ' m up'); if (spT._v !== th) { spT._v = th; spT.firstChild.style.transform = 'scaleY(' + th + ')'; }
        // the pilot's guidance (take-off speed, glideslope) as a tip, once per kind
        const tip = TOUCH ? '' : String(d.car || '').split(' \u00b7 ').slice(1).filter((s) => !/^(Throttle|Inverted)/.test(s)).join(', '), k = tip.slice(0, 7);
        if (k !== tipKey) { tipKey = k; if (tip) UI.help(tip, 4000); }
      }
    }
  });
}

} catch (e) { AF.partError('71-ui.js', e); }
