// Arokh's speeds against the original's rules (0x10081380), and that no wall lets him through at the speed of a dive. She must be riding (islands).
//   __flyRules()  -> [ok | FAIL, what, { is, want }]       await __ramWalls({ n: 300 }) -> { flights, through: [[from, to]], stuck }
window.__flyRules = () => {
  const e = window.__engine, F = e.flightMode, I = F.input, rows = [], held = new Set(), names = ['isKeyDown', 'wasKeyPressed', 'isMouseDown', 'wasMousePressed']; if (e.controlModes.getActiveModeId() !== 'flight') return [['FAIL', 'not riding', '']];
  const own = [e.fixedUpdate, F.move, F.noFly, F.pos.clone()]; e.fixedUpdate = () => {}; I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = I.isMouseDown = I.wasMousePressed = () => false; F.noFly = false;
  F.move = () => { F._solve.grounded = F._solve.hitWall = F._solve.hitCeiling = false; }; // open sky without end
  const go = (keys, pitch, s, yawOff) => { held.clear(); keys.forEach((k) => held.add(k)); const v = []; for (let i = 0; i < s * 60; i++) { if (pitch !== null) F.pitch = pitch; F.aimPitch = -(pitch ?? 0); F.state = 'air'; F.timer = 5; F.settle = -1; if (yawOff !== undefined && i === 0) F.aimYaw = F.yaw + yawOff; else if (yawOff === undefined) F.aimYaw = F.yaw; F.stepAir(1 / 60); v.push([F.throttle, F.strafe, F.climb, F.yaw]); } return v; };
  const rest = () => { F.throttle = F.strafe = F.climb = F.yawRate = F.pitch = F.roll = 0; F.slopeGain = 1; }, near = (a, b, t) => Math.abs(a - b) <= t, say = (n, is, want, t) => rows.push([near(is, want, t) ? 'ok' : 'FAIL', n, { is: +is.toFixed(2), want }]);
  try {
    rest(); let v = go(['KeyW'], 0, 4); say('level, m/s', v.at(-1)[0], 18, .3); say('after 0.4 s', v[23][0], 11.4, .5);
    rest(); v = go(['KeyW'], -Math.PI / 2 + .01, 12); say('straight down', v.at(-1)[0], 54, 1); rest(); v = go(['KeyW'], -Math.PI / 6, 12); say('30 degrees down', v.at(-1)[0], 36, .7);
    rest(); v = go(['KeyW'], Math.PI / 2 - .01, 12); say('straight up', v.at(-1)[0], 9, .3); rest(); v = go(['KeyW', 'ShiftLeft'], 0, 5); say('Shift, level (ours)', v.at(-1)[0], 27, .4); rest(); v = go(['KeyW', 'ShiftLeft'], -Math.PI / 2 + .01, 12); say('Shift, straight down', v.at(-1)[0], 54, 1);
    rest(); v = go(['KeyD'], 0, 2); say('sideways', v.at(-1)[1], 18, .3); rest(); v = go(['Space'], 0, 1); say('up', v.at(-1)[2], 16, .2); say('up after 0.2 s', v[11][2], 14, .7);
    rest(); const y = F.yaw; v = go([], 0, .5, 2.6); say('turns hovering in 0.5 s, rad', Math.abs(v.at(-1)[3] - y), 1.9, .5);
  } finally { [e.fixedUpdate, F.move, F.noFly] = own; delete e.fixedUpdate; delete F.move; F.pos.copy(own[3]); rest(); names.forEach((n) => delete I[n]); }
  return rows;
};
window.__ramWalls = async (o = {}) => {
  const e = window.__engine, F = e.flightMode, I = F.input, W = e.collisionWorld, V = F.pos.constructor, held = new Set(['KeyW', 'ShiftLeft']), names = ['isKeyDown', 'wasKeyPressed', 'isMouseDown', 'wasMousePressed'], hit = { hit: false, distance: 0, point: new V(), normal: new V() }, was = F.pos.clone(), no = F.noFly, out = { flights: 0, through: [], stuck: 0, top: 0 };
  if (e.controlModes.getActiveModeId() !== 'flight') return 'not riding'; e.fixedUpdate = () => {}; I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = I.isMouseDown = I.wasMousePressed = () => false; F.noFly = false; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const { min, max } = F.bounds;
  try {
    for (let k = 0; k < (o.n ?? 300) * 6 && out.flights < (o.n ?? 300); k++) {
      const p = new V(min.x + rnd() * (max.x - min.x), min.y + rnd() * (max.y - min.y), min.z + rnd() * (max.z - min.z)); hit.hit = false; W.raycast(p, new V(0, -1, 0), 400, hit); if (!hit.hit || hit.normal.y < 0 || !F.inLevel(p)) continue; if (hit.distance < 12) continue;
      const pitch = -rnd() * 1.4, yaw = rnd() * 6.28; F.pos.copy(p); F._was.copy(p); F.state = 'air'; F.timer = 5; F.throttle = 40; F.slopeGain = 2.6; F.strafe = F.climb = 0; F.pitch = pitch; F.yaw = F.aimYaw = yaw; F.aimPitch = -pitch; const last = p.clone(); out.flights++;
      for (let i = 0; i < 150; i++) { F.stepAir(1 / 60); out.top = Math.max(out.top, F.velocity.length()); const d = F.pos.clone().sub(last), n = d.length(); if (n > .01) { d.divideScalar(n); const a = last.clone(); a.y += 1; hit.hit = false; W.raycast(a, d, n, hit); if (hit.hit) { out.through.push([a.toArray().map((v) => +v.toFixed(1)), F.pos.toArray().map((v) => +v.toFixed(1)), +n.toFixed(2)]); break; } } last.copy(F.pos); if (F.state !== 'air') break; }
      if (k % 40 === 0) await new Promise((r) => setTimeout(r, 0));
    }
  } finally { delete e.fixedUpdate; names.forEach((n) => delete I[n]); F.pos.copy(was); F.velocity.set(0, 0, 0); F.throttle = F.strafe = F.climb = F.pitch = 0; F.slopeGain = 1; F.state = 'air'; F.noFly = no; }
  return out;
};
