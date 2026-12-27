// Wartok Canyons, the spiders' cave: every step out of it, with Rynn's own movement (needs goto, hops, strides). (owner, 27 Dec 2026: "there's no way out")
//   await __spiderCave() -> { faults, rows }: the pillar falls and bridges the gap, the low hole into the nest (crouched), the crates as stairs, the way out
window.__spiderCave = async () => {
  const e = window.__engine, F = e.onFootMode, L = e.levelLogic, sl = (ms) => new Promise((r) => setTimeout(r, ms)), rows = [], faults = []; const say = (name, ok, more) => { rows.push([name, ok, more]); if (!ok) faults.push(name); };
  if (e.controlModes.getActiveModeId() !== 'on_foot') { e.controlModes.setMode('on_foot'); await sl(2500); } e.combatSystem.invulnerable = true;
  const legs = async (name, way) => { const r = await window.__strides(way, { secs: 5 }); say(name, r.length === way.length - 1 && r.every((q) => q[1]), r.map((q) => [q[1], q[3]].join(' ')).join('; ')); };
  const t = L.trees.find((x) => x.ent.def.id === 'push_pillar_01'); await window.__strides([[61, 26.3, 173.9], [57.6, 26, 173.9]], { secs: 2, ways: [['on foot']] }); F.input.keysDown.add('KeyW'); for (let i = 0; i < 40 && t.t < 0; i++) await sl(50); F.input.keysDown.clear(); for (let i = 0; i < 60 && !t.down; i++) await sl(100); say('the pillar falls', t.down, [t.dirX, t.dirZ].map((q) => q.toFixed(1)).join());
  const up = await window.__hops([[[58, 26, 174.2], [55.8, 26.6, 174.2]]], { near: 1.5, wait: [0, 4, 8], back: [0, 0.4] }); say('onto the pillar (a jump, it is 0.6 m high)', parseInt(up[0][1], 10) > 0, up[0][1]);
  await legs('over the pillar', [[55.6, 26.7, 174.2], [50, 26.6, 174.3], [45.5, 26.4, 174.3]]);
  await legs('into the nest', [[50.5, 8, 163], [51, 8, 178], [50, 5.4, 190], [48.6, 5.2, 191], [48.6, 4.4, 195], [48.5, 4, 200]]);
  await legs('out of the nest again', [[48.6, 4.4, 196], [48.6, 5.3, 189]]);
  const h = await window.__hops([[[49.6, 16.6, 242], [51.3, 17.55, 242]], [[51.3, 17.55, 241.5], [53.3, 18.35, 241.1]], [[53.3, 18.35, 241.1], [53.3, 19.35, 242.2]], [[53.3, 19.35, 242.2], [56.6, 20.6, 242.2]]], { near: 0.9, brake: 0.4, wait: [0, 3, 6], back: [0, 0.2, 0.4], side: [-0.2, 0, 0.2] }); say('up the crates', h.every((q) => parseInt(q[1], 10) > 0), h.map((q) => q[1]).join('; '));
  await legs('outside', [[57, 20.7, 242], [62, 21.8, 240], [63.5, 22.3, 236], [65, 18.6, 231.5], [74, 18.7, 230], [90, 20, 238]]); return { faults, rows };
};
