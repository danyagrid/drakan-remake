window.__mv = (o = {}) => { // a private clock: input is faked, only her own systems step
  const e = window.__engine, P = e.onFootMode, C = e.combatSystem, A = e.animationSystem, I = P.input, W = e.collisionWorld;
  const V = P.feetPos.clone(), held = new Set(), pressed = new Set(); let mouse = false;
  const R = { rows: [], ok: (n, ok, i) => R.rows.push([ok ? 'ok' : 'FAIL', n, i]) };
  const real = {}; for (const k of ['isKeyDown', 'wasKeyPressed', 'wasMousePressed', 'isMouseDown']) real[k] = I[k];
  I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = (c) => pressed.has(c); I.wasMousePressed = (b) => b === 0 && mouse; I.isMouseDown = () => false;
  R.end = () => { for (const k in real) delete I[k]; e.fixedUpdate = R.fx; };
  R.fx = e.fixedUpdate;
  R.t = 0; R.clips = []; const fwd = V.clone(), pos = V.clone();
  const clip = () => { const n = A.actors.get('player'); const c = (n.activeMixerAction?.getClip().name ?? '') + (n.upperBodyAction ? '+' + n.upperBodyAction.getClip().name.split('#')[0] : ''); if (R.clips.at(-1) !== c) R.clips.push(c); };
  R.step = (s, each) => { const n = Math.round(s * 60); for (let i = 0; i < n; i++) { P.fixedUpdate(1 / 60); P.getFeetPosition(pos); P.getForward(fwd); C.hp = 200; C.fixedUpdate(1 / 60, pos, fwd); A.update(1 / 60); pressed.clear(); mouse = false; R.t += 1 / 60; clip(); each?.(P); } };
  R.down = (...c) => { for (const k of c) { if (!held.has(k)) pressed.add(k); held.add(k); } }; R.up = (...c) => { for (const k of c.length ? c : [...held]) held.delete(k); };
  R.tap = (c) => { R.down(c); R.step(.08); R.up(c); R.step(.05); }; R.click = () => { mouse = true; };
  R.put = (p, yaw = 0) => { R.up(); P.placeAtSpawn({ position: [p.x, p.y + 0.05, p.z], rotationY: yaw }); P.cameraYaw = yaw; P.facingYaw = yaw; R.step(2.0); R.clips.length = 0; R.p0 = P.feetPos.clone(); R.yaw = yaw; };
  R.moved = () => { const d = P.feetPos.clone().sub(R.p0), y = R.yaw; return { right: +(d.x * Math.cos(y) - d.z * Math.sin(y)).toFixed(2), ahead: +(-d.x * Math.sin(y) - d.z * Math.cos(y)).toFixed(2), up: +d.y.toFixed(2) }; };
  R.P = P; R.C = C; R.e = e; R.near = (a, b, t) => Math.abs(a - b) <= t; R.turn = () => +(((P.facingYaw - R.yaw + 9 * Math.PI) % (2 * Math.PI)) - Math.PI).toFixed(2); return R;
};
window.__open = (R0 = 8) => { // the widest level place near the enemies or her start
  const e = window.__engine, W = e.collisionWorld, V = e.onFootMode.feetPos.clone(); let best = null;
  const ray = (x, y, z, dx, dy, dz, d) => { const h = { hit: false, distance: 0, point: V.clone(), normal: V.clone() }; W.raycast(V.clone().set(x, y, z), V.clone().set(dx, dy, dz), d, h); return h; };
  const at = [V, ...e.enemyManager.getEnemies().map((x) => x.position)];
  for (const s of at) for (let ox = -12; ox <= 12; ox += 4) for (let oz = -12; oz <= 12; oz += 4) { const g = ray(s.x + ox, s.y + 3, s.z + oz, 0, -1, 0, 6); if (!g.hit) continue; const y = g.point.y; let n = R0;
    for (let a = 0; a < 6.28 && n > 1; a += .524) for (let r = 1; r <= n; r += 1) { const h = ray(s.x + ox + Math.cos(a) * r, y + 2.4, s.z + oz + Math.sin(a) * r, 0, -1, 0, 4); if (!h.hit || Math.abs(h.point.y - y) > .3) { n = r - 1; break; } const w = ray(s.x + ox, y + 1, s.z + oz, Math.cos(a), 0, Math.sin(a), n); if (w.hit) n = Math.min(n, w.distance - .5); }
    if (!best || n > best.n) best = { n, p: V.clone().set(s.x + ox, y, s.z + oz) }; if (best.n >= R0) return best; }
  return best;
};
window.__ground = () => {
  const R = __mv(), o = __open(), p = o.p; R.e.fixedUpdate = () => {}; R.ok('level place', o.n > 5, o.n);
  try {
    const one = (name, keys, s, f, pre) => { R.put(p); pre?.(); R.clips.length = 0; let top = 0; R.down(...keys); R.step(.06); if (pre !== 'keep') R.up('Space', 'AltLeft'); R.step(s, (P) => { top = Math.max(top, P.feetPos.y - R.p0.y); }); const m = R.moved(); m.top = +top.toFixed(2); m.turn = R.turn(); m.clips = R.clips.join('>'); R.ok(name, f(m), JSON.stringify(m)); };
    const has = (m, c) => m.clips.includes(c);
    one('jump standing: small landing', ['Space'], 1.6, (m) => has(m, 'jump') && has(m, 'land'));
    one('jump running: run landing', ['KeyW', 'Space'], 1.5, (m) => has(m, 'land_moving'));
    one('cartwheel left', ['KeyA', 'Space'], .9, (m) => has(m, 'cartwheel_l') && m.right < -3.2 && m.top > 1.4);
    one('cartwheel right', ['KeyD', 'Space'], .9, (m) => has(m, 'cartwheel_r') && m.right > 3.2 && m.top > 1.4);
    one('cartwheel out of a run', ['KeyW', 'KeyD', 'Space'], .9, (m) => has(m, 'cartwheel_r') && m.ahead > 2.5);
    one('flip back', ['KeyS', 'Space'], .8, (m) => has(m, 'flip_back') && m.ahead < -2.4 && m.top > 1.2);
    one('flip forward', ['ShiftLeft', 'Space'], 2.2, (m) => has(m, 'flip_forward') && m.ahead > 3 && Math.abs(Math.abs(m.turn) - 3.14) < .1);
    one('dodge left', ['KeyA', 'AltLeft'], .8, (m) => has(m, 'tumble_l') && m.right < -2 && Math.abs(m.turn) < .05);
    one('dodge right', ['KeyD', 'AltLeft'], .8, (m) => has(m, 'tumble_r') && m.right > 2);
    one('dodge back', ['KeyS', 'AltLeft'], .8, (m) => has(m, 'tumble_back') && m.ahead < -2);
    one('dodge forward', ['KeyW', 'AltLeft'], .8, (m) => has(m, 'dodge') && m.ahead > 2);
    one('crouch', ['KeyC'], 1, (m) => m.clips.endsWith('to_crouch>crouch') && Math.abs(m.ahead) < .1);
    const cr = () => { R.down('KeyC'); R.step(.6); };
    one('crouch, roll left', ['KeyA'], .8, (m) => has(m, 'tumble_l') && m.right < -2, cr);
    one('crouch, roll forward', ['KeyW'], .8, (m) => has(m, 'dodge') && m.ahead > 2, cr);
    one('crouch, roll back', ['KeyS'], .8, (m) => has(m, 'tumble_back') && m.ahead < -2, cr);
    one('waddle', ['ShiftLeft', 'KeyW'], 2, (m) => has(m, 'waddle') && R.near(m.ahead, 1, .25), cr);
    R.put(p); cr(); R.up(); R.clips.length = 0; R.step(1); R.ok('stands up again', R.clips.join('>').includes('to_crouch') && !R.P.crouched, R.clips.join('>'));
    // attacks
    const w = R.C.inventory; const armed = () => { for (let k = 0; k < 12 && (w.isBow(w.getEquippedWeapon().id) || /unarmed/i.test(w.getEquippedWeapon().id)); k++) { w.cycleWeapon(1); } R.step(3); };
    armed(); R.ok('weapon', 1, w.getEquippedWeapon().id);
    const sa = (name, taps, clip, turn, f) => { R.put(p); R.step(1); R.clips.length = 0; for (const k of taps) R.tap(k); R.click(); R.step(.05); const fac = R.C.specialFactor; R.step(2); R.ok(name, R.clips.join('>').includes(clip) && R.near(Math.abs(R.turn()), Math.abs(turn), .1) && R.near(fac, f, .01), JSON.stringify([R.clips.join('>'), R.turn(), R.moved(), fac])); };
    sa('plain swing', [], 'attack', 0, 0); sa('thrust', ['KeyW'], 'sa_thrust', 0, 1); sa('cut left', ['KeyA', 'KeyW'], 'sa_left', 1.35, 2); sa('cut right', ['KeyD', 'KeyW'], 'sa_right', 1.57, 2.75);
    sa('spin', ['KeyW', 'KeyS'], 'sa_spin', 3.14, 1.75); sa('half turn', ['KeyS', 'KeyW'], 'sa_half', 0, 1.75);
    R.put(p); R.step(1); R.tap('Space'); R.tap('KeyC'); R.click(); R.clips.length = 0; R.step(1.6); R.ok('leap', R.clips.join('>').includes('sa_leap'), JSON.stringify([R.clips.join('>'), R.moved()]));
    R.put(p); R.step(1); R.tap('Space'); R.step(.1); R.click(); R.clips.length = 0; R.step(1); R.ok('cut in the air', R.clips.join('>').includes('+attack_2'), R.clips.join('>'));
    R.put(p); R.step(1); cr(); R.click(); R.clips.length = 0; R.step(.5); R.ok('cut crouched', R.clips.join('>').includes('attack_3') && R.P.crouched, R.clips.join('>'));
    R.put(p); R.step(1); cr(); R.clips.length = 0; R.down('KeyD'); R.step(.3); R.click(); R.step(1.3); R.ok('cut out of a roll', R.clips.join('>').includes('tumble_r_strike'), JSON.stringify([R.clips.join('>'), R.moved()]));
    R.put(p); R.step(1); cr(); R.clips.length = 0; R.down('KeyD'); R.step(.7); R.up('KeyD'); R.click(); R.step(.9); R.ok('pressed late in a roll: cut after it', R.clips.join('>').includes('attack_3'), R.clips.join('>'));
    R.put(p); R.step(1); R.down('KeyW'); R.step(.6); R.clips.length = 0; R.click(); R.step(.6); R.ok('running swing as before', R.clips.join('>').includes('+ub_swing'), R.clips.join('>'));
  } catch (x) { R.ok('threw', false, x.stack); }
  R.end(); return R.rows;
};
