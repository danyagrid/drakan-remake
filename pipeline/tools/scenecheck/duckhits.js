// What her blows do to a creature that ducks (the original: only a blade that comes as low as it is meets it). Needs moves.js.
//   await __duckHits(['orc_leather','orc_plate'], ['long_sword','battle_axe']) -> [kind, weapon, blow, 'ducked n of m swings, struck k of them']
window.__duckHits = async (kinds = ['leather', 'plate'], weapons = ['long_sword', 'battle_axe', 'short_sword'], n = 6) => {
  const R = __mv(), e = R.e, C = R.C, P = R.P, M = e.enemyManager, V = P.feetPos.constructor, rows = [], inv = C.inventory, all = M.getEnemies(); e.fixedUpdate = () => {}; C.invulnerable = true;
  let near = null; const own = C.evaluatePlayerSwingHits, b = new V(); C.evaluatePlayerSwingHits = function (p, f) { own.call(this, p, f); if (!near) return; near.live++; near.blade = Math.max(near.blade, C.sweep.length); near.x.root.traverse((o) => { if (o.isBone) { b.setFromMatrixPosition(o.matrixWorld); near.top = Math.max(near.top, b.y - near.x.position.y); for (const q of C.sweep) near.d = Math.min(near.d, q.distanceTo(b)); } }); for (const q of C.sweep) near.low = Math.min(near.low, q.y - near.x.position.y); };
  try {
    for (const kind of kinds) for (const w of weapons) {
      const x = all.find((q) => (q.def?.params?.class ?? q.def?.params?.model ?? q.root.name ?? '').includes(kind) && q.hp > 0) ?? all.find((q) => q.defenseChance > 0 && q.hp > 0); if (!x) { rows.push([kind, 'none here']); continue; }
      inv.addWeapon(w); for (let k = 0; k < 40 && inv.getEquippedWeapon().id !== w; k++) inv.cycleWeapon(1); for (let k = 0; k < 50 && (k < 15 || !P.heldWeapon); k++) { R.step(.05); await new Promise((r) => setTimeout(r, 100)); } if (!P.heldWeapon) { rows.push([kind, w, 'nothing in her hand']); continue; }
      for (const [name, keys] of [['standing', []], ['running', ['KeyW']], ['left', ['KeyA']], ['crouched', ['KeyC']]]) {
        near = { x, d: 9, low: 9, top: 0, live: 0, blade: 0 }; let ducked = 0, struck = 0, open = 0, openHit = 0; const full = x.maxHp;
        for (let i = 0; i < n; i++) {
          x.hp = full; x.duckTimer = 0; e.animationSystem.setGuarding(x.id, false); x.state = 'chase'; x.attackCooldownTimer = 9; const q = x.position, y = 0; R.put(new V(q.x + 1.35, q.y + .05, q.z), Math.PI / 2); P.facingYaw = P.cameraYaw = Math.PI / 2; x.facingYaw = -Math.PI / 2; C.swingTimer = 0; C.attackCooldownTimer = 0; C.comboWindowTimer = 0; if (keys.length) { R.down(...keys); R.step(.1); }
          R.click(); let d = false, h = false; for (let k = 0; k < 90; k++) { R.step(1 / 60); d ||= x.duckTimer > 0; if (x.hp < full) h = true; if (k > 10 && !C.isSwinging()) break; } R.up(); if (d) { ducked++; if (h) struck++; } else { open++; if (h) openHit++; } R.step(.3);
        }
        rows.push([x.kind?.id ?? x.type, w, name, `ducked ${ducked} of ${n}, struck ${struck} of these; not ducked ${open}, struck ${openHit}`, { nearest: +near.d.toFixed(2), bladeLow: +near.low.toFixed(2), bodyTop: +near.top.toFixed(2), live: near.live, blade: near.blade }]);
      }
    }
  } finally { C.evaluatePlayerSwingHits = own; delete e.fixedUpdate; R.end(); delete e.fixedUpdate; }
  return rows;
};
