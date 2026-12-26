// What is it that the camera sees at a place of the picture? For "why is that blue?".
//   __whatis([{ at: [x,y,z], look: [x,y,z], px: [0.5, 0.8] }]) -> per view every surface along that line: distance, object names up the tree, material, colour; plus the fog and tints of the level.
window.__whatis = (views) => {
  const e = window.__engine, m = e.rendererManager, cam = m.camera, V = e.onFootMode.feetPos.constructor, scene = m.scene, out = [];
  for (const v of views) {
    const o = new V(...v.at), f = new V(...v.look).sub(o).normalize(), r = new V().crossVectors(f, new V(0, 1, 0)).normalize(), u = new V().crossVectors(r, f), [px, py] = v.px ?? [0.5, 0.5];
    const h = Math.tan((cam.fov * Math.PI) / 360), d = f.clone().addScaledVector(r, (px * 2 - 1) * h * cam.aspect).addScaledVector(u, (1 - py * 2) * h).normalize(), hits = [];
    const a = new V(), b = new V(), c = new V(), e1 = new V(), e2 = new V(), p = new V(), s = new V(), q = new V();
    scene.updateMatrixWorld(true);
    scene.traverse((n) => {
      if (!n.isMesh || n.isSkinnedMesh || !n.geometry?.attributes?.position) return;
      for (let x = n; x; x = x.parent) if (!x.visible) return;
      const P = n.geometry.attributes.position, I = n.geometry.index, k = I ? I.count : P.count; let best = Infinity;
      for (let i = 0; i < k; i += 3) {
        const g = (j, t) => t.fromBufferAttribute(P, I ? I.getX(j) : j).applyMatrix4(n.matrixWorld);
        g(i, a); g(i + 1, b); g(i + 2, c); e1.subVectors(b, a); e2.subVectors(c, a); p.crossVectors(d, e2); const det = e1.dot(p); if (Math.abs(det) < 1e-9) continue;
        s.subVectors(o, a); const U = s.dot(p) / det; if (U < 0 || U > 1) continue; q.crossVectors(s, e1); const W = d.dot(q) / det; if (W < 0 || U + W > 1) continue; const t = e2.dot(q) / det; if (t > 0.01 && t < best) best = t;
      }
      if (best < Infinity) { const M = [].concat(n.material)[0], names = []; for (let x = n; x && names.length < 5; x = x.parent) names.push(x.name || x.type); hits.push({ m: +best.toFixed(1), who: names.join(' < '), mat: M.name || M.type, color: M.color?.getHexString?.(), clear: M.transparent ? M.opacity : 1, order: n.renderOrder }); }
    });
    out.push({ at: v.at, hits: hits.sort((x, y) => x.m - y.m).slice(0, 8) });
  }
  return { fog: scene.fog && { color: scene.fog.color?.getHexString(), near: scene.fog.near, far: scene.fog.far, density: scene.fog.density }, back: scene.background?.getHexString?.() ?? String(scene.background?.type), top: scene.children.map((n) => `${n.name || n.type}${n.visible ? '' : ' (hidden)'}`), out };
};
