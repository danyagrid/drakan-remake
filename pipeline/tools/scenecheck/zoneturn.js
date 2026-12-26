// Script objects stored without a rotation: does their zone fit its room straight or turned by 90 degrees? Share of the zone's points in sight of its middle.
window.__zoneturn = () => { const e = window.__engine, V = e._playerPos.constructor, c = e.collisionWorld ?? e.collision, hit = { hit: false, point: new V(), normal: new V(), distance: 0 }, out = [];
  for (const n of e.levelLogic.nodes.values()) { const b = n.box; if (n.kind !== 'fire' || !b || Math.abs(b.max[0] - b.min[0] - b.max[2] + b.min[2]) < 0.5) continue;
    if (n.rotation && (Math.abs(n.rotation[0]) + Math.abs(n.rotation[2]) > 0.01 || Math.abs(Math.abs(n.rotation[1]) - Math.PI / 2) > 0.01)) continue;
    const see = (turned) => { let k = 0, all = 0; for (let i = -0.95; i <= 1; i += 0.19) for (let j = -0.95; j <= 1; j += 0.19) for (const up of [0.2, 1.5]) { const x = i * b.max[0], z = j * b.max[2], dx = turned ? -z : x, dz = turned ? x : z;
      const o = new V(n.position[0], n.position[1] + up, n.position[2]), d = new V(dx, 0, dz), l = d.length(); if (l < 0.1) continue; c.raycast(o, d.divideScalar(l), l, hit); all += 1; if (!hit.hit) k += 1; } return Math.round(100 * k / all); };
    out.push([n.id, n.class, 'straight', see(false), 'turned', see(true)]); }
  return out; };
