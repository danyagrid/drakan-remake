// What do the mechanisms of the level sound like? Sends every mover "On" once and notes the files played and the loops left running.
(() => {
  window.__moverSounds = async (secs = 14) => {
    const e = window.__engine, L = e.levelLogic, h = L.hooks, wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
    const n = {}, loops = { begun: 0, ended: 0 }; let missing = 0;
    const p = h.playSoundObject, l = h.loopSound;
    h.playSoundObject = (f, a) => { n[f.split('/').pop()] = (n[f.split('/').pop()] || 0) + 1; return p(f, a); };
    h.loopSound = (f, a) => { loops.begun += 1; const k = '~' + f.split('/').pop(); n[k] = (n[k] || 0) + 1; const s = l(f, a); return () => { loops.ended += 1; s(); }; };
    const M = [...L.movers.values()];
    const dumb = M.filter((m) => !['Stop Sound', 'Forward Rotate Sound', 'Forward Slide Sound', 'Forward Looped Sound'].some((f) => L.field(m.node, f))).length;
    const before = M.filter((m) => m.heard).length;
    for (const m of M) if (!m.running && m.dir === 0) L.moverMessage ? L.moverMessage(m, 1) : L.receive(m.node.id, 1, 0);
    await wait(secs);
    const still = M.filter((m) => m.stopLoop).length, idle = M.filter((m) => m.dir === 0 && m.stopLoop).length;
    h.playSoundObject = p; h.loopSound = l;
    return { level: e.activeLevelId, movers: M.length, withoutSound: dumb, movingBefore: before, loops, still, loopWhileStill: idle, missing, sounds: n };
  };
})();
