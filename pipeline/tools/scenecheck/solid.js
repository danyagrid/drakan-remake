// 26 Dec 2026 (owner: "run forward and move camera tokio drift", "arokh has no collision"): running and turning she goes where she faces; Arokh's
// body stops her and creatures from every side.   await __solid({ part: 'drift' | 'arokh' })
window.__solid = async (o = {}) => {
  const e = window.__engine, F = e.onFootMode, I = F.input, L = e.flightMode, V = e._playerPos.constructor, sl = (ms) => new Promise((r) => setTimeout(r, ms)), out = [], DT = 1 / 60; let bad = 0;
  const say = (ok, s) => { if (ok === false) bad++; out.push(`${ok === null ? 'none' : ok ? 'ok  ' : 'FAIL'} ${s}`); }, own = e.fixedUpdate, god = e.combatSystem.invulnerable; e.combatSystem.invulnerable = true;
  const step = (n, f) => { for (let i = 0; i < n; i++) { f?.(i); F.root?.updateMatrixWorld?.(true); F.fixedUpdate(DT); } }, keys = (...k) => { I.keysDown.clear(); k.forEach((x) => I.keysDown.add(x)); };
  const angle = () => { const s = Math.hypot(F.velocity.x, F.velocity.z); if (s < 1) return 0; const fx = -Math.sin(F.facingYaw), fz = -Math.cos(F.facingYaw); return Math.acos(Math.max(-1, Math.min(1, (F.velocity.x * fx + F.velocity.z * fz) / s))) * 57.3; };
  e.fixedUpdate = () => {};
  try {
    if (o.part !== 'arokh') for (const [name, held, rate, secs] of [['a quarter turn to the left', ['KeyW'], 5, 0.31], ['a quarter turn to the right', ['KeyW'], -5, 0.31], ['a sharp turn round', ['KeyW'], 12, 0.26], ['slow circles', ['KeyW'], 2, 3], ['swinging the camera', ['KeyW'], 0, 3], ['walking and turning', ['KeyW', 'ShiftLeft'], 5, 0.31]]) {
      F.feetPos.copy(o.at ? new V(...o.at) : e._playerPos); const yaw = F.cameraYaw; keys(...held); F.velocity.set(0, 0, 0); step(50); let worst = 0, side = new Set(), stood = 99; const col = e.collisionWorld.resolveCapsule; e.collisionWorld.resolveCapsule = function (p, v, ...r) { const kx = p.x, kz = p.z, vx = v.x, vz = v.z, a = col.call(this, p, v, ...r); p.x = kx; p.z = kz; v.x = vx; v.z = vz; return a; };
      step(Math.round(secs * 60) + 30, (i) => { if (i * DT < secs) F.cameraYaw += (rate || 6 * Math.sin(i * 0.2)) * DT; stood = F.grounded ? stood + 1 : 0; /* in the air she flies on; 0.25 s after landing it is over */ if (stood > 15) worst = Math.max(worst, angle()); if (/strafe|back/.test(F.gait)) side.add(F.gait); }); e.collisionWorld.resolveCapsule = col; keys(); F.cameraYaw = yaw;
      say(worst < 12 && !side.size, `${name}: at most ${worst.toFixed(0)} degrees beside where she faces; sideways clips ${[...side].join(',') || '-'}`);
    }
    if (o.part !== 'drift') {
      if (!L.root || !L.root.visible) say(null, 'no Arokh here'); else {
        L.root.updateMatrixWorld(true); const c = L.pos, holes = [], ray = e.collisionWorld.resolveCapsule; e.collisionWorld.resolveCapsule = function (p, v, ...r) { v.y = 0; p.y = c.y; const a = ray.call(this, p, v, ...r); return a; };
        const jaw = new V(), chest = L.root.getObjectByName('j_33_spine').getWorldPosition(new V());
        for (let a = 0; a < 12; a++) { const y = a * Math.PI / 6, at = new V(chest.x + Math.sin(y) * 5, c.y, chest.z + Math.cos(y) * 5); F.feetPos.copy(at); F.velocity.set(0, 0, 0); F.grounded = true; F.cameraYaw = F.facingYaw = y; let near = 9; keys('KeyW'); step(140, () => { near = Math.min(near, Math.hypot(F.feetPos.x - chest.x, F.feetPos.z - chest.z)); }); if (near < 0.55) holes.push(`${a * 30} deg (${near.toFixed(2)} m)`); } e.collisionWorld.resolveCapsule = ray; keys();
        say(!holes.length, `Rynn runs at him from 12 sides: through his body ${holes.join(', ') || 'nowhere'}`);
        const q = e.enemyManager.enemies.find((x) => x.kind && x.state !== 'dead' && (x.kind.fields['Creature Avoidance Factor'] ?? 0.85) > 0); if (q) { const kp = q.position.clone(), kv = q.velocity.clone(), dir = new V(-1, 0, 0.01).normalize(); q.position.set(c.x + 4, c.y, c.z); q.velocity.set(-4, 0, 0); e.enemyManager.addEnemySeparation(q, e.enemyManager.enemies.indexOf(q), dir); say(Math.abs(dir.z) > 0.5, `${q.id} walking at him turns aside: ${dir.z.toFixed(2)} to the side for ${(-dir.x).toFixed(2)} ahead`); q.position.copy(kp); q.velocity.copy(kv); }
        F.feetPos.set(chest.x + 2.2, c.y, chest.z); e._playerPos.copy(F.feetPos); say(L.canMount(F.feetPos), 'beside him she can still mount');
        const en = e.enemyManager.enemies.find((q) => q.kind && q.state !== 'dead'); if (en) { e.enemyManager.applyDamage(en.id, 1, 'arokh', 0, 1); say(en.foe?.id === 'arokh', `${en.id} burnt by him alone goes for ${en.foe?.id ?? 'Rynn'}`); const hp = L.hp; e.enemyManager.flyers.hurt('arokh', 5, en.id); say(L.hp === hp - 5, `its blow costs him ${hp - L.hp}`); L.hp = hp; e.enemyManager.applyDamage(en.id, 1, 'player', 0, 1); say(en.foe === null, 'struck by Rynn it goes for her again'); } else say(null, 'no creature here');
      }
    }
  } finally { e.fixedUpdate = own; keys(); e.combatSystem.invulnerable = god; }
  return [`${bad} wrong`, ...out];
};
