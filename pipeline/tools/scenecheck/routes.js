// Way points, sleepers and hearing of the walking creatures (dragon.rfl class 0x70). Needs nothing else. Any level.
//   await __routes({ seconds: 90 })  -> { out, bad }: every creature that has way points walks its rounds with Rynn far away
//   await __routes({ message: true }) the same after "Move to WayPoint" to each (messages are only counted, nothing is sent on)
//   __senses()                        -> [ok|FAIL, what, measured]: steps, voices, sight, sleep on one creature after another
window.__routes = async (o = {}) => {
  const e = window.__engine, m = e.enemyManager, R = e.enemyRoutes, V = e._playerPos.constructor, far = new V(0, -900, 0), real = e.fixedUpdate, out = [], bad = [];
  const keep = [m.sleepDistSq, m.cullDistSq, R.hooks.send, e.noises.make, e.audioManager.playFile]; m.sleepDistSq = m.cullDistSq = 1e12; e.fixedUpdate = () => {}; e.audioManager.playFile = () => {}; e.noises.make = () => {};
  let sent = 0; R.hooks.send = () => { sent++; }; const log = new Map();
  try {
    const list = m.enemies.filter((x) => x.state !== 'dead' && R.routes.get(x.id)?.links.length);
    for (const x of list) {
      const r = R.routes.get(x.id); if (o.message && !R.begin(x.id, 3)) continue; if (o.message) m.toRoute(x);
      log.set(x.id, { from: x.position.clone(), phases: {}, clips: new Set(), miss: new Set(), way: 0, stops: new Set(), low: 0, links: r.links.slice(), run: 0 });
    }
    for (let i = 0; i < (o.seconds ?? 90) * 60; i++) {
      const was = list.map((x) => x.position.clone()); m.fixedUpdate(1 / 60, far, true, () => {}); if (i % 2 === 0) e.animationSystem.update(1 / 30);
      list.forEach((x, n) => { const l = log.get(x.id); if (!l) return; const r = R.routes.get(x.id), p = r.point, d = x.position.distanceTo(was[n]); l.way += d; const k = p ? r.phase : x.search ? 'search' : 'none'; l.phases[k] = (l.phases[k] ?? 0) + 1 / 60; if (d > 0.5) l.leap = +d.toFixed(2); l.low = Math.min(l.low, x.position.y - was[n].y); if (x.state !== 'dead' && x.velocity.y < -8 && !l.fell) l.fell = x.position.toArray().map((v) => +v.toFixed(1)).join(); if (p) { if (r.phase === 'at') { l.stops.add(p.id); if (r.clip) l.clips.add(r.clip); for (const c of p.clips) if (!R.hooks.clipFor(x.id, c)) l.miss.add(c); } if (r.phase === 'pause' && r.stuck > 1.4) l.stuck = (l.stuck ?? 0) + 1 / 60; } if (!Number.isFinite(x.position.x)) l.nan = true; });
      if (i % 600 === 599) await new Promise((f) => setTimeout(f, 0));
    }
    for (const x of list) {
      const l = log.get(x.id); if (!l) continue; const ph = Object.fromEntries(Object.entries(l.phases).map(([k, v]) => [k, +v.toFixed(1)]));
      const row = [x.id, x.kind?.cls, { links: l.links, stops: [...l.stops], way: +l.way.toFixed(0), ...ph, clips: [...l.clips], state: x.state, y: +(x.position.y - l.from.y).toFixed(1) }]; out.push(row);
      const why = []; if (l.miss.size) why.push('no clip ' + [...l.miss]); if (l.stuck > 10) why.push('stuck ' + l.stuck.toFixed(0) + ' s at ' + x.position.toArray().map((v) => v.toFixed(1))+ ' to ' + R.routes.get(x.id).point?.id); if (!l.stops.size && (o.message || l.links.some((q) => R.points.get(q)?.when === 0))) why.push('never arrives'); if (l.leap) why.push('leaps ' + l.leap); if (l.nan) why.push('NaN'); if (l.fell) why.push('fell at ' + l.fell); // faster than 8 m/s: not the height below its start, some ways lead down 30 m
      if (why.length) bad.push([x.id, x.kind?.cls, why, x.position.toArray().map((v) => +v.toFixed(1)).join()]);
    }
  } finally { [m.sleepDistSq, m.cullDistSq, R.hooks.send] = keep; delete e.noises.make; delete e.audioManager.playFile; e.fixedUpdate = real; }
  return { n: log.size, sent, out, bad };
};
window.__senses = (n = 6) => {
  const e = window.__engine, m = e.enemyManager, R = e.enemyRoutes, V = e._playerPos.constructor, real = e.fixedUpdate, out = [], keep = [m.sleepDistSq, m.cullDistSq]; m.sleepDistSq = m.cullDistSq = 1e12; e.fixedUpdate = () => {};
  const ok = (what, good, info) => out.push([good ? 'ok' : 'FAIL', what, info]); const others = m.enemies.filter((x) => x.state !== 'dead' && x.kind && R.knows(x.id) && !(x.kind.fields['Ignore Sounds'] === 1) && x.hearingRadiusSq > 64 && x.aggroRadiusSq > 25 && x.viewCos > -0.9); // deaf, short-sighted or all-seeing ones by their class or level fail by design
  const dir = (x) => new V(-Math.sin(x.facingYaw), 0, -Math.cos(x.facingYaw)), run = (s, p) => { for (let i = 0; i < s * 60; i++) m.fixedUpdate(1 / 60, p, true, () => {}); };
  try {
    for (const x of others.slice(0, n)) {
      const reset = () => { R.leave(x.id); x.search = null; x.state = 'idle'; x.position.copy(x.spawnPos); x.velocity.set(0, 0, 0); x.lookAgain = 99; x.losCheckTimer = 0; e.noises.clear(); }, all = m.enemies.slice(); m.enemies.length = 0; m.enemies.push(x);
      const H = Math.sqrt(x.hearingRadiusSq), back = x.spawnPos.clone().addScaledVector(dir(x), -1.8), name = x.kind.cls;
      reset(); run(1.5, back); ok(`${name}: a quiet step behind it is not noticed`, x.state === 'idle' && !x.search, x.state);
      reset(); const at = x.spawnPos.clone().addScaledVector(dir(x), -Math.min(6, H * 0.4)); e.noises.make(at, 'rustle'); run(0.4, new V(0, -900, 0)); ok(`${name}: walks to a step it hears`, !!x.search && !x.search.run, H);
      reset(); e.noises.make(at, 'alarm'); let ran = false; for (let k = 0; k < 24; k++) { run(1 / 60, new V(0, -900, 0)); ran ||= !!x.search?.run; } ok(`${name}: runs to a voice`, ran, null);
      reset(); e.noises.make(x.spawnPos.clone().addScaledVector(dir(x), -H - 2), 'alarm'); run(0.5, new V(0, -900, 0)); ok(`${name}: hears nothing beyond its range`, !x.search, null);
      reset(); const front = x.spawnPos.clone().addScaledVector(dir(x), 4); run(0.6, front); ok(`${name}: sees her in front`, x.state !== 'idle' || R.active(x.id) || !m.hasLineOfSight(x, front), x.state);
      reset(); m.enemies.length = 0; m.enemies.push(...all);
    }
  } finally { [m.sleepDistSq, m.cullDistSq] = keep; e.fixedUpdate = real; }
  return out;
};
// Every level after the other: window.__ra = { level: {...} }; needs goto.js
window.__routesAll = async (levels, o = {}) => {
  window.__ra = {}; window.__raDone = false;
  for (const l of levels) { try { await __goto(l); const a = await __routes({ seconds: o.seconds ?? 60 }), b = await __routes({ seconds: 30, message: true }), s = __senses(o.senses ?? 20); window.__ra[l] = { n: a.n, bad: a.bad, msg: b.n, msgBad: b.bad, senses: s.length, sensesBad: s.filter((x) => x[0] !== 'ok') }; } catch (x) { window.__ra[l] = String(x.stack).slice(0, 400); } }
  window.__raDone = true;
};
