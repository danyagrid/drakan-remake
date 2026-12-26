// Who pops up, down or aside in a scene? Every figure in view, at the picture rate of a fast screen (a fault can last 0.05 s and hide at 60).
//   await __scenePops(['381_1_1'], { rate: 144, min: 0.06 }) -> { id: [[time, name, 'up' | 'side', m, clip]] }
// Also slow ones: a walker whose height over his keys changes by 0.3 m and more within one clip ('glides').
window.__scenePops = async (ids, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), rate = o.rate ?? 144, min = o.min ?? 0.06, cam = e.rendererManager.camera, all = {};
  for (const id of ids) {
    for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
    e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
    const tr = c.activeTrack; if (!tr) { all[id] = 'not played'; continue; }
    e.setPaused(true); const draw = e.render; e.render = () => {}; const st = new Map(), rows = []; let n = 0, camWas = null, turnWas = null, turnStep = 0, camStep = 0, cut = -1;
    try {
      while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.to ?? 1e9) - 0.05) {
        c.update(1 / rate); if (++n % 150 === 0) await sleep(0); if (c.activeTrack !== tr || !c.actors) break; const t = c.activeElapsed; cam.updateMatrixWorld();
        const cp = cam.position.clone(); if (camWas && cp.distanceTo(camWas) > camStep * 3 + 0.25) cut = t; const cq = cam.quaternion.clone(), turn = turnWas ? cq.angleTo(turnWas) : 0; if (turn > turnStep * 3 + 0.09) cut = t; turnStep = turn; turnWas = cq; camStep = camWas ? cp.distanceTo(camWas) : 0; camWas = cp;
        for (const a of c.actors.actors) {
          if (!a.root || !a.body || a.heldBy || !a.standFoot) continue; let s = st.get(a); if (!s) { s = { hip: null, p: null, v: null }; a.root.traverse((b) => { if (b.isBone && !s.hip) s.hip = b; }); if (!s.hip) continue; st.set(a, s); }
          if (!a.root.visible) { s.p = s.v = null; s.low = undefined; continue; }
          a.root.updateWorldMatrix(false, false); s.hip.updateWorldMatrix(true, false); const p = new V().setFromMatrixPosition(s.hip.matrixWorld), q = p.clone().project(cam), seen = q.z < 1 && Math.abs(q.x) < 1.15 && Math.abs(q.y) < 1.3, clip = a.body.getClip().name;
          const v = s.p && p.clone().sub(s.p);
          if (v && s.v && seen && t - cut > 0.02) { const dy = v.y - s.v.y, dx = Math.hypot(v.x - s.v.x, v.z - s.v.z); if (Math.abs(dy) > min || dx > min) { if (!(t - (s.said ?? -1) < 0.1)) rows.push([+t.toFixed(2), a.data.name, Math.abs(dy) > min ? 'up' : 'side', +(Math.abs(dy) > min ? dy : dx).toFixed(3), clip, a.keyIndex]); s.said = t; } }
          if (/walk|run/i.test(clip) && a.keySpeed > 0.5 && seen) { if (s.clip !== clip || s.key !== a.keyIndex || t - cut < 0.02) s.low = s.top = a.root.position.y; s.low = Math.min(s.low, a.root.position.y); s.top = Math.max(s.top, a.root.position.y); s.clip = clip; s.key = a.keyIndex;
            const ks = a.data.keys, rise = Math.abs((ks[a.keyIndex + 1] ?? ks[a.keyIndex]).position[1] - ks[a.keyIndex].position[1]); if (s.top - s.low > 0.3 + rise && s.told !== a.keyIndex) { rows.push([+t.toFixed(2), a.data.name, 'glides', +(s.top - s.low).toFixed(2), clip, a.keyIndex]); s.told = a.keyIndex; } }
          s.p = p; s.v = v;
        }
      }
    } finally { e.render = draw; delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(50); } }
    all[id] = rows;
  }
  return all;
};
