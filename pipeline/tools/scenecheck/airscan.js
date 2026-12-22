// Air scan: every visible scene actor that stands, walks or lies (no flying class, no jump/flight/magic clip, nobody
// holding it), sampled every 0.2 s of scene time in fixed 1/30 s steps (deterministic, independent of the screen):
// the lowest skin point against the ground straight under THAT point (collision floor and drawn terrain, the higher),
// not under the origin. Reports stretches more than `min` (0.25 m) in the air or under the floor, with whether the actor
// was in view. Written after the owner's "your Wartoks are flying? They aren't magical. Methods?" (22 Dec 2026): 1.2a's
// Heuge Y4 walked 3-12 m into the air and posewatch, which measures under the origin and flags once, missed it in view.
// Load like the other checkers (copy as zz_airscan.js into the bundle folder, eval the fetched text):
//   await __airScan('ruined_village', ['381_1_1', '964_1_2a'])      -> window.__airScanOut
// Reads the game only; writes nothing.
(() => {
  const e = window.__engine;
  const c = e.cutscenePlayer;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const AIR = /jump|fly|flight|hover|swim|leap|fall|thrown|launch|magic|spell|cast|levitat|float|teleport|soul|spirit|ride|mount/i;
  const FLYER = /camera|dragon|arokh|bird|bat|ghost|spirit|wisp|light|sprite|fx|spark|flame|smoke/i;

  async function start(level, id) {
    while (c.isPlaying()) { c.skip(); await sleep(250); }
    if (e.scenesSeen) e.scenesSeen.clear();
    e.playSceneChain(`levels/${level}/cutscenes/${id}.json`);
    for (let i = 0; i < 150 && !(c.activeTrack && c.actors && c.activeTrack.id === id); i++) await sleep(100);
    return c.activeTrack && c.actors && c.activeTrack.id === id ? c.activeTrack : null;
  }

  window.__airScan = async (level, ids, opts = {}) => {
    const min = opts.min ?? 0.25, every = opts.every ?? 0.2, fps = opts.fps ?? 30;
    const cam = e.rendererManager.camera;
    const V = cam.position.constructor;
    const RC = opts.Raycaster; // optional THREE.Raycaster for the drawn terrain
    const world = [];
    if (RC) e.rendererManager.scene.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && /terrain|floor|ground|world/i.test(o.name || '')) world.push(o); });
    const v = new V(), down = new V(0, -1, 0);
    // From 1 m above the point: from higher up a roof or ceiling over the actor reads as its floor.
    const drawn = (p) => { if (!RC) return null; const rc = new RC(new V(p.x, p.y + 1, p.z), down, 0, 60); const h = rc.intersectObjects(world, false)[0]; return h ? h.point.y : null; };
    // The picture between letterbox bars (fixed or absolute, >= 80 % black, full width, at the top or bottom edge).
    const shownBand = () => {
      let top = 0, bottom = innerHeight;
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (!/fixed|absolute/.test(cs.position) || cs.display === 'none' || cs.visibility === 'hidden') continue;
        const bg = /^rgba?\(0, 0, 0(?:, ([\d.]+))?\)$/.exec(cs.backgroundColor);
        if (!bg || (bg[1] !== undefined && +bg[1] < 0.8)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < innerWidth * 0.98 || r.height <= 0 || r.height > innerHeight / 3) continue;
        if (r.top <= 1) top = Math.max(top, r.bottom); else if (r.bottom >= innerHeight - 1) bottom = Math.min(bottom, r.top);
      }
      return [1 - 2 * bottom / innerHeight, 1 - 2 * top / innerHeight];
    };
    let shown = [-1, 1];
    const out = [];
    for (const id of ids) {
      const track = await start(level, id);
      if (!track) { out.push({ scene: id, error: 'did not start' }); continue; }
      shown = shownBand();
      const runs = new Map();
      let next = 0;
      const steps = Math.ceil(track.duration * fps) - 1;
      for (let i = 0; i < steps && c.activeTrack === track; i++) {
        c.update(1 / fps);
        if (c.activeElapsed + 1e-6 < next) continue;
        next += every;
        const t = +c.activeElapsed.toFixed(2);
        // Stepping draws no frame, so the camera's view matrix would stay where the last drawn frame left it.
        cam.updateMatrixWorld(true);
        for (const a of c.actors.actors) {
          const r = a.root;
          if (!r || !r.visible || a.heldBy || FLYER.test(a.data.class || '') || FLYER.test(a.data.name || '')) continue;
          const names = [...a.actions.entries()].filter(([, x]) => x.isRunning() && x.getEffectiveWeight() > 0.05).map(([n]) => n);
          if (names.some((n) => AIR.test(n))) continue;
          r.updateMatrixWorld(true);
          let low = Infinity, lp = null;
          r.traverse((o) => {
            if (!o.isSkinnedMesh || !o.visible) return;
            o.skeleton.update();
            const n = o.geometry.attributes.position.count;
            for (let k = 0; k < n; k += 2) { o.getVertexPosition(k, v); v.applyMatrix4(o.matrixWorld); if (v.y < low) { low = v.y; lp = v.clone(); } }
          });
          if (!lp || lp.y > 300) continue; // parked far above the level
          const g1 = c.actors.groundAt ? c.actors.groundAt(lp.x, lp.y + 1, lp.z) : null;
          const g2 = drawn(lp);
          const g = Math.max(g1 ?? -Infinity, g2 ?? -Infinity);
          if (!Number.isFinite(g)) continue;
          const gap = low - g;
          const key = a.data.name + '#' + (a.data.actorId ?? '');
          const s = r.getWorldPosition(new V()).setY(low + 1).project(cam);
          const seen = s.z < 1 && Math.abs(s.x) < 1 && s.y > shown[0] && s.y < shown[1];
          let run = runs.get(key);
          if (Math.abs(gap) > min) {
            if (!run) runs.set(key, run = { scene: id, actor: key, from: t, to: t, worst: 0, seenAt: null, clips: new Set() });
            run.to = t;
            if (Math.abs(gap) > Math.abs(run.worst)) run.worst = +gap.toFixed(2);
            if (seen && run.seenAt === null) run.seenAt = t;
            names.forEach((n) => run.clips.add(n));
          } else if (run) { out.push({ ...run, clips: [...run.clips].join(',') }); runs.delete(key); }
        }
      }
      for (const run of runs.values()) out.push({ ...run, clips: [...run.clips].join(',') });
      while (c.isPlaying()) { c.skip(); await sleep(250); }
    }
    window.__airScanOut = out;
    return { stretches: out.length, inView: out.filter((x) => x.seenAt !== null).length };
  };
})();
