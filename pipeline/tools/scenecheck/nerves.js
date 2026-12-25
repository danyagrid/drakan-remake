// Orcs and trolls lose their nerve (breath ball near, few health), creatures turn on one that struck them, cries when burnt or maimed.
// await __nerves('mines')
window.__nerves = async (level = 'mines') => {
  if (window.__engine.activeLevelId !== level) await __goto(level);
  const e = window.__engine, m = e.enemyManager, V = e._playerPos.constructor, A = e.animationSystem, real = e.fixedUpdate, out = { level };
  const all = m.enemies.slice(), orcs = all.filter((x) => x.kind?.rfl === 0x31 && x.state !== 'dead'), cull = m.cullDistSq; e.fixedUpdate = () => {}; m.cullDistSq = 1e12;
  const heard = [], play = e.enemyPowers.hooks.playAt; e.enemyPowers.hooks.playAt = (f) => { heard.push(f.split('/').pop()); };
  const run = async (list, at, seconds, each, hit = () => {}) => { m.enemies.length = 0; m.enemies.push(...list); for (let i = 0; i < seconds * 60; i++) { m.fixedUpdate(1 / 60, at, true, hit); A.update(1 / 60); if (each(i / 60) === false) break; if (i % 300 === 299) await new Promise((q) => setTimeout(q, 0)); } };
  try {
    out.orcs = orcs.length; out.panic = [];
    for (const x of orcs.slice(0, 8)) {
      const at = new V(x.position.x + 5, x.position.y, x.position.z), from = x.position.clone(), log = []; let last = '';
      m.enemies.length = 0; m.enemies.push(x); x.root.visible = true; m.missileNear(at.clone().setX(x.position.x + 7)); const tooFar = x.state; m.missileNear(at);
      const f = x.kind.fields, o = { id: x.id, tooFar, limit: f['Flee Time Limit'] }; let away = 0;
      await run([x], at, 15, (t) => { const s = x.state + (x.act ? ':' + x.act.name : ''); if (s !== last) { log.push(`${t.toFixed(1)} ${s}`); last = s; } away = Math.max(away, x.position.distanceTo(from)); return !(t > 1 && x.state !== 'flee' && !x.act); });
      out.panic.push({ ...o, log, away: +away.toFixed(1) });
    }
    // The first roll: cower, or run.
    const x = orcs[0]; let cower = 0; const N = 2000;
    for (let i = 0; i < N; i++) { x.act = null; m.panic(x, true); if (x.state === 'special') cower++; x.state = 'idle'; x.scaredFor = 0; }
    out.cowerPct = [+(cower / N * 100).toFixed(1), x.kind.fields['Cower Percentage(0-100)']]; e.enemyPowers.end(x);
    // One strikes the other.
    const [a, b] = orcs.slice(1, 3); if (b) {
      a.position.set(b.position.x + 1.8, b.position.y + 0.1, b.position.z); m.collisionWorld.resolveCapsule(a.position, a.velocity.set(0, 0, 0), a.capsuleRadius, a.capsuleHeight, 0.4, true, m._capsuleResult);
      const far = new V(b.position.x + 30, b.position.y, b.position.z), hp = a.hp; m.applyDamage(b.id, 1, a.id, 0, 0);
      const f = out.foe = { b: b.id, a: a.id, foe: b.foe?.id, retaliate: b.kind.fields['Retaliate (0-1)'], blows: 0 };
      await run([b, a], far, 12, () => { if (f.blows && !b.foe) { f.backToRynn = true; return false; } }, (who) => { if (who === b) { f.blows++; e.combatSystem.resolveEnemyAttack?.(who); } }); f.aLost = hp - a.hp;
    }
    m.enemies.length = 0; m.enemies.push(...all); heard.length = 0; e.ownSound(orcs[0].id, 'Being burnt sound'); e.gore.onLimbLost(orcs[0].id); out.cries = heard.slice();
  } finally { e.enemyPowers.hooks.playAt = play; m.cullDistSq = cull; m.enemies.length = 0; m.enemies.push(...all); e.fixedUpdate = real; }
  return out;
};
