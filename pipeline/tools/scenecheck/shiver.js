// Her height from frame to frame while she runs on against something: await __shiver([x, y, z, yaw], secs) -> per rule { flips: height goes up and down by over 1 cm in turn, most, end }        needs moves.js
window.__shiver = async (at, secs = 2) => {
  const e = window.__engine, P = e.onFootMode, W = e.collisionWorld, V = e._playerPos.constructor, R = __mv(), out = {}; e.fixedUpdate = () => {};
  for (const rule of [false, true]) { W.steepAside = W.restOnSlope = rule; R.put(new V(at[0], at[1], at[2]), at[3]); P.velocity.set(0, 0, 0); R.step(0.05); P.cameraYaw = P.facingYaw = at[3]; R.down('KeyW'); let y = P.feetPos.y, was = 0, flips = 0, most = 0; const rows = [];
    R.step(secs, () => { const d = P.feetPos.y - y; y = P.feetPos.y; if (d * was < 0 && Math.abs(d) > 0.01) { flips++; most = Math.max(most, Math.abs(d)); } if (Math.abs(d) > 0.01) was = d; rows.push(P.feetPos.toArray().map((v) => +v.toFixed(3)).concat(P.grounded ? 'g' : 'a', W.constructor && P._capsuleResult.hitWall ? 'w' : '-', P.velocity.toArray().map((v) => v.toFixed(1)).join(' '))); }); R.up();
    out[rule ? 'now' : 'before'] = { flips, most: +most.toFixed(2), end: P.feetPos.toArray().map((v) => +v.toFixed(2)), rows: rows.slice(-(at[4] ?? 6)) }; }
  W.steepAside = W.restOnSlope = true; R.end(); return out;
};
