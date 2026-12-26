// One person of a scene, picture by picture, against the original's own data: every sudden change of height or place that is not a camera cut.
//   await __bodyTrace('381_1_1', 'Rynn', { rate: 60, from: 0, to: 999, min: 0.02 })
//   -> { cuts, rows: [[t, 'up'|'side'|'turn', m, clip, clip time, key index, lift, 'cut' | '']], heights: every 0.5 s [t, root y, hip y, lowest joint y, lift, clip] }
window.__bodyTrace = async (id, name, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), rate = o.rate ?? 60, min = o.min ?? 0.02;
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(60); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 300 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
  const tr = c.activeTrack; if (!tr) return 'not played';
  e.setPaused(true); const draw = e.render; e.render = () => {}; const cam = e.rendererManager.camera, rows = [], heights = [], cuts = [], was = []; let n = 0, a = null, bones = [], camAt = null, camQ = null, half = -1;
  try {
    while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.to ?? 1e9) - 0.02) {
      c.update(1 / rate); if (++n % 60 === 0) await sleep(0); if (c.activeTrack !== tr || !c.actors) break; const t = c.activeElapsed;
      const cut = camAt && (cam.position.distanceTo(camAt) > 0.6 || cam.quaternion.angleTo(camQ) > 0.2); camAt = cam.position.clone(); camQ = cam.quaternion.clone(); if (cut) cuts.push(+t.toFixed(3));
      if (!a) { a = c.actors.actors.find((x) => x.data.name === name); if (!a) continue; a.root.traverse((b) => { if (b.isBone) bones.push(b); }); }
      a.root.updateMatrixWorld(true); const p = bones.map((b) => b.getWorldPosition(new V())), low = Math.min(...p.map((q) => q.y)), hip = p[0];
      // how the middle joint of all moved: a limb that swings does not count, the whole body does
      const now = { p, low, hip, t }; was.push(now); if (was.length > 3) was.shift();
      if (Math.floor(t * 2) !== half) { half = Math.floor(t * 2); heights.push([+t.toFixed(2), +a.root.position.y.toFixed(2), +hip.y.toFixed(2), +low.toFixed(2), +(a.lift ?? 0).toFixed(3), a.body?.getClip().name, a.root.visible]); }
      if (was.length < 3 || t < (o.from ?? 0)) continue;
      const med = (f) => { const v = p.map((_, i) => f(i)).sort((x, y) => x - y); return v[v.length >> 1]; }, dy = med((i) => (was[2].p[i].y - was[1].p[i].y) - (was[1].p[i].y - was[0].p[i].y)), dx = med((i) => Math.hypot((was[2].p[i].x - 2 * was[1].p[i].x + was[0].p[i].x), (was[2].p[i].z - 2 * was[1].p[i].z + was[0].p[i].z)));
      const s = [a.body?.getClip().name, +(a.body?.time ?? 0).toFixed(3), a.keyIndex, +(a.lift ?? 0).toFixed(3), cut ? 'cut' : cuts.at(-1) > t - 2.5 / rate ? 'after cut' : ''];
      if (Math.abs(dy) > min) rows.push([+t.toFixed(3), 'up', +dy.toFixed(3), ...s]); if (dx > min * 1.5) rows.push([+t.toFixed(3), 'side', +dx.toFixed(3), ...s]);
    }
  } finally { e.render = draw; delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(60); } }
  return { cuts, rows, heights };
};
