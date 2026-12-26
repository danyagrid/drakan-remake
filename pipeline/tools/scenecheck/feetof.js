// What the feet of a scene clip do in the model's own space: await __feetOf('381_1_1', 'Huege Y1', '1_1u') -> [time, per foot joint: height, x and z speed (m/s)], root bone place
window.__feetOf = async (id, name, clip) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
  e.setPaused(true); const a = c.actors.actors.find((x) => x.data.name === name), rows = []; const M = a.mixer.constructor, cl = a.actions.get(clip).getClip(), m = new M(a.root), act = m.clipAction(cl); a.mixer.stopAllAction(); act.play();
  const feet = []; a.root.traverse((b) => { if (b.isBone && /foot|toe|ankle|heel|hoof/i.test(b.name)) feet.push(b); }); let was = null; const N = 24, dt = cl.duration / N, inv = a.root.matrixWorld.clone();
  for (let i = 0; i <= N; i++) { m.setTime(Math.min(i * dt, cl.duration - 1e-4)); a.root.updateMatrixWorld(true); inv.copy(a.root.matrixWorld).invert(); const p = feet.map((f) => f.getWorldPosition(new V()).applyMatrix4(inv)); if (was) rows.push([+(i * dt).toFixed(2), ...p.map((q, n) => [q.y.toFixed(2), ((q.x - was[n].x) / dt).toFixed(1), ((q.z - was[n].z) / dt).toFixed(1)].join(' ')), 'root ' + a.rootBone.position.toArray().map((x) => x.toFixed(2)).join(' ')]); was = p; }
  const out = { names: feet.map((f) => f.name), duration: cl.duration, scale: a.root.scale.x, keys: a.data.keys.slice(0, 7), clips: a.data.clips.map((x) => [x.time, x.clip, x.speed]), rows }; e.setPaused(false); c.skip(); return out;
};
