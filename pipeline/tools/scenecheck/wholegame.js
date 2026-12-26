// The whole game in one session, New Game to the credits, in the order of the story. Load on ?level=ruined_village&cheats&bgtick with
// playthrough_l1, playthrough_l2_l3, playthrough_l4, journey, finale.   await __wholeGame({ scale: 1 })   scale: health scale of the difficulty
// Levels 1 to 4 step by step, then by the real exits (Runeblade included), then the last level. Shortcuts as in those scripts: she is put next to
// each target, and from level 2 on deaths that a script needs are dealt by the test. Live state in window.__wg.
window.__wholeGame = async (o = {}) => {
  const e = window.__engine, t0 = performance.now(), G = window.__wg = { parts: {}, bad: [], errors: [], levels: [], health: null }, z = (ms) => new Promise((r) => setTimeout(r, ms));
  const onErr = (ev) => G.errors.push(String(ev.message ?? ev.reason).slice(0, 300)); addEventListener('error', onErr); addEventListener('unhandledrejection', onErr);
  for (const a of [e.combatSystem, e.flightMode, e.enemyManager, e.enemyDragons, e.turrets]) a.setHealthScale(o.scale ?? 1);
  const eye = setInterval(() => { if (G.levels.at(-1) !== e.activeLevelId) G.levels.push(e.activeLevelId); }, 300);
  const part = async (name, run) => {
    G.now = name; window.__ptDone = false; const s = performance.now(); await run(); for (let i = 0; i < 2400 && !window.__ptDone; i++) await z(250);
    const pt = window.__pt ?? []; G.parts[name] = { steps: pt.length, good: pt.filter((p) => p.ok).length, seconds: Math.round((performance.now() - s) / 1000), done: window.__ptDone, on: e.activeLevelId, hp: e.combatSystem.getHp() };
    for (const p of pt) if (!p.ok) G.bad.push([name, p.stage ?? '', p.step, p.info]);
  };
  const at = async (id) => { for (let i = 0; i < 200 && !(e.activeLevelId === id && e.levelPlaced); i++) await z(250); if (e.activeLevelId !== id) { G.bad.push(['way', `not in ${id} by the real exit`, e.activeLevelId]); await __goto(id); } await z(1500); };
  await part('ruined_village', () => window.__playthroughL1({ fastScenes: true, sense: (o.scale ?? 1) > 1 })); await at('wartok_canyons');
  await part('wartok_canyons', () => window.__playthroughL2()); await at('mines');
  await part('mines', () => window.__playthroughL3()); await at('grotto');
  await part('grotto', () => window.__playthroughL4()); await at('islands');
  await part('to the last level', () => window.__journey([['islands', 443, 'alwarren'], ['alwarren', 132, 'islands'], ['islands', 957, 'rift_crystal'], ['rift_crystal', 74, 'islands_night'], ['islands_night', 162, 'succubus_lair'], ['succubus_lair', 693, 'volcano'], ['volcano', 1147, 'riftworld']]));
  await at('riftworld'); G.now = 'riftworld'; G.health = [e.combatSystem.getMaxHp(), e.enemyManager.enemies.slice(0, 2).map((x) => [x.id, x.maxHp, x.fullHp])];
  const go = setInterval(() => { if (window.__fin?.ready) window.__fin.go = true; }, 500); // the finale waits for a word before the four heads
  await Promise.race([window.__finale(), z(420000)]); clearInterval(go); G.finale = window.__fin; G.credits = !!window.__finCredits; if (!window.__fin?.done) G.bad.push(['riftworld', 'finale not finished']);
  clearInterval(eye); removeEventListener('error', onErr); removeEventListener('unhandledrejection', onErr); G.seconds = Math.round((performance.now() - t0) / 1000); return G;
};
