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

// Blocked-hit drift (F3): a living enemy is put 2.5 m in front of Rynn; Rynn faces it and holds block (real right
// mouse button) for `seconds`. Logs her horizontal drift and every hit she took (the game's "player:damaged" event,
// with its blocked flag). God mode is lifted for the test (HP refilled after each hit) and restored after. A blocked
// hit must not move her (no class field gives a push). Load like probe.js, then:
//   await window.__blockDrift(<index of a living enemy, sorted by id>, 12)
(() => {
  window.__blockDrift = async (idx = 0, seconds = 12) => {
    const e = window.__engine, cs = e.combatSystem, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const V = e.rendererManager.camera.position.constructor;
    const cv = document.querySelector('canvas');
    const ens = e.enemyManager.getEnemies().filter((x) => x.hp > 0 && x.state !== 'dead').sort((a, b) => a.id.localeCompare(b.id));
    const en = ens[idx]; if (!en) return 'no enemy';
    const dir = new V(Math.sin(en.facingYaw), 0, Math.cos(en.facingYaw));
    const p = en.position.clone().addScaledVector(dir, 2.5);
    const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
    e.collisionWorld.raycast(new V(p.x, p.y + 3, p.z), new V(0, -1, 0), 10, hit); if (hit.hit) p.y = hit.point.y;
    // Rynn faces the enemy (engine forward is -Z).
    const yaw = Math.atan2(en.position.x - p.x, en.position.z - p.z) + Math.PI;
    e.onFootMode.placeAtSpawn({ position: [p.x, p.y, p.z], rotationY: yaw });
    const god = cs.invulnerable; cs.invulnerable = false;
    const hits = [];
    const off = e.eventBus.on('player:damaged', (d) => { hits.push({ t: +((performance.now() - t0) / 1000).toFixed(2), amount: d.amount, blocked: d.blocked, source: d.sourceId }); cs.setHp(cs.getMaxHp()); });
    await sleep(300);
    cv.dispatchEvent(new MouseEvent('mousedown', { button: 2, buttons: 2, bubbles: true, clientX: 400, clientY: 300 }));
    await sleep(300);
    const t0 = performance.now();
    const start = e._playerPos.clone();
    let last = start.clone(), maxStep = 0; const track = [];
    while (performance.now() - t0 < seconds * 1000) {
      await sleep(100);
      const now = e._playerPos.clone();
      const step = Math.hypot(now.x - last.x, now.z - last.z); maxStep = Math.max(maxStep, step); last = now;
      track.push([+((performance.now() - t0) / 1000).toFixed(1), +Math.hypot(now.x - start.x, now.z - start.z).toFixed(3), cs.isBlocking(), en.state]);
    }
    window.dispatchEvent(new MouseEvent('mouseup', { button: 2, bubbles: true }));
    off(); cs.invulnerable = god; cs.setHp(cs.getMaxHp());
    const end = e._playerPos.clone();
    const drift = Math.hypot(end.x - start.x, end.z - start.z);
    return { enemy: en.id, seconds, hits: hits.length, blocked: hits.filter((h) => h.blocked).length, driftM: +drift.toFixed(3), driftPerS: +(drift / seconds).toFixed(3), maxStepPer100msM: +maxStep.toFixed(3), enemyDistEnd: +end.distanceTo(en.position).toFixed(2), hitLog: hits.slice(0, 20), track: track.filter((x, i) => i % 10 === 0) };
  };
})();
