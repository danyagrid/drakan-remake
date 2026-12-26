// Arokh's flame with the right button held down (owner, 25 Dec 2026: "it will spam the sound"). Steps his flame alone on a private clock.
//   __flame({ seconds: 30 }) -> { starts, loops, running, burns: [[from, to]], bad }   original: begins at 50 energy, ends under 25, costs 25 and refills 10 a second
window.__flame = (o = {}) => {
  const e = window.__engine, F = e.flightMode, I = F.input, A = F.audio, bad = [], burns = []; let starts = 0, loops = 0, running = 0, held = true;
  const real = { file: A.playFile, loop: A.playLoop, down: I.isMouseDown, flame: F.hooks.flame, energy: F.energy }, max = F.stat('energyMax', 100), back = F.stat('energyRecharge', 10);
  A.playFile = (p) => { if (p === F.flameCfg.startSound) starts++; else if (p === F.flameCfg.loopSound) bad.push('loop sound played as a single sound'); }; A.playLoop = () => { loops++; running++; let on = true; return () => { if (on) running--; on = false; }; };
  I.isMouseDown = (b) => b === 2 && held; F.hooks.flame = () => {}; F.energy = max; F.endFlame();
  try {
    let was = false; const step = (t) => { F.energy = Math.min(max, F.energy + back / 60); const before = F.energy; F.flameBreath(1 / 60); if (F.flaming && !was) { burns.push([+t.toFixed(2)]); if (before < 49.9) bad.push('began at ' + before.toFixed(1)); } if (!F.flaming && was) burns.at(-1).push(+t.toFixed(2)); was = F.flaming; if (running > 1) bad.push('two loops at once'); };
    for (let i = 0; i < (o.seconds ?? 30) * 60; i++) step(i / 60); held = false; step(o.seconds ?? 30); if (running) bad.push('loop goes on after the button');
    if (starts !== burns.length) bad.push('start sounds ' + starts + ' for ' + burns.length + ' flames'); if (burns.some((b, i) => i && b[0] - burns[i - 1][1] < 2)) bad.push('flames follow too quickly');
    return { starts, loops, running, burns, bad: [...new Set(bad)] };
  } finally { F.endFlame(); A.playFile = real.file; A.playLoop = real.loop; I.isMouseDown = real.down; F.hooks.flame = real.flame; F.energy = real.energy; }
};
