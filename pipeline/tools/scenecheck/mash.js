// Mashing keys: thousands of random key combinations on a private clock, with every weapon. Finds throws, bad numbers and
// stuck states. Needs moves.js.   await __mash({ rounds: 400, seed: 1, must: ['KeyD'] }) -> { steps, bad: [...] }
window.__mash = async (o = {}) => {
  const R = __mv(), P = R.P, p = __open().p, bad = [], inv = R.C.inventory;
  let seed = o.seed ?? 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const keys = o.keys ?? ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyD', 'ShiftLeft', 'ControlLeft', 'AltLeft', 'Space', 'KeyC', 'MOUSE', 'MOUSE'];
  const block = R.e.input, realDown = P.input.isMouseDown; let guard = false; P.input.isMouseDown = (b) => b === 2 && guard;
  R.e.fixedUpdate = () => {}; let steps = 0; const err = []; const ce = console.error; console.error = (...a) => { err.push(a.map(String).join(' ').slice(0, 300)); };
  const trail = [];
  try {
    for (let i = 0; i < (o.rounds ?? 400); i++) {
      if (i % 25 === 0) { inv.cycleWeapon(1); R.put(p); trail.length = 0; }
      const combo = [...(o.must ?? [])]; const n = 1 + Math.floor(rnd() * 4); for (let k = 0; k < n; k++) combo.push(keys[Math.floor(rnd() * keys.length)]);
      if (rnd() < 0.15) guard = !guard;
      trail.push(combo.join('+') + (guard ? '+BLOCK' : '')); if (trail.length > 6) trail.shift();
      try {
        R.down(...combo.filter((k) => k !== 'MOUSE')); if (combo.includes('MOUSE')) R.click();
        const secs = 0.03 + rnd() * 0.7; const t = performance.now(); R.step(secs); steps += Math.round(secs * 60);
        if (performance.now() - t > 1500) bad.push(['slow', Math.round(performance.now() - t), inv.getEquippedWeapon().id, [...trail]]);
        if (rnd() < 0.6) R.up();
        const f = P.feetPos; if (![f.x, f.y, f.z, P.facingYaw, P.velocity.x, P.velocity.y, P.velocity.z].every(Number.isFinite)) { bad.push(['not a number', f.toArray(), inv.getEquippedWeapon().id, [...trail]]); R.put(p); }
        if (f.distanceTo(p) > 14 || f.y < p.y - 3) R.put(p);
      } catch (x) { bad.push(['threw', String(x.stack).slice(0, 500), inv.getEquippedWeapon().id, [...trail]]); R.put(p); }
      if (i % 20 === 0) await new Promise((r) => setTimeout(r, 0));
      if (bad.length > 5) break;
    }
    // Hands off: she must come to rest.
    guard = false; R.up(); R.step(4); if (P.velocity.length() > 0.5 || P.isDodging() || P.travel || P.attackTimer > 0) bad.push(['stuck', JSON.stringify([P.velocity.length(), P.dodgeTimer, !!P.travel, P.attackTimer])]);
  } finally { console.error = ce; P.input.isMouseDown = realDown; R.end(); }
  return { steps, bad, errors: [...new Set(err)].slice(0, 5) };
};
