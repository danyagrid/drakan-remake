// Every person of a scene, every frame: how high the lowest skin point is over what lies below (the level's collision and the scene's own
// props, such as a ship's deck), and which clips start over. feetabove.js looks at one actor, and only at the level's collision.
//   await __everyone(id, { fps: 30, from, until }) -> { name: { above: [[from, to, most m, clip]], below: [...], steps: [[t, m in one frame, clip]], again: [[clip, seconds, rounds]] } }
// "replayed": clips that ran on or started over while they gave way to the next one (must be empty: they stand still, 19zzz).
// "again": a clip that ran for more than one round, with how often it started over. Whether that is right, the scene's data says.
window.__everyone = async (id, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, dt = 1 / (o.fps ?? 30), V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(100); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(50);
  const tr = c.activeTrack; if (!tr) return 'not played';
  e.setPaused(true); e.render = () => {};
  const T = window.__T ?? (window.__T = (await import('/node_modules/.vite/deps/three.js').catch(() => null)));
  const cuts = []; for (let i = 1; i < tr.keyframes.length; i++) if (tr.keyframes[i].time - tr.keyframes[i - 1].time < 0.005) cuts.push(tr.keyframes[i].time);
  const res = {}, mem = {}, v = new V(); let n = 0;
  const lowest = (root) => { let low = 1e9, x = 0, z = 0; root.updateMatrixWorld(true); root.traverse((m) => { if (!m.isSkinnedMesh || !m.visible) return; m.skeleton.update(); const k = m.geometry.attributes.position.count; for (let i = 0; i < k; i += 5) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < low) { low = v.y; x = v.x; z = v.z; } } }); return [low, x, z]; };
  const props = () => c.actors.actors.filter((a) => a.root?.visible && !(a.standFoot > 0) && !a.heldBy).map((a) => a.root);
  const floor = (x, y, z) => {
    const hit = { hit: false, distance: 0, point: new V(), normal: new V() }; e.collisionWorld.raycast(new V(x, y, z), new V(0, -1, 0), 8, hit);
    let g = hit.hit ? hit.point.y : null;
    if (T) { const r = new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(0, -1, 0), 0, 8); for (const p of props()) for (const h of r.intersectObject(p, true)) if (g === null || h.point.y > g) g = h.point.y; }
    return g;
  };
  const spell = (list, key, m, on, t, amount, clip) => { if (!on) { m[key] = null; return; } if (!m[key]) list.push(m[key] = [+t.toFixed(2), 0, 0, clip]); m[key][1] = +t.toFixed(2); if (Math.abs(amount) > Math.abs(m[key][2])) m[key][2] = +amount.toFixed(2); };
  try {
    while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.until ?? 1e9) - 0.1) {
      c.update(dt); c.camera.updateMatrixWorld(true); if (++n % 20 === 0) await sleep(0);
      const t = c.activeElapsed; if (t < (o.from ?? 0)) continue;
      const cut = cuts.some((k) => Math.abs(k - t) <= dt * 1.5);
      for (const a of c.actors?.actors ?? []) {
        if (!(a.standFoot > 0) || (o.who && !o.who.test(a.data.name))) continue;
        const name = a.data.name, m = mem[name] ?? (mem[name] = {}), r = res[name] ?? (res[name] = { above: [], below: [], steps: [], again: [], replayed: [] });
        if (!a.root?.visible) { m.low = undefined; continue; }
        const clip = a.body?.getClip().name ?? '-', time = a.body?.time ?? 0;
        if (clip !== m.clip) { m.clip = clip; m.round = null; } else if (time < m.time - 0.05) { if (!m.round) r.again.push(m.round = [clip, +t.toFixed(2), 0]); m.round[2] += 1; }
        m.time = time;
        const old = (m.old ??= new Map());
        for (const [k, x] of a.actions) {
          if (x === a.body || x.getEffectiveWeight() < 0.02 || !x.isScheduled() || (a.channelOf.get(x) ?? 0) !== 0) { old.delete(k); continue; }
          if (old.has(k) && Math.abs(old.get(k) - x.time) > 1e-4 && !r.replayed.some((y) => y[0] === k && t - y[1] < 3)) r.replayed.push([k, +t.toFixed(2)]);
          old.set(k, x.time);
        }
        const cam = c.camera, at = v.copy(a.root.position).project(cam);
        const seen = Math.abs(at.x) < 1.25 && Math.abs(at.y) < 1.4 && at.z < 1 && cam.position.distanceTo(a.root.position) < (o.near ?? 60);
        if (!seen && !o.unseen) { m.low = undefined; continue; } // off the picture: o.unseen lists it too
        const [low, x, z] = lowest(a.root), g = floor(x, low + 1.2, z), over = g === null ? 0 : low - g;
        spell(r.above, 'up', m, over > (o.over ?? 0.12), t, over, clip); spell(r.below, 'dn', m, over < -(o.under ?? 0.2), t, over, clip);
        if (m.low !== undefined && Math.abs(low - m.low) > (o.step ?? 0.1) && !cut) r.steps.push([+t.toFixed(2), +(low - m.low).toFixed(2), clip]);
        m.low = low;
      }
    }
  } finally { delete e.render; e.setPaused(false); for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(100); } }
  for (const r of Object.values(res)) for (const k of Object.keys(r)) if (!r[k].length || (k === 'again' && !o.again)) delete r[k];
  return { three: !!T, ...res };
};
