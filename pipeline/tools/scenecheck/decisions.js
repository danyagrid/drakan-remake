// The owner's decisions of 25 Dec 2026. Needs moves.js, goto.js.
//   await __healthScale(['volcano','wartok_canyons'])  -> bad: [] ; everyone's health on every difficulty, and that a change in mid-game keeps the share
//   await __bareGuard()  -> [ok|FAIL, what, measured]; Ruined Village: the pose, and what the guard takes off a blow
window.__healthScale = async (levels) => {
  const out = { bad: [] }, S = { easy: 0.75, normal: 1, hard: 1.28, impossible: 1.9 }, cut = (v) => Math.max(1, Math.trunc(v + 1e-9));
  for (const level of levels) {
    if (window.__engine.activeLevelId !== level) await __goto(level);
    const e = window.__engine, C = e.combatSystem, F = e.flightMode, all = [C, F, e.enemyManager, e.enemyDragons, e.turrets], set = (k) => all.forEach((a) => a.setHealthScale(k));
    set(1); const near = (a, b) => Math.abs(a - b) <= 1;
    const base = { rynn: C.maxHp, arokh: F.maxHp(), e: e.enemyManager.enemies.map((x) => x.maxHp), hp: e.enemyManager.enemies.map((x) => x.hp), d: e.enemyDragons.flyers.map((x) => x.hp), t: e.turrets.turrets.map((x) => x.hp) };
    const row = out[level] = { creatures: base.e.length, dragons: base.d.length, turrets: base.t.length };
    C.hp = C.maxHp / 2;
    for (const [name, k] of Object.entries(S)) {
      set(k); row[name] = [C.maxHp, F.maxHp()];
      if (C.maxHp !== cut(base.rynn / k) || F.maxHp() !== cut(base.arokh / k)) out.bad.push([level, name, 'hers', C.maxHp, F.maxHp()]);
      if (!near(C.hp, C.maxHp / 2)) out.bad.push([level, name, 'share', C.hp]);
      e.enemyManager.enemies.forEach((x, i) => { if (base.e[i] > 0 && (x.maxHp !== cut(base.e[i] * k) || (base.hp[i] === base.e[i] && x.hp !== x.maxHp))) out.bad.push([level, name, x.id, x.hp, x.maxHp, base.e[i]]); if (base.hp[i] <= 0 && x.hp > 0) out.bad.push([level, name, x.id, 'woke']); });
      e.enemyDragons.flyers.forEach((x, i) => { if (!near(x.hp, base.d[i] * k)) out.bad.push([level, name, x.id, x.hp, base.d[i]]); });
      e.turrets.turrets.forEach((x, i) => { if (!near(x.hp, base.t[i] * k)) out.bad.push([level, name, x.id, x.hp, base.t[i]]); });
    }
    set(1); C.hp = C.maxHp;
  }
  // A level entered on Impossible: its creatures start with 190 % of the health.
  const e = window.__engine, all = [e.combatSystem, e.flightMode, e.enemyManager, e.enemyDragons, e.turrets]; const was = e.enemyManager.enemies.map((x) => x.maxHp); all.forEach((a) => a.setHealthScale(1.9));
  const here = e.activeLevelId; await __goto('ruined_village'); await __goto(here); const now = window.__engine.enemyManager.enemies.map((x) => x.maxHp);
  now.forEach((v, i) => { if (was[i] > 0 && v !== cut(was[i] * 1.9)) out.bad.push(['entered on impossible', i, v, was[i]]); }); if (e.combatSystem.maxHp !== 52) out.bad.push(['hers after entering', e.combatSystem.maxHp]);
  all.forEach((a) => a.setHealthScale(1)); return out;
};
window.__bareGuard = async () => {
  const e = window.__engine, R = window.__mv(), P = R.P, V = P.feetPos.constructor, C = e.combatSystem, out = [], ok = (w, g, i) => out.push([g ? 'ok' : 'FAIL', w, i]);
  const j = (n) => { let r = null; P.avatarGroup.traverse((o) => { if (o.name === n) r = o; }); return r.getWorldPosition(new V()); }, sum = (v) => v.toArray().map((x) => +x.toFixed(2));
  const pose = (how, t) => { R.up(); P.avatarGroup.updateMatrixWorld(true); e.animationSystem.setGuarding('player', true, how); for (let i = 0; i < t * 60; i++) e.animationSystem.update(1 / 60); P.avatarGroup.updateMatrixWorld(true); };
  try {
    e.fixedUpdate = () => {}; R.step(2); // she has landed and stands
    e.animationSystem.setGuarding('player', false); for (let i = 0; i < 90; i++) e.animationSystem.update(1 / 60); P.avatarGroup.updateMatrixWorld(true);
    const low = () => Math.min(...['j_25_rtoe', 'j_31_ltoe'].map((n) => j(n).y)), floor = low(), stood = j('j_05_head').y, f = new V(-Math.sin(P.facingYaw), 0, -Math.cos(P.facingYaw));
    pose('bare', 1); const h = j('j_05_head'), l = j('j_12_lhand'), r = j('j_17_rhand'), el = j('j_11_lforearm'), er = j('j_16_rforearm'), ahead = (p) => p.clone().sub(h).dot(f);
    ok('both fists before her face', [l, r].every((p) => Math.abs(p.y - h.y) < 0.2 && ahead(p) > 0.12 && ahead(p) < 0.5), { up: [l, r].map((p) => +(p.y - h.y).toFixed(2)), ahead: [l, r].map((p) => +ahead(p).toFixed(2)) });
    const side = (p) => p.clone().sub(h).dot(new V(f.z, 0, -f.x)); ok('fists in the middle, one on each side', Math.abs(side(l) + side(r)) < 0.06 && side(l) * side(r) < 0, [+side(l).toFixed(2), +side(r).toFixed(2)]);
    ok('elbows under the fists', el.y < l.y - 0.08 && er.y < r.y - 0.08, [+(l.y - el.y).toFixed(2), +(r.y - er.y).toFixed(2)]);
    ok('fists apart, not through each other', l.distanceTo(r) > 0.12 && l.distanceTo(r) < 0.5, +l.distanceTo(r).toFixed(2));
    ok('feet on the ground', Math.abs(low() - floor) < 0.03, +(low() - floor).toFixed(3)); ok('she stands, a little lower', stood - h.y > 0.02 && stood - h.y < 0.25, +(stood - h.y).toFixed(2));
    const a = j('j_31_ltoe'), b = j('j_25_rtoe'); ok('one foot ahead', Math.abs(a.clone().sub(b).dot(f)) > 0.15, +a.clone().sub(b).dot(f).toFixed(2));
    out.push(['info', 'toes', { floor: +(floor - P.feetPos.y).toFixed(3), left: +(a.y - P.feetPos.y).toFixed(3), right: +(b.y - P.feetPos.y).toFixed(3), hips: +(j('j_00_wrynn').y - P.feetPos.y).toFixed(3), body: P.bodyPivot.position.y, playing: e.animationSystem.actors.get('player').activeMixerAction?.getClip().name, t: e.animationSystem.actors.get('player').activeMixerAction?.time }]);
    e.animationSystem.setGuarding('player', false);
    // A real blow of 40 from a creature right before her, through the game's own code: open, behind bare arms, behind a blade.
    const them = e.enemyManager.enemies.find((x) => x.hp > 0 && !x.byTouch), inv = e.inventory, god = C.invulnerable, keep = { damage: them.damage, yaw: them.facingYaw, at: them.position.clone() }; C.invulnerable = false; C.walled = () => false;
    const real = P.input.isMouseDown; let rmb = false; P.input.isMouseDown = (b) => b === 2 && rmb;
    const blow = (weapon, guard) => { inv.equippedWeaponId = weapon; rmb = guard; C.swingTimer = 0; R.step(0.6); const w = inv.getEquippedWeapon().id; C.dead = false; C.hp = C.maxHp; const at = e._playerPos.copy(P.feetPos); C._enemyTargetPos.copy(at); them.damage = 40; them.position.copy(at).addScaledVector(f, 0.8); them.facingYaw = P.facingYaw + Math.PI; C.resolveEnemyAttack(them); const lost = C.maxHp - C.hp; rmb = false; R.step(1); return [lost, w, guard]; };
    inv.addWeapon('long_sword'); const armor = inv.getArmorDamageMultiplier(), full = Math.round(40 * armor);
    try { const open = blow(null, false), bare = blow(null, true), blade = blow('long_sword', true); ok('open she takes all of it', open[0] === full, open); ok('bare arms take off a quarter', bare[0] === Math.round(full * 0.75), bare); ok('a blade takes off three quarters', blade[0] === Math.round(full * 0.25), blade); }
    finally { delete C.walled; C.invulnerable = god; P.input.isMouseDown = real; them.damage = keep.damage; them.facingYaw = keep.yaw; them.position.copy(keep.at); inv.equippedWeaponId = null; }
  } finally { C.blocking = false; C.bareGuard = false; R.end(); }
  return out;
};

// At the surface with W held: with the camera at rest she stays up, looking lower she dives where the mouse points. await __surfaceDive()
window.__surfaceDive = async () => {
  const w = await window.__swimLook(); if (w.skipped) return w; const e = window.__engine, R = window.__mv(), P = R.P, V = P.feetPos.constructor, rows = [], bad = w.bad.slice(); e.fixedUpdate = () => {};
  try { for (const [deg, want] of [[0, 'stays'], [-16, 'stays'], [-22, 'dives'], [-30, 'dives'], [-50, 'dives']]) {
    R.put(new V(...w.mid), 0); const top = e.worldManager.waterSurfaceAt(P.feetPos.x, P.feetPos.z, P.feetPos.y); P.feetPos.y = top - 1.3; P.velocity.set(0, 0, 0); R.step(1); const y = P.feetPos.y; P.cameraPitch = -deg * Math.PI / 180; P.cameraYaw = 0; R.down('KeyW'); R.step(1.6); R.up(); const down = y - P.feetPos.y;
    rows.push([deg, +down.toFixed(2), want]); if ((down > 0.5) !== (want === 'dives')) bad.push(['surface', deg, down]); } } finally { R.end(); }
  return { looks: w.rows.length, rows, bad };
};
