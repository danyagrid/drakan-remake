// Where her blade really is while it is live: how far from her, how low, over which angle, for each weapon and each kind of blow. Needs moves.js.
//   await __bladeReach(['battle_axe']) -> [weapon, blow, { far: m, low: m, high: m, from/to: degrees left(-)/right(+) }]
window.__bladeReach = async (ids = ['battle_axe', 'long_sword', 'short_sword', 'battle_hammer', '2_handed']) => {
  const R = __mv(), e = R.e, C = R.C, P = R.P, V = P.feetPos.constructor, rows = [], g = new V(), t = new V(), p0 = __open().p, own = C.evaluatePlayerSwingHits; e.fixedUpdate = () => {}; let at = null;
  C.evaluatePlayerSwingHits = function (p, f) { own.call(this, p, f); if (at && (P.bladeNow ? P.bladeNow(g, t, p) : P.bladeLine(g, t))) for (const k of [.5, .75, 1]) { const q = g.clone().lerp(t, k), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), y = q.y - p.y, a = Math.atan2(dx * -f.z + dz * f.x, dx * f.x + dz * f.z) * 57.3; at.far = Math.max(at.far, d); at.low = Math.min(at.low, y); at.high = Math.max(at.high, y); if (d > .5) { at.from = Math.min(at.from, a); at.to = Math.max(at.to, a); } } };
  try {
    for (const id of ids) {
      const inv = C.inventory; inv.addWeapon(id); for (let k = 0; k < 40 && inv.getEquippedWeapon().id !== id; k++) inv.cycleWeapon(1);
      for (let k = 0; k < 40 && (k < 15 || !P.heldWeapon); k++) { R.step(.05); await new Promise((r) => setTimeout(r, 100)); } if (!P.heldWeapon) { rows.push([id, 'nothing in her hand']); continue; }
      for (const [name, keys, tap, n] of [['standing 1', [], '', 1], ['standing 2', [], '', 2], ['standing 3', [], '', 3], ['running', ['KeyW'], '', 1], ['left', ['KeyA'], '', 1], ['right', ['KeyD'], '', 1], ['crouched', ['KeyC'], '', 1], ['tap D', [], 'KeyD', 1], ['tap A', [], 'KeyA', 1], ['tap S', [], 'KeyS', 1]]) {
        R.put(p0); C.swingTimer = 0; C.attackCooldownTimer = 0; C.comboWindowTimer = 0; at = null; if (keys.length) { R.down(...keys); R.step(.4); } if (tap) R.tap(tap);
        for (let k = 1; k <= n; k++) { at = k === n ? { far: 0, low: 9, high: -9, from: 999, to: -999 } : null; R.click(); R.step(.03); for (let i = 0; i < 120 && C.isSwinging(); i++) R.step(1 / 60); }
        const a = at; at = null; rows.push([id, name, Object.fromEntries(Object.entries(a).map(([k, v]) => [k, +v.toFixed(2)]))]); R.up();
      }
    }
  } finally { C.evaluatePlayerSwingHits = own; delete e.fixedUpdate; R.end(); delete e.fixedUpdate; }
  return rows;
};
