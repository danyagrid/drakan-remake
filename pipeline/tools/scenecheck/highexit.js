// Leaves a level through a real exit from an odd place of it (high up, at its edge), riding, and looks where Arokh arrives: inside the level? ground under him? can she get off? does the camera run over the map?
//   await __highexit('grotto', 'mines', [[x,y,z], ...])   needs goto.js (the page starts in the first level)
window.__highexit = async (from, to, places) => {
  const e = window.__engine, F = e.flightMode, z = (ms) => new Promise((r) => setTimeout(r, ms)), out = [];
  const until = async (f, ms) => { const t = performance.now(); while (performance.now() - t < ms) { if (f()) return true; await z(50); } return false; };
  const skip = () => { if (e.cutscenePlayer.isPlaying()) e.cutscenePlayer.skip(); };
  for (const at of places) {
    await __goto(from); F.reveal?.(); F.startInSaddle(); e.controlModes.setMode('flight'); await z(200);
    const def = e.worldManager.getSpawnedEntities().find((s) => s.def.type === 'zone_portal' && s.def.params.targetLevel === to)?.def; F.state = 'air'; F.pos.set(...at); F.velocity.set(0, 0, 0); await z(60); F.pos.set(...at);
    e.leaveThrough(def); const cams = []; const ok = await until(() => { skip(); return e.activeLevelId === to && e.levelPlaced && !e.cutscenePlayer.isPlaying(); }, 45000);
    const t0 = performance.now(); let last = null;
    while (performance.now() - t0 < 3000) { skip(); const c = e.rendererManager.camera.position; cams.push([Math.round(performance.now() - t0), last ? +c.distanceTo(last).toFixed(1) : 0, +c.distanceTo(F.pos).toFixed(1)]); last = c.clone(); await new Promise((r) => requestAnimationFrame(r)); }
    const row = { at, ok, level: e.activeLevelId, mode: e.controlModes.getActiveModeId(), pos: F.pos.toArray().map((v) => +v.toFixed(1)), state: F.state, inLevel: F.inLevel?.(F.pos), noFly: F.noFly, ground: e.groundBelow(F.pos, 400), camLeap: Math.max(...cams.map((c) => c[1])), camAway: Math.max(...cams.map((c) => c[2])) };
    // land and get off with the real keys, 25 s at most
    const key = async (k, ms = 120) => { e.input.pressVirtualKey(k); await z(ms); e.input.releaseVirtualKey(k); };
    row.off = await until(() => { if (!row.t || performance.now() - row.t > 1500) { row.t = performance.now(); void key('KeyE'); } if (F.state === 'air') e.input.pressVirtualKey('ControlLeft'); return e.controlModes.getActiveModeId() === 'on_foot'; }, 25000);
    e.input.releaseVirtualKey('ControlLeft'); row.end = [F.state, ...F.pos.toArray().map((v) => +v.toFixed(1))]; delete row.t; out.push(row);
  }
  return out;
};
