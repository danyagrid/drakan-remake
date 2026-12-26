// Arokh comes down: which clips, how long, do his wings leap, does he reach the ground? With pictures. Needs shots.js (and Arokh in the level).
//   __landing({ height: 10, key: 'KeyE' | 'KeyC', pictures: true })    __landing({ called: true })  he comes to her call
//   __restPose() -> m his joints are away from the clean standing pose 3 s after each clip that can come before it (0 = right)
//   -> { clips: [[t, clip, height over the ground]], total, leap: m the fastest wing or head joint moved in one picture and when, ended, sheet (shotsave.py) }
window.__landing = (o = {}) => {
  const e = window.__engine, F = e.flightMode, I = F.input, V = F.pos.constructor, held = new Set(), pressed = new Set(), real = ['isKeyDown', 'wasKeyPressed', 'isMouseDown', 'wasMousePressed'], dt = 1 / 60;
  F.reveal?.(); if (!F.hasArokh()) return 'no Arokh here';
  if (!o.called && e.controlModes.getActiveModeId() !== 'flight') { F.startInSaddle(); e.controlModes.setMode('flight'); }
  I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = (c) => pressed.has(c); I.isMouseDown = I.wasMousePressed = () => false; e.fixedUpdate = () => {}; const paint = e.render; e.render = () => {};
  const clips = [], tiles = [], bones = [], was = [], q = new V(), cam = e.rendererManager.camera; let t = 0, top = [0]; F.root.traverse((b) => { if (b.isBone && /wing|head/i.test(b.name)) bones.push(b); });
  const ground = () => { F.collision.raycast(q.copy(F.pos).setY(F.pos.y + 0.5), new V(0, -1, 0), 80, F._hit); return F._hit.hit ? F.pos.y - F._hit.point.y : NaN; };
  const step = () => {
    if (F.active) F.fixedUpdate(dt); F.updateAlways(dt); pressed.clear(); t += dt; F.root.position.copy(F.pos); F.root.updateMatrixWorld(true);
    const c = F.anim.current; if (clips.at(-1)?.[1] !== c) clips.push([+t.toFixed(2), c, +ground().toFixed(2)]);
    bones.forEach((b, i) => { const p = F.root.worldToLocal(b.getWorldPosition(new V())); if (was[i]) { const d = p.distanceTo(was[i]); if (d > top[0]) top = [+d.toFixed(3), b.name, +t.toFixed(2), c]; } was[i] = p; });
  };
  const picture = () => { const p = F.root.position, a = F.yaw + 0.6; cam.position.set(p.x - Math.sin(a) * 9, p.y + 3.5, p.z - Math.cos(a) * 9); cam.lookAt(p.x, p.y + 1.5, p.z); cam.updateMatrixWorld(); e.rendererManager.render();
    const k = document.createElement('canvas'); k.width = 300; k.height = 190; const x = k.getContext('2d'), s = e.rendererManager.renderer.domElement; x.filter = 'brightness(3)'; x.drawImage(s, 0, 0, 300, 190); x.filter = 'none'; tiles.push({ img: k, name: `${t.toFixed(2)} ${F.anim.current} ${F.state} ${ground().toFixed(1)} m` }); };
  try {
    if (o.called) { const me = e._playerPos, at = [0, 25, -25, 50, -50, 80].flatMap((x) => [0, 25, -25, 50, -50, 80].map((z) => new V(me.x + x, me.y, me.z + z))); for (const p of at) { F.collision.raycast(q.copy(p).setY(p.y + 30), new V(0, -1, 0), 80, F._hit); if (!F._hit.hit) continue; F.call(p.setY(F._hit.point.y), 0); if (F.state === 'called') break; } if (F.state !== 'called') return ['does not come', F.active, F.known, F.state]; }
    else { const noFly = F.noFly; F.noFly = false; F.state = 'air'; F.timer = 5; F.pos.y = F.pos.y - ground() + (o.height ?? 10); F.pitch = F.roll = F.throttle = F.strafe = F.climb = F.aimPitch = 0; F.velocity.set(0, 0, 0); F.anim.play('hover', 0); for (let i = 0; i < 40; i++) step(); F.noFly = noFly;
      t = 0; clips.length = 0; top = [0]; if (o.key === 'KeyC') held.add('KeyC'); else pressed.add('KeyE'); }
    let done = 0; for (let i = 0; i < 1500 && done < 60; i++) { step(); if (o.pictures && i % 15 === 0 && ground() < 6 && tiles.length < 20) picture(); if (F.state === 'ground' || F.state === 'waiting') done++; }
    const g = o.pictures && tiles.length ? window.__grid(tiles, 4, 300, 190) : undefined;
    return { clips, total: +t.toFixed(2), leap: top, ended: [F.state, +ground().toFixed(2)], sheet: g };
  } finally { real.forEach((n) => delete I[n]); delete e.fixedUpdate; e.render = paint; delete e.render; }
};
window.__restPose = (rest = 'idle') => {
  const F = window.__engine.flightMode, A = F.anim, V = F.pos.constructor, out = {}, bones = []; F.root.traverse((b) => { if (b.isBone) bones.push(b); }); const e = window.__engine; e.fixedUpdate = () => {}; const paint = e.render; e.render = () => {};
  const pose = () => { F.root.updateMatrixWorld(true); return bones.map((b) => F.root.worldToLocal(b.getWorldPosition(new V()))); }, wait = (s) => { for (let i = 0; i < s * 60; i++) A.update(1 / 60); };
  try {
    const n = Math.round(A.duration(rest) * 60) * 2; A.play('hover', 0); wait(0.2); A.play(rest, 0); wait(n / 60); const clean = pose();
    for (const c of ['hover', 'fly', 'soar', 'landing', 'walk', 'run', 'dismount', 'mount', 'air_strafe_l', 'crash']) { A.play(c, 0); wait(0.3); A.play(rest, 0.5); wait(n / 60); let top = [0]; pose().forEach((p, i) => { const d = p.distanceTo(clean[i]); if (d > top[0]) top = [+d.toFixed(3), bones[i].name]; }); out[c] = top; }
  } finally { delete e.fixedUpdate; e.render = paint; delete e.render; }
  return out;
};
