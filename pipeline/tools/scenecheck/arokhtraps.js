// Does every trap that would hurt Rynn also hurt Arokh? (The original's traps hurt players, dragons and creatures: dragon.rfl 0x100390f0.)
// __arokhTraps() -> { traps, hurt, missed: [class id], by class }. His body is a place we choose; the hits are caught at the hook.
window.__arokhTraps = () => {
  const L = window.__engine.levelLogic, H = L.hooks, V = window.__engine._playerPos.constructor, hits = [], by = {}, missed = [];
  const keep = { arokh: H.arokh, hurt: H.hurtArokh, enemies: H.enemies, player: H.hurtPlayer }; let body = null, onHer = 0;
  H.arokh = () => body; H.hurtArokh = (a) => hits.push(a); H.enemies = () => []; H.hurtPlayer = () => { onHer++; };
  try {
    for (const m of L.movers.values()) {
      if (!(m.def.damage > 0)) continue;
      const g = (by[m.node.class] ??= { n: 0, hurt: 0, damage: m.def.damage, amounts: [] }); g.n++;
      const s0 = { progress: m.progress, dir: m.dir, pause: m.pause, running: m.running, hurtCooldown: m.hurtCooldown };
      const rope = [...L.ropes].some((r) => r.parts.some((p) => p.mover === m));
      if (!rope) L.startMover(m, 1);
      hits.length = 0;
      const T = Math.min(14, 2 * L.duration(m) + m.def.pauseForward + m.def.pauseBackward + 0.1);
      for (const side of [0, 1, 2, 3, 4]) {
        for (let t = 0; t < T && !hits.length; t += 1 / 60) {
          L._box.setFromObject(m.ent.root); const c = L._box.getCenter(new V());
          if (side) c.add(new V(side === 1 ? 1.5 : side === 2 ? -1.5 : 0, 0, side === 3 ? 1.5 : side === 4 ? -1.5 : 0));
          body = { feet: c.setY(c.y - 0.8), radius: 1.6, height: 2.4 }; m.hurtCooldown = 0; L.stepMover(m, 1 / 60, null, false);
        }
        if (hits.length) break;
      }
      if (hits.length) { g.hurt++; g.amounts = [...new Set([...g.amounts, ...hits])]; } else missed.push(`${m.node.class} ${m.ent.def.id}`);
      Object.assign(m, s0); if (!rope) L.poseMover(m);
    }
  } finally { H.arokh = keep.arokh; H.hurtArokh = keep.hurt; H.enemies = keep.enemies; H.hurtPlayer = keep.player; }
  return { traps: Object.values(by).reduce((a, g) => a + g.n, 0), hurt: Object.values(by).reduce((a, g) => a + g.hurt, 0), missed: missed.slice(0, 12), by, realHook: typeof keep.hurt, realBody: typeof keep.arokh };
};
