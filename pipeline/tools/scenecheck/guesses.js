// The guesses of ours that the original's code settled on 26 Dec 2026, one line each: pushed rocks, how fast creatures are, the duck's share, turrets, Arokh's
// headroom, her turning feet. Levels: volcano (knights, turrets), ruined_village (rocks, Arokh). What a level does not have says "none here".
window.__guesses = () => {
  const e = window.__engine, out = [], L = e.levelLogic, AI = e.enemyManager, V = e.onFootMode.feetPos.constructor; let bad = 0;
  const say = (ok, s) => { if (ok === false) bad++; out.push(`${ok === null ? 'none' : ok ? 'ok  ' : 'FAIL'} ${s}`); };
  const rock = L.boulders.find((b) => b.health > 0 && !b.held && !b.waiting);
  if (!rock) say(null, 'a rock to push: none here');
  else {
    const c = rock.center.clone(), at = new V(c.x - rock.radius - 0.3, c.y - rock.radius, c.z), real = L.collisionWorld.raycast;
    L.collisionWorld.raycast = (o, d, m, h) => { h.hit = false; return h; };
    try { L.updateBoulders(1 / 60, at, new V(1, 0, 0), 4.4); say(Math.abs(rock.vel.x - 4.4) < 0.2, `a rock she runs into at 4.4 m/s goes ${rock.vel.x.toFixed(2)} m/s`); }
    finally { L.collisionWorld.raycast = real; rock.center.copy(c); rock.vel.set(0, 0, 0); rock.resting = true; L.placeBoulder(rock); }
  }
  const all = [...AI.enemiesById.values()], by = {};
  for (const n of all) { const top = Number(n.kind?.fields['Max Speed (lu/s)']) * 4; if (top > 0) (by[n.kind.cls] ??= []).push(n.moveSpeed / top); }
  const shares = Object.values(by).flat(), many = Object.values(by).filter((l) => l.length > 3);
  if (!shares.length) say(null, 'creatures: none here');
  else say(Math.min(...shares) > 0.94 && Math.max(...shares) < 1.16 && (!many.length || many.some((l) => Math.max(...l) - Math.min(...l) > 0.03)), `${shares.length} creatures move at ${Math.min(...shares).toFixed(2)} to ${Math.max(...shares).toFixed(2)} times their class's speed`);
  const k = all.find((n) => Number(n.kind?.fields['Defense Reduction %(0-100)']) > 0 && n.state !== 'dead' && !n.hang);
  if (!k) say(null, 'one that ducks behind armour: none here');
  else { const hp = k.hp, s = k.state; k.hp = 1000; k.state = 'chase'; k.duckTimer = 1; AI.applyDamage(k.id, 40, 'script', 0, 0); const lost = 1000 - k.hp; k.hp = 1000; k.duckTimer = 0; AI.applyDamage(k.id, 40, 'script', 0, 0); const plain = 1000 - k.hp; k.hp = hp; k.state = s; say(Math.abs(lost / plain - 0.25) < 0.05, `${k.kind.cls}: ${lost.toFixed(1)} of ${plain.toFixed(1)} points while it ducks`); }
  const T = e.turrets ?? Object.values(e).find((o) => o?.turrets && o.setHealthScale && o.at), t = T?.turrets.find((x) => !x.dead);
  if (!t) say(null, 'a turret: none here');
  else {
    const keep = { ...t }, rot = t.root.rotation.clone(), shoot = T.effects.shoot, ray = T.collision.raycast; let shots = 0, first = 0, most = 0, was = t.yaw;
    T.effects.shoot = () => { shots++; }; T.collision.raycast = (o, d, m, h) => { h.hit = false; return h; };
    const target = t.root.position.clone(); target.x -= Math.sin(t.yaw + 1.2) * 15; target.z -= Math.cos(t.yaw + 1.2) * 15; target.y += t.height;
    try { for (let i = 1; i <= 600; i++) { T.fixedUpdate(1 / 60, target, true); if (i === 1) first = Math.abs(t.yaw - was) * 60; most = Math.max(most, Math.abs(t.yaw - was) * 60); was = t.yaw; } }
    finally { T.effects.shoot = shoot; T.collision.raycast = ray; Object.assign(t, keep); t.root.rotation.copy(rot); }
    say(first < t.aimSpeed * 0.2 && most <= t.aimSpeed * 1.01 && shots > 0, `turret ${t.id}: begins turning at ${first.toFixed(2)}, at most ${most.toFixed(2)} of ${t.aimSpeed} rad/s, ${shots} shots in 10 s`);
  }
  const F = e.flightMode, ray = F.collision.raycast, inp = F.input, st = F.state; let room = 0;
  try { F.collision.raycast = (o, d, m, h) => { if (d.y > 0.9) room = Math.max(room, m + 2); h.hit = d.y > 0.9; h.distance = 1; return h; };
    F.input = new Proxy(inp, { get: (o, p) => p === 'wasKeyPressed' ? (c) => c === 'Space' : typeof o[p] === 'function' ? o[p].bind(o) : o[p] }); F.stepGround(1 / 60); } catch (x) { out.push('     ' + x); } finally { F.collision.raycast = ray; F.input = inp; F.state = st; }
  say(Math.abs(room - 6000 / 512) < 0.05, `Arokh needs ${room.toFixed(2)} m over him to take off`);
  const R = e.onFootMode, tr = R.turnRate, tp = R.turnPose; R.turnRate = 0.3; R.turnPose = 0; const turns = R.turnsOnTheSpot(1 / 60); R.turnRate = tr; R.turnPose = tp;
  say(turns, 'her feet step when she turns at 0.3 rad/s');
  return `${bad ? 'FAIL' : 'ok'}: ${bad} wrong\n` + out.join('\n');
};
