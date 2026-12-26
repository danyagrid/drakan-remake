window.__river = async (from = 0, to = 999) => { // private clock: she lets herself drift from the middle of every current; where does it end?
  const e = __engine, R = __mv(), P = R.P, V = P.feetPos.clone(), L = e.levelLogic, out = [], C = e.combatSystem; const inv = C.invulnerable; C.invulnerable = false;
  const cur = (e.currents ?? e.riverCurrents ?? window.__cur) || []; const real = L.hooks.hurtPlayer; let deadly = null; L.hooks.hurtPlayer = (a, s) => { if (a >= 200) deadly = s; };
  try { for (const c of cur.slice(from, to)) { await new Promise((r) => setTimeout(r, 0)); /* the page answers between two */ deadly = null; P.dead = false; P.placeAtSpawn({ position: [c.position[0], c.position[1] - .8, c.position[2]], rotationY: 0 }); R.up(); let t = 0, swam = 0, d = 0; const a = P.feetPos.clone(), last = a.clone();
    for (; t < 60 && !deadly; t += 1 / 60) { P.fixedUpdate(1 / 60); L.updateHazards(1 / 60, P.feetPos); if (P.swimming) swam++; d += last.distanceTo(P.feetPos); last.copy(P.feetPos); }
    out.push([c.node, 'speed ' + c.speed, deadly ? 'DIES by ' + deadly + ' after ' + t.toFixed(1) + ' s' : 'lives', 'swam ' + (swam / 60).toFixed(0) + ' s', 'drift ' + a.distanceTo(P.feetPos).toFixed(0) + ' m', 'end ' + P.feetPos.toArray().map((v) => v.toFixed(0))].join(' ')); } }
  finally { L.hooks.hurtPlayer = real; C.invulnerable = inv; R.end(); } return out.join('\n'); };
