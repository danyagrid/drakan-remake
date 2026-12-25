// Rynn's flinches, wear, pools, flame and swimming by the original's numbers (24 Dec 2026). Needs moves.js. Level ruined_village, cheats.
//   await __reactions()   -> [ok|FAIL, what, measured]
window.__reactions = async () => {
  const e = window.__engine, C = e.combatSystem, out = [];
  const ok = (what, good, info) => out.push([good ? 'ok' : 'FAIL', what, info]);
  const R = window.__mv(), P = R.P; const god = C.invulnerable; C.invulnerable = false;
  const random = Math.random, voices = [], pv = e.audioManager.playVoice; e.audioManager.playVoice = function (f, ...a) { voices.push(f.split('/').pop()); return pv.call(this, f, ...a); };
  const open = window.__open().p;
  const enemy = { id: 'test', position: P.feetPos.clone(), facingYaw: 0, damage: 5, attackRange: 9, attackArcDeg: 360, friendlyFire: false, byTouch: true, runningStrike: null, moveClip: 'attack_1', kind: { heavyHitPct: 25 }, hitHeight: 1.8 };
  const swing = e.animationSystem.clipSwing;
  try {
    for (const [kind, name] of [[0, 'across'], [1, 'from above'], [2, 'thrust']]) for (const heavy of [false, true]) {
      R.put(open); R.step(0.4); C.hp = C.maxHp; C.reacting = 0; e.inventory.armorValue = 0;
      e.animationSystem.clipSwing = () => kind; Math.random = () => (heavy ? 0.01 : 0.9);
      const yaw = P.facingYaw, at = P.feetPos.clone(), played = []; voices.length = 0;
      const pa = e.animationSystem.playAction, pu = e.animationSystem.playUpperBody;
      e.animationSystem.playAction = function (id, s, t, c) { if (id === 'player') played.push(['all', c ?? s, +t.toFixed(2)]); return pa.apply(this, arguments); };
      e.animationSystem.playUpperBody = function (id, c, t) { if (id === 'player') played.push(['torso', c, +t.toFixed(2)]); return pu.apply(this, arguments); };
      enemy.position.copy(at).x += 1; C.resolveEnemyAttack(enemy); Math.random = random;
      R.down('KeyW'); R.step(0.5); const moved = Math.hypot(P.feetPos.x - at.x, P.feetPos.z - at.z); R.up();
      for (let i = 0; i < 60 * 2.2; i++) { R.step(1 / 60); C.stepBond(1 / 60); }
      delete e.animationSystem.playAction; delete e.animationSystem.playUpperBody;
      const turn = Math.round((P.facingYaw - yaw) * 180 / Math.PI), want = [['reel_h', 'reel_big_h'], ['reel_o', 'reel_big_o'], ['hit', 'reel_big']][kind][heavy ? 1 : 0];
      ok(`${name}${heavy ? ', heavy' : ''}`, played[0]?.[1] === want && played[0][0] === (heavy ? 'all' : 'torso') && (kind === 0 && heavy ? Math.abs(Math.abs(turn) - 180) < 3 : true), JSON.stringify({ played: played[0], turn, moved: +moved.toFixed(2), voice: voices[0], reach: +Math.hypot(P.feetPos.x - at.x, P.feetPos.z - at.z).toFixed(2) }));
    }
    e.animationSystem.clipSwing = swing;
    // Armour: one point per blow, gone after 100.
    e.inventory.addArmor(40); for (let i = 0; i < 99; i++) { C.hp = C.maxHp; C.applyDirectDamage(3, 'test', false, 0, 0); } const before = e.inventory.armorValue; C.applyDirectDamage(3, 'test', false, 0, 0);
    ok('armour lasts 100 blows', before === 40 && e.inventory.armorValue === 0, [before, e.inventory.armorValue]); C.hp = C.maxHp; R.step(1);
    // Swimming: 5 m/s on the way, 2.6 m/s on her back.
    P.placeAtSpawn({ position: [567.8, 19.9, 244.7], rotationY: 0 }); R.step(1.5);
    for (const [key, want] of [['KeyW', 5], ['KeyS', 2.6]]) {
      P.placeAtSpawn({ position: [567.8, 19.9, 244.7], rotationY: 0 }); R.step(0.6); R.down(key); R.step(0.7); let way = 0, n = 0; R.step(2, () => { way += Math.hypot(P.velocity.x, P.velocity.z); n++; }); R.up(); R.step(0.5);
      ok(`swims with ${key}`, Math.abs(way / n - want) < want * 0.25, +(way / n).toFixed(2));
    }
  } finally { R.end(); delete e.audioManager.playVoice; e.animationSystem.clipSwing = swing; delete e.animationSystem.clipSwing; Math.random = random; C.invulnerable = god; C.hp = C.maxHp; }
  // Blood pools: a drop on one lets it grow; a new one beside it that would overlap is not made; it dries after its life.
  const E = e.effects, at = P.feetPos.clone(), had = E.pools.length; const cls = 'blood_pool_huge_grower', f = E.classes[cls]?.fields;
  if (f) {
    const up = at.clone().set(0, 1, 0); E.pools.slice().forEach((p) => p.mesh.removeFromParent()); E.pools = []; E.pool(cls, f, at.clone(), up); const p = E.pools[0];
    if (p) { E.pool(cls, f, at.clone(), up); const goal = p.goal; const side = at.clone(); side.x += p.radius * 1.5; E.pool(cls, f, side, up); const n = E.pools.length; for (let i = 0; i < 120; i++) E.stepPools(1 / 60); ok('a pool grows by drops on it', goal > 1 && n === 1 && Math.abs(p.scale - goal) < 0.01, { radius: p.radius, goal: +goal.toFixed(2), pools: n, scale: +p.scale.toFixed(2) }); }
    else ok('a pool is made', false, had);
  }
  return out;
};
