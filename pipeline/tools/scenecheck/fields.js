// Force fields: she touches each one; it must stay shut, turn red and throw sparks (dragon.rfl 0x10099630).
//   await __fields({ see: true }) -> { rows: [[id, solid, sparks, red]], sheet }        needs shots.js for the picture
(() => {
  window.__fields = async ({ see = false } = {}) => {
    const e = window.__engine, w = (s) => new Promise((r) => setTimeout(r, s * 1000)), rows = []; let sheet = null;
    if (e.controlModes.getActiveModeId() !== 'on_foot') e.controlModes.setMode('on_foot');
    for (const f of e.levelLogic.fields) {
      const b = new e.levelLogic._box.constructor().setFromObject(f.ent.root), V = f.ent.root.position.constructor, c = b.getCenter(new V()), s = b.getSize(new V()), thin = s.x < s.z;
      e.onFootMode.placeAtSpawn({ position: thin ? [b.min.x - 0.33, b.min.y + 0.1, c.z] : [c.x, b.min.y + 0.1, b.min.z - 0.33], rotationY: 0 });
      let m = 0, q = 0; const real = e.levelLogic.hooks.burst; e.levelLogic.hooks.burst = (...a) => { m += 1; return real(...a); }; for (let i = 0; i < 10; i += 1) { await w(0.1);  q = Math.max(q, f.flash); if (see && !sheet && i === 3) { const p = e.onFootMode.getBody().position; sheet = (await window.__shots([{ at: [p.x - (thin ? 2.5 : 1.5), p.y + 1.6, p.z - (thin ? 1.5 : 2.5)], look: [p.x, p.y + 1, p.z] }], { w: 640, h: 440, cols: 1 })).sheet; } }
      e.levelLogic.hooks.burst = real; rows.push([f.ent.def.id, f.solid, m, +q.toFixed(1)]);
    }
    return { rows, sheet };
  };
})();
