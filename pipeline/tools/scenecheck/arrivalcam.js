// What does the camera do when she arrives in a level? (owner: "when changing map, locations, it scrolls over the map. It shouldn't happen") Every picture the player can see is looked at: from the moment the
// loading picture starts to go until 3 s later. Scenes have their own cameras and are left out.
//   await __arrivalCam([['mines', 'ruined_village'], ...]) -> per arrival: pictures seen, farthest the camera was from her (m), longest jump and fastest way (m, m/s) while she herself stood still
window.__arrivalCam = async (list, { budget = 50000 } = {}) => {
  const e = window.__engine, P = e.onFootMode, F = e.flightMode, z = (ms) => new Promise((r) => setTimeout(r, ms)), out = [], T0 = performance.now(), V = P.feetPos.constructor;
  const until = async (f, ms) => { const t = performance.now(); while (performance.now() - t < ms) { if (f()) return true; await z(40); } return false; };
  for (const [from, to] of list) {
    if (performance.now() - T0 > budget) { out.push({ from, to, left: 'no time' }); continue; }
    if (e.activeLevelId !== from) { void e.switchLevel(from, true); await until(() => e.activeLevelId === from && e.levelPlaced && !e.restarting, 60000); }
    await until(() => { if (e.cutscenePlayer.isPlaying()) e.cutscenePlayer.skip(); return !e.cutscenePlayer.isPlaying() && e.sceneDepth === 0 && e.levelPlaced; }, 20000); await z(500);
    const exit = [...e.levelLogic.nodes.values()].find((n) => n.kind === 'level_exit' && e.entityDef(n.entity)?.params.targetLevel === to); if (!exit) { out.push({ from, to, left: 'no exit' }); continue; }
    const row = { from, to, how: '', seen: 0, scene: 0, far: 0, jump: 0, speed: 0, path: [] }, real = e.render, cam = e.rendererManager.camera; let last = null, lastT = 0, lastP = null, start = 0;
    e.render = function (...a) { real.apply(this, a); if (e.activeLevelId !== to || !e.levelPlaced) return; const cover = document.querySelector('.loading-screen, #loading-screen, [class*=loading]'), hidden = cover && getComputedStyle(cover).display !== 'none' && +getComputedStyle(cover).opacity > 0.97;
      if (hidden) return; const now = performance.now(); start ||= now; if (now - start > 3500) return; if (e.cutscenePlayer.isPlaying()) { row.scene++; last = null; return; }
      const who = e.controlModes.getActiveModeId() === 'flight' ? F.pos : P.feetPos, c = cam.getWorldPosition(new V()); row.how = e.controlModes.getActiveModeId(); row.seen++; row.far = Math.max(row.far, +c.distanceTo(who).toFixed(2));
      if (last && lastP.distanceTo(who) < 0.2) { const d = c.distanceTo(last), dt = Math.max(0.008, (now - lastT) / 1000); row.jump = Math.max(row.jump, +d.toFixed(2)); if (d > 0.15) row.speed = Math.max(row.speed, +(d / dt).toFixed(1)); } if (row.seen % 6 === 1 && row.path.length < 12) row.path.push([+((now - start) / 1000).toFixed(2), +c.distanceTo(who).toFixed(1)]);
      last = c; lastT = now; lastP = who.clone(); };
    try { e.leaveThrough(e.entityDef(exit.entity)); await until(() => start && performance.now() - start > 3500, 60000); } finally { delete e.render; if (e.render !== real) e.render = real; }
    out.push(row);
  }
  return out;
};
// How far her hair turns while she lies, rises and stands ("YOU DIED"): degrees of each hair joint around its middle, per phase.   await __hairInRise()
window.__hairInRise = async () => {
  const e = window.__engine, P = e.onFootMode, z = (ms) => new Promise((r) => setTimeout(r, ms)), hair = []; P.avatarGroup.traverse((b) => { if (/hair/i.test(b.name) && !b.isMesh) hair.push(b); }); const by = {};
  e.combatSystem.applyDirectDamage(1e6, 'test', false, 0, 0); await z(50); if (!e.soulReturn.isRunning()) e.soulReturn.begin(1.5);
  const t0 = performance.now(); while (performance.now() - t0 < 25000 && e.soulReturn.isRunning()) { const ph = e.soulReturn.phase; (by[ph] ??= []).push(hair.map((b) => b.quaternion.clone())); await z(50); }
  const row = {}; for (const [ph, q] of Object.entries(by)) { let most = 0, step = 0; for (let i = 0; i < hair.length; i++) { const m = q[q.length >> 1][i]; for (let k = 0; k < q.length; k++) { most = Math.max(most, m.angleTo(q[k][i]) * 57.3); if (k) step = Math.max(step, q[k - 1][i].angleTo(q[k][i]) * 57.3); } } row[ph] = { pictures: q.length, turns: +most.toFixed(1), jump: +step.toFixed(1) }; }
  return { joints: hair.map((b) => b.name), phases: row };
};
