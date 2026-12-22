// ================================================================ 76-inventory.js
try {
// ===== 76-inventory: the bag (I, or BAG on touch) — snacks that heal, pet treats, and whatever a mission hands the crew  (OWNER: game) =====
// AF.inv.add({ id, name, heal?, kind? }, n) -> bool · take(id, n) · count(id) · use(id) · open() / close() / toggle()
// AF.inv.extra.push(() => [{ name, desc, icon, tag }]) — read-only rows a system lends the bag (the heist's crew items, the zoo ticket).
// Persisted in AF.save.inv ({ id: { n, name, heal, kind } }); at most 9 of a kind.
{
  const UI = AF.ui, S = AF.save, { el, svg } = UI;
  const BAG = S.inv && typeof S.inv === 'object' ? S.inv : (S.inv = {});
  const MAX = 9;
  const iconOf = (it) => it.icon || (it.kind === 'treat' ? 'treat' : it.heal >= 100 ? 'aid' : /coffee|lemon|soda|tea|milk|drink/i.test(it.name) ? 'drink' : 'food');
  const INV = AF.inv = { extra: [] };
  INV.slug = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'item';
  INV.count = (id) => (BAG[id] ? BAG[id].n : 0);
  INV.add = (it, n = 1) => {
    const id = it.id || INV.slug(it.name), e = BAG[id] || (BAG[id] = { n: 0, name: it.name, heal: it.heal || 0, kind: it.kind || (it.heal ? 'food' : 'misc') });
    if (e.n + n > MAX) { if (!e.n) delete BAG[id]; return false; }
    e.n += n; AF.saveSoon(); refresh(); return true;
  };
  INV.take = (id, n = 1) => { const e = BAG[id]; if (!e || e.n < n) return false; e.n -= n; if (!e.n) delete BAG[id]; AF.saveSoon(); refresh(); return true; };
  INV.use = (id) => {
    const e = BAG[id]; if (!e) return false;
    if (e.kind === 'treat') {
      const P = AF.pets; if (!P || !P.active()) { AF.emit('toast', { text: 'No pet with you to give it to.', kind: 'warn' }); return false; }
      INV.take(id); P.treat(); return true;
    }
    if (e.heal) {
      const H = AF.health; if (H.v >= H.max) { AF.emit('toast', { text: 'You\u2019re not hungry right now.', kind: 'warn' }); return false; }
      INV.take(id); H.heal(e.heal); if (AF.audio) AF.audio.play('ui_check', { vol: 0.4 });
      AF.emit('toast', { text: 'Mm \u2014 ' + e.name.toLowerCase() + '. +' + e.heal + ' health.', kind: 'ok', icon: 'inv' }); return true;
    }
    return false;
  };
  INV.list = () => Object.keys(BAG).map((id) => Object.assign({ id }, BAG[id]));

  // ---------------------------------------------------------------- the panel: click / tap a row, or arrows + Enter
  const sheet = UI.sheet('m-inv', 'Bag', () => INV.close()), bal = el('span');
  sheet.title.after(el('div', 'bal', [svg('cash'), bal]));
  document.head.append(el('style', '', '#ui #m-inv>.panel{width:min(420px,100%)} #ui #m-inv .bd{padding:0 12px 14px} #ui #m-inv .bal{display:flex;align-items:center;gap:7px;font-weight:700;font-variant-numeric:tabular-nums} #ui #m-inv .bal .i{width:20px;height:20px;color:var(--ok)} #ui #m-inv .none{padding:14px 12px 20px;color:var(--dim)} #ui #m-inv .job{margin-top:6px;padding-top:6px;border-top:1px solid var(--line)} #ui #m-inv .job .it{opacity:1}'));
  let rows = [], sel = 0;
  const rowOf = (icon, name, n, desc, act) => { const b = el('button', 'it', [svg(icon), el('span', '', [name + (n > 1 ? '  \u00d7' + n : ''), desc ? el('small', '', desc) : null]), el('em', '', act)]); b.type = 'button'; b.dataset.r = rows.length; return b; };
  const render = () => {
    const own = INV.list(), lent = [], out = []; for (const f of INV.extra) { try { const r = f(); if (r) lent.push(...r); } catch (e) { /* a provider failed */ } }
    rows = []; bal.textContent = AF.cash(S.money);
    if (!own.length) out.push(el('div', 'none', 'Nothing to eat yet. Grocers, diners and kiosks fill this up.'));
    for (const it of own) {
      const full = it.heal && AF.health.v >= AF.health.max, noPet = it.kind === 'treat' && !(AF.pets && AF.pets.active()), b = rowOf(iconOf(it), it.name, it.n, it.kind === 'treat' ? (noPet ? 'Walk your pet first' : 'For your pet') : '+' + it.heal + ' health', it.kind === 'treat' ? 'Give' : 'Eat');
      b.disabled = !!(full || noPet); rows.push({ use: it.id, off: b.disabled, b }); out.push(b);
    }
    if (lent.length) out.push(el('div', 'job', lent.map((it) => { const b = rowOf(UI.icons[it.icon] ? it.icon : 'take', it.name, it.n, it.desc, it.tag || ''); b.disabled = true; rows.push({ off: true, b }); return b; })));
    sheet.body.replaceChildren(...out);
    sel = Math.max(0, rows.findIndex((r) => !r.off)); mark();
  };
  const mark = () => { rows.forEach((r, i) => r.b.classList.toggle('sel', i === sel && !r.off && !AF.touch)); };
  function refresh() { if (UI.state && UI.state.inv) render(); }
  INV.open = () => { if (UI.modalOpen() || AF.mode !== 'walk') return; UI.state.inv = true; render(); sheet.el.classList.add('open'); AF.input.releaseLock(); if (AF.audio) AF.audio.play('ui_open', { vol: 0.35 }); };
  INV.close = () => { if (!UI.state.inv) return; UI.state.inv = false; sheet.el.classList.remove('open'); AF.input.requestLock(); };
  INV.toggle = () => (UI.state.inv ? INV.close() : INV.open());
  sheet.body.addEventListener('click', (e) => { const b = e.target.closest('.it'), r = b && !b.disabled && rows[+b.dataset.r]; if (r && r.use) INV.use(r.use); });
  AF.onTick('inventory', 421, () => {
    const I = AF.input, open = UI.state && UI.state.inv;
    if (!open) { if (I.hit('KeyI') && AF.mode === 'walk' && AF.ready && !UI.modalOpen() && !(UI.dialogueOpen && UI.dialogueOpen())) INV.open(); return; }
    if (I.hit('KeyI') || AF.mode !== 'walk') { INV.close(); return; }
    if (!rows.length) return;
    const step = (d) => { for (let k = 0; k < rows.length; k++) { sel = (sel + d + rows.length) % rows.length; if (!rows[sel].off) break; } mark(); };
    if (I.hit('ArrowDown') || I.hit('KeyS')) step(1); if (I.hit('ArrowUp') || I.hit('KeyW')) step(-1);
    if (I.hit('Enter') && rows[sel] && rows[sel].use && !rows[sel].off) INV.use(rows[sel].use);
  });
  // a hint when you're hurt and carrying food (once in a while)
  let hungryT = 0;
  AF.on('hurt', () => {
    if (AF.clock.t - hungryT < 60 || AF.health.v > AF.health.max * 0.4) return;
    if (INV.list().some((it) => it.heal)) { hungryT = AF.clock.t; if (AF.touch) UI.notify({ icon: 'bag', kind: 'warn', text: 'Hurt? Eat something from your bag.' }); else UI.help('Hurt? [I] opens your bag', 5000); }
  });
  // the zoo ticket shows up while it's valid
  INV.extra.push(() => (AF.zooGate && AF.zooGate.ticket ? [{ name: 'Solace Zoo ticket', desc: 'Good until closing', icon: 'ticket', tag: 'Today' }] : null));

  AF.test('inventory: snacks go in the bag, heal when eaten, and survive a save', () => {
    const was = JSON.stringify(BAG), hp = AF.health.v;
    try {
      for (const k of Object.keys(BAG)) delete BAG[k];
      const ok1 = INV.add({ name: 'Test bun', heal: 20 }, 2) && INV.count('test-bun') === 2, cap = !INV.add({ name: 'Test bun', heal: 20 }, 9);
      AF.health.v = 50; const ate = INV.use('test-bun') && AF.health.v === 70 && INV.count('test-bun') === 1;
      AF.saveNow(); const saved = JSON.parse(localStorage.getItem('portSolace.save') || '{}').inv['test-bun'].n === 1;
      return { ok: ok1 && cap && ate && saved, info: `add ${ok1}, cap ${cap}, eat ${ate}, saved ${saved}` };
    } finally { for (const k of Object.keys(BAG)) delete BAG[k]; Object.assign(BAG, JSON.parse(was)); AF.health.v = hp; AF.saveNow(); }
  });
}
} catch (e) { AF.partError('76-inventory.js', e); }
