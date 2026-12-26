// Plays as a person does: several keys at once, the mouse turning, short taps, blows on the run. The whole game steps on a private clock, pictures included, and
// every picture is looked at for whatever is not natural, not for one known bug (owner, 25 Dec 2026: "so such pointing out will get redundant").
//   await __asPlayer('spam_wa', { fps: 60, weapon: 'atimar_blade' | null })      one of __habits, or a function (t, R) => void that presses keys
//   await __asPlayerAll({ fps: [40, 60, 144] })                                   all habits, armed and with empty hands -> only what is wrong
// Looks for: a joint that leaps in one picture (pop), clips that flip to and fro (flicker), her heading going in jerks while the mouse turns evenly (jerk),
// feet that do not step while she moves or turns (slide), running keys held but slow (slow), feet off or under the ground (height), keys let go and she does not rest (stuck).
window.__habits = {
  run: (t, R) => R.hold('KeyW'), run_look: (t, R) => { R.hold('KeyW'); R.look(1.6); },
  wd_left: (t, R) => { R.hold('KeyW', 'KeyD'); R.look(1.6); }, wd_flick: (t, R) => { R.hold('KeyW', 'KeyD'); R.look(t % 1.2 < 0.35 ? 5 : 0); }, wd_back: (t, R) => { R.hold('KeyW', 'KeyD'); R.look(t % 1 < 0.5 ? 0.5 : 3); },
  wd_look: (t, R) => { R.hold('KeyW', 'KeyD'); R.look(t % 2 < 1 ? 2 : -2); }, wa_look: (t, R) => { R.hold('KeyW', 'KeyA'); R.look(t % 2 < 1 ? -2.4 : 2.4); }, wd: (t, R) => R.hold('KeyW', 'KeyD'), d_look: (t, R) => { R.hold('KeyD'); R.look(1.5); }, s_look: (t, R) => { R.hold('KeyS'); R.look(1.5); }, sd: (t, R) => R.hold('KeyS', 'KeyD'),
  spam_wa: (t, R) => { const k = t % 0.24; R.hold(...(k < 0.08 ? ['KeyW'] : k < 0.12 ? ['KeyW', 'KeyA'] : k < 0.2 ? ['KeyA'] : [])); }, spam_w: (t, R) => R.hold(...(t % 0.2 < 0.1 ? ['KeyW'] : [])), spam_ad: (t, R) => R.hold(t % 0.3 < 0.15 ? 'KeyA' : 'KeyD'), spam_ws: (t, R) => R.hold(t % 0.3 < 0.15 ? 'KeyW' : 'KeyS'), hold_w_spam_a: (t, R) => R.hold('KeyW', ...(t % 0.24 < 0.12 ? ['KeyA'] : [])),
  run_strike: (t, R) => { R.hold('KeyW'); if (R.every(0.35)) R.click(); }, strafe_strike: (t, R) => { R.hold('KeyD'); if (R.every(0.35)) R.click(); }, run_look_strike: (t, R) => { R.hold('KeyW'); R.look(1.6); if (R.every(0.4)) R.click(); }, stand_strike: (t, R) => { if (R.every(0.3)) R.click(); }, strike_then_run: (t, R) => { if (R.every(1.5)) R.click(); R.hold(...(t % 1.5 > 0.3 ? ['KeyW'] : [])); },
  guard_look: (t, R) => { R.guard(true); R.look(t % 3 < 1.5 ? 1.8 : -1.8); }, guard_slow_look: (t, R) => { R.guard(true); R.look(0.7); }, guard_on_off: (t, R) => { R.guard(t % 0.5 < 0.25); R.hold(...(t % 1 < 0.5 ? ['KeyW'] : [])); }, stand_look: (t, R) => R.look(1.8), crouch_look: (t, R) => { R.hold('KeyC'); R.look(1.5); },
  crouch_strike: (t, R) => { R.hold(...(t % 0.7 < 0.35 ? ['KeyC'] : [])); if (R.every(0.25)) R.click(); }, crouch_run: (t, R) => R.hold('KeyW', ...(t % 0.5 < 0.2 ? ['KeyC'] : [])), jump_strike: (t, R) => { R.hold('KeyW', ...(t % 1.1 < 0.1 ? ['Space'] : [])); if (R.every(0.45)) R.click(); }, jump_side: (t, R) => R.hold('KeyD', ...(t % 1.6 < 0.1 ? ['Space'] : [])), roll_strike: (t, R) => { R.hold('KeyD', ...(t % 1.2 < 0.1 ? ['AltLeft'] : [])); if (R.every(0.4)) R.click(); },
  mash1: (t, R) => R.mash(1), mash2: (t, R) => R.mash(2), mash3: (t, R) => R.mash(3), mash4: (t, R) => R.mash(4),
};
window.__judder = (rows, names, parts) => {
  const out = []; for (const [at, what] of parts) names.forEach((name, k) => {
    let far = 0, change = 0, was = null; for (let i = 1; i < rows.length; i++) { const a = rows[i - 1], b = rows[i]; if (a.moved || b.moved) { was = null; continue; } const v = [0, 1, 2].map((c) => b.j[k][at + c] - a.j[k][at + c]), d = Math.hypot(...v); if (d > 0.4) { was = null; continue; } if (was) { far += d; change += Math.hypot(v[0] - was[0], v[1] - was[1], v[2] - was[2]); } was = v; }
    if (far / rows.length > 0.0004) out.push([name, what, +(change / far).toFixed(2)]); });
  return out.sort((x, y) => y[2] - x[2]);
};
window.__asPlayer = async (habit, o = {}) => {
  const e = window.__engine, P = e.onFootMode, C = e.combatSystem, A = e.animationSystem, I = e.input, V = P.feetPos.constructor, step = Object.getPrototypeOf(e).fixedUpdate, paint = Object.getPrototypeOf(e).render, fps = o.fps ?? 60; let dt = 1 / fps; /* o.uneven: picture times and mouse as at a real desk: +-35 %, whole counts, every 8 ms */ let owed = 0, sinceMouse = 0;
  const held = new Set(), pressed = new Set(); let guard = false, click = false, dx = 0, t = 0; const press = habit instanceof Function ? habit : window.__habits[habit]; let seed = o.seed ?? 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const last = {}; let until = 0, keys = [], turn = 0;
  const R = { P, C, hold: (...k) => { for (const x of k) if (!held.has(x)) { held.add(x); pressed.add(x); } for (const x of [...held]) if (!k.includes(x)) held.delete(x); }, look: (rate) => { R.rate = rate; if (!o.uneven) { dx = -rate * dt / 0.0022; return; } owed -= rate * dt / 0.0022; sinceMouse += dt; if (sinceMouse >= 0.008) { sinceMouse = 0; const n = Math.trunc(owed * (0.6 + rnd() * 0.8)); dx = n; owed -= n; } }, guard: (g) => { guard = g; }, click: () => { click = true; }, every: (s) => { const n = Math.floor(t / s); if (last[s] === n) return false; last[s] = n; return true; },
    mash: (s) => { if (t >= until) { if (until === 0) seed = 100 + s * 7919; until = t + 0.04 + rnd() * 0.3; const all = ['KeyW', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'Space', 'KeyC', 'KeyC', 'AltLeft']; keys = all.filter(() => rnd() < 0.28); turn = rnd() < 0.5 ? (rnd() - 0.5) * 5 : 0; guard = rnd() < 0.15; if (rnd() < 0.5) click = true; } R.hold(...keys); R.look(turn); } };
  const real = {}; for (const k of ['isKeyDown', 'wasKeyPressed', 'wasMousePressed', 'isMouseDown', 'consumeMouseDelta']) real[k] = I[k];
  I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = (c) => pressed.has(c); I.wasMousePressed = (b) => b === 0 && click; I.isMouseDown = (b) => b === 2 && guard; I.consumeMouseDelta = (v) => { v.x = dx; v.y = 0; dx = 0; return v; };
  e.fixedUpdate = () => {}; e.render = () => {}; const m = e.rendererManager, god = C.invulnerable; C.invulnerable = true; m.render = () => {}; const em = e.enemyManager, others = em.enemies; if (!o.enemies) em.enemies = [];
  const place = o.at ?? (window.__openAt ??= {})[e.activeLevelId] ?? (window.__openAt[e.activeLevelId] = __open(9).p.clone()); const bones = []; P.avatarGroup.traverse((b) => { if (b.isBone && /_wrynn$|_head$|hand$|foot$|_chest$|calf$/.test(b.name)) bones.push(b); });
  const start = () => { P.placeAtSpawn({ position: [place.x, place.y + 0.05, place.z], rotationY: o.yaw ?? 0 }); P.facingYaw = P.cameraYaw = o.yaw ?? 0; }; start(); C.dead = false; P.setDead(false); C.hp = C.maxHp;
  if (o.weapon !== undefined) { const bag = e.inventory; if (o.weapon) bag.addWeapon(o.weapon); bag.equippedWeaponId = o.weapon; bag.emitChanged?.(); P.finishHandNow?.(); }
  const cam = e.rendererManager.camera, rows = [], bad = [], from = new V(); let over = 0, tick = 0;
  const frame = () => {
    over += dt; while (over >= 1 / 60 - 1e-9) { step.call(e, 1 / 60); over -= 1 / 60; pressed.clear(); click = false; } paint.call(e, Math.min(1, over * 60), dt);
    const n = A.actors.get('player'); P.avatarGroup.updateMatrixWorld(true); cam.updateMatrixWorld(true); P.avatarGroup.getWorldPosition(from); const q = P.avatarGroup.rotation.y, c = Math.cos(-q), s = Math.sin(-q);
    const j = bones.map((b) => { const w = b.getWorldPosition(new V()).sub(from); const e0 = w.clone().add(from).applyMatrix4(cam.matrixWorldInverse); return [w.x * c + w.z * s, w.y, -w.x * s + w.z * c, w.x + from.x, w.y + from.y, w.z + from.z, e0.x, e0.y, e0.z]; });
    rows.push({ t, j, yaw: q, x: from.x, y: from.y, z: from.z, clip: (n.activeMixerAction?.getClip().name ?? '') + (n.upperBodyAction ? '+' + n.upperBodyAction.getClip().name.split('#')[0] : ''), base: n.activeMixerAction?.getClip().name ?? '', ground: P.grounded, v: Math.hypot(P.velocity.x, P.velocity.z), busy: !!P.travel || P.dodgeTimer > 0 || P.crouched || P.attackPlanted && P.attackTimer > 0 || !P.grounded || guard, swing: P.attackTimer > 0, look: R.rate ?? 0, keys: [...held, guard ? 'GUARD' : ''].join('+') });
  };
  try {
    over = 0; for (let i = 0; i < fps * 1.2; i++) frame(); rows.length = 0; t = 0; const long = o.seconds ?? 6;
    for (; t < long; t += dt) { if (o.uneven) dt = (0.65 + rnd() * 0.7) / fps; R.rate = 0; press(t, R); frame(); if (++tick % 40 === 0) await new Promise((r) => setTimeout(r, 0)); if (Math.hypot(from.x - place.x, from.z - place.z) > (o.room ?? 8) || from.y < place.y - 2.5) { start(); for (let i = 0; i < 3; i++) frame(); rows.at(-1).moved = rows.at(-2).moved = rows.at(-3).moved = true; } }
    // what is not natural?
    const say = (kind, r, ...x) => { if (bad.filter((b) => b[0] === kind).length < (o.most ?? 4)) bad.push([kind, +r.t.toFixed(2), ...x, r.clip, r.keys]); };
    const count = { pop: 0, flicker: 0, jerk: 0, slide: 0, slow: 0, height: 0 }; let slowFor = 0, still = 0; const cl = []; // clip changes
    for (let i = 4; i < rows.length - 4; i++) {
      const r = rows[i], p = rows[i - 1], near = rows.slice(i - 4, i + 5); if (near.some((x) => x.moved)) { slowFor = still = 0; continue; }
      let top = 0, who = ''; for (let k = 0; k < bones.length; k++) { const d = Math.hypot(r.j[k][0] - p.j[k][0], r.j[k][1] - p.j[k][1], r.j[k][2] - p.j[k][2]); let usual = 0; for (const w of [-3, -2, -1, 1, 2, 3]) { const a = rows[i + w], b = rows[i + w - 1]; usual = Math.max(usual, Math.hypot(a.j[k][0] - b.j[k][0], a.j[k][1] - b.j[k][1], a.j[k][2] - b.j[k][2])); } if (d > 0.07 && d > 2 * usual && d > top) { top = d; who = bones[k].name; } }
      if (top) { count.pop++; say('pop', r, `${who} ${top.toFixed(2)} m`, `from ${p.clip}`); }
      if (r.base !== p.base) cl.push([r.t, p.base, r.base]);
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); if (r.look && !r.busy && near.every((x) => x.look === r.look)) { const d = wrap(r.yaw - p.yaw) * fps; if (Math.abs(d - r.look) > Math.abs(r.look) * 0.7 + 0.15) { count.jerk++; say('jerk', r, `turns ${d.toFixed(2)} rad/s, mouse ${r.look}`); } }
      const runs = /KeyW|KeyA|KeyD/.test(r.keys) && !/Shift/.test(r.keys) && !(r.keys.includes('KeyA') && r.keys.includes('KeyD')) && !(r.keys.includes('KeyW') && r.keys.includes('KeyS')); slowFor = runs && !r.busy && r.v < 2.3 && r.keys === p.keys ? slowFor + dt : 0; if (slowFor > 0.35) { count.slow++; say('slow', r, `${r.v.toFixed(1)} m/s`); }
      // feet: over 0.4 s she turned 25 degrees or went half a metre, and neither foot joint moved against her body
      const b0 = rows[i - Math.min(i, Math.round(0.4 * fps))]; if (r.ground && b0.ground && r.base === b0.base && Math.abs(wrap(r.yaw - b0.yaw)) > 0.43) { let most = 0; bones.forEach((b, k) => { if (/foot$/.test(b.name)) for (let w = i - Math.round(0.4 * fps); w < i; w += 2) if (rows[w]) most = Math.max(most, Math.hypot(rows[w].j[k][0] - r.j[k][0], rows[w].j[k][1] - r.j[k][1], rows[w].j[k][2] - r.j[k][2])); }); if (most < 0.03) { count.slide++; say('slide', r, 'turns, feet still'); } }
      if (r.ground && p.ground && Math.abs(r.y - p.y) > 0.12) { count.height++; say('height', r, `${(r.y - p.y).toFixed(2)} m in one picture`); }
    }
    for (let i = 0; i + 5 < cl.length; i++) if (cl[i + 5][0] - cl[i][0] < 0.7) { count.flicker++; if (bad.filter((b) => b[0] === 'flicker').length < 3) bad.push(['flicker', +cl[i][0].toFixed(2), cl.slice(i, i + 6).map((c) => c[2]).join('>')]); }
    // Judder: on a fast screen everything has to move on in every picture. What only moves with the 60 steps a second stands still in between (owner, 165 Hz, 26 Dec 2026).
    // For each joint, against her body and against the camera: how much its speed changes from picture to picture, as a share of the speed itself. Even: under 0.35. Stepping: 1 and more.
    const judder = window.__judder(rows, bones.map((b) => b.name), [[0, 'body'], [6, 'screen']]); if (judder[0]?.[2] > (o.judder ?? 0.5)) bad.push(['judder', ...judder.slice(0, 3)]);
    held.clear(); guard = false; for (let i = 0; i < fps * 3; i++) frame(); if (P.velocity.length() > 0.4 || P.travel || P.attackTimer > 0 || P.crouched || !/idle|rest|stand|breath|wait|taunt|look/i.test(rows.at(-1).base)) bad.push(['stuck', rows.at(-1).clip, +P.velocity.length().toFixed(2), !!P.travel, P.crouched]);
    return { habit: String(habit).slice(0, 30), fps, count, bad, judder: judder.slice(0, 2), ...(o.raw ? { rows: rows.map((r) => [+r.t.toFixed(3), r.clip, +r.v.toFixed(2), +r.yaw.toFixed(3), +(r.y).toFixed(3), r.keys, ...(o.joints ? bones.flatMap((b, k) => o.joints.test(b.name) ? [b.name.slice(2), ...r.j[k].slice(0, 3).map((x) => +x.toFixed(2))] : []) : [])]) } : {}) };
  } finally { Object.assign(I, {}); for (const k in real) delete I[k]; delete e.fixedUpdate; delete e.render; delete m.render; em.enemies = others; C.invulnerable = god; }
};
window.__asPlayerAll = async (o = {}) => {
  const out = [], sum = {}; for (const w of o.weapons ?? ['atimar_blade', null]) for (const f of o.fps ?? [60]) for (const h of o.only ?? Object.keys(__habits)) { let r; try { r = await __asPlayer(h, { ...o, fps: f, weapon: w }); } catch (x) { r = { habit: h, threw: String(x.stack).slice(0, 400) }; } const n = r.count ? Object.values(r.count).reduce((a, b) => a + b, 0) : 1; if (n || r.bad?.length) out.push([h, w ?? 'empty', f, r.threw ?? JSON.stringify(r.count).replace(/"|\w+:0,?/g, ''), ...(r.bad ?? [])]); if (r.count) for (const k in r.count) sum[k] = (sum[k] ?? 0) + r.count[k]; }
  return { sum, out };
};
