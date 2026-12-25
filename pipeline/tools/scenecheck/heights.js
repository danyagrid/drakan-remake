// Every person of a scene who stands, every frame: quick rises and drops of the lowest skin point while the camera does not cut.
//   await __heights(id, { fps: 30, move: 0.05, within: 0.25, level }) -> { cutsLeftOut, people: { name: [[from, to, m, clip before > clip after]] } }
window.__heights = async (id, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, dt = 1 / (o.fps ?? 30), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(60); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(50);
  const tr = c.activeTrack; if (!tr) return 'not played';
  const V = e._playerPos.constructor, v = new V(), cam = e.rendererManager.camera, was = cam.position.clone(), look = cam.quaternion.clone(), S = new Map(); let shot = 0, n = 0;
  e.setPaused(true); e.render = () => {};
  const low = (root) => { let l = 1e9; root.updateMatrixWorld(true); root.traverse((m) => { if (!m.isSkinnedMesh || !m.visible) return; m.skeleton.update(); const k = m.geometry.attributes.position.count; for (let i = 0; i < k; i += 5) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < l) l = v.y; } }); return l; };
  const hit = { hit: false, distance: 0, point: new V(), normal: new V() }, down = new V(0, -1, 0);
  const floor = (x, y, z) => { hit.hit = false; e.collisionWorld.raycast(new V(x, y + 1, z), down, 6, hit); return hit.hit ? hit.point.y : null; };
  try {
    while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.until ?? 1e9) - 0.05) {
      c.update(dt); if (++n % 30 === 0) await sleep(0);
      if (cam.position.distanceTo(was) > 1 || Math.abs(cam.quaternion.dot(look)) < 0.98) shot++; was.copy(cam.position); look.copy(cam.quaternion);
      for (const a of c.actors.actors) { if (!a.root?.visible || !a.standFoot || a.heldBy || !a.body) continue; const p = a.root.position, l = low(a.root), f = floor(p.x, l, p.z); if (f === null) continue; if (!S.has(a)) S.set(a, []); S.get(a).push([c.activeElapsed, l - f, shot, a.body.getClip().name, p.x, p.z]); }
    }
  } finally { delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(60); } }
  const people = {}, within = o.within ?? 0.25, move = o.move ?? 0.05;
  for (const [a, r] of S) {
    const out = [];
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length && r[j][0] - r[i][0] <= within && r[j][2] === r[i][2]; j++) {
      const m = r[j][1] - r[i][1], calm = r.slice(Math.max(0, i - 4), i + 1).every((x) => Math.abs(x[1] - r[i][1]) < 0.03) && r.slice(j, j + 5).every((x) => Math.abs(x[1] - r[j][1]) < 0.03);
      if (Math.abs(m) >= move && calm && Math.hypot(r[j][4] - r[i][4], r[j][5] - r[i][5]) < 0.15) { out.push([+r[i][0].toFixed(2), +r[j][0].toFixed(2), +m.toFixed(2), r[i][3] + (r[i][3] === r[j][3] ? '' : '>' + r[j][3])]); i = j; break; }
    }
    if (out.length) people[a.data.name] = out.slice(0, 8);
  }
  return people;
};
window.__heightsAll = async (o = {}) => { const e = window.__engine, res = window.__hAll = {}; const all = (await fetch(`/export/levels/${e.activeLevelId}/level.json`).then((r) => r.json())).extras.cutscenes.filter((s) => s.hasCamera && s.used).map((s) => s.id); for (const id of o.only ?? all) { const r = await window.__heights(id, o); if (typeof r === 'string' || Object.keys(r).length) res[id] = r; } window.__hDone = true; return res; };
