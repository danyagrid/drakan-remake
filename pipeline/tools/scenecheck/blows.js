// How many blows of a weapon each creature takes, really swung (not worked out): against the original's own numbers ("Initial Health", "Armor %", the
// weapon's "Damage Maximum", 0x100dee50 and 0x101148e0). Owner, 26 Dec 2026: "Battle Axe one shots everyone". Needs moves.js.
//   __blows(['battle_axe', 'long_sword']) -> rows [ok | FAIL, weapon > creature, { health, armour, dealt: [per blow], blows, want }]
window.__blows = (ids = ['battle_axe'], most = 14) => {
  const R = __mv(), e = R.e, C = R.C, M = e.enemyManager, p = __open().p, own = M.applyDamage; let dealt = []; e.fixedUpdate = () => {};
  const kinds = new Map(); for (const x of M.getEnemies()) { const k = x.kind?.cls ?? x.name ?? x.id; if (x.state !== 'dead' && !kinds.has(k)) kinds.set(k, x); }
  M.applyDamage = function (id, amount, by, ...r) { const x = this.enemiesById.get(id), was = x?.hp ?? 0, out = own.call(this, id, amount, by, ...r); if (by === 'player') dealt.push([id, amount, +(was - (x?.hp ?? 0)).toFixed(1)]); return out; };
  const F = { x: 0, z: 0 };
  try {
    for (const id of ids) {
      const inv = C.inventory; inv.addWeapon(id); for (let k = 0; k < 40 && inv.getEquippedWeapon().id !== id; k++) inv.cycleWeapon(1);
      for (const [kind, x] of [...kinds].slice(0, most)) {
        if (x.state === 'dead' || x.hang) continue; const inHand = inv.getEquippedWeapon(); if (inHand.id !== id) { R.ok(`${id} > ${kind}`, false, 'not in hand'); break; }
        dealt = []; R.put(p); R.step(.4); const f = new (e._playerPos.constructor)(); R.P.getForward(f); x.hp = x.maxHp; let n = 0;
        for (; n < 60 && x.hp > 0; n++) {
          x.state = 'chase'; x.position.set(p.x + f.x * 1.3, p.y, p.z + f.z * 1.3); x.velocity.set(0, 0, 0); x.facingYaw = Math.atan2(f.x, f.z); x.root.position.copy(x.position); C.hp = C.maxHp;
          R.click(); for (let i = 0; i < 100 && (i < 3 || C.isSwinging()) && x.hp > 0; i++) { x.position.set(p.x + f.x * 1.3, p.y, p.z + f.z * 1.3); x.attackCooldownTimer = 9; x.duckTimer = 0; R.step(1 / 60); }
          R.put(p); R.step(.05);
        }
        const mine = dealt.filter((d) => d[0] === x.id), per = Math.max(1, Math.round(inHand.damage * (C.piercing.has(id) ? 1 : x.armorMultiplier))), want = Math.ceil(x.maxHp / per);
        R.ok(`${id} > ${kind}`, mine.length === want && mine.every((d) => d[1] === inHand.damage), { health: x.maxHp, armour: +(1 - x.armorMultiplier).toFixed(2), weapon: inHand.damage, dealt: mine.map((d) => d[2]).join(' '), blows: mine.length, want, swings: n });
      }
    }
  } catch (x) { R.ok('threw', false, x.stack); } finally { M.applyDamage = own; delete e.fixedUpdate; R.end(); delete e.fixedUpdate; }
  return R.rows;
};
// How far a blow counts: a creature stands ahead of her (or beside, behind) at growing distances; it may only be struck where the blade is (its body's
// radius + the blade's own way). await __blowReach(['battle_axe']) -> [ok | FAIL, weapon + place, { struck: [...m], missed: [...m] }]
window.__blowReach = async (ids = ['battle_axe', 'long_sword'], o = {}) => {
  const R = __mv(), e = R.e, C = R.C, M = e.enemyManager, p = __open().p, own = M.applyDamage, V = e._playerPos.constructor; let hits = 0; e.fixedUpdate = () => {};
  const x = M.getEnemies().find((q) => q.state !== 'dead' && !q.hang && q.hitHeight > 1.4 && q.hitHeight < 2.6) ?? M.getEnemies().find((q) => q.state !== 'dead'); const all = M.getEnemies().filter((q) => q !== x), kept = all.map((q) => q.position.clone());
  M.applyDamage = function (id, ...r) { if (id === x.id) hits++; return false; };
  try {
    for (const q of all) q.position.y -= 500;
    for (const id of ids) {
      const inv = C.inventory; inv.addWeapon(id); for (let k = 0; k < 40 && inv.getEquippedWeapon().id !== id; k++) inv.cycleWeapon(1);
      for (let k = 0; k < 40 && (k < 15 || !R.P.heldWeapon); k++) { R.step(.05); await new Promise((r) => setTimeout(r, 100)); }
      for (const [name, turn, tap] of [['ahead', 0, ''], ['45 to the right', .785, ''], ['behind', Math.PI, ''], ['spin, behind', Math.PI, 'spin']]) {
        const struck = [], missed = [];
        for (let d = 1; d <= 3.4; d += .3) {
          R.put(p); C.swingTimer = 0; C.attackCooldownTimer = 0; C.comboWindowTimer = 0; hits = 0; const f = new V(); R.P.getForward(f); const c = Math.cos(turn), s = Math.sin(turn), gx = f.x * c - f.z * s, gz = f.x * s + f.z * c;
          const hold = () => { x.state = 'chase'; x.duckTimer = 0; x.position.set(p.x + gx * d, p.y, p.z + gz * d); x.root.position.copy(x.position); }; hold();
          const aim = C.aimAtNearestEnemy; C.aimAtNearestEnemy = () => {}; if (tap) { R.P.specialWish = tap; R.P.specialAt = performance.now(); }
          R.click(); for (let i = 0; i < 110 && (i < 3 || C.isSwinging()); i++) { hold(); R.step(1 / 60); } delete C.aimAtNearestEnemy; if (Object.hasOwn(C, 'aimAtNearestEnemy')) C.aimAtNearestEnemy = aim;
          (hits ? struck : missed).push(+d.toFixed(1));
        }
        const far = Math.max(0, ...struck), want = name === 'behind' ? far <= 1.3 : // (a long sword is drawn back past her shoulder)
          far >= 1.3 && far <= 2.35; R.ok(`${id} ${name}`, want, { struck: struck.join(' '), missed: missed.join(' '), body: x.hitRadius, creature: x.kind?.cls });
      }
    }
  } catch (z) { R.ok('threw', false, z.stack); } finally { M.applyDamage = own; all.forEach((q, i) => q.position.copy(kept[i])); delete e.fixedUpdate; R.end(); delete e.fixedUpdate; }
  return R.rows;
};
