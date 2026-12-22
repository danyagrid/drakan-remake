// Animation timing checker: flags clips the game plays faster or slower than the original recorded them, or cuts off.
// It wraps AnimationSystem.playAction / playUpperBody in the running page (no game file changes; reload to remove),
// records every request with the clip's own length, and reports the ones outside the tolerance.
//
// Use (game served with --cheats, page opened with &cheats&god):
//   eval(await (await fetch('/export/zz_animtiming.js')).text());
//   __animTimingStart();            // then play: roll, jump and land, take hits, swing, fight enemies
//   __animTimingReport();           // -> [{actor, state, clip, requested, recorded, speed, cut}] outside tolerance
//   await __animTimingSweep();      // or: the scripted sweep (roll, land, player hit, enemy hit/attack)
(() => {
  const e = window.__engine;
  const A = e.animationSystem;
  const TOLERANCE = 0.1; // 10 %: a request this close to the recorded length counts as original speed
  const MAX_FIT = 2.5; // AnimationSystem speeds a one-shot up to this factor, then cuts the rest
  const log = [];
  let wrapped = false;

  function record(id, state, requested, kind) {
    const recorded = A.getClipDuration(id, state);
    if (!recorded || !requested) return;
    const speed = recorded / requested;
    log.push({ actor: id, state, kind, requested: +requested.toFixed(3), recorded: +recorded.toFixed(3), speed: +speed.toFixed(2), cut: speed > MAX_FIT });
  }

  window.__animTimingStart = () => {
    log.length = 0;
    if (wrapped) return 'recording';
    const playAction = A.playAction.bind(A);
    const playUpperBody = A.playUpperBody.bind(A);
    A.playAction = (id, action, dur = 0.4) => { record(id, action, dur, 'action'); return playAction(id, action, dur); };
    A.playUpperBody = (id, clip, dur, ...rest) => { record(id, clip, dur, 'upper'); return playUpperBody(id, clip, dur, ...rest); };
    wrapped = true;
    return 'recording';
  };

  window.__animTimingReport = (all = false) => {
    const seen = new Map();
    for (const r of log) {
      const key = `${r.actor.replace(/_\d+$/, '')}|${r.state}|${r.requested}`;
      if (!seen.has(key)) seen.set(key, r);
    }
    const rows = [...seen.values()];
    return all ? rows : rows.filter((r) => Math.abs(r.speed - 1) > TOLERANCE && r.state !== 'death');
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));

  // Scripted: a roll, a fall and landing, a player hit, one hit and one attack of each enemy kind near Rynn.
  window.__animTimingSweep = async () => {
    window.__animTimingStart();
    const o = e.onFootMode;
    const g = o.feetPos.clone();
    key('KeyW', true); await sleep(200); key('AltLeft', true); await sleep(120); key('AltLeft', false); await sleep(900); key('KeyW', false);
    o.placeAtSpawn({ position: [g.x, g.y + 4, g.z], rotationY: 0 }); await sleep(1600);
    e.combatSystem.applyDirectDamage?.(1, 'test', false, 0, 0); await sleep(600); // god mode may skip the flinch: run once without &god too
    const kinds = new Set();
    for (const en of e.enemyManager.enemiesById?.values?.() ?? []) {
      if (kinds.has(en.type)) continue;
      kinds.add(en.type);
      e.enemyManager.applyDamage?.(en.id, 1, 'player', 0, 0);
    }
    await sleep(1500);
    return window.__animTimingReport();
  };
})();
