// How far each kind of creature's real body (its bones) reaches from its middle, against the circle the blade is tested with.
//   await __bodySize() -> [kind, circle m, { front, back, side: m over its poses, height }]
window.__bodySize = async (o = {}) => {
  const e = window.__engine, z = (ms) => new Promise((r) => setTimeout(r, ms)), V = e._playerPos.constructor, v = new V(), seen = new Map(), rows = [];
  e.combatSystem.invulnerable = true;
  for (const x of e.enemyManager.getEnemies()) { const k = x.def?.params?.model ?? x.kind?.id ?? x.type; if (x.state !== 'dead' && !seen.has(k)) seen.set(k, x); }
  for (const [k, x] of [...seen].slice(0, o.max ?? 12)) {
    const p = x.position; e.onFootMode.placeAtSpawn({ position: [p.x + 2, p.y + .2, p.z], rotationY: 0 }); await z(900); const bones = []; x.root.traverse((b) => { if (b.isBone) bones.push(b); });
    const m = { front: 0, back: 0, side: 0, high: 0 }, front = []; for (let i = 0; i < 25; i++) { x.root.updateMatrixWorld(true); let f0 = 0; for (const b of bones) { b.getWorldPosition(v); const dx = v.x - x.position.x, dz = v.z - x.position.z, s = Math.sin(x.facingYaw), c = Math.cos(x.facingYaw), f = -s * dx - c * dz, r = c * dx - s * dz; f0 = Math.max(f0, f); m.front = Math.max(m.front, f); m.back = Math.max(m.back, -f); m.side = Math.max(m.side, Math.abs(r)); m.high = Math.max(m.high, v.y - x.position.y); } front.push(f0); await z(80); }
    front.sort((a, b) => a - b); rows.push([k, x.hitRadius, x.state, bones.length, { ...Object.fromEntries(Object.entries(m).map(([a, b]) => [a, +b.toFixed(2)])), middleFront: +front[12].toFixed(2) }]);
  }
  return rows;
};
