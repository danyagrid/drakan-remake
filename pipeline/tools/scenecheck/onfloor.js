// Does every creature of every level have ground under it after a few seconds? (found: Wartok 414 in the Succubus' Lair, placed
// 1.6 m under its floor, fell without end.) await __onFloor() -> { level: [[id, how far it dropped from its placement (less than 0: lifted), y]] }; needs goto.js
window.__onFloor = async (levels) => {
  const e = window.__engine, m = e.enemyManager, V = e._playerPos.constructor, far = new V(0, -900, 0), out = {};
  window.__ofDone = false;
  for (const l of levels ?? (await (await fetch('/export/manifest.json')).json()).levels.map((x) => x.id ?? x)) {
    try {
      await window.__goto(l); const real = e.fixedUpdate; e.fixedUpdate = () => {}; const s = m.sleepDistSq, c = m.cullDistSq; m.sleepDistSq = m.cullDistSq = 1e12;
      const at = new Map(e.worldManager.spawnedEntities.map((x) => [x.def.id, x.def.position[1]]));
      for (let i = 0; i < 300; i++) { m.fixedUpdate(1 / 60, far, true, () => {}); if (i % 60 === 59) await new Promise((r) => setTimeout(r, 0)); }
      const bad = m.enemies.filter((x) => Math.abs(at.get(x.id) - x.position.y) > 1.5 || x.state === 'dead').map((x) => [x.id, +(at.get(x.id) - x.position.y).toFixed(1), +x.position.y.toFixed(1), x.state]);
      out[l] = [m.enemies.length, bad]; m.sleepDistSq = s; m.cullDistSq = c; e.fixedUpdate = real;
    } catch (x) { out[l] = String(x).slice(0, 200); }
    window.__of = out;
  }
  window.__ofDone = true; return out;
};
