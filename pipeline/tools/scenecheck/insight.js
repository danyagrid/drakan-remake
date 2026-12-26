// Can a body vanish while it is on the screen? The renderer leaves out what lies outside the picture, going by a sphere round each body. The owner, 25 Dec 2026: "in grotto
// dragons disappear randomly, before and after dying". Compares, for every creature and in all of its clips, that sphere with where its joints really are.
//   await __inSight({ seconds: 40 }) -> { bodies, bad: [[id, clip, how far a joint is outside its sphere (m), sphere radius]], hidden: [...] }
window.__inSight = async (o = {}) => {
  const e = window.__engine, A = e.animationSystem, V = e._playerPos.constructor, t0 = performance.now(), worst = new Map(), z = (ms) => new Promise((r) => setTimeout(r, ms)), p = new V(), c = new V(); let bodies = 0;
  const roots = [...e.enemyManager.enemies.map((x) => [x.id, x.root]), ...e.enemyDragons.getFlyers().map((x) => [x.id, x.root])];
  // as the game meets them: every one is drawn at least once
  const cam = e.rendererManager.camera, R = e.rendererManager.renderer, S = e.rendererManager.scene; for (const [, r] of roots) { r.updateMatrixWorld(true); }
  for (const [id, root] of roots) {
    if ((performance.now() - t0) / 1000 > (o.seconds ?? 40)) break; const a = A.actors.get(id); if (!a?.mixer) continue; const meshes = [], joints = []; root.traverse((m) => { if (m.isSkinnedMesh) meshes.push(m); if (/^j_\d+_/.test(m.name) && !/weapon|sheath/i.test(m.name)) joints.push(m); }); if (!meshes.length) continue; bodies++;
    for (const m of meshes) if (m.frustumCulled && !m.boundingSphere) m.computeBoundingSphere(); // what the renderer does when it first draws it
    for (const clip of a.rawClips.values()) { const act = a.mixer.clipAction(clip); a.mixer.stopAllAction(); act.reset().play();
      for (const u of [0, 0.35, 0.7, 0.98]) { act.time = clip.duration * u; a.mixer.update(0); root.updateMatrixWorld(true);
        for (const m of meshes) { if (!m.frustumCulled) continue; const s = m.boundingSphere, k = m.matrixWorld.getMaxScaleOnAxis(); c.copy(s.center).applyMatrix4(m.matrixWorld); let out = 0; for (const j of joints) out = Math.max(out, j.getWorldPosition(p).distanceTo(c) - s.radius * k); const was = worst.get(id); if (!(out <= 0.05) && (!was || !(out <= was[2]))) worst.set(id, [id, clip.name, +out.toFixed(2), +(s.radius * k).toFixed(2)]); } } act.stop(); }
    a.activeMixerAction?.play(); await z(0);
  }
  return { bodies, bad: [...worst.values()].sort((a, b) => b[2] - a[2]).slice(0, 40), many: worst.size };
};
