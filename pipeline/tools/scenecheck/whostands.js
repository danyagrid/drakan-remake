// Who stands in the picture of a scene at a moment, and where each one's head is: await __whoStands('381_1_1', 57) -> [name, model, clip, x in the picture, metres away, head over his feet m, head bone scale, meshes [name, visible, triangles]]
window.__whoStands = async (id, at) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
  e.setPaused(true); e.render = () => {}; const rows = []; let n = 0;
  try { while (c.activeElapsed < at) { c.update(1 / 30); if (++n % 60 === 0) await sleep(0); } const cam = e.rendererManager.camera; cam.updateMatrixWorld();
    for (const a of c.actors.actors) { if (!a.root?.visible) continue; a.root.updateWorldMatrix(true, true); const q = a.root.getWorldPosition(new V()).setY(a.root.position.y + 1).applyMatrix4(cam.matrixWorldInverse); if (q.z > 0 || q.z < -40) continue; let head = null; const m = [];
      a.root.traverse((o) => { if (o.isBone && /head/i.test(o.name) && !/hair/i.test(o.name)) head ??= o; if (o.isMesh) { const p = o.geometry.getAttribute('position'), idx = o.geometry.index, si = o.geometry.getAttribute('skinIndex'); let hv = 0; if (si && o.skeleton && head) { const k = o.skeleton.bones.indexOf(head); for (let i = 0; i < si.count; i++) if (si.getX(i) === k) hv++; } m.push([o.name.slice(0, 14), o.visible, (idx ? idx.count : p.count) / 3, o.geometry.drawRange.count === Infinity ? 'all' : o.geometry.drawRange.count, 'head verts ' + hv, o.material?.name ?? '', o.material?.visible, o.material?.opacity]); } });
      rows.push([a.data.name, a.data.model.split('/').pop(), a.body?.getClip().name ?? '', +(q.x / -q.z).toFixed(2), +(-q.z).toFixed(1), head ? +(head.getWorldPosition(new V()).y - a.root.position.y).toFixed(2) : 'no head', head ? head.scale.x : 0, /artok/.test(a.data.name) ? m : m.length]); }
  } finally { delete e.render; e.setPaused(false); c.skip(); }
  return rows;
};
