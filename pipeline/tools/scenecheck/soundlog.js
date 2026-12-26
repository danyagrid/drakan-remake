// What is heard when: rides Arokh among the creatures, lands, gets off, walks about and mounts again, and writes down every sound started and every loop started or stopped. Needs goto.js.
//   await __soundlog({ near: /giant/, seconds: 40 }) -> per second and part: how many sounds, the same file twice within 0.15 s, loops running, loops far beyond their range
window.__soundlog = async (o = {}) => {
  const e = window.__engine, A = e.audioManager, E = e.enemyManager, F = e.flightMode, P = e.onFootMode, step = Object.getPrototypeOf(e).fixedUpdate, paint = Object.getPrototypeOf(e).render, log = [], loops = new Map(); let t = 0, id = 0, part = 'ride';
  const nm = (f) => String(f).split('/').pop(), pf = A.playFile, pl = A.playLoop, pv = A.playVoice, m = e.rendererManager, god = e.combatSystem.invulnerable, hp = F.damage;
  A.playFile = function (f, at, ...r) { log.push([+t.toFixed(2), part, nm(f), at ? +Math.hypot(at.x - e._playerPos.x, at.y - e._playerPos.y, at.z - e._playerPos.z).toFixed(0) : null]); return pf.call(this, f, at, ...r); };
  A.playLoop = function (f, at, ...r) { const k = ++id, stop = pl.call(this, f, at, ...r); loops.set(k, { f, at, since: +t.toFixed(2) }); log.push([+t.toFixed(2), part, 'loop ' + nm(f), at ? +Math.hypot(at.x - e._playerPos.x, at.y - e._playerPos.y, at.z - e._playerPos.z).toFixed(0) : null]); return () => { loops.delete(k); stop(); }; };
  A.playVoice = function (f, at, ...r) { log.push([+t.toFixed(2), part, 'voice ' + nm(f), null]); return pv.call(this, f, at, ...r); };
  e.fixedUpdate = () => {}; e.render = () => {}; m.render = () => {}; e.combatSystem.invulnerable = true; F.damage = () => {};
  const g = E.enemies.find((x) => (o.near ?? /./).test(x.id) && x.state !== 'dead'), at = g.position.clone(), parts = [], run = (name, secs, each) => { part = name; const n0 = log.length; for (let i = 0; i < secs * 60; i++) { each?.(i / 60); step.call(e, 1 / 60); paint.call(e, 1, 1 / 60); t += 1 / 60; } const L = log.slice(n0), twice = {}, count = {}; for (let i = 0; i < L.length; i++) { count[L[i][2]] = (count[L[i][2]] ?? 0) + 1; for (let j = i - 1; j >= 0 && L[i][0] - L[j][0] < 0.15; j--) if (L[j][2] === L[i][2]) twice[L[i][2]] = (twice[L[i][2]] ?? 0) + 1; }
    parts.push({ name, mode: e.controlModes.getActiveModeId(), sounds: L.length, count, twice, loops: [...loops.values()].map((l) => [nm(l.f), l.since, l.at ? Math.round(Math.hypot(l.at.x - e._playerPos.x, l.at.y - e._playerPos.y, l.at.z - e._playerPos.z)) : null, A.range(l.f)]) }); };
  try {
    F.reveal?.(); F.startInSaddle(); e.controlModes.setMode('flight'); P.setHidden(true);
    run('ride', 10, (s) => { F.state = 'air'; F.pos.set(at.x + Math.sin(s * 0.3) * 18, at.y + 10, at.z + Math.cos(s * 0.3) * 18); F.velocity.set(0, 0, 0); });
    e.controlModes.setMode('on_foot'); P.setHidden(false); P.feetPos.set(at.x + 9, at.y + 1, at.z); run('off', 12); run('walk', 10, (s) => { P.feetPos.x += 0.08; });
    P.feetPos.set(at.x + 150, at.y + 30, at.z); run('away', 5, () => { P.velocity.set(0, 0, 0); P.feetPos.y = at.y + 30; });
  } finally { delete e.fixedUpdate; delete e.render; delete m.render; A.playFile = pf; A.playLoop = pl; A.playVoice = pv; e.combatSystem.invulnerable = god; F.damage = hp; }
  return { near: g.id, parts, log: log.slice(0, 160) };
};
