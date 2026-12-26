// What each clip of one person does picture by picture: weight, time, paused. For "why does it move there" (first cutscene, 29.85 s).
//   await __clipTrace(id, name, from, to, rate = 60) -> [[t, [[clip, weight, time, paused], ...]], ...]
// And every clip of every scene that starts over although the next one is due (a hop of a picture or two):
//   await __startsOver(ids) -> { id: [[t, person, clip, m the hips moved]] }
(() => {
  const start = async (id) => {
    const e = window.__engine, c = e.cutscenePlayer, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(60); }
    e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 300 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
    return c.activeTrack;
  };
  const run = async (id, rate, each, until = 1e9) => {
    const e = window.__engine, c = e.cutscenePlayer, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), tr = await start(id); if (!tr) return false;
    e.setPaused(true); const draw = e.render; e.render = () => {}; let n = 0;
    try {
      while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, until) - 0.02) { c.update(1 / rate); if (++n % 60 === 0) await sleep(0); if (c.activeTrack !== tr || !c.actors) break; each(c); }
    } finally { e.render = draw; delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(60); } }
    return true;
  };
  window.__clipTrace = async (id, name, from, to, rate = 60) => {
    const out = [];
    await run(id, rate, (c) => {
      if (c.activeElapsed < from) return;
      const a = c.actors.actors.find((x) => x.data.name === name); if (!a) return;
      out.push([+c.activeElapsed.toFixed(3), a.nextClip, a.body?.getClip().name, [...a.actions.values()].filter((x) => x.isScheduled() && x.getEffectiveWeight() > 0).map((x) => [x.getClip().name, +x.getEffectiveWeight().toFixed(2), +x.time.toFixed(3), x.paused])]);
    }, to);
    return out;
  };
  // rad between the clip's last and first pose: under 0.1 starting over is not seen
  const leap = (k) => { let top = 0; for (const t of k.tracks) { const v = t.values, n = v.length; if (t.name.endsWith('.quaternion') && n >= 8) top = Math.max(top, 2 * Math.acos(Math.min(1, Math.abs(v[0] * v[n - 4] + v[1] * v[n - 3] + v[2] * v[n - 2] + v[3] * v[n - 1])))); } return +top.toFixed(2); };
  window.__startsOver = async (ids, rate = 60) => {
    const all = {};
    for (const id of ids) {
      const was = new Map(), bad = [];
      const ok = await run(id, rate, (c) => {
        for (const a of c.actors.actors) {
          if (!a.body || !a.root) continue;
          const w = was.get(a), now = { body: a.body, time: a.body.time }, next = (a.data.clips ?? []).slice(a.nextClip).find((k) => (k.channel ?? 0) === 0);
          // the clip went back to its start, and the next one is due within 0.12 s
          if (w && w.body === a.body && a.body.time < w.time - 0.2 && next && next.time - c.activeElapsed < 0.12) bad.push([+c.activeElapsed.toFixed(3), a.data.name, a.body.getClip().name, +(next.time - c.activeElapsed).toFixed(3), leap(a.body.getClip())]);
          was.set(a, now);
        }
      });
      if (!ok) all[id] = 'not played'; else if (bad.length) all[id] = bad;
    }
    return all;
  };
})();
