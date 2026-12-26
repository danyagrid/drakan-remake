// Close-ups of the level's creatures as they stand, brightened: is somebody without a head, in the ground, in the air or in the T pose?
// await __portraits({ from: 0, to: 12, near: 3.2, wait: 1500 }) -> [{ sheet }, rows]; nearest to where she stands first. Needs goto.js, --draw 1.
window.__portraits = async (o = {}) => {
  const e = window.__engine, z = (m) => new Promise((r) => setTimeout(r, m)); for (let i = 0; i < 100 && !e.levelPlaced; i++) await z(100);
  for (let i = 0; i < 40; i++) { if (e.cutscenePlayer.isPlaying()) e.cutscenePlayer.skip(); await z(60); }
  e.combatSystem.invulnerable = true; await z(o.wait ?? 1500); const her = e._playerPos.clone(), cam = e.rendererManager.camera, V = cam.position.constructor;
  const all = [...(e.enemyManager.actors ?? e.enemyManager.enemies)].map((a) => ({ a, r: a.root ?? a.group })).filter((q) => q.r).sort((p, q) => p.r.position.distanceTo(her) - q.r.position.distanceTo(her)).slice(o.from ?? 0, o.to ?? 12);
  const cv = document.createElement('canvas'), cols = 4, w = 400, h = 300; cv.width = cols * w; cv.height = Math.ceil(all.length / cols) * h; const x = cv.getContext('2d'), rows = []; x.font = '13px sans-serif';
  const sun = e.rendererManager.scene.children.filter((l) => l.isLight), keep = sun.map((l) => l.intensity);
  all.forEach(({ a, r }, i) => {
    const vis = r.visible; r.visible = true; r.updateWorldMatrix(true, true); const p = r.position, f = new V(0, 0, 1).applyQuaternion(r.quaternion); let head = null; r.traverse((b) => { if (b.isBone && /head/i.test(b.name)) head ??= b.getWorldPosition(new V()); });
    if (head) { f.subVectors(head, p).setY(0); if (f.length() < 0.15) f.set(0, 0, -1).applyQuaternion(r.quaternion); f.normalize(); }
    const n = o.near ?? 3.2; cam.position.copy(p).addScaledVector(f, n).add(new V(f.z * 1.4, 1.7, -f.x * 1.4)); cam.lookAt(p.x, p.y + 1, p.z); cam.updateMatrixWorld(true); e.rendererManager.render(e.rendererManager.scene);
    x.filter = 'brightness(2.6)'; x.drawImage(e.rendererManager.renderer.domElement, (i % cols) * w, Math.floor(i / cols) * h, w, h); x.filter = 'none'; x.fillStyle = '#ff0'; const id = a.def?.id ?? a.id ?? '?'; x.fillText(`${id}${vis ? '' : ' (hidden)'}`, (i % cols) * w + 4, Math.floor(i / cols) * h + 14);
    const g = { hit: false, distance: 0, point: new V(), normal: new V() }; e.collisionWorld.raycast(p.clone().setY(p.y + 1), new V(0, -1, 0), 20, g); rows.push([id, vis, p.toArray().map((q) => +q.toFixed(1)), 'over floor', g.hit ? +(p.y - g.point.y).toFixed(2) : null, +p.distanceTo(her).toFixed(0)]); r.visible = vis;
  });
  return [{ sheet: cv.toDataURL('image/jpeg', .85) }, rows];
};
