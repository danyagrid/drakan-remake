// Why the legs of an actor were or were not matched to his path (cutscene/Strides.ts): for one clip, how far each foot joint swings and when it is down.
//   await __legPace('381_1_1', 'Huege Y1', 35.9) -> { clip, length, speed, feet: [[joint, lowest m, way along his front m, share of the time near the ground]] }
window.__legPace = async (id, who, at) => {
  const e = window.__engine, c = e.cutscenePlayer, z = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await z(50); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.actors); i++) await z(40); e.setPaused(true); const own = e.render; e.render = () => {};
  try {
    const V = e._playerPos.constructor; while (c.activeElapsed < at) c.update(1 / 60);
    const st = c.actors.actors ?? c.actors.list ?? [...(c.actors.states?.values?.() ?? [])], a = st.find((x) => (x.actor ?? x.data ?? x.def)?.name === who), root = a.root, feet = []; root.traverse((o) => { if (o.isBone && /foot|toe|ankle|heel|calf/i.test(o.name)) feet.push(o); });
    const rows = []; for (let i = 0; i < 100; i++) { c.update(1 / 60); root.updateMatrixWorld(true); const m = root.matrixWorld.clone().invert(); rows.push([root.position.clone(), feet.map((f) => f.getWorldPosition(new V()).applyMatrix4(m))]); }
    return { keys: Object.keys(a), went: rows[0][0].distanceTo(rows.at(-1)[0]), feet: feet.map((f, n) => { const y = rows.map((r) => r[1][n].y), zz = rows.map((r) => r[1][n].z), lo = Math.min(...y); return [f.name, +lo.toFixed(2), +(Math.max(...zz) - Math.min(...zz)).toFixed(2), +(y.filter((v) => v < lo + .06).length / y.length).toFixed(2)]; }) };
  } finally { e.render = own; e.setPaused(false); c.skip(); }
};
