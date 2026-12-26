// One figure, picture by picture, round a moment of a scene: await __sceneTrace('120_8_0a', 'Rynn', 20.75) -> rows [time, clip, clip time, key, root xyz, hip xyz]
window.__sceneTrace = async (id, name, at, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), rate = o.rate ?? 144, span = o.span ?? 0.035, rows = [];
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
  const tr = c.activeTrack; if (!tr) return 'not played';
  e.setPaused(true); const draw = e.render; e.render = () => {}; let n = 0, hip = null, a = null; const f = (v) => v.toArray().map((x) => +x.toFixed(3));
  try {
    while (c.activeTrack === tr && c.activeElapsed < at + span) {
      c.update(1 / rate); if (++n % 150 === 0) await sleep(0); const t = c.activeElapsed; if (t < at - span) continue;
      a = a ?? c.actors.actors.find((x) => x.data.name === name); if (!a) return 'nobody'; if (!hip) a.root.traverse((b) => { if (b.isBone && !hip) hip = b; });
      a.root.updateWorldMatrix(true, true); const k = a.body.current ?? a.body.action ?? a.body.playing;
      rows.push([+t.toFixed(3), a.body.getClipName?.() ?? '', +(a.body.getTime?.() ?? k?.time ?? -1).toFixed(3), a.keyIndex, f(a.root.position), f(new V().setFromMatrixPosition(hip.matrixWorld)), a.root.visible]);
    }
  } finally { e.render = draw; delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(50); } }
  const d = c.activeTrack ?? tr, who = d.actors?.find((x) => x.name === name); return { rows, near: Object.fromEntries(Object.entries(who ?? {}).filter(([k, v]) => k !== 'keys' && Array.isArray(v)).map(([k, v]) => [k, v.filter((x) => Math.abs((x.time ?? x.start ?? 1e9) - at) < 3)])) };
};
