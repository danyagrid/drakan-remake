// Which side of a cave entrance (original detector, Task 7) is open sky: open places among 12 m and 20 m out, in front (+) and behind (-).
window.__cavesides = () => {
  const e = window.__engine, V = e._playerPos.constructor, c = e.collisionWorld ?? e.collision, L = e.levelLogic, hit = { hit: false, point: new V(), normal: new V(), distance: 0 }, out = [];
  for (const n of L.nodes.values()) {
    if (n.kind !== 'detector' || L.num(n, 'Task', 6) !== 7) continue;
    const tr = e.interactableSystem.triggers.find((t) => t.id === n.entity); if (!tr?.box) { out.push([n.id, 'no box']); continue; }
    const z = tr.box.axes[1], r = n.rotation ?? [0, 0, 0], o = { x: Math.sin(r[1]), z: Math.cos(r[0]) * Math.cos(r[1]) }, row = {};
    for (const s of [1, -1]) { let open = 0; for (const d of [8, 12, 20]) { const p = new V(tr.box.center[0] + s * d * z[0], tr.box.center[1], tr.box.center[2] + s * d * z[1]); c.raycast(p, new V(0, 1, 0), 60, hit); if (!hit.hit) open += 1; } row[s > 0 ? 'front' : 'back'] = open; }
    out.push([n.id, row.front, row.back, z.map((v) => +v.toFixed(2)), [+o.x.toFixed(2), +o.z.toFixed(2)], tr.once, tr.box.half]);
  }
  return out;
};
