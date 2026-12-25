// Joints the running clip has no data for (neck, left collar) must be straight whenever she just runs, whatever she did before: await __neck({ rounds: 200 })
window.__neck = async (o = {}) => {
  const R = __mv(), e = R.e, P = R.P, real = e.render, inv = R.C.inventory, spot = __open(), bad = {}, A = e.animationSystem; e.render = () => {}; e.fixedUpdate = () => {}; let runs = 0, rnd = o.seed ?? 7; const r = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  const I = P.input, wasDown = I.isMouseDown; let block = false; I.isMouseDown = (b) => b === 2 && block;
  const deg = (n) => { const b = P.avatarBody.getObjectByName(n); return +(2 * Math.acos(Math.min(1, Math.abs(b.quaternion.w))) * 57.3).toFixed(1); };
  const acts = { attack: () => R.click(), block: () => { block = true; }, jump: () => R.tap('Space'), dodge: () => R.tap('AltLeft'), crouch: () => R.tap('ControlLeft'), left: () => R.down('KeyA'), right: () => R.down('KeyD'), back: () => { R.up('KeyW'); R.down('KeyS'); }, stop: () => R.up(), weapon: () => inv.cycleWeapon(1), place: () => P.placeAtSpawn({ position: [spot.p.x, spot.p.y + 0.05, spot.p.z], rotationY: r() * 6 }), walk: () => R.down('ShiftLeft') }, names = Object.keys(acts);
  try {
    R.put(spot.p, 0);
    for (let i = 0; i < (o.rounds ?? 200); i++) {
      if (i % 10 === 0) { R.put(spot.p, r() * 6); await new Promise((f) => setTimeout(f)); }
      const did = []; for (let k = 0; k < 1 + r() * 4; k++) { const n = names[Math.floor(r() * names.length)]; did.push(n); acts[n](); R.down('KeyW'); R.step(r() * 0.7); }
      block = false; R.up(); R.down('KeyW'); R.step(2.2); const a = A.actors.get('player'), clip = a.activeMixerAction?.getClip(); if (!clip || a.upperBodyAction || a.blend?.seconds > 0) continue; runs++;
      const has = new Set(clip.tracks.filter((t) => t.name.endsWith('.quaternion')).map((t) => t.name.split('.')[0]));
      P.avatarBody.traverse((b) => { if (!b.isBone || has.has(b.name)) return; const d = deg(b.name); if (d > 2) { const key = clip.name + ' ' + b.name; (bad[key] ??= []).push([i, d, did.join('+')]); } });
    }
  } finally { R.end(); I.isMouseDown = wasDown; delete I.isMouseDown; delete e.render; if (e.render !== real) e.render = real; }
  return { runs, bad: Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, { times: v.length, first: v.slice(0, 4) }])) };
};
