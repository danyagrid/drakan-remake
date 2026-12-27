// 27 Dec 2026: does she come to rest in tight places? Pushed in from eight sides, on foot and crouched, then without a way to go for a second.
// Trembling = a long way in a small space (in the last 40 steps more than three times as far as the space is wide); still at it at the end; falling or sliding down a rock is not, that is `slides`.
//   await __tremble([[x, y, z], ...], { trace: true }) -> { n, slides, bad: [[place, how, yaw, metres moved while she should rest, longest step, body height]], trace }
// Places round one: __trembleAt([x, y, z], half width, step)
window.__trembleAt = (c, w = 0.6, s = 0.2, o) => { const all = []; for (let x = -w; x <= w + 1e-6; x += s) for (let z = -w; z <= w + 1e-6; z += s) all.push([c[0] + x, c[1] + 0.05, c[2] + z]); return window.__tremble(all, o); };
window.__tremble = async (places, o = {}) => {
  const e = window.__engine, F = e.onFootMode, I = F.input, DT = 1 / 60, own = e.fixedUpdate, bad = [], god = e.combatSystem.invulnerable; let n = 0, slides = 0, trace = null;
  e.combatSystem.invulnerable = true; e.fixedUpdate = () => {}; await new Promise((r) => setTimeout(r, 300));
  const f = (v) => v.toArray().map((q) => +q.toFixed(3)), home = F.feetPos.clone();
  try { for (const at of places) for (const held of [[], ['KeyC'], ['KeyC', 'Space']]) for (let k = 0; k < 8; k++) {
    I.keysDown.clear(); F.breakOff?.(); F.dodgeTimer = 0; F.travel = null; F.slideState = false; F.fatalFall = false; F.feetPos.set(...at); F.prevFeetPos.copy(F.feetPos); F.freeFeet?.set(1e9, 0, 0); F.stillFeet?.set(1e9, 0, 0); F.restAt?.set(1e9, 0, 0); F.velocity.set(0, 0, 0); F.crouched = held.length > 0; F.crouchFor = 1; if (F.tall !== undefined) F.tall = 0.72; F.cameraYaw = k * Math.PI / 4;
    held.forEach((q) => I.keysDown.add(q)); I.keysDown.add('KeyW'); if (held.length) I.keysDown.add('ShiftLeft'); for (let i = 0; i < 40; i++) F.fixedUpdate(DT);
    I.keysDown.clear(); held.forEach((q) => I.keysDown.add(q)); for (let i = 0; i < 50; i++) F.fixedUpdate(DT);
    let way = 0, most = 0, late = 0, end = 0; const lo = F.feetPos.clone().setScalar(1e9), hi = lo.clone().negate(); const last = F.feetPos.clone(), rows = []; for (let i = 0; i < 60; i++) { F.fixedUpdate(DT); const d = F.feetPos.distanceTo(last); way += d; most = Math.max(most, d); if (i >= 50) end += d; if (i >= 20) { late += d; lo.min(F.feetPos); hi.max(F.feetPos); } if (i < 6 || i > 48) rows.push([+(F.airTime ?? 0).toFixed(2), ...f(F.feetPos), +(F.tall ?? 0).toFixed(2), F.grounded, F.crouched, F.heldBack, +F.velocity.length().toFixed(2)]); last.copy(F.feetPos); }
    n++; if (way > 0.15 && F.feetPos.distanceTo(home) < 1e5 && !F.slideState && end > 0.01 && late > 0.1 && late > 3 * hi.distanceTo(lo)) { bad.push([at, held.join('+') || 'on foot', k, +way.toFixed(2), +most.toFixed(3), +(F.tall ?? 0).toFixed(2), f(F.feetPos)]); if (o.trace && !trace) trace = rows; } else if (way > 0.15) slides++;
    if (n % 6 === 0) await new Promise((r) => setTimeout(r, 0));
  } } finally { I.keysDown.clear(); F.feetPos.copy(home); F.velocity.set(0, 0, 0); F.crouched = false; e.fixedUpdate = own; e.combatSystem.invulnerable = god; }
  return { n, slides, bad: bad.sort((a, b) => b[3] - a[3]).slice(0, 40), of: bad.length, trace };
};
