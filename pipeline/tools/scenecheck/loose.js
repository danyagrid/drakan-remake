// 26 Dec 2026, fourth round ("These differences are known and still open: find and fix em"): what burns (0x10045a90, 0x100b3680), what a blast throws (0x1008ee80,
// 0x10021940), a thrown axe off rock (0x100dabd0), going up to a thing before taking it (0x1006c190), how near creatures come to each other (0x10115ca0), creatures on
// steep land (0x1011afc0). Any level with creatures and things to take.
window.__loose = () => {
  const e = window.__engine, E = e.effects, AI = e.enemyManager, C = e.effectClasses, O = e.onFootMode, I = e.interactableSystem, L = e.levelLogic, V = O.feetPos.constructor, W = E.collision, out = [], DT = 1 / 60, WU = 4 / 2048; let bad = 0;
  const say = (ok, s) => { if (ok === false) bad++; out.push(`${ok === null ? 'none' : ok ? 'ok  ' : 'FAIL'} ${s}`); };
  const tick = Object.getPrototypeOf(e).fixedUpdate.bind(e); e.fixedUpdate = () => {};
  const part = (name, f) => { try { f(); } catch (x) { bad++; out.push(`FAIL ${name}: ${x.message} ${(x.stack ?? '').split('\n')[1] ?? ''}`); } };
  const ray = W.raycast, high = new V(0, 900, 0), sky = (o, d, m, h) => { h.hit = false; return h; };
  const piece = (cls, at) => { const c = C[cls]; const s = E.solid(cls, c.rfl, { ...c.fields, ...(cls === 'barrel_piece_01' ? { 'LifeTime (0=Forever)': 60 } : {}) }, at.clone(), new V(), new (O.avatarGroup.quaternion.constructor)(), -1); s.gravity = 0; return s; };
  const gone = (s) => !E.solids.includes(s);
  part('burning', () => {
    W.raycast = sky;
    const fire = Object.keys(C).find((c) => C[c].rfl === 3 && C[C[c].fields?.['Damage Effect']?.class]?.rfl === 5) ?? 'main_magma_explosion_radius';
    const F = C[C[fire].fields['Damage Effect'].class].fields, secs = F['Maximum Burning Time'];
    const wood = piece('barrel_piece_01', high), limb = piece('body_part_med', high.clone().setX(50)), stone = piece('fountainpiece01', high.clone().setX(100));
    for (const s of [wood, limb, stone]) { const keep = { ...C[fire].fields }; C[fire].fields = { ...keep, Damage: 0 }; E.blast(fire, C[fire].fields, s.root.position.clone()); C[fire].fields = keep; }
    say(!!wood.fire, `a barrel's board catches fire (${fire})`); say(!!limb.fire, 'a severed limb catches fire'); say(!stone.fire, 'stone does not');
    let t = 0, dark = 1, lost = null; while (t < secs + 1) { E.stepSolids(DT); t += DT; if (wood.fire) dark = Math.min(dark, wood.scorch ?? 1); if (lost === null && gone(limb)) lost = t; }
    say(dark < 0.45, `the board got darker, to ${dark.toFixed(2)}`); say(!wood.fire, `and is out after ${secs} s`);
    say(lost !== null && lost < 2.2, `the limb (health ${C.body_part_med.fields['Health (-1 = immortal)']}) bursts after ${lost?.toFixed(1)} s`);
    for (const s of [wood, stone]) s.life = 0; E.stepSolids(DT);
  });
  part('blast', () => {
    W.raycast = sky; const R = 8, got = [];
    for (const [cls, far] of [['prim_giant_body', 3], ['body_part_huge', 7], ['barrel_piece_01', 1], ['barrel_piece_01', 7.6]]) {
      const s = piece(cls, high.clone().setX(200)), b = s.ball ?? s.radius * Math.sqrt(3), at = s.root.position.clone(); at.x -= far;
      E.blast('main_magma_explosion_radius', { 'Damage radius (lu)': R / 4, Damage: 0 }, at);
      const share = 1 - Math.max(0, far - b) / R, want = share <= 0 ? 0 : 0.65 * (1 - Math.min(1, 489 / (b / WU) * share)) * 2000 * WU;
      got.push(`${cls} ${far} m off: ${s.velocity.x.toFixed(2)} (should be ${want.toFixed(2)})`); if (Math.abs(s.velocity.x - want) > 0.03) got.bad = true; s.life = 0; E.stepSolids(DT);
    }
    say(!got.bad, `thrown by a blast: ${got.join('; ')} m/s`);
  });
  part('axe', () => {
    for (const [name, n, level] of [['wall', new V(0, 0, 1), true], ['slant floor', new V(0, 0.8, 0.6), false]]) {
      let once = true; W.raycast = (o, d, m, h) => { h.hit = once && o.z <= -5; if (h.hit) { once = false; h.distance = 0.01; h.point.copy(o); h.normal.copy(n); } return h; };
      const had = new Set(E.solids), t0 = E.hooks.targetAt, m0 = E.hooks.meets, g0 = E.hooks.thingAt; E.hooks.targetAt = E.hooks.meets = E.hooks.thingAt = null;
      E.shoot('throwingaxe', high.clone(), new V(0.3, -0.4, -0.866).normalize(), false, null, 'nobody'); const s = E.solids.find((x) => !had.has(x));
      let t = 0; while (once && t < 5) { E.stepSolids(DT); t += DT; } const v = s.velocity.length(); let left = 0; while (!gone(s) && left < 9) { E.stepSolids(DT); left += DT; }
      E.hooks.targetAt = t0; E.hooks.meets = m0; E.hooks.thingAt = g0;
      say(left > 3 && Math.abs(t + left - 6) < 0.2 && s.velocity.z > 0 && s.spin === 0 && (level ? Math.abs(s.velocity.y) < 1e-6 : s.velocity.y > 0), `axe off a ${name}: flies on for ${left.toFixed(1)} s at ${v.toFixed(1)} m/s, ${s.velocity.toArray().map((x) => x.toFixed(1))}`);
    }
  });
  W.raycast = ray;
  part('blade', () => {
    const s = piece('wartock_chunk_01', high), at = s.root.position; if (!E.cutPieces) return say(false, 'a blade cuts a severed limb'); E.cutPieces((p, r) => p.distanceTo(at) < r + 0.1, 100, new Set()); W.raycast = sky; E.stepSolids(DT); W.raycast = ray; say(gone(s), 'a severed limb struck by a blade bursts');
  });
  part('walk', () => {
    if (e.flightMode.isActive()) return say(null, 'she is on foot here');
    const K = e.combatSystem; K.hurt = () => 0; // (a blow stops her on her way, as it should)
    const items = I.pickups.filter((p) => !p.collected && p.root.visible && p.params.takeable !== false && !I.insideIntactProp(p.root)); let near = 0, tried = 0, blocked = 0; const notes = [];
    for (const p of items.slice(0, 12)) {
      const q = p.root.position; let spot = null;
      for (let k = 0; k < 16 && !spot; k++) { const a = k * Math.PI / 8, x = q.x + Math.sin(a) * 1.9, z = q.z + Math.cos(a) * 1.9, g = W.footing(x, q.y, z, 0.6, 1); const clear = [0.35, 1].every((h) => { const o = new V(x, (g?.y ?? 0) + h, z), d = new V(q.x - x, 0, q.z - z).normalize(), r = { hit: false, distance: 0, point: new V(), normal: new V() }; return [-0.3, 0, 0.3].every((w) => { r.hit = false; W.raycast(new V(o.x + d.z * w, o.y, o.z - d.x * w), d, 1.6, r); return !r.hit; }); }); if (g && !g.steep && clear && Math.abs(g.y - q.y) < 0.6) spot = new V(x, g.y, z); }
      if (!spot) continue;
      O.feetPos.copy(spot); O.velocity.set(0, 0, 0); O.cameraYaw = Math.atan2(-(q.x - spot.x), -(q.z - spot.z)); for (let i = 0; i < 90; i++) tick(DT); O.attackTimer = 0; O.feetPos.copy(spot); O.velocity.set(0, 0, 0); tick(DT); tick(DT);
      const from = Math.hypot(q.x - O.feetPos.x, q.z - O.feetPos.z); if (p.collected || from < 1.2 || !O.grounded) continue;
      const cam = O.cameraYaw; tried++; I.executeInteraction('pickup', I.pickups.indexOf(p)); let t = 0; while (!p.collected && t < 6) { tick(DT); t += DT; }
      const to = Math.hypot(q.x - O.feetPos.x, q.z - O.feetPos.z); if (Math.abs(to - 0.64) < 0.08) near++; else { blocked++; notes.push(`${p.id} ${from.toFixed(2)} to ${to.toFixed(2)}`); }
      if (!p.collected) { bad++; out.push(`FAIL ${p.id} never taken`); } if (Math.abs(O.cameraYaw - cam) > 1e-6) { bad++; out.push('FAIL the view turned'); }
    }
    say(tried ? near >= tried * 0.6 : null, `walks up to a thing: ${tried} tried, ${near} taken from 0.64 m, ${blocked} from where something stopped her ${notes.join(', ')}`);
    delete K.hurt;
  });
  part('distance', () => {
    const all = AI.enemies.filter((n) => n.state !== 'dead' && n.kind?.fields['Creature Avoidance Factor'] > 0); if (all.length < 2) return say(null, 'two creatures'); const [a, b] = all; const f = a.kind.fields['Creature Avoidance Factor'];
    if (!AI.ballOf) return say(false, 'distance by the size of the bodies'); const most = f * Math.max(AI.ballOf(a), AI.ballOf(b)), keep = [b.position.clone(), a.velocity.clone(), b.velocity.clone()];
    const turn = (d, own, his, dir) => { b.position.copy(a.position); b.position.x += d; b.position.z += 0.05; a.velocity.set(own, 0, 0); b.velocity.set(his, 0, 0); const v = new V(dir, 0, 0); AI.addEnemySeparation(a, AI.enemies.indexOf(a), v); return v; };
    const past = turn(most * 0.9, 4, 0, 1), far = turn(most * 1.05, 4, 0, 1), away = turn(most * 0.9, 4, 0, -1), after = turn(most * 0.9, 4, 3.5, 1);
    say(past.z < -1 && past.x > 0, `${a.id} past one that stands ${(most * 0.9).toFixed(2)} m ahead: ${past.x.toFixed(1)}, ${past.z.toFixed(1)}`); say(far.z === 0 && far.x === 1, `not from ${(most * 1.05).toFixed(2)} m`); say(away.z === 0, 'nor when it goes the other way'); say(Math.hypot(after.x, after.z) < 0.2, 'one as fast as itself: it stays behind');
    const sizes = {}; for (const n of all) sizes[n.kind.cls ?? n.type] = `${AI.ballOf(n).toFixed(2)} (scale ${n.root.scale.x.toFixed(2)}, ${n.capsuleHeight} m)`; out.push('     balls ' + JSON.stringify(sizes)); say(Object.values(sizes).map(parseFloat).every((x) => x > 0.2 && x < 12), 'sizes sensible');
    b.position.copy(keep[0]); a.velocity.copy(keep[1]); b.velocity.copy(keep[2]);
  });
  part('steep land', () => {
    const n = AI.enemies.find((x) => x.state !== 'dead' && !x.hang); let found = 0, up = 0; const why = [], p0 = n.position.clone(), s0 = n.state;
    for (const m of AI.enemies.slice(0, 40)) for (let k = 0; k < 24 && found < 12; k++) { const a = k * Math.PI / 12, dx = Math.sin(a), dz = Math.cos(a); let x = m.home?.x ?? m.position.x, z = m.home?.z ?? m.position.z, y = m.home?.y ?? m.position.y;
      for (let d = 0; d < 25; d += 0.25) { const f = W.footing(x + dx * d, y, z + dz * d, 0.5, 1); if (!f) break; const g = { y: f.y, steep: f.steep && f.normal.y > 0.3 }; if (g.steep && W.lastHitLand() && g.y > y) { const h = W.footing(x + dx * (d + 0.5), g.y, z + dz * (d + 0.5), 1.7, 0.2); if (h && h.steep && h.normal.y > 0.3 && W.lastHitLand() && h.y > g.y + 0.3 && h.y < g.y + 1.6) { found++; n.position.set(x + dx * d, g.y, z + dz * d); d = 99; n.state = 'chase'; n.stood = 5; const y0 = n.position.y; let X = n.position.x, Z = n.position.z; for (let i = 0; i < 8; i++) { const F = n.position; if (!AI.overLand(n, F.x, F.y, F.z, dx * 0.06, dz * 0.06)) break; } if (n.position.y > y0 + 0.2) up++; else { const F = n.position, q = W.footing(F.x + dx * 0.06, F.y, F.z + dz * 0.06, 0.5, 1); why.push(`${(n.position.y - y0).toFixed(2)} ${q ? q.normal.y.toFixed(2) + (q.steep ? ' steep' : ' flat') + (W.lastHitLand() ? ' land' : ' thing') : 'nothing'}`); } } } y = g.y; } }
    n.position.copy(p0); n.state = s0; say(found ? up >= found * 0.7 : null, `steep land: ${found} places, ${up} climbed; the others: ${why.slice(0, 6).join(', ')}`);
    const src = Object.getPrototypeOf(AI).fixedUpdate?.toString() ?? ''; if (src) say(!/idle[^;]{0,90}overLand/.test(src), 'and in every state, not only on its rounds');
  });
  part('boulder', () => {
    const b = L.boulders.find((x) => !x.waiting && !x.held && x.health > 0 && x.ent.root.visible); if (!b) return say(null, 'a loose rock'); const v = b.vel.clone(), r = b.resting, h = b.health; b.vel.set(0, 0, 0); b.health = Infinity;
    const at = b.center.clone(); at.x -= b.radius + 6; e.effects.hooks.blast(at, 8, 0, 'main_magma_explosion_radius', 'nobody', true); const want = 0.65 * (1 - Math.min(1, 489 / (b.radius / WU) * 0.25)) * 2000 * WU; say(Math.abs(b.vel.x - want) < 0.05, `a rock of ${b.radius.toFixed(2)} m thrown at ${b.vel.x.toFixed(2)} m/s (should be ${want.toFixed(2)})`); b.vel.copy(v); b.resting = r; b.health = h;
  });
  delete e.fixedUpdate; W.raycast = ray;
  return `${bad ? 'FAIL' : 'ok'}: ${bad} wrong\n` + out.join('\n');
};
