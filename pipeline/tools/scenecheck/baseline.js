// Scene baseline: "did anything change that I did not mean to change?" between two builds or exports.
// Plays a scene in fixed 1/60 s steps (deterministic, like stutter.js), and every `every` seconds of scene time writes
// one line per actor: position (cm), lowest skin point (cm), visible, body clip and its time (10 ms). Each sample time
// gets a short hash of its lines; two runs are equal when every hash is. The lines stay in this browser's localStorage,
// so a difference can be shown actor by actor. Idea after the Drakan2PC replay-hash check (GPL, method only, no code).
// Load like the other checkers (copy into the bundle folder as zz_baseline.js, eval the fetched text):
//   await __sceneTrace('ruined_village', '381_1_1', { save: 'ref' })     record, keep as the reference "ref"
//   await __sceneTrace('ruined_village', '381_1_1', { compare: 'ref' })  record again, list samples that differ
//   await __sceneTrace('ruined_village', '381_1_1', { fps: 30, compare: 'ref', tol: 5 })  frame-rate parity within 5 cm
// Reads the game only; writes nothing but localStorage keys starting with "sceneTrace:".
(() => {
  const e = window.__engine;
  const c = e.cutscenePlayer;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const V = e.rendererManager.camera.position.constructor;

  async function start(level, id) {
    while (c.isPlaying()) { c.skip(); await sleep(250); }
    if (e.scenesSeen) e.scenesSeen.clear();
    // The game's own loop is paused while a checker drives the scene: otherwise it advances the scene by real frames
    // while we wait for it to start, every run starts at a different scene time and fast movers differ between runs.
    e.setPaused(true);
    e.playSceneChain(`levels/${level}/cutscenes/${id}.json`);
    for (let i = 0; i < 150 && !(c.activeTrack && c.actors && c.activeTrack.id === id); i++) await sleep(100);
    return c.activeTrack && c.actors && c.activeTrack.id === id ? c.activeTrack : null;
  }

  const v = new V();
  function lowest(root) {
    let low = Infinity;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isSkinnedMesh || !o.visible) return;
      o.skeleton.update();
      const n = o.geometry.attributes.position.count;
      for (let i = 0; i < n; i += 3) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); if (v.y < low) low = v.y; }
    });
    return low === Infinity ? null : low;
  }
  const cm = (x) => Math.round(x * 100);
  function line(a) {
    const r = a.root;
    if (!r) return null;
    const p = r.getWorldPosition(new V());
    const low = r.visible ? lowest(r) : null;
    const body = a.body ? `${a.body.getClip().name}@${Math.round(a.body.time * 100)}` : '-';
    // "*": a cut key of this actor lies within 60 ms of the sample (two runs may sample on either side of the jump).
    const t = c.activeElapsed;
    const nearCut = (a.data.keys || []).some((k) => k.curve === 'cut' && Math.abs(k.time - t) < 0.06) ? ' *' : '';
    return `${a.data.name}#${a.data.actorId ?? ''} ${cm(p.x)},${cm(p.y)},${cm(p.z)} low ${low === null ? '-' : cm(low)} ${r.visible ? 'v' : 'h'} ${body}${nearCut}`;
  }
  function hash(s) { // FNV-1a, 32 bit
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
  }

  window.__sceneTrace = async (level, id, opts = {}) => {
    const every = opts.every || 0.25, fps = opts.fps || 60;
    const track = await start(level, id);
    if (!track) { e.setPaused(false); return { error: 'scene did not start' }; }
    const samples = [];
    let next = every;
    const steps = Math.ceil(track.duration * fps) - 1;
    for (let i = 0; i < steps && c.activeTrack === track; i++) {
      c.update(1 / fps);
      if (c.activeElapsed + 1e-6 < next) continue;
      next += every;
      const lines = (c.actors ? c.actors.actors : []).map(line).filter(Boolean).sort();
      samples.push({ t: +c.activeElapsed.toFixed(3), h: hash(lines.join('\n')), lines });
    }
    while (c.isPlaying()) { c.skip(); await sleep(250); }
    e.setPaused(false);
    const key = (name) => `sceneTrace:${level}/${id}:${name}`;
    const out = { scene: id, every, samples: samples.length, hashes: samples.map((s) => s.h) };
    if (opts.save) localStorage.setItem(key(opts.save), JSON.stringify(samples));
    if (opts.compare) {
      const ref = JSON.parse(localStorage.getItem(key(opts.compare)) || 'null');
      if (!ref) return { ...out, error: `no reference "${opts.compare}"` };
      const diffs = [];
      for (let i = 0; i < Math.max(ref.length, samples.length); i++) {
        const a = ref[i], b = samples[i];
        if (a && b && a.h === b.h) continue;
        const was = new Set(a ? a.lines : []), now = new Set(b ? b.lines : []);
        diffs.push({ t: (b || a).t, gone: [...was].filter((l) => !now.has(l)).slice(0, 6), new: [...now].filter((l) => !was.has(l)).slice(0, 6) });
      }
      // With `tol` (cm): lines are matched by actor and only position or lowest-point differences over tol, or a change
      // in visibility or clip, count (30 vs 60 fps samples land a few ms apart: A16 frame-rate parity).
      if (opts.tol !== undefined) {
        const parse = (l) => { const m = /^(.*?) (-?\d+),(-?\d+),(-?\d+) low (-|-?\d+) ([vh]) ([^@\s]+)/.exec(l); return m && { who: m[1], p: [+m[2], +m[3], +m[4]], low: m[5] === '-' ? null : +m[5], vis: m[6], clip: m[7], cut: l.endsWith(' *') }; };
        const worst = new Map();
        for (let i = 0; i < Math.min(ref.length, samples.length); i++) {
          const A = new Map(ref[i].lines.map(parse).filter(Boolean).map((x) => [x.who, x]));
          for (const b of samples[i].lines.map(parse).filter(Boolean)) {
            const a = A.get(b.who);
            if (!a || a.cut || b.cut || (a.vis === 'h' && b.vis === 'h')) continue;
            const d = Math.max(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]), a.low !== null && b.low !== null ? Math.abs(a.low - b.low) : 0);
            const other = a.vis !== b.vis || a.clip !== b.clip;
            if (d > opts.tol || other) {
              const w = worst.get(b.who);
              if (!w || d > w.cm) worst.set(b.who, { cm: d, t: samples[i].t, other: other ? `${a.vis}${a.clip}>${b.vis}${b.clip}` : '' });
            }
          }
        }
        out.overTol = [...worst.entries()].map(([who, w]) => ({ who, ...w })).sort((x, y) => y.cm - x.cm);
        delete out.hashes;
        return out;
      }
      out.equal = diffs.length === 0;
      out.differing = diffs.length;
      out.first = diffs.slice(0, opts.show || 5);
    }
    delete out.hashes;
    return out;
  };
})();
