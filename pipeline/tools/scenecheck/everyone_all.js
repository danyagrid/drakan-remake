// everyone.js over all scenes of the level (or window.__only), short answer: what rises, drops or replays without a camera cut.
//   window.__only = ['id', ...]; await (0,eval)(<this file>)   needs everyone.js loaded
(async () => {
  const e = window.__engine, out = {}, t0 = performance.now();
  const all = (await fetch(`/export/levels/${e.activeLevelId}/level.json`).then((r) => r.json())).extras.cutscenes.filter((s) => s.hasCamera && s.used).map((s) => s.id);
  for (const id of window.__only ?? all) {
    if (performance.now() - t0 > (window.__budget ?? 36000)) { out[id] = 'no time left'; continue; }
    const r = await window.__everyone(id, { fps: 15, step: 0.16, over: 0.35, under: 0.5 });
    const rows = {};
    for (const [who, x] of Object.entries(r)) if (typeof x === 'object') { const y = {}; if (x.steps) y.steps = x.steps.slice(0, 6); if (x.replayed) y.replayed = x.replayed; if (x.above) y.above = x.above.slice(0, 4); if (Object.keys(y).length) rows[who] = y; }
    window.__partial = out;
    out[id] = Object.keys(rows).length ? rows : (typeof r === 'string' ? r : 'clean');
  }
  return JSON.stringify(out);
})()
