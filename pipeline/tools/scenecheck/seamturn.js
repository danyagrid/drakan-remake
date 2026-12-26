// Morphing pieces of a passage: at which quarter turn do their corners meet the corners of the neighbouring pieces? Share of corners within 6 cm of one.
//   await __seamturn() -> [[id, class, turn in the game (deg), best turn, { turn: share }]]
window.__seamturn = async () => { const e = window.__engine, V = e._playerPos.constructor, shapes = [...e.effects.shapes.values()].filter((s) => !s.terrain && s.parts.length), mine = new Set(), out = [], cells = new Map(), key = (x, y, z) => `${Math.round(x / 0.12)},${Math.round(y / 0.12)},${Math.round(z / 0.12)}`;
  shapes.forEach((s) => s.group.traverse((o) => mine.add(o))); const at = shapes.map((s) => s.group.position), v = new V();
  e.rendererManager.scene.updateMatrixWorld(true);
  e.rendererManager.scene.traverse((o) => { if (!o.isMesh || o.isSkinnedMesh || mine.has(o) || !o.geometry?.attributes.position) return; const p = o.geometry.attributes.position, n = o.isInstancedMesh ? o.count : 1, M = o.matrixWorld.clone();
    for (let k = 0; k < n; k++) { if (o.isInstancedMesh) { o.getMatrixAt(k, M); M.premultiply(o.matrixWorld); } for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); if (at.some((a) => Math.abs(a.x - v.x) < 14 && Math.abs(a.z - v.z) < 14 && Math.abs(a.y - v.y) < 14)) cells.set(key(v.x, v.y, v.z), 1); } } });
  for (const s of shapes) { const q = s.group.quaternion.clone(), r = {}, d = new V(0, 0, 1).applyQuaternion(q), now = Math.round(Math.atan2(d.x, d.z) * 180 / Math.PI);
    for (const t of [0, 90, 180, 270]) { const g = s.group; g.quaternion.setFromAxisAngle(new V(0, 1, 0), t * Math.PI / 180).multiply(q); g.updateMatrixWorld(true); const seen = new Set(); let hit = 0;
      for (const p of s.parts) { const b = p.mesh.geometry.attributes.position; for (let i = 0; i < b.count; i++) { v.fromBufferAttribute(b, i).applyMatrix4(p.mesh.matrixWorld); const k = key(v.x, v.y, v.z); if (seen.has(k)) continue; seen.add(k); let ok = false; for (let a = -1; a < 2 && !ok; a++) for (let c = -1; c < 2 && !ok; c++) for (let w = -1; w < 2 && !ok; w++) ok = cells.has(key(v.x + a * 0.12, v.y + c * 0.12, v.z + w * 0.12)); if (ok) hit++; } }
      r[t] = Math.round(100 * hit / Math.max(1, seen.size)); }
    s.group.quaternion.copy(q); s.group.updateMatrixWorld(true); out.push([s.node.id, s.node.class.replace('volcano.', ''), now, +Object.entries(r).sort((a, b) => b[1] - a[1])[0][0], r]); await new Promise((x) => setTimeout(x, 0)); }
  return out; };
