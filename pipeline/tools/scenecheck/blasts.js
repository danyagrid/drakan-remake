// The second round of 26 Dec 2026 ("all glitches and bugs you found, all differences"): blasts hurt creatures, creatures on the ground turn on a dragon that hit them,
// when a crystal's or blade's power leaves her, how wide lightning searches, a hanging spider without a pause. Levels: grotto, wartok_canyons, islands, mines.
window.__blasts = () => {
  const e = window.__engine, AI = e.enemyManager, D = e.enemyDragons, P = e.powers, E = e.effects, C = e.effectClasses, V = e.onFootMode.feetPos.constructor, Q = e.rendererManager.camera.quaternion.constructor, out = []; let bad = 0;
  const say = (ok, s) => { if (ok === false) bad++; out.push(`${ok === null ? 'none' : ok ? 'ok  ' : 'FAIL'} ${s}`); }, all = [...AI.enemiesById.values()].filter((n) => n.state !== 'dead' && !n.hang), fly = D.flyers.filter((f) => !f.dead);
  e.fixedUpdate = () => {};
  try {
    const cls = Object.keys(C).find((c) => C[c].fields?.['Damage radius (lu)'] >= 0.25 && C[c].fields['Damage'] > 0), v = all.find((n) => n.kind);
    if (!cls || !v) say(null, `a blast: none here (${cls})`);
    else { const hp = v.hp, vis = v.root.visible, st = v.state; v.hp = 1000; v.root.visible = true; const at = v.position.clone().setY(v.position.y + v.hitHeight / 2); E.cause = 'somebody'; E.blast(cls, C[cls].fields, at, -1); E.cause = null; const lost = 1000 - v.hp; E.blast(cls, C[cls].fields, at.clone().add(new V(60, 0, 0)), -1); say(lost > 0 && 1000 - v.hp === lost, `${cls}, not hers: ${v.id} loses ${lost.toFixed(1)}; the same blast 60 m away: ${(1000 - v.hp - lost).toFixed(1)}`); v.hp = hp; v.foe = null; v.root.visible = vis; v.state = st; }
    const g = all.find((n) => n.kind && n.kind.fields['Retaliate (0-1)'] !== undefined) ?? v, f = fly[0];
    if (!g || !f) say(null, 'a creature on the ground and a dragon: not both here');
    else {
      const keep = [g.hp, g.state, g.root.visible, f.root.visible, f.hp, f.root.position.clone()]; g.hp = 1000; f.hp = 1000; g.root.visible = f.root.visible = true; AI.applyDamage(g.id, 5, f.id, 1, 0, false); const turned = g.foe?.id === f.id;
      f.root.position.copy(g.position).add(new V(-Math.sin(g.facingYaw), 0.5, -Math.cos(g.facingYaw)).multiplyScalar(1)); const near = g.foe ? g.foe.position.distanceTo(f.root.position) : 99; AI.flyers?.hurt(f.id, 7, g.id); AI.applyDamage(g.id, 5, 'player', 1, 0, false);
      say(turned && near < 0.01 && f.hp < 1000 && !g.foe, `${g.id} hit by ${f.id}: ${turned ? 'turns on it' : 'takes no notice'}; the dragon loses ${1000 - f.hp}; hit by her: ${g.foe ? 'still after the dragon' : 'after her again'}`);
      f.root.position.copy(keep[5]); [g.hp, g.state, g.root.visible, f.root.visible, f.hp] = keep; g.foe = f.foe = null;
    }
    const R = 0x5a, ring = Object.keys(C).find((c) => C[c].rfl === R), ice = Object.keys(C).find((c) => C[c].rfl === 0x77), sec = (cl, clip) => { P.cast = null; P.startCast(cl, clip); const s = P.cast.left; P.cast = null; return s / (P.animation.getClipDuration('player', clip) ?? 1.9); };
    if (ring && ice) { const a = [sec(ring, 'cast'), sec(ring, 'sa_cast'), sec(ice, 'sa_cast')]; say(Math.abs(a[0] - 0.8) + Math.abs(a[1] - 0.3) + Math.abs(a[2] - 0.5) < 0.01, `the power leaves at ${a.map((x) => x.toFixed(2)).join(' / ')} of the pose (0.80 crystal, 0.30 fire blade, 0.50 other blades)`); }
    const bolt = Object.keys(C).find((c) => C[c].rfl === 0x3a && C[c].fields['Seek Factor (0-1)'] > 0 && C[c].fields['Max Length (lu)'] * 4 > 9);
    if (!bolt || !v) say(null, 'lightning: none here');
    else { const s = C[bolt].fields['Seek Factor (0-1)'], half = Math.atan(s), rc = P.collision.raycast, en = P.enemies, fl = P.flyers, tu = P.turrets, ht = P.hurtTarget; P.collision.raycast = (o, d, m, h) => { h.hit = false; return h; }; P.hurtTarget = () => {}; P.flyers = { forEachTarget() {}, damageAround() {} }; P.turrets = { forEach() {}, damageAround() {} };
      const at = (ang, d) => { P.enemies = { getEnemies: () => [{ id: 'x', state: 'idle', position: new V(Math.sin(ang) * d, 0, -Math.cos(ang) * d), hitHeight: 0, hitRadius: 0.4 }] }; return P.strike(new V(), new V(0, 0, -1), bolt).length > 0; }; const r = [at(half * 0.95, 9), at(half * 1.05, 9), at(Math.min(1.5, half * 1.05 + 0.1), 2)]; P.collision.raycast = rc; P.enemies = en; P.flyers = fl; P.turrets = tu; delete P.hurtTarget;
      say(r[0] && !r[1] && r[2], `${bolt}: seek factor ${s}, half angle ${(half * 57.3).toFixed(0)} degrees: just inside ${r[0]}, just outside ${r[1]}, outside but 2 m away ${r[2]}`); }
  } catch (x) { bad++; out.push('     ' + (x.stack ?? x)); } finally { delete e.fixedUpdate; }
  return `${bad ? 'FAIL' : 'ok'}: ${bad} wrong\n` + out.join('\n');
};
