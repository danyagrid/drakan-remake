// Who runs away from her with little health left? One creature of each class: `hp` 1, she stands 4 m off, `secs` go by. Told: class, class id, states seen, how much farther off it got.
// The original: only class 0x31 (49; orcs, trolls) ever runs (dragon.rfl 0x1010f070).   await __whoFlees() -> { rows, wrong }
window.__whoFlees = async (o = {}) => {
  const e = window.__engine, m = e.enemyManager, V = e._playerPos.constructor, A = e.animationSystem, real = e.fixedUpdate, all = m.enemies.slice(), cull = m.cullDistSq, rows = [], seen = new Set(); e.fixedUpdate = () => {}; m.cullDistSq = 1e12;
  try {
    for (const x of all) {
      const k = String(x.kind?.name ?? x.kind?.className ?? x.kind?.key ?? x.id.replace(/_\d+$/, '')); if (seen.has(k) || x.state === 'dead') continue; seen.add(k); const vis = x.root.visible, was = x.state; x.root.visible = true; x.root.position.copy(x.position); x.state = 'chase'; x.stateTimer = 0;
      const at = new V(x.position.x + 4, x.position.y, x.position.z), d0 = x.position.distanceTo(at), hp = x.hp, states = new Set(); m.enemies.length = 0; m.enemies.push(x); x.hp = 1; let far = 0;
      for (let i = 0; i < (o.secs ?? 6) * 60; i++) { m.fixedUpdate(1 / 60, at, true, () => {}); A.update(1 / 60); states.add(x.state); far = Math.max(far, x.position.distanceTo(at) - d0); if (i % 200 === 199) await new Promise((r) => setTimeout(r, 0)); }
      x.hp = hp; x.root.visible = vis; if (x.state !== 'dead') x.state = was; rows.push([k, x.kind?.rfl, [...states].join(' '), +far.toFixed(1), x.fleeBelowHp]);
    }
  } finally { m.enemies.length = 0; m.enemies.push(...all); m.cullDistSq = cull; e.fixedUpdate = real; }
  return { rows, wrong: rows.filter((r) => r[1] !== 49 && r[2].includes('flee')) };
};
