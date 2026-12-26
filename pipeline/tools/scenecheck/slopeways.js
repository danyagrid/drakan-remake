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

// Which limit gives back what? await __slopeLimits({ limits: [[0.8367, 0.7], [0.7, 0.57], [0.6, 0.5]] }) -> per pair [land, object]: places walked, things reached, things still cut off
window.__slopeLimits = async (o = {}) => {
  const e = window.__engine, W = e.collisionWorld, was = [W.landLimit, W.objectLimit], T = {}, out = [], start = o.start ?? e.onFootMode.feetPos.toArray();
  for (const s of e.worldManager.getSpawnedEntities()) if (/pickup|lever|door|exit|trigger|chest|switch|npc|enemy/.test(s.def.type) || /pickup/.test(s.def.id)) T[s.def.id] = s.def.position;
  const run = (slopes) => __reachWalk({ start, targets: T, step: o.step ?? 1.2, maxNodes: o.maxNodes ?? 40000, slopes, untilReached: false, maxFall: 99 });
  try { const free = await run(false); if (free.error) return free; const had = Object.keys(T).filter((k) => free.reached[k].reached); out.push(['no limit', free.nodes, had.length, free.frontierCut]);
    for (const [land, object] of o.limits ?? [[0.8367, 0.7], [0.7, 0.57], [0.6, 0.5]]) { W.landLimit = land; W.objectLimit = object; const r = await run(true); out.push([[land, object], r.nodes, had.filter((k) => r.reached[k].reached).length, r.frontierCut, had.filter((k) => !r.reached[k].reached)]); }
  } finally { [W.landLimit, W.objectLimit] = was; }
  return { start, out };
};

// Which things have no ground beside them that she may stand on? Quick (no walking): __steepThings() -> per limit [land, object] the things whose every place to stand is "too steep"
window.__steepThings = (o = {}) => {
  const e = window.__engine, W = e.collisionWorld, was = [W.landLimit, W.objectLimit], out = [], things = [];
  for (const s of e.worldManager.getSpawnedEntities()) { if (!/pickup|lever|door|chest|switch|npc|destruct|barrel|exit/.test(s.def.type) && !/pickup/.test(s.def.id)) continue; const [x, y, z] = s.def.position, at = [];
    for (const r of [0.7, 1.1, 1.5]) for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, f = W.footing(X, y, Z, 1.0, 1.6); if (f) at.push([W.lastHitLand(), f.normal.y]); }
    if (at.length) things.push([s.def.id, s.def.type, at]); }
  for (const [land, object] of o.limits ?? [[0.8367, 0.7], [0.7, 0.6], [0.6, 0.5], [0.47, 0.47]]) { const none = things.filter(([, , at]) => !at.some(([l, n]) => n > (l ? land : object))), most = things.filter(([, , at]) => at.filter(([l, n]) => n > (l ? land : object)).length < at.length * 0.34); out.push([[land, object], 'cut off ' + none.length, 'mostly steep ' + most.length, none.map((t) => t[0]).slice(0, 12)]); }
  return { things: things.length, out };
};
