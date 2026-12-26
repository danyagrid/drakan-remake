// 26 Dec 2026, sixth round ("find it"): creatures rest in the pose the level gives them ("Base Idle", "Into Idle", "Out Of Idle", "Sleep"...: 0x1011a470, 0x1011a530),
// they fear Arokh only while he flies (object + 0x70), his own "Follow Human Distance" (Alwarren), lights that fade in and out (0x10015a00).
// Every line must fail on the build and export before it (9191c7e, export v37).
window.__poses = async () => {
  const e = window.__engine, AI = e.enemyManager, A = e.animationSystem, P = e.enemyPowers, V = e._playerPos.constructor, DT = 1 / 60, out = []; let bad = 0; e.fixedUpdate = () => {}; AI.cullDistSq = 1e12; AI.sleepDistSq = 1e12;
  const say = (ok, s) => { if (ok === false) bad++; out.push(`${ok === null ? 'none' : ok ? 'ok  ' : 'FAIL'} ${s}`); }, low = (s) => String(s ?? '').toLowerCase();
  const part = async (name, f) => { try { await f(); } catch (x) { say(false, `${name}: ${String(x.stack ?? x).slice(0, 300)}`); } };
  const all = AI.enemies.slice(), own = (x) => P.placed.get(x.id)?.fields ?? {}, runs = (x) => { const c = A.actors.get(x.id)?.activeMixerAction?.getClip(); return low(c?.userData?.source || c?.name); };
  const far = new V(0, -5000, 0), step = (n, her, alive) => { for (let i = 0; i < n; i++) { AI.fixedUpdate(DT, her, alive, () => {}); A.update(DT); } };
  const F = { 'Base Idle': 'idle', 'Into Idle': 'settle', 'Out Of Idle': 'rise_up', 'Into Sleep': 'doze_in', Sleep: 'doze', 'Out Of Sleep': 'doze_out' };
  await part('clips', async () => {
    const rows = [], wrong = []; for (const x of all) for (const [f, n] of Object.entries(F)) { const want = own(x)[f]?.clip; if (!want) continue; const c = A.resolveSourceClip(A.actors.get(x.id), n), got = c ? low(c.userData?.source || c.name) : 'nothing'; rows.push(x.id); if (got !== low(want)) wrong.push(`${x.id} ${f}: ${got}, should be ${want}`); }
    if (!rows.length) say(null, 'creatures with clips of their own: none here'); else say(!wrong.length, `${rows.length} clips of ${new Set(rows).size} creatures are their own${wrong.length ? '; ' + wrong.join('; ') : ''}`);
  });
  for (const x of all.filter((q) => own(q)['Base Idle']?.clip && q.state !== 'dead')) await part(x.id, async () => {
    const want = low(own(x)['Base Idle'].clip), R = AI.routes, keep = [x.position.clone(), x.state, x.hp, x.facingYaw, x.root.visible], begin = R?.begin, notices = AI.notices, rnd = Math.random; AI.enemies.length = 0; AI.enemies.push(x); x.root.visible = true; x.state = 'idle'; R?.leave(x.id); if (R) R.begin = () => false; AI.notices = () => false; Math.random = () => 0.9; x.extraIdle = 0; x.rests = true;
    try {
      step(90, far, false); const rest = runs(x); let s = `${x.id} rests in ${rest}`, ok = rest === want;
      const up = own(x)['Out Of Idle']?.clip, into = own(x)['Into Idle']?.clip;
      if (up) { const her = x.position.clone().add(new V(Math.sin(x.facingYaw) * -6, 0, Math.cos(x.facingYaw) * -6)), at = x.position.clone(); AI.notices = () => true; x.losCheckTimer = 0; let t = 0, seen = false; const ran = new Set(), path = !!R?.routes?.get?.(x.id)?.links?.length; let upAt = 0; for (; t < 400 && x.state !== 'chase'; t++) { step(1, her, true); seen ||= runs(x) === low(up); ran.add(runs(x)); if (!seen || runs(x) === low(up)) upAt = Math.max(upAt, x.position.distanceTo(at)); } ok &&= seen && t > 15 && x.state === 'chase' && (path || x.position.distanceTo(at) < 0.3) && upAt < 0.3; s += `, gets up by ${seen ? up : `${[...ran].join("+")} (its own: ${up})`} in ${(t / 60).toFixed(1)} s, then ${x.state}`; }
      if (into) { AI.notices = () => false; x.state = 'idle'; x.stateTimer = 0; x.position.copy(keep[0]); let seen = false; for (let i = 0; i < 300; i++) { step(1, far, false); seen ||= runs(x) === low(into); } const end = runs(x); ok &&= seen && end === want; s += `, settles by ${seen ? into : 'nothing'}, then ${end}`; }
      say(ok, s);
    } finally { Math.random = rnd; AI.notices = notices; if (R) R.begin = begin; x.position.copy(keep[0]); [, x.state, x.hp, x.facingYaw, x.root.visible] = keep; AI.enemies.length = 0; AI.enemies.push(...all); }
  });
  await part('fear', async () => {
    const M = e.flightMode; if (!M.root) return say(null, 'Arokh: not here'); const k = [M.active, M.state], r = {}; for (const s of ['mounting', 'ground', 'air', 'landing', 'dismounting']) { M.active = true; M.state = s; r[s] = M.aloft; } [M.active, M.state] = k; say(r.air === true && r.landing === true && r.ground === false && r.mounting === false && r.dismounting === false, `they fear him: ${JSON.stringify(r)}`);
  });
  await part('follow', async () => {
    const M = e.flightMode; if (!M.root) return; const n = e.effectNodes ?? [], k = [M.active, M.state, M.known, M.root.visible, M.flyTo, M.landingPlace, M.followIn, M.noFly, M.hp]; let flew = false; M.active = false; M.state = 'waiting'; M.known = true; M.root.visible = true; M.flyTo = () => { flew = true; }; M.landingPlace = () => new V(); M.followIn = 0; M.noFly = false; if (!(M.hp > 0)) M.hp = 100;
    try { M.standGuard(DT, M.pos.clone().add(new V(100, 0, 0)), 0); } finally { [M.active, M.state, M.known, M.root.visible, , , M.followIn, M.noFly, M.hp] = k; delete M.flyTo; delete M.landingPlace; } const stays = /alwarren/.test(e.activeLevelId); say(flew === !stays, `she is 100 m off: he ${flew ? 'flies after her' : 'stays'} (${stays ? 'he should stay' : 'he should come'})`);
  });
  await part('lights', async () => {
    const R = e.rendererManager, ts = R.torches.filter((t) => /^dynamic_light/.test(t.id)); if (!ts.length) return say(null, 'lights that scripts switch: none here'); const placed = e.activeLevel?.entities ?? []; const pool = ts.map((t) => { const s = []; const en = R.torches.map((q) => q.enabled); R.torches.forEach((q) => { q.enabled = q === t; }); for (let i = 0; i <= 40; i++) { R.camera.position.copy(t.position); R.updateTorches(i * 0.25); s.push(Math.max(...R.torchPool.map((l) => l.intensity)) / t.baseIntensity); } R.torches.forEach((q, i) => { q.enabled = en[i]; }); return `${t.id} ${Math.min(...s).toFixed(2)} to ${Math.max(...s).toFixed(2)}`; });
    if (!placed.some((x) => (x.def ?? x).params?.pulse)) return say(null, `no light here fades in and out: ${pool.length} steady`);
    say(pool.some((s) => / 0\.\d\d to 1\.00/.test(s) && !/ 1\.00 to/.test(s)), `brightness within 10 s: ${pool.join(', ')}`);
  });
  return `${bad} wrong\n${out.join('\n')}`;
};
