window.__boulders = () => { // breakable boulders: landing, wall, blade, shot, save; steps only the level logic and effects
  const e = window.__engine, L = e.levelLogic, X = e.effects, out = [], V = e.onFootMode.feetPos.constructor, far = new V(0, -400, 0);
  const all = L.boulders.filter((b) => Number.isFinite(b.health)), start = all.map((b) => [b, b.center.clone(), b.health]);
  const state0 = JSON.stringify(L.getState()); const burst = []; const real = L.hooks.burst; L.hooks.burst = (c, a, q) => { burst.push(c); real(c, a, q); };
  const back = () => { for (const [b, c, h] of start) { b.health = h; b.ent.root.visible = true; b.resting = true; b.vel.set(0, 0, 0); b.center.copy(c); L.placeBoulder(b); } };
  const kinds = {}; for (const [b] of start) (kinds[b.node.class] ??= []).push(b);
  const drop = (b, h) => { L.wakeBoulder(b); b.waiting = false; b.center.y += h; b.vel.set(0, 0, 0); const y0 = b.center.y; let bounces = 0, up = false, lo = y0; for (let i = 0; i < 480 && b.health > 0 && !b.resting; i++) { L.updateBoulders(1 / 60, null, null); if (b.vel.y > 0.6 && !up) { bounces++; up = true; } if (b.vel.y < 0) up = false; lo = Math.min(lo, b.center.y); } return `${b.health > 0 ? 'left ' + b.health : 'broke'}, ${bounces} bounces, sank ${(y0 - h - lo).toFixed(2)} m`; };
  try {
    for (const [cls, list] of Object.entries(kinds)) {
      out.push(`${cls}: ${list.length}, health ${list[0].health}, damage ${L.num(list[0].node, 'Damage (per lu/s)', 0)}, elasticity ${list[0].elasticity}`);
      for (const h of [0.2, 1, 3, 8]) { back(); burst.length = 0; out.push(`  dropped ${h} m: ${drop(list[0], h)} ${burst}`); }
      back(); let n = 0; const b = list[0]; while (b.health > 0 && n < 20) { L.hurtBoulder(b.ent.def.id, 12); n++; } out.push(`  blows of 12 until it breaks: ${n}, model shown ${b.ent.root.visible}`);
      const s = JSON.parse(JSON.stringify(L.getState())); back(); L.applyState(s); out.push(`  after loading: health ${b.health}, shown ${b.ent.root.visible}`);
      back(); let brokeAll = 0, rest = 0, moving = 0; for (const q of list) { drop(q, 0.05); q.health <= 0 ? brokeAll++ : q.resting ? rest++ : moving++; } out.push(`  all let go where they stand, 8 s: ${rest} at rest, ${moving} rolling, ${brokeAll} broken`);
      back(); const c = b.center.clone(); let hurt = 0; const rh = X.hooks.hurtPlayer; X.hooks.hurtPlayer = (a) => { hurt += a; }; L.hurtBoulder(b.ent.def.id, 999); const n0 = X.solids.length; const at = c.clone().add(new V(0, -0.9, 0)); for (let i = 0; i < 30; i++) X.fixedUpdate(1 / 60, at, at); X.hooks.hurtPlayer = rh; out.push(`  pieces ${X.solids.length - n0}, hurts somebody inside it ${hurt}`);
    }
  } finally { back(); L.hooks.burst = real; L.applyState(JSON.parse(state0)); }
  return out.join('\n');
};
