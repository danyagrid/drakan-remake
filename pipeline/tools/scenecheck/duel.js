// Can it be won? One creature against a player who fights with sense: guard up near it, a blow or two in the gap after each of its attacks, 0.2 s to
// notice anything, no potion, no armour. The whole game steps on a private clock, so a duel takes a second. Needs goto.js.
//   await __duels([['ruined_village', 'scavenger', 'atimar_blade'], ...], { scale: 1.9, rounds: 5 })  -> rows [level, kind, weapon, won/rounds, health left, seconds, how]
window.__duels = async (list, o = {}) => {
  const e = window.__engine, P = e.onFootMode, C = e.combatSystem, I = e.input, V = P.feetPos.constructor, step = Object.getPrototypeOf(e).fixedUpdate, rows = [], z = (ms) => new Promise((r) => setTimeout(r, ms));
  const held = new Set(), arenas = {}; let click = false, guard = false; const real = {}; const all = [C, e.flightMode, e.enemyManager, e.enemyDragons, e.turrets];
  for (const [level, kind, weapon] of list) {
    if (e.activeLevelId !== level) await __goto(level);
    if (e.controlModes.getActiveModeId() !== 'on_foot') { e.controlModes.setMode('on_foot'); await z(500); } // some levels start in the saddle
    // One open, flat place for all duels of a level: where a creature stands, 6 m free all round.
    if (!arenas[level]) {
      const h = { hit: false, distance: 0, point: new V(), normal: new V() }, ray = (p, d, m) => { e.collisionWorld.raycast(p, d, m, h); return h.hit ? h.distance : 99; };
      let best = null; for (const x of e.enemyManager.enemies) { const p = x.position, w = e.worldManager.waterSurfaceAt(p.x, p.z, p.y + 1); if (Number.isFinite(w) && w > p.y) continue; let free = 99;
        for (let k = 0; k < 12; k++) { const a = k * 0.524, d = new V(Math.cos(a), 0, Math.sin(a)); free = Math.min(free, ray(new V(p.x, p.y + 0.9, p.z), d, 9)); for (const m of [2, 4, 6]) { const g = ray(new V(p.x + d.x * m, p.y + 1.5, p.z + d.z * m), new V(0, -1, 0), 4); if (Math.abs(g - 1.5) > 0.35) free = Math.min(free, m - 1); } }
        if (!best || free > best.free) best = { free, at: p.clone() }; }
      arenas[level] = best;
    }
    all.forEach((a) => a.setHealthScale(o.scale ?? 1));
    for (const k of ['isKeyDown', 'wasKeyPressed', 'wasMousePressed', 'isMouseDown']) real[k] = I[k];
    I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = () => false; I.wasMousePressed = (b) => b === 0 && click; I.isMouseDown = (b) => b === 2 && guard; e.fixedUpdate = () => {};
    const said = e.eventBus.on?.('player:damaged', (d) => { if ((row.blows ??= []).length < 30) row.blows.push([d.sourceId, Math.round(d.amount), d.blocked, Math.round(d.hp)]); });
    const god = C.invulnerable; C.invulnerable = false; const em = e.enemyManager, row = { level, kind, weapon, free: +arenas[level].free.toFixed(1), won: 0, rounds: 0, left: [], took: [], hits: [] }; rows.push(row);
    try {
      const them = em.enemies.filter((x) => new RegExp(kind, 'i').test(x.id) && x.hp > 0 && !x.def?.params?.holdIgnoringPlayer);
      const others = em.enemies, real2 = { walled: C.walled, isDucking: em.isDucking, applyDamage: em.applyDamage }; row.seen = { wall: 0, duck: 0, taken: 0, without: 0 }; // what became of her blows
      C.walled = (...a) => { const w = real2.walled.apply(C, a); if (w) row.seen.wall++; return w; }; em.isDucking = (id) => { const w = real2.isDucking.call(em, id); if (w) row.seen.duck++; return w; }; em.applyDamage = (id, n, by, ...a) => { const f = em.enemies[0], h0 = f?.hp, w = real2.applyDamage.call(em, id, n, by, ...a); if (by === 'player') row.seen[f && f.hp < h0 ? 'taken' : 'without']++; return w; };
      for (const x of them.slice(0, o.rounds ?? 5)) {
        em.enemies = [x]; if (weapon) { e.inventory.addWeapon(weapon); } e.inventory.equippedWeaponId = weapon; e.inventory.emitChanged?.(); P.finishHandNow?.();
        C.dead = false; P.setDead(false); C.hp = C.maxHp; held.clear(); guard = false; const at = arenas[level].at, spot = at.clone(); x.position.copy(at); x.spawnPos?.copy(at); x.velocity?.set?.(0, 0, 0); x.root.visible = true; spot.x += 4;
        P.placeAtSpawn({ position: [spot.x, spot.y + 0.05, spot.z], rotationY: 0 }); let t = 0, away = 0, waits = 0, drunk = 0, seen = [], gap = 0, was = '', blows = 0, hp = C.hp; const full = x.hp;
        for (; t < 180 && x.hp > 0 && !C.dead; t += 1 / 60) {
          const dx = x.position.x - P.feetPos.x, dz = x.position.z - P.feetPos.z, d = Math.hypot(dx, dz); P.facingYaw = P.cameraYaw = Math.atan2(-dx, -dz); click = false;
          seen.push(x.state === 'attack' && x.attackDidStrike ? 'spent' : x.state); /* its blow is out: until it has recovered it cannot duck */ const now = seen.length > 12 ? seen.shift() : 'idle'; // what she sees is 0.2 s old
          away = d > 9 || x.state === 'flee' ? away + 1 / 60 : 0; if (away > 8) break;
          const reach = C.inventory.getEquippedWeapon().range + x.hitRadius * 0.6; held.clear();
          if (now === 'spent' && was !== 'spent') gap = 0.7; was = now; gap -= 1 / 60;
          const strike = d < reach && (now === 'idle' /* it has not noticed her */ || now === 'stagger' || gap > 0 || !(x.defenseChance > 0) && now !== 'attack' && x.attackCooldownTimer > 0.35);
          // o.patient: only after its own blow, guard up all the other time. o.potions: so many red potions (25 health), one when she is down to 27.
          const now2 = o.patient && !(gap > 0) ? false : strike;
          if (o.potions > drunk && C.hp > 0 && C.hp < 27) { drunk++; C.hp = Math.min(C.maxHp, C.hp + 25); hp = C.hp; }
          guard = !now2 && d < reach + 1.5; if (now2) { if (!C.isSwinging()) click = true; } else if (d > reach * 0.85) { guard = false; held.add('KeyW'); }
          if (o.trace && row.rounds < 2 && Math.round(t * 60) % 30 === 0 && (row.trace ??= []).length < 60) row.trace.push([+t.toFixed(1), +d.toFixed(2), 'reach', +reach.toFixed(2), x.state, 'her', P.feetPos.toArray().map((v) => +v.toFixed(1)).join(), 'it', x.position.toArray().map((v) => +v.toFixed(1)).join(), 'keys', [...held].join(), guard, click, C.isSwinging(), C.hp, x.hp, P.isGrounded(), e.controlModes.getActiveModeId(), x.root.visible]);
          // o.dodge: from a big creature she runs as soon as she sees it strike out, and comes back when the blow is over. She does not look where she runs: only for wide arenas (on the Islands she ran off the cliff).
          if (o.dodge && now === 'attack' && d < 7) { held.clear(); held.add('KeyW'); guard = click = false; P.facingYaw = P.cameraYaw = Math.atan2(dx, dz); }
          else if (o.dodge && gap <= 0 && now !== 'idle' && now !== 'stagger' && d < reach + 2.2) { held.clear(); guard = false; if (d < reach + 1.2) { held.add('KeyW'); P.facingYaw = P.cameraYaw = Math.atan2(dx, dz); } click = false; if (x.state !== 'attack' && d > reach + 1) { waits += 1 / 60; } }
          step.call(e, 1 / 60); if (C.hp < hp) { blows++; } hp = C.hp;
          if (e.cutscenePlayer.isPlaying()) e.cutscenePlayer.skip(); if (Math.round(t * 60) % 600 === 0) await z(0);
        }
        row.rounds++; if (x.hp <= 0 && !C.dead) { row.won++; row.left.push(Math.round(C.hp)); } else if (!C.dead && away > 8) { row.fled = (row.fled ?? 0) + 1; row.left.push(`it ran with ${Math.round(x.hp)}/${full}, she has ${Math.round(C.hp)}`); } else row.left.push(C.dead ? `dead, it had ${Math.round(x.hp)}/${full}` : `not over, ${Math.round(x.hp)}/${full}`); row.took.push(Math.round(t)); if (o.potions) (row.potions ??= []).push(drunk); row.hits.push(blows);
      }
      em.enemies = others; for (const [who, ks] of [[C, ['walled']], [em, ['isDucking', 'applyDamage']]]) for (const k of ks) delete who[k];
    } catch (x) { row.threw = String(x.stack).slice(0, 300); }
    finally { if (typeof said === 'function') said(); for (const k in real) delete I[k]; delete e.fixedUpdate; C.invulnerable = god; C.dead = false; P.setDead(false); C.hp = C.maxHp; }
  }
  all.forEach((a) => a.setHealthScale(1)); return rows;
};
