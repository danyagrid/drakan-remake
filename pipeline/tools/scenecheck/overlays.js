// Does every head, neck or arm clip of a scene (channel above 0) really show? (found 25 Dec: nearly all blended ones stayed at weight 0.)
// await __overlays('<level>', ['<id>', ...]) -> { scene: [[actor, clip, start, highest weight]] } of those that never reach half; needs goto.js
window.__overlays = async (level, ids) => {
  const e = window.__engine, c = e.cutscenePlayer, sleep = (t) => new Promise((r) => setTimeout(r, t)), out = { shown: 0 };
  ids ??= []; // the scenes' file names in levels/<level>/cutscenes
  for (const id of ids) {
    for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(100); }
    e.scenesSeen.delete(id); void e.playScene(id);
    for (let i = 0; i < 100 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(50);
    if (!c.actors) { out[id] = 'not played'; continue; }
    e.setPaused(true); const real = e.render; e.render = () => {}; const tr = c.activeTrack, top = new Map(); let n = 0;
    while (c.activeTrack === tr && c.activeElapsed < tr.duration - 0.1) {
      c.update(1 / 60); if (++n % 240 === 0) await sleep(0);
      for (const a of c.actors?.actors ?? []) for (const [x, ch] of a.channelOf) if (ch > 0) { const k = a.data.name + '|' + x.getClip().name; top.set(k, Math.max(top.get(k) ?? 0, x.getEffectiveWeight())); }
    }
    e.render = real; delete e.render; e.setPaused(false);
    const bad = [...top].filter(([, w]) => w < 0.5).map(([k, w]) => [k, +w.toFixed(2)]); out.shown += top.size - bad.length; if (bad.length) out[id] = bad;
    window.__ov = out;
  }
  for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(100); }
  window.__ovDone = true; return out;
};
