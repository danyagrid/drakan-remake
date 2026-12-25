// Every frame of a scene: how high one actor's lowest skin point is over the ground, cuts included (sceneheight.js leaves the frames at
// a cut out, and missed a hop there). Private clock, no pictures.
//   await __feetAbove(id, 'Rynn', { fps: 60, from, until }) -> { cuts, spells: [[from, to, most m over the ground, clip]], steps: [[t, change in one frame, cut?, clip]] }
window.__feetAbove = async (id, who, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, dt = 1 / (o.fps ?? 60), V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(100); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(50);
  const tr = c.activeTrack; if (!tr) return 'not played';
  e.setPaused(true); e.render = () => {};
  const cuts = []; for (let i = 1; i < tr.keyframes.length; i++) if (tr.keyframes[i].time - tr.keyframes[i - 1].time < 0.005) cuts.push(+tr.keyframes[i].time.toFixed(2));
  const spells = [], steps = [], v = new V(); let cur = null, was = null, n = 0; const all = [];
  const lowest = (root) => { let low = 1e9, x = 0, z = 0; root.updateMatrixWorld(true); root.traverse((m) => { if (!m.isSkinnedMesh || !m.visible) return; m.skeleton.update(); const k = m.geometry.attributes.position.count; for (let i = 0; i < k; i += 4) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < low) { low = v.y; x = v.x; z = v.z; } } }); return [low, x, z]; };
  try {
    while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.until ?? 1e9) - 0.1) {
      c.update(dt); if (++n % 40 === 0) await sleep(0);
      const t = c.activeElapsed; if (t < (o.from ?? 0)) continue;
      const a = c.actors.actors.find((x) => x.data.name === who); if (!a?.root?.visible) { was = null; continue; }
      const [low, x, z] = lowest(a.root), hit = { hit: false, distance: 0, point: new V(), normal: new V() }; e.collisionWorld.raycast(new V(x, low + 1.2, z), new V(0, -1, 0), 6, hit);
      const clip = a.body?.getClip().name ?? '', over = hit.hit ? low - hit.point.y : null, cut = cuts.some((k) => Math.abs(k - t) <= dt * 1.5);
      all.push([+t.toFixed(3), over === null ? null : +over.toFixed(3), +low.toFixed(3), clip]);
      if (was !== null && Math.abs(low - was) > (o.step ?? 0.06)) steps.push([+t.toFixed(2), +(low - was).toFixed(2), cut, clip]);
      was = low;
      if (over !== null && over > (o.over ?? 0.1)) { if (!cur) spells.push(cur = [+t.toFixed(2), 0, 0, clip]); cur[1] = +t.toFixed(2); if (over > cur[2]) cur[2] = +over.toFixed(2); } else cur = null;
    }
  } finally { delete e.render; e.setPaused(false); for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(100); } }
  window.__feet = all; return { cuts, spells, steps };
};
