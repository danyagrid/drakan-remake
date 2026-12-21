// Enemy behaviour test: puts Rynn 7 m in front of an awake enemy and logs it for 12 s (state, distance, speed,
// clip, ground gap). Rynn's HP is reset each step so she stays alive. Load like probe.js (README.md), then:
//   await window.__enemyTest(<index of enemy, sorted by id>)
// Flags to read: running clip with ~0 speed (running on the spot), speed with no moving clip (sliding),
// distance under the two capsules (overlap), ground gap (sunk/floating), hits per second against the class data.
(() => {
  window.__enemyTest = async (idx = 0) => {
    const e = window.__engine, em = e.enemyManager, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const V = e.rendererManager.camera.position.constructor;
    const ens = em.getEnemies().filter((x) => x.hp > 0 && x.root.visible).sort((a, b) => a.id.localeCompare(b.id));
    const en = ens[idx]; if (!en) return 'no enemy';
    const dir = new V(Math.sin(en.facingYaw), 0, Math.cos(en.facingYaw));
    const p = en.position.clone().addScaledVector(dir, -7);
    const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
    e.collisionWorld.raycast(new V(p.x, p.y + 5, p.z), new V(0, -1, 0), 20, hit); if (hit.hit) p.y = hit.point.y;
    e.onFootMode.placeAtSpawn({ position: [p.x, p.y, p.z], rotationY: en.facingYaw });
    const anim = e.animationSystem.actors.get(en.id);
    const playing = () => (anim ? [...anim.mixer._actions].filter((a) => a.isRunning() && a.getEffectiveWeight() > 0.3).map((a) => a.getClip().name).join('+') : '?');
    const log = []; let hurts = 0; let last = en.position.clone();
    for (let i = 0; i < 120; i += 1) {
      await sleep(100);
      const pp = e._playerPos.clone(); const d = pp.distanceTo(en.position); const sp = en.position.distanceTo(last) * 10; last = en.position.clone();
      e.collisionWorld.raycast(new V(en.position.x, en.position.y + 1.5, en.position.z), new V(0, -1, 0), 6, hit);
      if (e.combatSystem.getHp() < 100) hurts += 1; e.combatSystem.setHp(100);
      log.push({ t: i / 10, st: en.state, d, sp, gap: hit.hit ? en.position.y - hit.point.y : null, c: playing() });
    }
    const runOnSpot = log.filter((x) => /run|walk/i.test(x.c) && x.sp < 0.2).length;
    const slide = log.filter((x) => x.sp > 0.5 && !/walk|run|charge|step|strafe/i.test(x.c)).length;
    const gaps = log.map((x) => x.gap).filter((x) => x !== null);
    return { id: en.id, type: en.type, states: [...new Set(log.map((x) => x.st))], clips: [...new Set(log.map((x) => x.c))],
      hitsIn12s: hurts, minDistM: +Math.min(...log.map((x) => x.d)).toFixed(2), maxSpeedMs: +Math.max(...log.map((x) => x.sp)).toFixed(2),
      runningOnSpotFrames: runOnSpot, slidingFrames: slide, groundGapM: [Math.min(...gaps), Math.max(...gaps)].map((v) => +v.toFixed(2)) };
  };
})();
