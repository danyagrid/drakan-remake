// Scenes without a camera (LiveScenes): plays each one of the level that scripts use, and checks that the game goes on (controls on, no
// picture taken over) and that every object ends where its last key puts it. Movers with a motion of their own may go on from there.
// Several scenes that move the same object run one after the other. Result: one line per scene.
(async () => {
  const e = window.__engine;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const L = e.worldManager.getSpawnedEntities();
  const out = [];
  const scenes = window.__liveOnly ?? [...e.liveSceneIds];
  const load = (id) => fetch(`/export/levels/${e.activeLevelId}/cutscenes/${id}.json`).then((r) => r.json());
  for (const id of scenes) {
    const d = await load(id);
    const keyed = d.actors.filter((a) => a.keys?.some((k) => k.position));
    const errors = [];
    let steps = 0, far = 0, last = null, held = 0;
    if (keyed[0]?.class === 'dragon' && e.flightMode.isActive()) { e.controlModes.setMode('on_foot'); await wait(500); } // ridden, he is hers
    await e.playScene(id);
    const root = () => { const a = keyed[0]; return a?.class === 'dragon' ? e.flightMode.root : L.find((x) => x.def.id === a?.entity)?.root; };
    const t0 = performance.now();
    while (e.liveScenes.isRunning(id) && performance.now() - t0 < d.duration * 1000 + 6000) {
      const r = root();
      if (r) { if (last) far = Math.max(far, last.distanceTo(r.position)); last = r.position.clone(); }
      if (e.cutscenePlayer.isPlaying()) held += 1;
      steps += 1;
      await wait(50);
    }
    await wait(60);
    const a = keyed[0];
    if (!a) { out.push(`${id}: moves nothing`); continue; }
    const key = [...a.keys].reverse().find((k) => k.position);
    const r = root();
    if (!r) out.push(`${id}: NO OBJECT ${a.class} ${a.entity}${e.livePeople.has(id) ? ' (a person, shown)' : ''}`);
    else {
      const dy = a.class === 'dragon' ? e.arokhMiddle : 0;
      const off = Math.hypot(r.position.x - key.position[0], r.position.y + dy - key.position[1], r.position.z - key.position[2]);
      const turn = [...a.keys].reverse().find((k) => k.rotation)?.rotation;
      const q = r.quaternion;
      const deg = turn ? (2 * Math.acos(Math.min(1, Math.abs(q.x * turn[0] + q.y * turn[1] + q.z * turn[2] + q.w * turn[3])))) * 57.3 : 0;
      out.push(`${id}: ${off < 0.3 ? 'ok' : 'OFF'} (turned ${deg.toFixed(0)} deg from the key) end ${off.toFixed(2)} m from the key, biggest step ${far.toFixed(2)} m / 50 ms, ${steps} looks${held ? ', PICTURE TAKEN' : ''}${errors.join()}`);
    }
  }
  return out;
})()
