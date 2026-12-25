// One actor against another through part of a scene (carried people): await __pair('964_1_2a','Wartock Plate1','Fvillager1',30.7,34.6)
// -> per frame [t, holder's root y, his hip y, her root y, her hip y, her hip relative to his hip in his heading x y z]
window.__pair = async (id, A, B, from, to, fps = 30) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), dt = 1 / fps;
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(100); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(50);
  const tr = c.activeTrack; if (!tr) return 'not played'; const rows = [], real = e.render; e.setPaused(true); e.render = () => {}; let n = 0;
  try {
    while (c.activeTrack === tr && c.activeElapsed < to) {
      c.update(dt); if (++n % 60 === 0) await sleep(0); if (c.activeElapsed < from) continue;
      const f = [A, B].map((w) => { const a = c.actors.actors.find((x) => x.data.name === w); let b = null; a.root.updateWorldMatrix(true, true); a.root.traverse((x) => { if (x.isBone && !b) b = x; }); return [a, b.getWorldPosition(new V()), a.body?.time]; });
      const q = f[0][0].root.quaternion.clone().invert(), r = f[1][1].clone().sub(f[0][1]).applyQuaternion(q);
      rows.push([c.activeElapsed, f[0][0].root.position.y, f[0][1].y, f[1][0].root.position.y, f[1][1].y, r.x, r.y, r.z, f[0][2], f[1][2]].map((x) => +(x ?? 0).toFixed(3)));
    }
  } finally { e.render = real; delete e.render; e.setPaused(false); for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(100); } }
  return rows;
};
