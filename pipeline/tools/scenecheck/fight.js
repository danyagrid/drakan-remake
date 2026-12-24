// A real fight with one creature: Rynn walks up and strikes with the real button. Logs every blow, how far the creature
// moves away from her in the 1.5 s after a hit, its clips, and whether it bled. await __fight('crawler', {weapon:'hammer'})
window.__fight = async (kind = '', o = {}) => {
  const e = window.__engine, em = e.enemyManager, sl = (ms) => new Promise((r) => setTimeout(r, ms)), cv = document.querySelector('canvas');
  const V = e._playerPos.constructor, P = e.onFootMode, out = [];
  if (o.weapon) { e.inventory.addWeapon(o.weapon); e.inventory.equippedWeaponId = o.weapon; e.inventory.emitChanged(); }
  // Dormant creatures (spiders come out of the ground by script) are called to where she stands: {call: ['spider_01']}
  for (const id of o.call ?? []) { const q = P.feetPos; em.appear(id, [q.x + 3, q.y + 0.1, q.z + 1], 0); await sl(400); }
  const all = em.getEnemies().filter((x) => x.hp > 0 && (kind === '' || new RegExp(kind, 'i').test(x.id + JSON.stringify(x.type) + x.root.name)));
  for (const en of all.slice(o.from ?? 0, (o.from ?? 0) + (o.count ?? 2))) {
    const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
    const p = en.position.clone().add(new V(Math.sin(en.facingYaw) * 3.5, 0, Math.cos(en.facingYaw) * 3.5));
    e.collisionWorld.raycast(new V(p.x, p.y + 3, p.z), new V(0, -1, 0), 10, hit); if (hit.hit) p.y = hit.point.y;
    P.placeAtSpawn({ position: [p.x, p.y, p.z], rotationY: 0 });
    const act = e.animationSystem.actors.get(en.id); let hp = en.hp; const hits = []; let since = null; const clips = []; let hurt = 0; const t0 = performance.now(); let next = 0;
    while (performance.now() - t0 < (o.seconds ?? 14) * 1000) {
      const pp = P.feetPos, dx = en.position.x - pp.x, dz = en.position.z - pp.z, d = Math.hypot(dx, dz);
      P.cameraYaw = P.facingYaw = Math.atan2(-dx, -dz);
      P.input.setTouchMove(0, d > 1.9 ? 1 : 0, true);
      if (d < 2.3 && performance.now() > next) { next = performance.now() + 700; cv.dispatchEvent(new MouseEvent('mousedown', { button: 0, buttons: 1, bubbles: true })); await sl(40); window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true })); }
      if (e.combatSystem.getHp() < 100) { hurt++; e.combatSystem.setHp(100); }
      const c = act?.activeMixerAction?.getClip().name; if (clips.at(-1) !== c) clips.push(c);
      if (en.hp < hp) { since = { t: performance.now(), from: en.position.clone(), away0: d, dmg: +(hp - en.hp).toFixed(1), max: 0 }; hits.push(since); hp = en.hp; }
      if (since && performance.now() - since.t < 1500) since.max = Math.max(since.max, d - since.away0);
      if (en.hp <= 0) { await sl(2500); clips.push(act?.activeMixerAction?.getClip().name); break; }
      await sl(30);
    }
    P.input.setTouchMove(0, 0, false);
    out.push({ id: en.id, left: en.hp, hurt, hits: hits.map((h) => `${h.dmg}hp away ${h.max.toFixed(1)}`), clips: clips.join('>').slice(0, 260) });
  }
  return JSON.stringify(out);
};
