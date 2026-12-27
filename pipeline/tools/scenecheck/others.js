// The differences of 26 Dec 2026, evening ("can you fix every difference you found?"): creatures' shots hurt other creatures, dragons turn on whoever hit them,
// giants hurt with every contact, creatures ease into a way point, Rynn's 0.2 s, the room over Arokh's wings. Levels: grotto (dragons), wartok_canyons, ruined_village.
window.__others = () => {
  const e = window.__engine, AI = e.enemyManager, D = e.enemyDragons, out = [], V = e.onFootMode.feetPos.constructor; let bad = 0;
  const say = (ok, s) => { if (ok === false) bad++; out.push(`${ok === null ? 'none' : ok ? 'ok  ' : 'FAIL'} ${s}`); }, all = [...AI.enemiesById.values()].filter((n) => n.state !== 'dead' && !n.hang);
  const step = e.fixedUpdate; e.fixedUpdate = () => {};
  try {
    const fly = D.flyers.filter((f) => !f.dead), foe = all[0];
    for (const f of fly.filter((x, i) => fly.findIndex((y) => y.kind.fields === x.kind.fields) === i)) {
      const yes = f.kind.fields['Attack Others'] === 1, keep = { hp: f.hp, hunting: f.hunting, mind: f.mind, vis: f.root.visible, foe: f.foe }, other = fly.find((x) => x !== f)?.id ?? foe?.id; if (!other) continue;
      const o = fly.find((x) => x.id === other), ov = o?.root.visible; if (o) o.root.visible = true; f.root.visible = true; f.hp = 1000; f.hunting = false; f.foe = null;
      D.hurtOne?.(f.id, 5, other); const turned = f.foe === other, lost = 1000 - f.hp; f.hunting = false; D.hurt(f, 5, 'player'); const back = !f.foe && f.hunting;
      say(turned === yes && lost > 0 && back, `${f.id} (Attack Others ${yes ? 1 : 0}) struck by ${other}: ${turned ? 'turns on it' : 'takes no notice'}, lost ${lost}; struck by her: ${back ? 'after her' : 'NOT after her'}`);
      Object.assign(f, { hp: keep.hp, hunting: keep.hunting, mind: keep.mind, foe: keep.foe }); f.root.visible = keep.vis; if (o) o.root.visible = ov;
    }
    if (!fly.length) say(null, 'dragons: none here');
    const cls = Object.keys(e.effectClasses).find((c) => e.effectClasses[c].rfl === 0x15 && e.effectClasses[c].fields?.['Damage'] > 0) ?? Object.keys(e.effectClasses).find((c) => /arrow|dart|fireball|spear/.test(c) && e.effectClasses[c].fields?.['Damage'] > 0);
    const b = all.find((n) => n.kind), a = all.find((n) => n !== b && n.kind);
    if (!b || !a || !cls) say(null, `a shot between creatures: none here (${cls})`);
    else {
      const E = e.effects, ray = E.collision.raycast, hp = b.hp, ha = a.hp, st = b.state, at = b.position.clone(); at.y += b.hitHeight * 0.5; at.x -= 6; b.hp = a.hp = 1000; const bv = b.root.visible; b.root.visible = true; const pa = a.position.clone(); a.position.copy(at).setY(at.y - a.hitHeight * 0.5);
      E.collision.raycast = (o, d, m, h) => { h.hit = false; return h; };
      const real = E.hooks.riderDistance; try { E.shoot(cls, at.clone(), new V(1, 0, 0), false, null, a.id); for (let i = 0; i < 180 && b.hp === 1000; i++) E.fixedUpdate(1 / 60, e._playerPos, false); } catch (x) { out.push('     ' + x); } finally { E.collision.raycast = ray; }
      say(b.hp < 1000 && a.hp === 1000, `${cls} fired by ${a.id} at ${b.id}: it loses ${(1000 - b.hp).toFixed(1)}, the one that fired ${(1000 - a.hp).toFixed(1)}; it turns on ${b.foe?.id ?? 'nobody'}`);
      b.hp = hp; a.hp = ha; b.foe = null; b.state = st; b.root.visible = bv; a.position.copy(pa);
    }
    const g = all.find((n) => n.kind?.rfl === 0x3b);
    if (!g) say(null, 'a giant: none here');
    else { let n = 0; const t = AI.touches, k = [g.state, g.velocity.clone(), g.trampleWait]; AI.touches = () => true; g.state = 'chase'; g.velocity.set(2, 0, 0); g.trampleWait = 0; for (let i = 0; i < 60; i++) AI.trample(g, 1 / 60, e._playerPos, () => n++); AI.touches = t; [g.state, , g.trampleWait] = k; g.velocity.copy(k[1]); say(n >= 25, `${g.id}'s foot on her for a second: ${n} times ${g.kind.fields['Damage To Inflict']} points`); }
    const w = all.find((n) => n.moveSpeed > 3);
    if (!w) say(null, 'a runner: none here');
    else { const k = w.velocity.clone(), y = w.facingYaw, dw = AI.isDeepWaterAhead; AI.isDeepWaterAhead = () => false; const go = (m) => { w.velocity.set(w.moveSpeed, 0, 0); AI.goTo(w, new V(w.position.x + m, w.position.y, w.position.z), true, 1 / 60); return Math.hypot(w.velocity.x, w.velocity.z); }; const far = go(10), near = go(0.6); AI.isDeepWaterAhead = dw; w.velocity.copy(k); w.facingYaw = y; say(near <= 2.45 && far > 2.9, `${w.id} runs ${far.toFixed(2)} m/s far off, ${near.toFixed(2)} m/s 0.6 m before its goal`); }
    const R = e.onFootMode, kv = R.velocity.clone(), kf = [R.wantForward, R.wantRight], fm = R.followMouse; R.followMouse = () => {}; const top = R.balance.runSpeed.value;
    const pace = (f, from) => { R.velocity.set(-Math.sin(R.facingYaw) * from, 0, -Math.cos(R.facingYaw) * from); R.wantForward = f; R.wantRight = 0; let i = 0; const v = () => Math.hypot(R.velocity.x, R.velocity.z); for (; i < 120 && Math.abs(v() - (f ? top : 0)) > 0.01; i++) R.stepOriginalControls(1 / 60, f ? top : 0, false); return i / 60; };
    R.paceYawLast = R.facingYaw; /* as after any step on the ground (28 Dec 2026: she was in the air, and the rate was set anew in every step) */ const up = pace(1, 0), down = pace(0, top); delete R.followMouse; R.velocity.copy(kv); [R.wantForward, R.wantRight] = kf; say(Math.abs(up - 0.2) < 0.025 && Math.abs(down - 0.2) < 0.025, `Rynn runs after ${up.toFixed(2)} s and stands after ${down.toFixed(2)} s`);
    const F = e.flightMode, rc = F.collision.raycast, inp = F.input, fs = F.state; let seen = [], roof = 3; try { F.collision.raycast = (o, d, m, h) => { if (d.y > 0.9) seen.push([o.x, o.z]); h.hit = d.y > 0.9 && seen.length === roof; return h; }; F.input = new Proxy(inp, { get: (o, p) => p === 'wasKeyPressed' ? (c) => c === 'Space' : typeof o[p] === 'function' ? o[p].bind(o) : o[p] }); F.state = 'ground'; F.stepGround(1 / 60); } catch (x) { out.push('     ' + x); } finally { F.collision.raycast = rc; F.input = inp; }
    if (!F.root) say(null, 'Arokh: none here'); else say(seen.length === 2 && F.state !== 'ground', /* head and tail root (0x1016c8bc; until 26 Dec 2026 we took his wings) */ `Arokh looks up from ${seen.length} places (${seen.map((s) => Math.hypot(s[0] - F.pos.x, s[1] - F.pos.z).toFixed(1)).join(', ')} m off his middle); with nothing over those two he takes off (roofs over wings: lastopen.js): ${F.state !== 'ground'}`); F.state = fs;
  } finally { delete e.fixedUpdate; if (!e.fixedUpdate) e.fixedUpdate = step; }
  return `${bad ? 'FAIL' : 'ok'}: ${bad} wrong\n` + out.join('\n');
};
// Two dragons (or drones) near each other, one struck by the other: 30 s of the real game with Rynn out of sight. Does it fly at the other, hit it, and stay sound?
window.__duel = async (n = 1800) => {
  const e = window.__engine, D = e.enemyDragons, live = D.flyers.filter((f) => !f.dead && f.kind.fields['Attack Others'] === 1); if (live.length < 2) return 'none here';
  let best = null; for (const a of live) for (const b of live) { if (a === b) continue; const d = a.root.position.distanceTo(b.root.position); if (!best || d < best.d) best = { a, b, d }; }
  const { a, b } = best, step = e.fixedUpdate.bind(e), find = e.powers.isInvisible, out = [], hurt = e.combatSystem.hurt; e.powers.isInvisible = () => true; e.fixedUpdate = () => {};
  a.root.visible = b.root.visible = true; a.dormant = b.dormant = false; if (best.d > 40) b.root.position.copy(a.root.position).add({ x: 14, y: 0, z: 0 }); const hp = [a.hp, b.hp]; let near = 1e9, foes = 0, bad = 0, moved = 0; const was = a.root.position.clone();
  try { D.hurtOne(a.id, 1, b.id);
    for (let i = 0; i < n && !a.dead && !b.dead; i++) { step(1 / 60); if (a.foe === b.id) foes++; const d = a.root.position.distanceTo(b.root.position); near = Math.min(near, d); const m = a.root.position.distanceTo(was); if (m > 1.5) bad++; moved += m; was.copy(a.root.position); if (![d, a.hp, b.hp].every(Number.isFinite)) { bad = 999; break; } if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0)); }
  } finally { e.powers.isInvisible = find; delete e.fixedUpdate; }
  return `${bad || a.hp === hp[0] - 1 && b.hp === hp[1] ? 'FAIL' : 'ok'} ${a.id} struck by ${b.id}, ${best.d.toFixed(1)} m apart at first: after it for ${(foes / 60).toFixed(1)} s, nearest ${near.toFixed(1)} m, flew ${moved.toFixed(0)} m, jumps ${bad}; health ${hp[0]} > ${a.hp.toFixed(0)} and ${hp[1]} > ${b.hp.toFixed(0)}${a.dead ? ', the first is dead' : ''}${b.dead ? ', the second is dead' : ''}`;
};
// Broken floors (0x10029290) fall until their middle meets the ground and stay lying there; the original never takes one away. Without ground under them they may go.
window.__floorsLie = () => {
  const e = window.__engine, L = e.levelLogic, V = e._playerPos.constructor, out = { lie: 0, noGround: [], wrong: [] }, real = e.fixedUpdate, W = e.collisionWorld, h = { hit: false, distance: 0, point: new V(), normal: new V() }, play = L.hooks.playSound; e.fixedUpdate = () => {}; L.hooks.playSound = () => {};
  try {
    const all = [...L.floors.values()].filter((f) => !f.pieces.length && !f.broken && (f.whole?.ent ?? f.ent).root.visible); for (const f of all) L.breakNow(f); for (let i = 0; i < 1200; i++) L.updateFloors(1 / 60, null, false);
    for (const f of all) { f.root.updateMatrixWorld(true); const m = f.middle.clone().applyMatrix4(f.root.matrixWorld); h.hit = false; W.raycast(m.clone().setY(m.y + 0.1), new V(0, -1, 0), 300, h); const gap = h.hit ? h.distance - 0.1 : null;
      if (gap === null && !f.root.visible) out.noGround.push(f.id); else if (f.root.visible && Math.abs(gap) < 0.15) out.lie++; else out.wrong.push([f.id, f.root.visible, gap && +gap.toFixed(2)]); }
  } finally { delete e.fixedUpdate; if (!e.fixedUpdate) e.fixedUpdate = real; L.hooks.playSound = play; }
  return { ...out, wrong: out.wrong.slice(0, 8), wrongs: out.wrong.length };
};
// Her call and Arokh: he sets off 0.2 s after it began or 0.8 s before it ends, and answers 0.2 s after its end (at least 1.2 s after its beginning).
window.__answer = () => {
  const F = window.__engine.flightMode, V = F.pos.constructor, A = F.audio, say = F.say, list = F.sounds['Dragon Call Sound'], out = [], place = F.landingPlace, play = A.playFile; if (!F.root || !list) return 'none here'; const keep = [F.known, F.state, F.active, F.pos.clone()];
  try { F.known = true; F.active = false; A.playFile = () => {}; F.landingPlace = () => new V(F.pos.x + 60, F.pos.y, F.pos.z);
    for (const s of [0.8, 1.6]) { F.callLengths?.clear(); for (const f of list) F.callLengths?.set(f, s); F.state = 'waiting'; F.pendingAnswer = null; let said = null, off = null, t = 0; F.say = (x) => { if (x === 'Call Response Sounds') said = t; }; F.call(new V(F.pos.x + 60, F.pos.y, F.pos.z), 0);
      for (; t < 4; t += 1 / 60) { F.updateAlways(1 / 60); if (off === null && F.timer > 0) off = t; } const a = Math.max(1.2, s + 0.2); out.push(`${Math.abs(said - a) < 0.04 && Math.abs(off - (a - 1)) < 0.04 ? 'ok' : 'FAIL'} a call of ${s} s: he sets off after ${off?.toFixed(2)} s, answers after ${said?.toFixed(2)} s`); }
  } finally { A.playFile = play; delete F.say; delete F.landingPlace; F.pendingAnswer = null; [F.known, F.state, F.active] = keep; F.pos.copy(keep[3]); }
  return out.join('\n');
};
