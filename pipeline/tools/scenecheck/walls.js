// Blows through walls: puts a creature on one side of a thin wall and Rynn on the other, within its reach, for 5 s each.
// Every hit she takes is a fault. await __walls(6)
window.__walls = async (want = 6) => {
  const e = window.__engine, em = e.enemyManager, V = e._playerPos.constructor, P = e.onFootMode, sl = (ms) => new Promise((r) => setTimeout(r, ms));
  const ray = (x, y, z, dx, dy, dz, far) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; e.collisionWorld.raycast(new V(x, y, z), new V(dx, dy, dz), far, h); return h; };
  const spots = []; const seeds = e.worldManager.getSpawnedEntities().filter((s) => !/enemy|light/.test(s.def.type)).map((s) => s.def.position);
  for (const s of seeds) {
    const g = ray(s[0], s[1] + 1, s[2], 0, -1, 0, 4); if (!g.hit || g.normal.y < 0.9) continue; const y = g.point.y;
    for (let k = 0; k < 8 && spots.length < want; k++) {
      const a = k * Math.PI / 4, dx = Math.sin(a), dz = Math.cos(a); const w = ray(s[0], y + 0.9, s[2], dx, 0, dz, 6); if (!w.hit) continue;
      const t = w.distance; const A = [s[0] + dx * (t - 0.6), y, s[2] + dz * (t - 0.6)], B = [s[0] + dx * (t + 0.9), y, s[2] + dz * (t + 0.9)];
      const hA = ray(A[0], y + 1.2, A[2], 0, -1, 0, 2), hB = ray(B[0], y + 1.2, B[2], 0, -1, 0, 2);
      if (!hA.hit || !hB.hit || Math.abs(hA.point.y - hB.point.y) > 0.2 || Math.abs(hA.point.y - y) > 0.3) continue;
      if (!ray(B[0], y + 0.9, B[2], -dx, 0, -dz, 1.5).hit || !ray(B[0], y + 1.6, B[2], -dx, 0, -dz, 1.5).hit) continue;
      if (spots.some((q) => Math.hypot(q.A[0] - A[0], q.A[2] - A[2]) < 4)) continue;
      A[1] = hA.point.y; B[1] = hB.point.y; spots.push({ A, B });
    }
  }
  const foes = em.getEnemies().filter((x) => x.hp > 0 && x.root.visible).slice(0, 2); const out = []; const god = e.combatSystem.invulnerable; e.combatSystem.invulnerable = false;
  for (const q of spots) {
    const en = foes[out.length % foes.length]; let hits = 0, swings = 0, through = 0; const off = e.eventBus.on('player:damaged', () => { hits++; }); let was = '';
    P.placeAtSpawn({ position: [q.B[0], q.B[1] + 0.05, q.B[2]], rotationY: 0 }); en.position.set(...q.A); en.state = 'chase';
    const far = Math.hypot(q.A[0] - q.B[0], q.A[2] - q.B[2]);
    for (let i = 0; i < 100; i++) { await sl(50); e.combatSystem.setHp(100); const c = e.animationSystem.actors.get(en.id)?.activeMixerAction?.getClip().name ?? ''; if (c !== was && /attack/.test(c)) swings++; was = c;
      if (hits && !through) through = Math.hypot(en.position.x - q.A[0], en.position.z - q.A[2]); }
    off?.(); out.push({ foe: en.id, apart: +far.toFixed(1), swings, hits, walkedBeforeHit: +through.toFixed(1) });
  }
  e.combatSystem.invulnerable = god; return JSON.stringify(out);
};
