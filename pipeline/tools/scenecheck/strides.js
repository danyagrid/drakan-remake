// Rynn runs along a row of places with her own movement code (no jumps unless a place says 'jump'): where does she get stuck?
//   await __strides([[x,y,z], ...], { secs: 6 }) -> per leg: arrived, nearest, where she ended, crouched or not
window.__strides = async (way, o = {}) => {
  const e = window.__engine, F = e.onFootMode, I = F.input, DT = 1 / 60, own = e.fixedUpdate, out = []; e.combatSystem.invulnerable = true; e.fixedUpdate = () => {};
  try {
    F.feetPos.set(...way[0]); F.prevFeetPos.copy(F.feetPos); F.velocity.set(0, 0, 0); I.keysDown.clear(); for (let i = 0; i < 40; i++) F.fixedUpdate(DT);
    for (const to of way.slice(1)) {
      let near = 99, done = false, at = null; const began = F.feetPos.clone(); const from = F.feetPos.toArray().map((q) => +q.toFixed(1)).join();
      for (const [low, ...held] of o.ways ?? [['on foot'], ['waddling', 'KeyC', 'ShiftLeft'], ['rolling', 'KeyC']]) { if (done) break; if (low !== 'on foot') { F.feetPos.copy(began); F.velocity.set(0, 0, 0); I.keysDown.clear(); for (const k of held) I.keysDown.add(k); for (let i = 0; i < 30; i++) F.fixedUpdate(DT); } I.keysDown.clear(); I.keysDown.add('KeyW'); for (const k of held) I.keysDown.add(k);
        for (let i = 0; i < (o.secs ?? 6) * (low === 'waddling' ? 4 : 1) * 60 && !done; i++) { const dx = to[0] - F.feetPos.x, dz = to[2] - F.feetPos.z, d = Math.hypot(dx, dz); F.cameraYaw = Math.atan2(-dx, -dz); if (d < near) { near = d; at = F.feetPos.toArray().map((q) => +q.toFixed(2)).join(); } if (d < 0.8) done = true; F.fixedUpdate(DT); if (i % 120 === 0) await new Promise((r) => setTimeout(r, 0)); }
        if (done) at = low; }
      I.keysDown.clear(); out.push([`${from} -> ${to}`, done, +near.toFixed(1), at]); if (!done && o.on !== true) break; if (!done) { F.feetPos.set(...to); F.velocity.set(0, 0, 0); for (let i = 0; i < 40; i++) F.fixedUpdate(DT); }
    }
  } finally { e.fixedUpdate = own; I.keysDown.clear(); }
  return out;
};
