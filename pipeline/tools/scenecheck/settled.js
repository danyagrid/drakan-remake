// The third round of 26 Dec 2026 ("Still our own values ... so search them"): what the original's code settled. Each line failed on the build before (b16).
//   await __settled() -> traps hurt all the time, things pushed over fall as in the original, creatures speed up by their class and stop at once, run along
//   what is in their way, look at who they are after (within their neck's limits, and not once dead), and are measured by the parts of their own model.
//   await __lowRoof() -> Arokh comes down by himself where rock hangs less than 11.72 m over the ground (levels with caves; needs him in the level).
window.__settled = async () => {
  const e = window.__engine, L = e.levelLogic, AI = e.enemyManager, V = e._playerPos.constructor, CW = e.collisionWorld, out = []; let bad = 0; e.fixedUpdate = () => {};
  const say = (ok, s) => { if (ok === false) bad++; out.push(`${ok === null ? 'none' : ok ? 'ok  ' : 'FAIL'} ${s}`); }, rest = () => new Promise((r) => setTimeout(r, 0));
  const part = async (name, f) => { try { await f(); } catch (x) { say(false, `${name}: ${String(x.stack ?? x).slice(0, 300)}`); } };
  await part('traps', async () => {
    const traps = [...L.movers.values()].filter((x) => x.def.damage > 0 && !L.num(x.node, 'Velocity-based damage?', 0) && !L.hiddenIds.has(x.ent.def.id)); if (!traps.length) return say(null, 'a trap: none here');
    const H = L.hooks, keep = [H.hurtPlayer, H.enemies, H.arokh]; let n = 0; H.hurtPlayer = () => { n++; }; H.enemies = () => []; H.arokh = () => null;
    try {
      const inside = (m) => { m.ent.root.updateMatrixWorld(true); const b = L._box.setFromObject(m.ent.root), p = new V(); for (let i = 0; i < 343; i++) { p.set(b.min.x + (b.max.x - b.min.x) * (i % 7) / 6, b.min.y - 0.8 + (b.max.y - b.min.y + 0.8) * (Math.floor(i / 7) % 7) / 6, b.min.z + (b.max.z - b.min.z) * Math.floor(i / 49) / 6); n = 0; m.struck = false; m.hurtCooldown = 0; L.stepNo++; L.hurtIfTouching(m, p, 1 / 60); if (n) return p; } return null; };
      let m = null, at = null; for (const t of traps) { at = inside(t); if (at) { m = t; break; } } if (!m) return say(false, `${traps.length} traps, none hurts anywhere`); n = 0; m.struck = false; m.hurtCooldown = 0; const box = L._box.setFromObject(m.ent.root);
      let hit = 0; for (let i = 0; i < 60; i++) { m.hurtCooldown -= 1 / 60; L.stepNo++; L.hurtIfTouching(m, at, 1 / 60); } hit = n; n = 0;
      const far = at.clone(); far.x = box.max.x + 1.2; for (let i = 0; i < 60; i++) { m.hurtCooldown -= 1 / 60; L.stepNo++; L.hurtIfTouching(m, far, 1 / 60); }
      say(hit >= 28 && n === 0, `${m.ent.def.id}: ${hit} hits in a second inside it (about 30), ${n} from 1.2 m beside it`);
    } finally { [H.hurtPlayer, H.enemies, H.arokh] = keep; }
  });
  await part('pushed over', async () => {
    if (!L.trees.length) return say(null, 'something to push over: none here');
    const secs = { push_tree: 1.66, push_pillar: 1.54, push_brace: 0.62, goblin_pillar: 1.25, brick_01: 0.48 }, send = L.sendLinks; L.sendLinks = () => {};
    for (const tr of L.trees) {
      const id = tr.ent.def.id, y = tr.ent.root.position.y, ways = []; let took = null, rested = null; if (tr.t >= 0 || tr.down) { say(null, `${id} fell already`); continue; }
      for (let k = 0; k < 8; k++) { // from which sides one step against it is enough
        const a = k * Math.PI / 4, d = new V(Math.sin(a), 0, Math.cos(a)), at = new V(tr.trunk[0] - d.x * (tr.trunk[2] + 0.4), y, tr.trunk[1] - d.z * (tr.trunk[2] + 0.4)), fell = L.fellTree; let went = false; L.fellTree = (t) => { if (t === tr) went = true; };
        for (let i = 0; i < 3; i++) L.updateTrees(1 / 60, at, d); L.fellTree = fell; if (went) ways.push([k * 45, d, at]); }
      if (!ways.length) { say(false, `${id}: one step against it does nothing from any side`); continue; }
      const way = ways[ways.length >> 1]; for (let i = 0; i < 600 && !tr.down; i++) { L.updateTrees(1 / 60, way[2], way[1]); if (took === null && tr.bounces > 0) took = i / 60; if (tr.down) rested = i / 60; }
      const want = Object.entries(secs).find(([k]) => id.includes(k))?.[1]; say(took !== null && rested !== null && (want === undefined || Math.abs(took - want) < want * 0.25) && (!tr.mode || ways.length < 8), `${id} (way ${tr.mode}): falls from ${ways.length} of 8 sides, on the ground after ${took?.toFixed(2)} s (${want}), rests after ${rested?.toFixed(2)} s`);
    }
    L.sendLinks = send;
  });
  const all = AI.enemies.filter((x) => x.state !== 'dead' && !x.hang && x.kind);
  await part('speed', async () => {
    const seen = new Set(); let n = 0; const wrong = [];
    for (const x of all) { const k = x.kind.cls; if (seen.has(k)) continue; seen.add(k); n++; const v = x.velocity.clone(), s = x.moveSpeed, a = x.acceleration, turn = x.turnSpeed; x.velocity.set(0, 0, 0); x.turnSpeed = 0;
      let was = 0, first = 0; for (let i = 0; i < 60; i++) { AI.accelerateTo(x, 0, -s, 1 / 60); if (!i) first = -x.velocity.z; was = -x.velocity.z; } const want = s * (1 - Math.pow(1 - a / s / 60, 60)); AI.accelerateTo(x, 0, 0, 1 / 60); const left = Math.hypot(x.velocity.x, x.velocity.z);
      if (Math.abs(was - want) > 0.05 * s || left > 0) wrong.push(`${k}: ${was.toFixed(1)} m/s after a second (${want.toFixed(1)}), ${left.toFixed(1)} left when it stops`); x.velocity.copy(v); x.turnSpeed = turn; }
    say(n ? !wrong.length : null, `${n} kinds speed up by their class and stop at once${wrong.length ? ': ' + wrong.slice(0, 4).join('; ') : ''}`);
  });
  await part('heads', async () => {
    if (!e.heads) return say(false, 'heads do not follow her at all');
    const wrong = [], seen = new Set(); let n = 0, most = 0; const T = e.heads, q = () => new e.rendererManager.camera.quaternion.constructor();
    for (const x of all) { const f = x.kind.fields, k = x.kind.cls; if (seen.has(k)) continue; seen.add(k); if (!(f['Neck Channel'] >= 0)) { continue; } n++;
      const run = (at) => { T.clear(); T.turn(1 / 60, [{ id: x.id, root: x.root, fields: f, target: at }]); return T.necks.get(x.id); }; x.root.updateMatrixWorld(true);
      const neck = run(null); if (!neck) { wrong.push(`${k}: no joint ${f['Neck Channel']}`); continue; } const own = neck.joint.quaternion.clone(), p = neck.joint.getWorldPosition(new V()), r = q(); x.root.getWorldQuaternion(r);
      for (const [name, d, limit] of [['ahead', [0, 0, -9], 0], ['30 aside', [4.5, 0, -7.8], 30], ['aside', [9, 0, 0], 91], ['behind', [0.1, 0, 9], 91]]) { const c = run(p.clone().add(new V(...d).applyQuaternion(r))), a = T.angleOf(x.id) * 57.3; most = Math.max(most, a);
        const side = Math.atan2(1, Math.cos((f['Side Neck Limit'] ?? 45) / 57.3)) * 57.3; if (name === 'ahead' ? a > 1 : name === 'behind' ? a > 5 : name === 'aside' ? Math.abs(a - side) > 3 : Math.abs(a - 30) > 2) wrong.push(`${k} ${name}: ${a.toFixed(0)}`); T.restore(); if (['x', 'y', 'z', 'w'].some((y) => Math.abs(c.joint.quaternion[y] - own[y]) > 1e-9)) wrong.push(`${k}: not put back`); } }
    T.clear(); say(n ? !wrong.length : null, `${n} kinds turn their necks, at most ${most.toFixed(0)} degrees${wrong.length ? ': ' + wrong.slice(0, 6).join('; ') : ''}`);
    const x = all.find((y) => y.kind.fields['Neck Channel'] >= 0 && !AI.frozen.has(y.id)); if (x) { const st = x.state, vis = x.root.visible, on = (s) => { x.state = s; x.root.visible = true; let got = null; for (const y of AI.watchers(new V())) if (y.id === x.id) got = !!y.target; return got; }, got = [on('idle'), on('chase'), on('dead')]; x.state = st; x.root.visible = vis; say(got[0] === false && got[1] === true && got[2] === null, `it looks at her: standing about ${got[0]}, after her ${got[1]}, dead ${got[2]} (${x.id})`); }
  });
  await part('claws', async () => {
    const seen = new Set(), rows = [], wrong = []; for (const x of all) { const k = x.kind.cls; if (seen.has(k) || !x.claws?.length) continue; seen.add(k); x.root.updateMatrixWorld(true); AI.touches(x, new V(0, -999, 0)); const c = x.clawParts; if (!c?.length) { wrong.push(`${k}: no parts`); continue; } const s = c.map((p) => p.box.getSize(new V()).length()); rows.push(`${k} ${s.map((y) => y.toFixed(2)).join('/')}`); const mid = c[0].box.getCenter(new V()).applyMatrix4(c[0].joint.matrixWorld), under = mid.clone(); under.y -= 0.85; const far = under.clone(); far.x += 6; if (!AI.touches(x, under) || AI.touches(x, far) || s.some((y) => !(y > 0.02 && y < 6))) wrong.push(`${k}: touching ${AI.touches(x, under)}, 6 m off ${AI.touches(x, far)}`); }
    say(rows.length + wrong.length ? !wrong.length : null, `parts they hurt with (m across): ${rows.join(', ')}${wrong.length ? ' WRONG ' + wrong.join('; ') : ''}`);
  });
  await part('bite', async () => {
    const x = all.find((y) => y.kind.fields['Grab Quick Bite Percent (0-100)'] > 0 && !AI.frozen.has(y.id)), other = AI.enemies.find((y) => y !== x && !y.hang); if (!x || !other) return say(null, 'a scavenger and a body: not both here');
    const keep = [x.state, x.position.clone(), x.root.visible, x.hp, other.state, other.position.clone(), other.root.visible], list = AI.enemies.slice(); let bites = 0, free = 0;
    for (const near of [true, false]) { AI.enemies.length = 0; AI.enemies.push(x, other); x.root.visible = true; other.state = 'dead'; other.root.visible = true; x.position.copy(keep[1]); other.position.copy(keep[1]); other.position.x += near ? 1.2 : 9; const her = keep[1].clone(); her.z -= Math.min(2, x.attackRange * 0.8); x.state = 'chase'; x.stateTimer = 0; x.meal = null; let was = false, n = 0;
      for (let i = 0; i < 180; i++) { x.attackCooldownTimer = 1; AI.arokhComes = false; AI.fixedUpdate(1 / 60, her, true, () => {}); const now = x.meal?.does === 'feed'; if (now && !was) n++; was = now; if (x.state === 'idle') x.state = 'chase'; } if (near) bites = n; else free = n; }
    x.meal = null; AI.enemies.length = 0; AI.enemies.push(...list); x.state = keep[0]; x.position.copy(keep[1]); x.root.visible = keep[2]; x.hp = keep[3]; other.state = keep[4]; other.position.copy(keep[5]); other.root.visible = keep[6]; say(bites > 0 && free === 0, `${x.id} between two blows: ${bites} bites from a body beside it, ${free} from one 9 m off (3 s each)`);
  });
  await part('blast', async () => {
    const C = e.effectClasses, E = e.effects, H = E.hooks, sp = Object.keys(C).find((c) => C[c].rfl === 3 && C[c].fields['Damage'] >= 30 && C[c].fields['Damage radius (lu)'] >= 1 && C[c].fields['Damage Owner'] === 0), qu = Object.keys(C).find((c) => C[c].rfl === 3 && C[c].fields['Damage Owner'] === 1), x = all.find((y) => !AI.frozen.has(y.id));
    if (!sp || !x) return say(null, 'an explosion that spares its maker: none here'); const f = C[sp].fields, R = f['Damage radius (lu)'] * 4, D = f['Damage'], hurt = H.hurtPlayer, rider = H.hurtRider, had = E.hasPlayer, was = E.player.clone(), hp = x.hp, foe = x.foe, st = x.state, vis = x.root.visible; let felt = 0; H.hurtPlayer = (n) => { felt += n; }; H.hurtRider = () => {}; x.root.visible = true;
    try {
      const mid = x.position.clone(); mid.y += x.hitHeight / 2; const half = Math.max(x.hitHeight / 2, x.hitRadius), at = (d) => { x.hp = 10000; x.state = 'chase'; E.hasPlayer = false; const q = mid.clone(); q.y += half + d; E.blast(sp, f, q, -7); return 10000 - x.hp; }, near = at(0), mid2 = at(R / 2), out2 = at(R + 0.3);
      say(near > 0 && Math.abs(mid2 / near - 0.5) < 0.12 && out2 === 0, `${sp} (${D}, ${R} m) on ${x.id}: at its skin ${near.toFixed(1)}, half way out ${mid2.toFixed(1)}, just outside ${out2.toFixed(1)}`);
      E.hasPlayer = true; E.player.set(0, 500, 0); const p = new V(0, 500.973, 0); const on = (cls, own) => { felt = 0; E.blast(cls, C[cls].fields, p, own ? -7 : -1); return felt; }, a = [on(sp, true), on(sp, false), qu ? on(qu, true) : null, qu ? on(qu, false) : null];
      say(a[0] === 0 && a[1] === D && (!qu || (a[2] === Math.trunc(C[qu].fields['Damage'] / 4) && a[3] === C[qu].fields['Damage'])), `she beside ${sp}: her own ${a[0]}, another's ${a[1]}; beside ${qu}: her own ${a[2]}, another's ${a[3]}`);
    } finally { H.hurtPlayer = hurt; H.hurtRider = rider; E.hasPlayer = had; E.player.copy(was); x.hp = hp; x.foe = foe; x.state = st; x.root.visible = vis; }
  });
  await part('detour', async () => {
    const x = all.find((y) => y.canMove !== false && y.moveSpeed > 1 && !y.kind.fields['Stationary']) ; if (!x) return say(null, 'a creature that runs: none here');
    say(typeof x.detour === 'object' ? null : false, `${x.id} ${typeof x.detour === 'object' ? 'can run along things (tested by __around)' : 'knows no detours'}`);
  });
  // "I can't use that": E beside a creature's own weapon ("Player Weapon" 0), not from 3 m away.
  { const I = e.interactableSystem, keep = I.pickups.slice(), from = e._playerPos.clone(), V3 = from.constructor, said = [], was = I.onCannotUse; I.onCannotUse = () => said.push(1);
    const others = [I.levers, I.doors, I.customInteractables], kept = others.map((l) => l.splice(0)), root = { visible: true, position: from.clone() }; I.pickups.length = 0; I.pickups.push({ id: 'zz', label: 'club', collected: false, root, params: { takeable: false } });
    const key = { wasKeyPressed: (k) => k === 'KeyE' }, go = (d) => { said.length = 0; root.position.copy(from); root.position.x += d; I.fixedUpdate(0, from, new V3(0, 0, -1), key); return said.length; };
    let n = [0, 0], fault = ''; try { n = [go(1), go(3)]; } catch (x) { fault = String(x).slice(0, 120); }
    I.pickups.length = 0; I.pickups.push(...keep); others.forEach((l, k) => { l.length = 0; l.push(...kept[k]); }); I.onCannotUse = was;
    say(!fault && typeof was === 'function' && n[0] === 1 && n[1] === 0, `she says she can't use a creature's weapon: ${n[0]} at 1 m, ${n[1]} at 3 m, her lines ${typeof was === 'function' ? 'found' : 'missing'} ${fault}`); }
  await rest(); return `${bad ? 'FAIL' : 'ok'}: ${bad} wrong\n` + out.join('\n');
};

// A creature after Rynn with a wall of 1.5, 3 or 5 m between them on open ground, she behind its middle or towards an end: does it get to her, and how soon?
window.__around = async (o = {}) => {
  const e = window.__engine, AI = e.enemyManager, V = e._playerPos.constructor, CW = e.collisionWorld, rows = []; e.fixedUpdate = () => {}; const all = AI.enemies.slice(), h = () => ({ hit: false, distance: 0, point: new V(), normal: new V() }); AI.cullDistSq = 1e12;
  let model = null; all[0].root.traverse((q) => { if (!model && q.isSkinnedMesh) model = q; }); let BG = model.geometry.constructor; while (Object.getPrototypeOf(BG.prototype).isBufferGeometry || BG.prototype.type !== undefined && Object.getPrototypeOf(BG).prototype?.isBufferGeometry) BG = Object.getPrototypeOf(BG); const Mesh = Object.getPrototypeOf(model.constructor);
  const wall = (at, d, w) => { const s = new V(-d.z, 0, d.x), pts = [], c = (i, j, k) => at.clone().addScaledVector(s, i * w / 2).addScaledVector(d, k * 0.25).add(new V(0, j ? 3 : -0.5, 0)), f = [[[-1, 0, -1], [1, 0, -1], [1, 1, -1], [-1, 1, -1]], [[1, 0, 1], [-1, 0, 1], [-1, 1, 1], [1, 1, 1]], [[-1, 0, 1], [-1, 0, -1], [-1, 1, -1], [-1, 1, 1]], [[1, 0, -1], [1, 0, 1], [1, 1, 1], [1, 1, -1]], [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]]]; for (const q of f) { const p = q.map((x) => c(...x)); for (const i of [0, 1, 2, 0, 2, 3]) pts.push(p[i].x, p[i].y, p[i].z); } const g = new BG(), t = model.geometry.attributes.position.clone(); t.array = new Float32Array(pts); t.count = pts.length / 3; t.itemSize = 3; t.normalized = false; g.setAttribute('position', t); const mesh = new Mesh(g, model.material); mesh.visible = true; return mesh; };
  let spots = 0; for (const x of all) { if (x.state === 'dead' || x.hang || !(x.moveSpeed > 1) || AI.frozen.has(x.id) || !x.kind || spots >= (o.spots ?? 4)) continue; const p = x.position; let dir = null;
    for (let k = 0; k < 16 && !dir; k++) { const d = new V(Math.sin(k * 0.3927), 0, Math.cos(k * 0.3927)), s = new V(-d.z, 0, d.x); let ok = true; for (let u = 0; u <= 7 && ok; u++) for (const v of [-4, -2, 0, 2, 4]) { const q = h(); CW.raycast(p.clone().addScaledVector(d, u).addScaledVector(s, v).add(new V(0, 2.5, 0)), new V(0, -1, 0), 4, q); if (!q.hit || Math.abs(q.point.y - p.y) > 1 || q.normal.y < 0.85) { ok = false; break; } } if (ok) dir = d; } if (!dir) continue; spots++;
    const keep = [p.clone(), x.state, x.velocity.clone(), x.facingYaw, x.root.visible, x.hp]; x.root.visible = true; AI.enemies.length = 0; AI.enemies.push(x);
    for (const w of o.widths ?? [1.5, 3, 5]) for (const off of [0, 0.4]) { const s = new V(-dir.z, 0, dir.x), her = p.clone().copy(keep[0]).addScaledVector(dir, 6.5).addScaledVector(s, off * w); her.y = CW.layerHeight(her.x, her.y, her.z, 2, 2) ?? her.y; CW.addChunk('test_wall', wall(keep[0].clone().addScaledVector(dir, 3.2), dir, w)); p.copy(keep[0]); x.velocity.set(0, 0, 0); if (o.trace) { const c = CW.chunkList.find((y) => y.geometry.boundingBox && CW.chunkList.indexOf(y) === CW.chunkList.length - 1), q = h(); CW.raycast(p.clone().add(new V(0, 1, 0)), dir, 6, q); const g = c.geometry; g.computeBoundingBox(); rows.push([JSON.stringify([q.hit, q.distance, dir.toArray(), p.toArray(), g.boundingBox.min.toArray(), g.boundingBox.max.toArray(), CW.chunkList.length, c.id])]); } x.state = 'chase'; x.stateTimer = 0; x.facingYaw = Math.atan2(-dir.x, -dir.z); if (x.detour) x.detour.left = 0; if (x.way) x.way = null; let when = null; const track = [];
      for (let i = 0; i < 660; i++) { AI.arokhComes = false; AI.fixedUpdate(1 / 60, her, true, () => {}); if (o.trace && i % 6 === 0) track.push([+p.clone().sub(keep[0]).dot(dir).toFixed(2), +p.clone().sub(keep[0]).dot(s).toFixed(2), +(p.y - keep[0].y).toFixed(2), x.state[0], +(x.detour?.left ?? 0).toFixed(1)].join('/')); if (Math.hypot(p.x - her.x, p.z - her.z) < Math.max(2.2, x.attackRange * 0.92) && p.clone().sub(keep[0]).dot(dir) > 3.45) { when = +(i / 60).toFixed(1); break; } if (x.state === 'attack' && Math.abs(p.clone().sub(keep[0]).dot(s)) > w / 2 - 0.3) { when = +(i / 60).toFixed(1); break; } // (its weapon reaches her past the edge)
        if (x.state === 'idle' || x.state === 'attack' || x.state === 'special' || x.state === 'flee') x.state = 'chase'; } CW.removeChunk('test_wall'); rows.push([x.id, w, off, when, ...track]); await new Promise((r) => setTimeout(r, 0)); }
    p.copy(keep[0]); [, x.state, , x.facingYaw, x.root.visible, x.hp] = keep; x.velocity.copy(keep[2]); AI.enemies.length = 0; AI.enemies.push(...all); }
  const got = rows.filter((r) => r[3] !== null); return { ways: rows.length, reached: got.length, mean: got.length ? +(got.reduce((s, r) => s + r[3], 0) / got.length).toFixed(2) : null, rows: rows.map((r) => r.join(' ')) };
};

window.__lowRoof = async () => {
  const e = window.__engine, F = e.flightMode, V = F.pos.constructor, I = F.input, CW = e.collisionWorld, UP = new V(0, 1, 0), DOWN = new V(0, -1, 0), h = () => ({ hit: false, distance: 0, point: new V(), normal: new V() }); e.fixedUpdate = () => {}; F.reveal?.(); if (!F.hasArokh()) return 'none: no Arokh here';
  if (e.controlModes.getActiveModeId() !== 'flight') { F.startInSaddle(); e.controlModes.setMode('flight'); } const held = new Set(['KeyW']); I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = I.isMouseDown = I.wasMousePressed = () => false;
  const low = [], open = [], B = L_bounds(e); for (let i = 0; i < 6000 && (low.length < 6 || open.length < 6); i++) { const r = (n) => { const s = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return s - Math.floor(s); }, x = B[0] + r(1) * (B[2] - B[0]), z = B[1] + r(2) * (B[3] - B[1]), a = h(); CW.raycast(new V(x, B[4] + r(3) * (B[5] - B[4]), z), DOWN, 200, a); if (!a.hit || !CW.lastHitLand() || a.normal.y < 0.95) continue; const g = a.point, b = h(); CW.raycast(g.clone().setY(g.y + 0.3), UP, 60, b); const roof = b.hit ? b.distance + 0.3 : 99, land = b.hit && CW.lastHitLand(); if (F.hooks.waterSurfaceAt(x, z, g.y + 1) > g.y - 1) continue; let free = true; for (let k = 0; k < 8; k++) { const c = h(); CW.raycast(g.clone().setY(g.y + 2), new V(Math.sin(k * 0.785), 0, Math.cos(k * 0.785)), 7, c); if (c.hit) free = false; } if (!free) continue; if (land && roof > 6.5 && roof < 11 && low.length < 6) low.push(g.clone()); else if (roof > 30 && open.length < 6) { let sky = true; for (let k = 0; k < 24; k++) { const c = h(); CW.raycast(g.clone().add(new V(Math.sin(k * 0.785) * (3 + 3 * (k >> 3)), 1, Math.cos(k * 0.785) * (3 + 3 * (k >> 3)))), UP, 30, c); if (c.hit) sky = false; } if (sky) open.push(g.clone()); } }
  const own = F.noFly; const go = (g) => { F.noFly = false; F.pos.copy(g).setY(g.y + 2.5); F.state = 'air'; F.timer = 2; F.settle = -1; F.landAt = null; F.throttle = 3; F.strafe = F.climb = F.pitch = 0; let first = null; for (let i = 0; i < 150; i++) { F.fixedUpdate(1 / 60); if (first === null && F.state !== 'air') first = [F.state, +(i / 60).toFixed(2)]; } return first ? first.join(' ') : 'flies on'; };
  const a = low.map(go), b = open.map(go); F.noFly = own; if (!low.length) return `none: no low cave found (${open.length} open places)`; const right = a.filter((s) => s !== 'flies on').length, wrong = b.filter((s) => s.startsWith('landing')).length; return `${right === low.length && !wrong ? 'ok' : 'FAIL'}: under low rock he comes down at ${right} of ${low.length} places, under the open sky at ${wrong} of ${open.length}\n${a.join(', ')}\n${b.join(', ')}`;
};
function L_bounds(e) { const b = [1e9, 1e9, -1e9, -1e9, 1e9, -1e9]; for (const c of e.collisionWorld.chunkList) { if (!c.land) continue; c.geometry.computeBoundingBox(); const q = c.geometry.boundingBox; b[0] = Math.min(b[0], q.min.x); b[1] = Math.min(b[1], q.min.z); b[2] = Math.max(b[2], q.max.x); b[3] = Math.max(b[3], q.max.z); b[4] = Math.min(b[4], q.min.y); b[5] = Math.max(b[5], q.max.y); } return b; }
