// Each swing at one creature in a real fight (the game's own clock, nothing frozen): how far away it was, whether the blade touched it, and how near the blade came.
//   await __swingLog('scavenger_10', { n: 8, dist: 1.6, weapon: 'long_sword' }) -> { weapon, radius, foeReach, swings: [{ dist, nearest, dealt, drawn }], hurt }
window.__swingLog = async (id, o = {}) => {
  const e = window.__engine, C = e.combatSystem, P = e.onFootMode, z = (ms) => new Promise((r) => setTimeout(r, ms)), en = e.enemyManager.enemiesById.get(id); if (!en) return 'no enemy ' + id;
  const V = P.feetPos.constructor, g = new V(), t = new V(), I = e.inputManager ?? e.input, n = o.n ?? 8, out = [], own = C.evaluatePlayerSwingHits; let cur = null;
  C.evaluatePlayerSwingHits = function (p, f) {
    const h = en.hp; own.call(this, p, f); if (!cur) return; cur.live++; cur.dealt += h - en.hp; const d = Math.hypot(en.position.x - p.x, en.position.z - p.z); cur.dist = Math.min(cur.dist, d); cur.state = en.state;
    const has = P.bladeNow ? P.bladeNow(g, t, p) : P.bladeLine(g, t); if (!has) { cur.noBlade++; return; }
    for (let k = 1; k <= 4; k++) { const q = g.clone().lerp(t, k / 4); cur.nearest = Math.min(cur.nearest, Math.hypot(q.x - en.position.x, q.z - en.position.z)); cur.reach = Math.max(cur.reach, Math.hypot(q.x - p.x, q.z - p.z)); } cur.tips.add(t.x.toFixed(3) + t.z.toFixed(3));
  };
  if (o.weapon) { const inv = C.inventory; inv.addWeapon(o.weapon); for (let k = 0; k < 40 && inv.getEquippedWeapon().id !== o.weapon; k++) inv.cycleWeapon(1); for (let k = 0; k < 60 && !P.heldWeapon; k++) await z(100); if (!P.heldWeapon) return 'nothing in her hand'; }
  const start = C.getHp();
  try {
    for (let i = 0; i < n && en.hp > 0 && !C.isDead(); i++) {
      const q = en.position, a = i * 1.7, d = o.dist ?? 1.6; if (Math.hypot(q.x - P.feetPos.x, q.z - P.feetPos.z) > (o.far ?? 2.2)) { P.placeAtSpawn({ position: [q.x + Math.cos(a) * d, q.y + 0.1, q.z + Math.sin(a) * d], rotationY: 0 }); await z(120); }
      const f = P.feetPos; P.facingYaw = P.cameraYaw = Math.atan2(-(q.x - f.x), -(q.z - f.z)); cur = { dist: 9, nearest: 9, reach: 0, dealt: 0, live: 0, noBlade: 0, tips: new Set() };
      e.canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true })); window.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true })); await z(60); window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
      for (let k = 0; k < 60 && !C.isSwinging(); k++) await z(16); for (let k = 0; k < 200 && C.isSwinging(); k++) await z(16); await z(200);
      const c = cur; cur = null; out.push({ dist: +c.dist.toFixed(2), nearest: +c.nearest.toFixed(2), reach: +c.reach.toFixed(2), dealt: c.dealt, live: c.live, noBlade: c.noBlade, poses: c.tips.size, state: c.state });
    }
  } finally { C.evaluatePlayerSwingHits = own; }
  const w = C.inventory.getEquippedWeapon(); return { weapon: w.id, range: w.range, damage: w.damage, radius: en.hitRadius, foeReach: en.attackRange ?? en.reach, hp: en.hp, lost: start - C.getHp(), swings: out };
};
