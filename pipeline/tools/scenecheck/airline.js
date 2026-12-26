// When does her air run out? Rynn held at one depth after another in open water, resting and swimming: her head joint and mouth against the surface, and whether
// the air falls (owner, 26 Dec 2026: "if my camera over the water, but rynns head under water, i can still breathe"). __boot('moves','airline'), await __airLine() -> rows [feet under the surface m, head joint over it m, air per s, 'WRONG' when her head is under and she still breathes, or it is out and she does not]
window.__airLine = async (o = {}) => {
  const e = window.__engine, F = e.onFootMode, V = e._playerPos.constructor, R = __mv(), W = e.collisionWorld, rows = [];
  try {
    let at = null; const ray = (p, far) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(p, new V(0, -1, 0), far, h); return h.hit ? h.distance : null; };
    for (const v of e.worldManager.activeLevel?.waterVolumes ?? []) { const lo = v.bounds.min ?? new V(...v.bounds[0]), hi = v.bounds.max ?? new V(...v.bounds[1]); for (let x = lo.x + 2; x < hi.x && !at; x += 8) for (let z = lo.z + 2; z < hi.z && !at; z += 8) { const g = ray(new V(x, v.surfaceY + 0.2, z), 60); if (g > 4 && g < 40 && Math.abs(e.worldManager.waterSurfaceAt(x, z, v.surfaceY + 1) - v.surfaceY) < 0.01) at = { x, z, y: v.surfaceY }; } }
    if (!at) return 'no water deep enough in this level';
    const root = F.getBody(); let head = null; root.traverse((b) => { if (b.isBone && /head/i.test(b.name) && !/hair/i.test(b.name)) head ??= b; });
    for (const d of o.depths ?? [1.2, 1.3, 1.35, 1.4, 1.45, 1.5, 1.6, 1.7, 1.9]) {
      const hold = () => { F.feetPos.set(at.x, at.y - d, at.z); (F.prevFeetPos ?? F.feetPos).copy(F.feetPos); F.velocity?.set(0, 0, 0); };
      F.oxygen = F.maxOxygen * 0.5; let from = 0, low = Infinity, high = -Infinity;
      for (let i = 0; i < 90; i++) { hold(); R.step(1 / 60); if (i === 30) from = F.oxygen; if (i > 30) { root.updateWorldMatrix(true, true); const y = head.getWorldPosition(new V()).y - root.getWorldPosition(new V()).y + F.feetPos.y - at.y; low = Math.min(low, y); high = Math.max(high, y); } }
      const air = F.oxygen - from, y = (low + high) / 2;
      rows.push([d, +y.toFixed(2), +air.toFixed(2), F.locomotionState ?? '', (y < -0.12 && air >= 0) || (y > 0.12 && air < 0) ? 'WRONG' : '']);
    }
  } finally { R.end?.(); }
  return { rows };
};
