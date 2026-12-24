window.__hz = () => { // every deadly zone kills whoever stands in it; every boulder hits Rynn and enemies
  const L = __engine.levelLogic, out = [], real = L.hooks.hurtPlayer, he = L.hooks.hurtEnemy, en = L.hooks.enemies; let got = 0, ge = 0;
  L.hooks.hurtPlayer = (a) => { got += a; }; L.hooks.hurtEnemy = (i, a) => { ge += a; };
  const V = __engine.onFootMode.feetPos.constructor;
  try {
    let ok = 0, off = []; for (const h of L.hazards) { got = 0; for (const q of L.hazards) q.cooldown = 99; h.cooldown = 0; const on = L.enabled.get(h.node.id); L.updateHazards(0, new V(...h.node.position).add(new V(0, -.9, 0))); if (on ? got > 0 : got === 0) ok++; else out.push('BAD zone ' + h.node.id); if (!on) off.push(h.node.id); }
    out.push('zones ' + ok + '/' + L.hazards.length + ' right, off now: ' + off.join(','));
    for (const b of L.boulders) { const s = { v: b.vel.clone(), c: b.center.clone(), w: b.waiting, r: b.resting }; L.wakeBoulder(b); b.waiting = false; b.resting = false; b.vel.set(8, 0, 0); b.hitCooldown = 0; got = ge = 0; const feet = b.center.clone().add(new V(b.radius + .1, -b.radius, 0));
      L.hooks.enemies = () => [{ id: 'dummy', state: 'idle', position: feet }]; L.updateBoulders(1 / 60, feet, null); const a = [got, ge]; got = ge = 0; b.hitCooldown = 0; b.struck?.clear(); b.vel.set(-8, 0, 0); L.updateBoulders(1 / 60, feet, null);
      out.push(b.ent.def.id + ' hits her ' + a[0] + ', enemy ' + a[1] + ', rolling away ' + got + '/' + ge); b.struck?.clear(); b.hitCooldown = 0; b.vel.copy(s.v); b.center.copy(s.c); b.waiting = s.w; b.resting = s.r; }
  } finally { L.hooks.hurtPlayer = real; L.hooks.hurtEnemy = he; L.hooks.enemies = en; } return out.join('\n'); };
