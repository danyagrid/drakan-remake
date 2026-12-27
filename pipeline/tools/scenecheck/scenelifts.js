// How far do our floor rules move a figure in view from the height the scene itself gives? await __sceneLifts(['1_9_1'], 1.2) -> { id: [[from s, to s, name, most m, clip]] }
// Found so: Volcano 9.1, Rynn 13 m under the ship she leaps from. A steady lift on a slope is right; look at every other row.
// Since b18 our floor rules move nobody in scenes, so this finds nothing; asdrawn.js measures what the player sees.
window.__sceneLifts = async (ids, min = 1.2, rate = 60) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), cam = e.rendererManager.camera, all = {};
  for (const id of ids) {
    for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
    e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
    const tr = c.activeTrack; if (!tr) { all[id] = 'not played'; continue; }
    e.setPaused(true); const draw = e.render; e.render = () => {}; let n = 0; const open = new Map(), rows = [];
    try {
      while (c.activeTrack === tr && c.activeElapsed < tr.duration - 0.05) {
        c.update(1 / rate); if (++n % 150 === 0) await sleep(0); if (c.activeTrack !== tr || !c.actors) break; const t = c.activeElapsed; cam.updateMatrixWorld();
        for (const a of c.actors.actors) {
          if (!a.root || !a.root.visible || !a.standFoot || a.heldBy) { open.delete(a); continue; }
          // In view as shown, or as the scene has it: someone our rule took out of the picture counts too.
          const off = a.lift ?? 0, p = a.root.position, sees = (y) => { const q = new V(p.x, y + 0.8, p.z).project(cam); return q.z < 1 && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.2; };
          if (Math.abs(off) < min || !(sees(p.y) + sees(p.y - off))) { open.delete(a); continue; }
          let r = open.get(a); if (!r) { r = [+t.toFixed(2), 0, a.data.name, 0, a.body ? a.body.getClip().name : '']; open.set(a, r); rows.push(r); } r[1] = +t.toFixed(2); if (Math.abs(off) > Math.abs(r[3])) r[3] = +off.toFixed(2);
        }
      }
    } finally { e.render = draw; delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(50); } }
    all[id] = rows.filter((r) => r[1] - r[0] > 0.1);
  }
  return all;
};
