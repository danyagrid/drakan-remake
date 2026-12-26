// Follows how a creature turns: one row per step while its heading changes. await __turnwatch(/giant_05/, 9)
window.__turnwatch = async (which, seconds = 9, from = 70, near = 14) => {
  const e = window.__engine, E = e.enemyManager, F = e.flightMode, step = Object.getPrototypeOf(e).fixedUpdate, en = E.enemies.find((x) => which.test(x.id)), at = en.position.clone(), rows = [];
  e.fixedUpdate = () => {}; const hp = F.damage; F.damage = () => {}; F.reveal?.(); F.startInSaddle(); e.controlModes.setMode('flight'); e.onFootMode.setPlayerHidden?.(true);
  try {
    for (let i = 0; i < seconds * 60; i++) {
      const u = Math.min(1, i / 60 / (seconds / 2)), r = from + (near - from) * u, y0 = en.facingYaw;
      F.state = 'air'; F.pos.set(at.x + Math.sin(0.7) * r, at.y + 8, at.z + Math.cos(0.7) * r); F.velocity.set(0, 0, 0); step.call(e, 1 / 60);
      const d = Math.atan2(Math.sin(en.facingYaw - y0), Math.cos(en.facingYaw - y0)); if (Math.abs(d) > 1e-4) rows.push([+(i / 60).toFixed(2), +d.toFixed(4), +en.turnSpeed.toFixed(2), en.state, +en.root.rotation.y.toFixed(2)]);
    }
  } finally { delete e.fixedUpdate; F.damage = hp; }
  return { rate: en.turnRate, gain: en.turnGain, n: rows.length, rows: rows.slice(0, 40) };
};
