// Does a floor stay under her in a house that the level's scripts switch off and on? Hides everything the toggler `id` shows, sets her on each place and lets `secs` go by.
// Told: how far she sank. Needs moves.js.   await __roomFloor(959, [[430,37.2,372], ...]) -> [[place, sunk, shown again?]]
window.__roomFloor = async (id, places, o = {}) => {
  const e = window.__engine, ls = Object.values(e).find((v) => v && v.hiddenIds && v.setVisible), R = __mv(), P = R.P, out = [], ids = ls.nodes.get(id).links.map((i) => ls.nodes.get(i)?.entity).filter(Boolean);
  // R.step may leave the scripts out: they are part of the question here
  const real = e.fixedUpdate; e.fixedUpdate = () => {};
  try { for (const p of places) { ids.forEach((i) => ls.setVisible(i, true)); P.placeAtSpawn({ position: [...p], rotationY: 0 }); const y0 = P.feetPos.y; ids.forEach((i) => ls.setVisible(i, false)); ls.showRooms?.(P.feetPos); R.step(o.secs ?? 2.5); out.push([p.join(), +(y0 - P.feetPos.y).toFixed(2), ids.filter((i) => !ls.hiddenIds.has(i)).length + '/' + ids.length]); } } finally { e.fixedUpdate = real; R.end(); }
  return out;
};
