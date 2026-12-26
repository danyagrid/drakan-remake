window.__ar = () => { // Arokh's clips with faked keys and a private clock
  const e = window.__engine, F = e.flightMode, I = F.input, rows = []; const ok = (n, x, i) => rows.push([x ? 'ok' : 'FAIL', n, i]);
  if (e.controlModes.getActiveModeId() !== 'flight') { return [['FAIL', 'not riding', e.controlModes.getActiveModeId()]]; }
  const held = new Set(), pressed = new Set(); const names = ['isKeyDown', 'wasKeyPressed', 'isMouseDown', 'wasMousePressed'];
  I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = (c) => pressed.has(c); I.isMouseDown = () => false; I.wasMousePressed = () => false;
  const clips = []; const step = (s) => { for (let i = 0; i < s * 60; i++) { F.fixedUpdate(1 / 60); F.anim.update(1 / 60); pressed.clear(); if (clips.at(-1) !== F.anim.current) clips.push(F.anim.current); } };
  const keys = (...k) => { held.clear(); k.forEach((x) => held.add(x)); }; const run = (n, k, s, f) => { clips.length = 0; keys(...k); step(s); const c = clips.join('>'); ok(n, f(c), c + ' ' + F.throttle.toFixed(1)); };
  const wasNoFly = F.noFly; F.noFly = false; const hooks = F.hooks, crashed = hooks.crashed; let down = 0;
  try {
    F.state = 'air'; F.timer = 5; F.pos.y += 160; F.pitch = 0; F.throttle = 0; F.strafe = 0; F.velocity.set(0, 0, 0); F.anim.play('hover', 0); F.aimPitch = 0;
    run('forward: flies', ['KeyW'], 1.5, (c) => c.endsWith('fly'));
    run('lets go: slows into hovering', [], 3, (c) => c.endsWith('fly_to_hover>hover'));
    run('left', ['KeyA'], 0.6, (c) => c.endsWith('air_strafe_l')); run('right', ['KeyD'], 0.6, (c) => c.endsWith('air_strafe_r'));
    run('up', ['Space'], 0.6, (c) => c.endsWith('air_strafe_up')); run('hovers again', [], 2.5, (c) => c.endsWith('hover'));
    run('back', ['KeyS'], 0.8, (c) => c.endsWith('hover_back')); keys(); step(2);
    F.pos.y += 120; clips.length = 0; keys('KeyW'); step(1.2); for (let i = 0; i < 40; i++) { F.aimPitch = -0.7; F.pitch = -0.7; step(1 / 60); } ok('dives: soars', clips.includes('soar'), clips.join('>') + ' pitch ' + F.pitch.toFixed(2)); F.aimPitch = 0;
    keys(); step(1);
    hooks.crashed = () => { down += 1; }; clips.length = 0; F.damage(1e6); for (let i = 0; i < 20 && !down; i++) step(0.5);
    ok('shot down: start, loop, impact', clips.join('>').includes('fall_start') && clips.includes('fall_impact') && down === 1 || clips.join('>').includes('fall_start>fall_loop'), clips.join('>') + ' ' + down);
  } catch (x) { ok('threw', false, x.stack); }
  hooks.crashed = crashed; F.noFly = wasNoFly; names.forEach((n) => delete I[n]); F.heal(); F.state = 'air'; return rows;
};
