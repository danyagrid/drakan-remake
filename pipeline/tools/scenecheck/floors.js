// Breaking floors (original 0x10028680): touched, a brick shakes for its "Pause", then tips and falls; a floor of several bricks breaks brick by brick, the last third at once.
//   __floors() -> { single: [tested, wrong ids], whole: [[id, bricks, broken after each step..., seconds, sounds]] }
window.__floors = () => {
  const e = window.__engine, L = e.levelLogic, V = e._playerPos.constructor, real = e.fixedUpdate, wrong = [], whole = [], sounds = [], play = L.hooks.playSound, send = L.sendLinks; e.fixedUpdate = () => {}; L.hooks.playSound = (f) => sounds.push(f.split('/').pop()); L.sendLinks = () => {};
  const top = (f) => { const b = L._box.setFromObject(f.root); return new V((b.min.x + b.max.x) / 2 + (b.max.x - b.min.x) * 0.2, b.max.y + 0.05, (b.min.z + b.max.z) / 2); }, dt = 1 / 60, tilt = (f, q) => 2 * Math.acos(Math.min(1, Math.abs(f.root.quaternion.dot(q)))), out = {};
  let single = 0;
  try {
    for (const f of [...L.floors.values()]) { if (f.whole || f.pieces.length || f.broken || !f.ent.root.visible || f.onMessageOnly) continue; single += 1; const q = f.root.quaternion.clone(), y = f.root.position.y; let t = 0, most = 0, p = top(f);
      while (!f.broken && t < 6) { L.updateFloors(dt, p, true); t += dt; if (!f.broken) most = Math.max(most, tilt(f, q)); } const at = t; for (let i = 0; i < 60; i++) L.updateFloors(dt, null, false);
      if (!f.broken || Math.abs(at - f.delay) > 0.06 || most <= 0 || most > 0.35 || y - f.root.position.y < 2 || tilt(f, q) < 0.5) wrong.push([f.id, +at.toFixed(2), f.delay, +most.toFixed(3), +(y - f.root.position.y).toFixed(1), +tilt(f, q).toFixed(2)]); }
    for (const f of [...L.floors.values()]) { if (!f.pieces.length) continue; const seen = f.ent.root.visible; f.ent.root.visible = true; L.updateFloors(dt, null, false); const solid = f.pieces.filter((p) => p.solid).length, steps = []; sounds.length = 0; let t = 0;
      for (const p of f.pieces) { if (p.broken) continue; const s = top(p); for (let i = 0; i < 60 * (p.delay + 0.5) && !p.broken; i++) { L.updateFloors(dt, s, true); t += dt; } steps.push(f.pieces.filter((x) => x.broken).length); }
      for (let i = 0; i < 90; i++) L.updateFloors(dt, null, false); whole.push([f.id, f.pieces.length, solid, steps, f.pieces.filter((x) => x.broken).length, +t.toFixed(1), sounds.slice()]); f.ent.root.visible = seen; }
  } finally { e.fixedUpdate = real; L.hooks.playSound = play; L.sendLinks = send; }
  return { single: [single, wrong], whole };
};
