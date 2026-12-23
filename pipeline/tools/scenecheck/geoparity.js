// Geometry parity over a scene (testing guide 19vv): every step, a grid of camera rays is cast against what the
// engine draws and against the original level objects (zz_origtris_*.json from origtris.py). An original object
// hit clearly nearer than the engine's first drawn surface is geometry we do not draw ("some stairs are missing").
// Uses the pause method (window.__sceneHold, cutscene update wrapped by headcheck.js or here).
// Usage in the page: await __geoParity('levels/ruined_village/cutscenes/1054_book_1b.json',
//                                       '/export/zz_origtris_temple.json', {from:0, to:12.8, step:0.5})
window.__geoParity = async function (scene, trisUrl, opt = {}) {
  const T = await import('/node_modules/.vite/deps/three.js');
  const e = window.__engine, c = e.cutscenePlayer;
  const from = opt.from ?? 0, to = opt.to ?? 30, step = opt.step ?? 0.5, nx = opt.nx ?? 16, ny = opt.ny ?? 12;
  if (!c.__holdWrapped) {
    const orig = c.update.bind(c);
    c.update = (dt) => orig(window.__sceneHold != null && c.activeElapsed >= window.__sceneHold ? 0 : dt);
    c.__holdWrapped = true;
  }
  const objs = await (await fetch(trisUrl)).json();
  // The scene's own show / hide events apply to the original objects too (an actor hidden at 5.1 s is not missing
  // after it): object index -> [[time, visible], ...].
  const sceneDoc = await (await fetch('/export/' + scene)).json();
  const shows = new Map();
  for (const a of sceneDoc.actors || []) {
    if (a.object == null) continue;
    if (a.keys && a.keys.length) { shows.set(a.object, [[-1, false]]); continue; }  // moved by the scene: not at its level place
    const ev = (a.events || []).filter((x) => typeof x.visible === 'boolean').map((x) => [x.time, x.visible]);
    if (ev.length) shows.set(a.object, ev.sort((p, q) => p[0] - q[0]));
  }
  const shownAt = (index, t) => {
    const ev = shows.get(index);
    if (!ev) return true;
    let v = true;
    for (const [time, vis] of ev) if (time <= t) v = vis;
    return v;
  };
  const group = new T.Group();
  // One-sided faces count only from the front, as the original draws them; double-sided polygons from both sides.
  for (const o of objs) {
    for (const [list, side] of [[o.tris, T.FrontSide], [o.double || [], T.DoubleSide]]) {
      if (!list.length) continue;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(list, 3));
      const m = new T.Mesh(g, new T.MeshBasicMaterial({ side }));
      m.userData = o;
      group.add(m);
    }
  }
  group.updateMatrixWorld(true);
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  window.__sceneHold = from;
  e.playSceneChain(scene);
  let t0 = performance.now();
  await new Promise((r) => setTimeout(r, 300));
  while (!c.isPlaying() && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 30));
  // A scene with a "next" plays on into it: stop at the first frame of another scene.
  const trackId = () => (c.activeTrack && c.activeTrack.id) || (c.current && c.current.id) || null;
  const first = trackId();
  const rc = new T.Raycaster();
  const miss = {};
  let rays = 0;
  for (let t = from; t <= to + 1e-6; t += step) {
    window.__sceneHold = t;
    t0 = performance.now();
    while (c.isPlaying() && c.activeElapsed < t - 0.02 && performance.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 16));
    if (!c.isPlaying() || trackId() !== first) break;
    await new Promise((r) => requestAnimationFrame(r));
    const meshes = [];
    e.rendererManager.scene.traverse((o) => { if (o.isMesh && !o.isSprite && !o.isSkinnedMesh && shown(o)) meshes.push(o); });
    const cam = c.camera || e.rendererManager.camera;
    cam.updateMatrixWorld();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      rc.setFromCamera({ x: -0.95 + i * (1.9 / (nx - 1)), y: -0.95 + j * (1.9 / (ny - 1)) }, cam);
      rc.far = 120;
      rays++;
      const h = rc.intersectObjects(meshes, false)[0];
      const tNow = c.activeElapsed;
      const g = rc.intersectObjects(group.children, false).find((x) => shownAt(x.object.userData.index, tNow));
      if (g && g.distance < (h ? h.distance : 120) - 0.3) {
        const k = g.object.userData.index + ' ' + g.object.userData.name;
        (miss[k] ||= { rays: 0, times: [] }).rays++;
        const tt = +c.activeElapsed.toFixed(2);
        if (!miss[k].times.includes(tt)) miss[k].times.push(tt);
      }
    }
  }
  window.__sceneHold = null;
  // One ray on an edge is noise; an object missing over several rays is a finding.
  const findings = Object.entries(miss).filter(([, v]) => v.rays >= (opt.minRays ?? 3));
  window.__geoParityOut = { scene, rays, findings, all: miss };
  return { rays, findings: findings.map(([k, v]) => [k, v.rays, v.times.slice(0, 10)]) };
};
