// Runs the scene checker over a list of scenes of the loaded level, one at a time, and keeps a compact summary.
// Needs probe.js loaded first. Usage: window.__runAll('<level>', ['id1', 'id2']); poll window.__runAllDone.
(() => {
  window.__runAll = async (level, ids) => {
    const e = window.__engine, c = e.cutscenePlayer;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {}; window.__runAllDone = false; window.__runAllOut = out;
    for (const id of ids) {
      while (c.isPlaying()) { c.skip(); await sleep(300); }
      await sleep(300);
      try {
        await window.__sceneCheck(level, id, 1);
        const r = (window.__sceneCheckResult || [])[0];
        const g = {};
        for (const f of (r ? r.flags : [])) { const k = `${f.kind}|${f.actor}`; (g[k] ||= []).push(f); }
        out[id] = Object.entries(g).map(([k, l]) => `${k} x${l.length} @${l[0].from}-${l[0].to}: ${l[0].info}`);
        if (!r) out[id] = ['NOT PLAYED (no camera start)'];
      } catch (err) { out[id] = ['ERR ' + err.message]; }
      while (c.isPlaying()) { c.skip(); await sleep(300); }
    }
    window.__runAllDone = true;
    return out;
  };
})();
