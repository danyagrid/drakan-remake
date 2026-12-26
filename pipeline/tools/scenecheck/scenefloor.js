// The floor under one figure and the lowest point of his body through part of a scene: await __sceneFloor('1_9_1', 'Hueges Y1', 70.6, 71) -> [time, clip, key height + clip travel, floor below, shown root, lowest skin over the floor, lift]
window.__sceneFloor = async (id, name, from, to, rate = 144, every = 1) => {
  const e = window.__engine, c = e.cutscenePlayer, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), rows = [];
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
  const tr = c.activeTrack; if (!tr) return 'not played'; e.setPaused(true); const draw = e.render; e.render = () => {}; let n = 0; const A = c.actors, r3 = (x) => (x === null ? null : +x.toFixed(3));
  try {
    while (c.activeTrack === tr && c.activeElapsed < to) {
      c.update(1 / rate); if (++n % 150 === 0) await sleep(0); const t = c.activeElapsed; if (t < from || n % every) continue;
      const a = A.actors.find((x) => x.data.name === name), p = a.root.position, k = a.data.keys, k0 = k[a.keyIndex], k1 = k[Math.min(a.keyIndex + 1, k.length - 1)], u = k1 === k0 || k1.curve === 'cut' ? 0 : (t - k0.time) / (k1.time - k0.time), key = k0.position[1] + (k1.position[1] - k0.position[1]) * u;
      const floor = A.floorAt(p.x, key + 0.8, p.z), under = A.floorAt(p.x, p.y + 0.3, p.z); a.root.updateMatrixWorld(true); let low = null; a.root.traverse((o) => { if (!o.isSkinnedMesh) return; const v = o.geometry.attributes.position, q = p.clone(); for (let i = 0; i < v.count; i += 5) { o.getVertexPosition(i, q).applyMatrix4(o.matrixWorld); if (low === null || q.y < low) low = q.y; } });
      rows.push([r3(t), a.body?.getClip().name, r3(key + a.drift.y), r3(floor), r3(p.y), low === null || under === null ? null : r3(low - under), r3(a.lift)]);
    }
  } finally { e.render = draw; delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(50); } }
  return rows;
};
