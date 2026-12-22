// Uneven frame times, body jumps, bodies that get up, objects that teleport. Written after the owner's retest
// (22 Dec 2026): Rynn stood in the wrong place for a frame "sometimes", dead Wartoks rose again, Arokh teleported; the
// other checkers drove scenes at fixed 1/60 s steps (which never split a few-ms gap between an actor's jump and the
// camera cut), judged "seen" from one root point, and nothing watched a lying body or a called dragon.
// Universal: no names, ids or times built in. Reads the game; changes nothing but the scene being played.
// Load like probe.js (README.md) on a `&cheats&bgtick` page, then:
//   await __jitterScene('<level>', '<scene id>', { seeds: [1, 2, 3] })
//     Plays the scene with uneven frame times (7-80 ms, seeded, as in real play). Flags:
//       jump    an actor's body (mean of its joints) moved 0.5 m beyond its own recent speed in one frame, with
//               no camera cut in that frame, while seen;
//       getsup  a body in a falling/dying/lying clip rose > 0.2 m above the lowest it reached in that clip, while seen.
//     "Seen": any of up to 8 body points on screen with no level geometry between it and the camera.
//   await __jumpWatch(seconds)  in gameplay: every visible creature, Arokh and pickup each frame; flags a move > 2 m
//     in one frame (a teleport). __arokhCallTest() calls Arokh from near, middle and far and watches him.
(() => {
  const DOWN = /death|die|dead|fall|lie|lying|knock|down|collapse/i;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const eng = () => window.__engine;

  function seenBy(root) {
    const e = eng(), cam = e.rendererManager.camera, V = e._playerPos.constructor;
    const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
    const pts = [root.getWorldPosition(new V()).add(new V(0, 0.8, 0))];
    const bones = [];
    root.traverse((o) => { if (o.isBone) bones.push(o); });
    const step = Math.max(1, Math.floor(bones.length / 7));
    for (let i = 0; i < bones.length && pts.length < 8; i += step) pts.push(bones[i].getWorldPosition(new V()));
    return pts.some((p) => {
      const n = p.clone().project(cam);
      if (!(n.z < 1 && Math.abs(n.x) < 1.05 && Math.abs(n.y) < 1.05)) return false;
      const d = p.clone().sub(cam.position), len = d.length();
      if (len < 0.5) return true;
      e.collisionWorld.raycast(cam.position.clone(), d.divideScalar(len), len - 0.3, hit);
      return !hit.hit;
    });
  }

  function bodyMid(root, V) {
    const sum = new V(), v = new V(); let n = 0;
    root.traverse((o) => { if (o.isBone) { sum.add(o.getWorldPosition(v)); n += 1; } });
    return n ? sum.divideScalar(n) : root.getWorldPosition(new V());
  }

  function topOf(root, V) {
    let top = -Infinity; const v = new V();
    root.traverse((o) => { if (o.isBone) { o.getWorldPosition(v); if (v.y > top) top = v.y; } });
    return top;
  }

  async function playOnce(level, id, seed) {
    const e = eng(), c = e.cutscenePlayer, cam = e.rendererManager.camera, V = e._playerPos.constructor;
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    while (c.isPlaying()) { c.skip(); await sleep(250); }
    e.scenesSeen.clear(); e.setPaused(true);
    e.playSceneChain(`levels/${level}/cutscenes/${id}.json`);
    for (let i = 0; i < 150 && !(c.activeTrack && c.actors && c.activeTrack.id === id); i++) await sleep(100);
    const tr = c.activeTrack, flags = [];
    if (!tr || tr.id !== id) { e.setPaused(false); return [{ kind: 'notplayed', id }]; }
    const last = new Map(), down = new Map();
    let lastCam = null, n = 0;
    while (c.activeTrack === tr && c.activeElapsed < tr.duration - 0.1 && n < 40000) {
      n += 1;
      const dt = rnd() < 0.1 ? 1 / 30 + rnd() * 0.047 : 1 / 144 + rnd() * (1 / 60 - 1 / 144);
      c.update(dt);
      const t = c.activeElapsed;
      cam.updateMatrixWorld();
      const cp = cam.position.clone();
      const cut = !!(lastCam && cp.distanceTo(lastCam) > 2);
      lastCam = cp;
      for (const a of c.actors.actors) {
        const name = a.data.name;
        if (!a.root || !a.root.visible || a.data.class === 'camera' || a.heldBy) { last.delete(name); continue; }
        // The body's middle (mean of its joints): the root node alone may move without the body (a clip switch that
        // re-bases the root) and is not what the player sees.
        const p = bodyMid(a.root, V);
        const lp = last.get(name);
        const clip = a.body ? a.body.getClip().name : '';
        if (lp && !cut) {
          const d = p.distanceTo(lp.p);
          // A jump is a step well beyond the actor's own recent speed (a flying dragon covers 1.4 m in an 80 ms frame).
          const over = d - lp.v * dt;
          if (over > 0.5 && d < 50 && seenBy(a.root)) flags.push({ kind: 'jump', t: +t.toFixed(3), id: name, m: +d.toFixed(2), clip, dtMs: +(dt * 1000).toFixed(1) });
          last.set(name, { p, v: Math.min(lp.v * 0.7 + (d / dt) * 0.3, 40) });
        } else last.set(name, { p, v: lp ? lp.v : 0 });
        if (clip && DOWN.test(clip)) {
          const top = topOf(a.root, V);
          const st = down.get(name);
          if (!st || st.clip !== clip) down.set(name, { clip, start: top, low: top, flagged: false });
          else {
            st.low = Math.min(st.low, top);
            if (!st.flagged && st.start - st.low > 0.5 && top - st.low > 0.2 && seenBy(a.root)) {
              st.flagged = true;
              flags.push({ kind: 'getsup', t: +t.toFixed(3), id: name, m: +(top - st.low).toFixed(2), clip });
            }
          }
        } else down.delete(name);
      }
    }
    e.setPaused(false);
    for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(250); }
    return flags;
  }

  window.__jitterScene = async (level, id, opts = {}) => {
    const out = {};
    for (const seed of opts.seeds || [1, 2, 3]) out['seed' + seed] = await playOnce(level, id, seed);
    window.__jitterOut = out;
    return out;
  };

  // Gameplay: anything visible that moves > `limit` m in one frame.
  window.__jumpWatch = async (seconds = 10, limit = 2) => {
    const e = eng(), V = e._playerPos.constructor, flags = [], last = new Map();
    const things = () => {
      const list = [];
      for (const en of e.enemyManager.getEnemies()) list.push(['enemy:' + en.id, en.position]);
      const fm = e.flightMode;
      if (fm && fm.root && fm.root.visible) list.push(['arokh', fm.root.getWorldPosition(new V())]);
      return list;
    };
    const t0 = performance.now();
    await new Promise((resolve) => {
      const step = () => {
        for (const [id, p] of things()) {
          const lp = last.get(id);
          last.set(id, p.clone());
          if (lp) {
            const d = p.distanceTo(lp);
            if (d > limit) {
              const n = p.clone().project(e.rendererManager.camera);
              if (n.z < 1 && Math.abs(n.x) < 1.05 && Math.abs(n.y) < 1.05) flags.push({ kind: 'teleport', t: +((performance.now() - t0) / 1000).toFixed(2), id, m: +d.toFixed(2) });
            }
          }
        }
        if (performance.now() - t0 < seconds * 1000) requestAnimationFrame(step); else resolve();
      };
      requestAnimationFrame(step);
    });
    window.__jumpWatchOut = flags;
    return flags;
  };

  // Calls Arokh with T from near, middle and far (he must already be known: after the awakening, or `&cheats`
  // unlock) and watches every frame of his arrival.
  window.__arokhCallTest = async () => {
    const e = eng(), fm = e.flightMode, of = e.onFootMode, V = e._playerPos.constructor;
    const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyT', key: 't', bubbles: true }));
    const res = [];
    for (const away of [25, 80, 300]) {
      const a = fm.root ? fm.root.getWorldPosition(new V()) : null;
      if (!a) return 'Arokh not in this level';
      // Rynn walks off (placed) `away` m from where he waits, along open ground found by a downward ray.
      const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
      let placed = false;
      for (let turn = 0; turn < 12 && !placed; turn++) {
        const ang = turn * Math.PI / 6, x = a.x + Math.sin(ang) * away, z = a.z + Math.cos(ang) * away;
        e.collisionWorld.raycast(new V(x, a.y + 60, z), new V(0, -1, 0), 200, hit);
        if (hit.hit && hit.normal.y > 0.85) { of.placeAtSpawn({ position: [x, hit.point.y, z], rotationY: ang }); placed = true; }
      }
      if (!placed) { res.push({ away, info: 'no open ground' }); continue; }
      await sleep(600);
      const before = fm.root.getWorldPosition(new V());
      const watch = window.__jumpWatch(Math.min(20, 3 + away / 12), 2);
      key('keydown'); await sleep(80); key('keyup');
      const flags = await watch;
      const after = fm.root.getWorldPosition(new V());
      res.push({ away, startedFrom: before.toArray().map((v) => +v.toFixed(1)), endedAt: after.toArray().map((v) => +v.toFixed(1)), endDistToRynn: +after.distanceTo(e._playerPos).toFixed(1), teleports: flags.filter((f) => f.id === 'arokh') });
    }
    window.__arokhCallOut = res;
    return res;
  };
})();
