// Where a swimmer leaves the water: frame by frame at one wall. Needs moves.js. await __swimTrace([735, 98.25, 1439, 2.36, -0.7], 1.6) -> rows only where something changes
window.__swimTrace = (at, under = 1.6, secs = 3) => {
  const e = window.__engine, V = e._playerPos.constructor, R = __mv(), P = R.P, [x, s, z, yaw, look] = at, y = s - under, rows = [], cur = P.currentSampler; e.fixedUpdate = () => {}; P.currentSampler = null;
  try {
    R.put(new V(x, y, z), yaw); P.feetPos.set(x, y, z); P.velocity.set(0, 0, 0); R.step(0.05); P.cameraYaw = P.facingYaw = yaw; P.cameraPitch = -look; R.down('KeyW'); let was = '', n = 0; const last = P.feetPos.clone();
    R.step(secs, () => { n++; const w = P._waterResult, now = [P.isSwimming(), P.inWater, P.grounded, w.volumeId].join(' '); if (now !== was) rows.push([n, now, P.feetPos.toArray().map((v) => +v.toFixed(2)), 'surface ' + (+w.surfaceY).toFixed(2), 'bottom ' + (+w.bottomY).toFixed(2), 'vy ' + P.velocity.y.toFixed(2)]); was = now; const j = P.feetPos.distanceTo(last); if (j > 0.3) rows.push([n, 'LEAP ' + j.toFixed(2), last.toArray().map((v) => +v.toFixed(2)), '->', P.feetPos.toArray().map((v) => +v.toFixed(2)), P.velocity.toArray().map((v) => +v.toFixed(1))]); last.copy(P.feetPos); }); R.up();
  } finally { P.currentSampler = cur; R.end(); }
  return { rows, volumes: e.worldManager.activeLevel.waterVolumes.filter((v) => x > v.bounds[0][0] - 60 && x < v.bounds[1][0] + 60 && z > v.bounds[0][2] - 60 && z < v.bounds[1][2] + 60).map((v) => [v.id, v.bounds.map((b) => b.map((q) => +q.toFixed(1)))]).slice(0, 6) };
};
