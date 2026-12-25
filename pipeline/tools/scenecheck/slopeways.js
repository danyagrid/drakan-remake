// Which things of the level can be walked to with and without the original's slope limit? Needs reachwalk.js.
//   await __slopeWays({ step: 1.2, maxNodes: 60000 }) -> { nodes: [old, new], lost: [[id, place]] }   (doors and gates count as they stand now: open them first)
window.__slopeWays = async (o = {}) => {
  const e = window.__engine, seeds = o.start ? [o.start] : [e.onFootMode.feetPos.toArray()], T = {};
  for (const s of e.worldManager.getSpawnedEntities()) if (/pickup|lever|door|exit|trigger|chest|switch|npc|enemy/.test(s.def.type) || /pickup/.test(s.def.id)) T[s.def.id] = s.def.position;
  const run = (slopes) => __reachWalk({ start: seeds[0], targets: T, step: o.step ?? 1.2, maxNodes: o.maxNodes ?? 60000, slopes, untilReached: false, maxFall: 99 });
  const a = await run(false), cellsA = a.nodes; const b = await run(true);
  if (a.error) return a;
  const lost = Object.keys(T).filter((k) => a.reached[k].reached && !b.reached[k].reached).map((k) => [k, T[k].map((v) => +v.toFixed(1)), b.reached[k].dist, a.reached[k].route.length]);
  return { start: seeds[0], nodes: [cellsA, b.nodes], cut: [a.frontierCut, b.frontierCut], had: Object.keys(T).filter((k) => a.reached[k].reached).length, lost };
};
