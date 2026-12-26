// asplayer.js for Arokh: several keys at once, the mouse turning, in the air and on the ground, on a private clock with every picture looked at (owner, 25 Dec 2026: "They're both playable characters").
//   await __asArokh('swd_left', { fps: 60 })        await __asArokhAll({ fps: [40, 60, 144] })  -> only what is wrong
// Looks for: joints that leap (pop), clips flipping (flicker), heading, bank or place on the screen going in jerks while keys and mouse are even (jerk, bank, shake), the body turned the other way than the mouse (against),
// keys held but hardly moving (slow), keys let go and he does not rest (stuck).
window.__arokhHabits = {
  w: (R) => R.hold('KeyW'), wd: (R) => R.hold('KeyW', 'KeyD'), swd: (R) => R.hold('ShiftLeft', 'KeyW', 'KeyD'), swa: (R) => R.hold('ShiftLeft', 'KeyW', 'KeyA'),
  w_left: (R) => { R.hold('KeyW'); R.look(1.2); }, swd_left: (R) => { R.hold('ShiftLeft', 'KeyW', 'KeyD'); R.look(1.2); }, swd_fast_left: (R) => { R.hold('ShiftLeft', 'KeyW', 'KeyD'); R.look(2.5); }, swd_right: (R) => { R.hold('ShiftLeft', 'KeyW', 'KeyD'); R.look(-1.2); }, swa_right: (R) => { R.hold('ShiftLeft', 'KeyW', 'KeyA'); R.look(-1.2); }, wd_left: (R) => { R.hold('KeyW', 'KeyD'); R.look(1.2); },
  swd_glance: (R, t) => { R.hold('ShiftLeft', 'KeyW', 'KeyD'); R.look(t % 2 < 0.8 ? 2 : 0); }, look: (R) => R.look(1.2), spam_wa: (R, t) => { const k = t % 0.24; R.hold(...(k < 0.08 ? ['KeyW'] : k < 0.12 ? ['KeyW', 'KeyA'] : k < 0.2 ? ['KeyA'] : [])); }, spam_ad: (R, t) => R.hold('KeyW', t % 0.4 < 0.2 ? 'KeyA' : 'KeyD'), up_down: (R, t) => R.hold('KeyW', t % 1 < 0.5 ? 'Space' : 'KeyC'),
};
window.__asArokh = async (habit, o = {}) => {
  const e = window.__engine, F = e.flightMode, I = e.input, fps = o.fps ?? 60, dt = 1 / fps, cam = e.rendererManager.camera, V = cam.position.constructor, held = new Set(), pressed = new Set(); let dx = 0;
  if (e.controlModes.getActiveModeId() !== 'flight') { F.reveal?.(); if (!F.hasArokh()) throw new Error('no Arokh in this level'); F.startInSaddle(); e.controlModes.setMode('flight'); e.onFootMode.setHidden(true); }
  const real = ['isKeyDown', 'wasKeyPressed', 'wasMousePressed', 'isMouseDown', 'consumeMouseDelta', 'consumeWheelDelta'], R = { hold: (...k) => { for (const x of k) if (!held.has(x)) { held.add(x); pressed.add(x); } for (const x of [...held]) if (!k.includes(x)) held.delete(x); }, look: (r) => { R.rate = r; dx = -r * dt / (o.mouse ?? 0.0022); }, rate: 0 };
  I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = (c) => pressed.has(c); I.wasMousePressed = () => false; I.isMouseDown = () => false; I.consumeMouseDelta = (v) => { v.x = dx; v.y = 0; dx = 0; return v; }; I.consumeWheelDelta = () => 0;
  const step = Object.getPrototypeOf(e).fixedUpdate, paint = Object.getPrototypeOf(e).render; e.fixedUpdate = () => {}; e.render = () => {}; const foes = e.enemyManager.enemies; e.enemyManager.enemies = []; const collide = F.collision.resolveCapsule, noFly = F.noFly;
  const rows = [], bad = [], count = { pop: 0, flicker: 0, jerk: 0, bank: 0, shake: 0, against: 0, slow: 0 }, bones = []; F.root.traverse((b) => { if (b.isBone && /head|wing|foot|hand|tail|chest|neck/i.test(b.name)) bones.push(b); });
  const home = F.pos.clone(); let over = 0, t = 0; const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), q = new V();
  const frame = () => { over += dt; while (over >= 1 / 60 - 1e-9) { step.call(e, 1 / 60); over -= 1 / 60; pressed.clear(); F.energy = 100; } paint.call(e, Math.min(1, over * 60), dt); F.root.updateMatrixWorld(true); cam.updateMatrixWorld(true);
    const at = F.root.position.clone(); at.y += 1.5; at.applyMatrix4(cam.matrixWorldInverse); const j = bones.map((b) => { const w = b.getWorldPosition(q).clone(), v = w.clone().applyMatrix4(cam.matrixWorldInverse); return [...F.rotor.worldToLocal(w).toArray(), v.x, v.y, v.z]; });
    rows.push({ t, j, yaw: F.root.rotation.y, bank: F.rotor.rotation.z, pitch: F.rotor.rotation.x, x: at.x, y: at.y, z: at.z, v: Math.hypot(F.velocity.x, F.velocity.z), clip: F.anim?.current ?? '', keys: [...held].join('+'), look: R.rate, state: F.state, aim: F.aimYaw }); };
  try {
    if (!o.ground) { F.state = 'air'; F.timer = 5; F.hoverFrom = -9; F.anim.play('hover', 0); F.pos.y = F.bounds.max.y + 40; F.prev.copy(F.pos); F.collision.resolveCapsule = (p, v, r, h, s, w, res) => { res.grounded = res.hitWall = res.hitCeiling = false; return res; }; } else F.state = 'ground';
    F.yaw = F.prevYaw = F.aimYaw = 0; F.velocity.set(0, 0, 0); F.throttle = F.strafe = F.climb = F.pitch = F.roll = F.aimPitch = 0;
    for (let i = 0; i < fps; i++) frame(); rows.length = 0; const press = window.__arokhHabits[habit], long = o.seconds ?? 5; let n = 0;
    for (; t < long; t += dt) { R.rate = 0; press(R, t); frame(); if (!o.ground) { F.pos.x = home.x + ((F.pos.x - home.x) % 60); } if (++n % 40 === 0) await new Promise((r) => setTimeout(r, 0)); }
    if (!window.__judder) await __L('asplayer'); const judder = window.__judder(rows, bones.map((b) => b.name), [[0, 'body'], [3, 'screen']]); if (judder[0]?.[2] > (o.judder ?? 0.5)) bad.push(['judder', ...judder.slice(0, 3)]);
    const say = (k, r, ...x) => { count[k]++; if (bad.filter((b) => b[0] === k).length < 3) bad.push([k, +r.t.toFixed(2), ...x, r.clip, r.keys]); }, cl = [];
    for (let i = 4; i < rows.length - 4; i++) { const r = rows[i], p = rows[i - 1], near = rows.slice(i - 4, i + 5), even = near.every((x) => x.look === r.look && x.keys === r.keys);
      if (r.clip !== p.clip) cl.push([r.t, r.clip]);
      let top = 0, who = ''; for (let k = 0; k < bones.length; k++) { const len = (a, b) => Math.hypot(a.j[k][0] - b.j[k][0], a.j[k][1] - b.j[k][1], a.j[k][2] - b.j[k][2]), d = len(r, p); let usual = 0; for (const w of [-3, -2, -1, 1, 2, 3]) usual = Math.max(usual, len(rows[i + w], rows[i + w - 1])); if (d > 0.25 && d > 2 * usual && d > top) { top = d; who = bones[k].name; } } if (top) say('pop', r, `${who} ${top.toFixed(2)} m`);
      if (!even || r.t < 0.5) continue; const nx = rows[i + 1], a = wrap(r.yaw - p.yaw) * fps, b = wrap(nx.yaw - r.yaw) * fps;
      if (Math.abs(a - b) > 0.35) say('jerk', r, `turns ${a.toFixed(2)} then ${b.toFixed(2)} rad/s`); if (Math.abs((nx.bank - r.bank) - (r.bank - p.bank)) * fps > 0.5) say('bank', r, r.bank.toFixed(2));
      const sx = (nx.x - r.x) - (r.x - p.x), sy = (nx.y - r.y) - (r.y - p.y); if (Math.hypot(sx, sy) > 0.05) say('shake', r, `${Math.hypot(sx, sy).toFixed(3)} m on the screen`);
      if (r.look && r.t > 1.5 && Math.sign(r.bank) !== Math.sign(r.look) && Math.abs(r.bank) > 0.08) say('against', r, `bank ${r.bank.toFixed(2)}, mouse ${r.look}`); if (/KeyW/.test(r.keys) && r.t > 2.5 && r.v < (o.ground ? 4 : 8)) say('slow', r, r.v.toFixed(1)); }
    for (let i = 0; i + 4 < cl.length; i++) if (cl[i + 4][0] - cl[i][0] < 0.8) { count.flicker++; if (count.flicker < 3) bad.push(['flicker', cl[i][0].toFixed(2), cl.slice(i, i + 5).map((c) => c[1]).join('>')]); }
    const last = rows.slice(Math.floor(rows.length * 0.6)), range = (f) => { const v = last.map(f); return [+Math.min(...v).toFixed(2), +Math.max(...v).toFixed(2)]; };
    const steady = { speed: range((r) => r.v), bank: range((r) => r.bank), lag: range((r) => wrap(r.aim - r.yaw)), screenX: range((r) => r.x), clips: [...new Set(rows.map((r) => r.clip))] };
    held.clear(); for (let i = 0; i < fps * 3; i++) frame(); if (F.velocity.length() > 1.5) bad.push(['stuck', F.velocity.length().toFixed(1), F.state]);
    return { habit, fps, ground: !!o.ground, count, steady, bad };
  } finally { delete F.collision.resolveCapsule; F.pos.copy(home); F.prev.copy(home); F.noFly = noFly; F.state = 'ground'; for (const k of real) delete I[k]; delete e.fixedUpdate; delete e.render; e.enemyManager.enemies = foes; }
};
window.__asArokhAll = async (o = {}) => { const out = []; for (const ground of o.where ?? [false, true]) for (const fps of o.fps ?? [60]) for (const h of o.only ?? Object.keys(window.__arokhHabits)) { let r; try { r = await window.__asArokh(h, { ...o, fps, ground }); } catch (x) { r = { threw: String(x.stack).slice(0, 300) }; } out.push([ground ? 'ground' : 'air', h, fps, r.threw ?? JSON.stringify(r.count).replace(/"|\w+:0,?/g, ''), r.steady, ...(r.bad ?? [])]); } return out; };
