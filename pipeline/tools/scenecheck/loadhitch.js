// Small hitches after a level has loaded: every drawn frame of the first seconds, with what the graphics card got for the first time in it.
// __loadHitch(seconds) -> { frames, median, slow: [{ t, ms, step, draw, programs, textures, shapes, asks }], late: totals }
window.__loadHitch = async (seconds = 15) => {
  const e = window.__engine, r = e.rendererManager, gl = r.renderer, info = gl.info, rows = [];
  let drew = 0, asks = 0; const own = gl.render, get = window.fetch;
  gl.render = function (...a) { const t = performance.now(); own.apply(this, a); drew += performance.now() - t; };
  window.fetch = (...a) => { asks++; return get(...a); };
  const now = () => [info.programs.length, info.memory.textures, info.memory.geometries];
  let last = performance.now(), had = now(); const from = last, first = had;
  while (performance.now() - from < seconds * 1000) {
    await new Promise((f) => requestAnimationFrame(f));
    const t = performance.now(), has = now();
    rows.push({ t: +((t - from) / 1000).toFixed(2), ms: +(t - last).toFixed(1), draw: +drew.toFixed(1), programs: has[0] - had[0], textures: has[1] - had[1], shapes: has[2] - had[2], asks });
    last = t; had = has; drew = 0; asks = 0;
  }
  gl.render = own; window.fetch = get;
  const ms = rows.map((x) => x.ms).sort((a, b) => a - b), median = ms[ms.length >> 1];
  return { frames: rows.length, median, p99: ms[Math.floor(ms.length * 0.99)], slow: rows.filter((x) => x.ms > Math.max(median * 2, median + 12)).slice(0, 40), late: had.map((v, i) => v - first[i]) };
};
