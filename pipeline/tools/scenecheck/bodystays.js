// Does a body stay where it fell? Kills the first creatures of a level, takes her through the whole level and back, with every scene on the way, and notes who hides,
// moves or removes the body (owner, 25 Dec 2026: "you kill warlock in very first location and go to ruins. Warlock dissapears").
//   await __bodyStays({ first: 2, stops: 14 }) -> { bodies: [[id, still shown, moved m, drawn]], hidden: [[id, s, where she was, by whom]] }
window.__bodyStays = async (o = {}) => {
  const e = window.__engine, P = e.onFootMode, em = e.enemyManager, V = P.feetPos.constructor, z = (ms) => new Promise((r) => setTimeout(r, ms)), t0 = performance.now(), hidden = [], god = e.combatSystem.invulnerable; e.combatSystem.invulnerable = true;
  const scenes = async () => { for (let i = 0; i < 40 && (e.cutscenePlayer.isPlaying() || e.sceneDepth > 0); i++) { if (e.cutscenePlayer.isPlaying()) e.cutscenePlayer.skip(); await z(100); } };
  const start = P.feetPos.clone(), all = em.enemies.filter((x) => x.state !== 'dead' && x.root.visible).sort((a, b) => a.position.distanceTo(start) - b.position.distanceTo(start)), dead = all.slice(0, o.first ?? 2), at = new Map();
  for (const x of dead) { P.placeAtSpawn({ position: [x.position.x + 1.5, x.position.y + 0.1, x.position.z], rotationY: 0 }); await z(300); em.applyDamage(x.id, x.hp + 1, 'player', 1, 0, true); }
  await z(3500); for (const x of dead) { at.set(x, x.root.position.clone()); let v = x.root.visible; Object.defineProperty(x.root, 'visible', { configurable: true, get: () => v, set: (n) => { if (v && !n) hidden.push([x.id, +((performance.now() - t0) / 1000).toFixed(1), P.feetPos.toArray().map(Math.round).join(), String(new Error().stack).split('\n').slice(2, 6).map((s) => s.trim().slice(0, 90))]); v = n; } }); }
  const spots = all.slice(dead.length).map((x) => x.position.clone()); const way = []; for (let i = 0; i < Math.min(o.stops ?? 14, spots.length); i++) way.push(spots[Math.floor(i * spots.length / Math.min(o.stops ?? 14, spots.length))]);
  for (const p of [...way, ...(o.back === false ? [] : [start])]) { P.placeAtSpawn({ position: [p.x + 1, p.y + 0.3, p.z], rotationY: 0 }); await z(o.wait ?? 1200); await scenes(); }
  await z(500); const drawn = (r) => { let on = true, meshes = 0; for (let x = r; x; x = x.parent) if (!x.visible) on = false; r.traverse((m) => { if (m.isMesh && m.visible) meshes++; }); return on && r.parent && meshes ? 'drawn' : `not drawn (parent ${r.parent?.name ?? 'none'}, meshes ${meshes})`; };
  const bodies = dead.map((x) => [x.id, x.root.visible, +x.root.position.distanceTo(at.get(x)).toFixed(2), drawn(x.root), em.enemiesById.get(x.id) === x ? 'same' : 'replaced', x.state]); for (const x of dead) { const v = x.root.visible; delete x.root.visible; x.root.visible = v; }
  e.combatSystem.invulnerable = god; return { bodies, hidden };
};
