window.__traps = () => { // private clock; Rynn's body is a point we choose, hits are caught at the hook
  const L = __engine.levelLogic, V = __engine.onFootMode.feetPos.constructor, H = L.hooks, rows = [], by = {};
  const hits = []; const keep = { h: H.hurtPlayer, e: H.enemies, c: H.carryPlayer }; H.hurtPlayer = (a, s) => hits.push([a, s]); H.enemies = () => []; H.carryPlayer = () => {};
  try {
    for (const m of L.movers.values()) {
      if (!(m.def.damage > 0)) continue; const k = m.node.class; const g = (by[k] ??= { n: 0, placedRunning: 0, moves: 0, hit: 0, wrong: [], safe: [], rest: 0, none: [] }); g.n++;
      if (m.running || m.dir) g.placedRunning++;
      const s0 = { progress: m.progress, dir: m.dir, pause: m.pause, running: m.running, cd: m.hurtCooldown };
      const rope = [...L.ropes].some((r) => r.parts.some((p) => p.mover === m));
      if (!m.touch) { m.ent.root.updateMatrixWorld(true); }
      const q = m.ent.root.quaternion.clone(), p0 = m.ent.root.position.clone();
      if (!rope) L.startMover(m, 1);
      // where the blade goes: its middle, sampled over a cycle
      const spots = []; let moved = 0; const box = L._box;
      const cycle = 2 * L.duration(m) + m.def.pauseForward + m.def.pauseBackward + .1; const T = Math.min(cycle, 14);
      const step = (feet) => { m.hurtCooldown = 0; L.stepMover(m, 1 / 60, feet, false); };
      for (let t = 0; t < T; t += 1 / 60) { step(null); moved = Math.max(moved, q.angleTo(m.ent.root.quaternion), p0.distanceTo(m.ent.root.position)); if (spots.length < 40 && Math.round(t * 60) % 6 === 0) { box.setFromObject(m.ent.root); const c = box.getCenter(new V()); spots.push(new V(c.x, box.min.y - .1, c.z), new V(c.x, c.y - .9, c.z), new V(c.x, box.max.y - .9, c.z)); } }
      if (m.def.slide) { box.setFromObject(m.ent.root); const c = box.getCenter(new V()), sg = Math.sign(m.def.slide.distance || 1); for (let k = 0; k < 14; k++) spots.push(new V(c.x, c.y - .9, c.z).addScaledVector(m.slideDir, sg * k * .3)); }
      if (moved > .05) g.moves++;
      let ok = null; const dmg = m.def.damage;
      for (const f of spots) { hits.length = 0; let bad = 0, n = 0, run = 0, best = 0; if (!m.def.loop && m.dir === 0) L.startMover(m, m.progress >= 1 ? 0 : 1);
        for (let t = 0; t < T; t += 1 / 60) { const b = hits.length; step(f); n++; if (hits.length > b) { bad++; run = 0; } else { run++; best = Math.max(best, run); } if (!m.def.loop && m.dir === 0 && t > T / 2 && m.progress >= 1) L.startMover(m, 0); }
        if (bad) { ok = { amounts: [...new Set(hits.map((h) => h[0]))], safe: best / 60, share: bad / n }; if (best / 60 > .3) break; } }
      if (ok) { g.hit++; if (!L.num(m.node, 'Velocity-based damage?', 0) && ok.amounts.some((a) => a !== dmg)) g.wrong.push(ok.amounts); g.safe.push(+ok.safe.toFixed(2)); g.amounts = [...new Set([...(g.amounts ?? []), ...ok.amounts])].slice(0, 6); } else g.none.push(m.ent.def.id);
      g.damage = dmg; Object.assign(m, { progress: s0.progress, dir: s0.dir, pause: s0.pause, running: s0.running, hurtCooldown: s0.cd }); if (!rope) L.poseMover(m);
    }
  } finally { H.hurtPlayer = keep.h; H.enemies = keep.e; H.carryPlayer = keep.c; }
  for (const [k, g] of Object.entries(by)) { g.safe = g.safe.length ? [Math.min(...g.safe), Math.max(...g.safe)] : null; rows.push(k + ' ' + JSON.stringify(g)); } return rows.join('\n');
};
