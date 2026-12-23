// Church flow: the temple sequence as a player sees it, in real time (owner, 23 Dec 2026: "rynn is jumping randomly and
// flying in the church cutscene", "stairs behaviour doesn't match the original").
// Flamebook -> altar lock -> "Book 1A" -> the seal slides -> Rynn walks down the stairs (W held, mouse turned like a
// player) -> the detector on the top step -> "Book 1B". Every rendered frame it records the active Rynn (gameplay or
// scene actor): root bone, both feet against the ground below them, the clip playing, and the frame-to-frame move.
// Load in the dev page (`window.__engine`, cheats), then: await __churchFlow(); results in window.__churchOut.
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (f, ms, every = 50) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (f()) return true; await sleep(every); } return false; };

  window.__churchFlow = async (opts = {}) => {
    const e = window.__engine, c = e.cutscenePlayer, I = e.input, of = e.onFootMode, IS = e.interactableSystem;
    const V = e.rendererManager.camera.position.constructor;
    const CW = e.collisionWorld;
    const down = new V(0, -1, 0);
    const ground = (p) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; CW.raycast(p.clone().setY(p.y + 0.6), down, 3, h); return h.hit ? h.point.y : null; };
    const bones = (root) => {
      let r = null; const feet = [];
      root.traverse((o) => { if (!o.isBone) return; if (!r && /^j_00/i.test(o.name)) r = o; if (/foot|ankle/i.test(o.name) && feet.length < 2) feet.push(o); });
      return { r, feet };
    };
    const frames = [];
    let phase = 'setup', last = null, running = true;
    const sample = () => {
      if (!running) return;
      requestAnimationFrame(sample);
      let root = null, who = null, clip = null;
      const sa = c.isPlaying() ? c.actors?.actors?.find((a) => /^rynn$/i.test(a.data?.class ?? '') && a.root?.visible) : null;
      if (sa) { root = sa.root; who = 'scene'; clip = (sa.mixer?._actions || []).filter((x) => x.isRunning() && x.getEffectiveWeight() > 0.5).map((x) => x.getClip().name).join('+') || null; }
      else { root = of.avatarGroup ?? null; who = 'game'; const en = e.animationSystem?.actors?.get?.('player'); clip = en?.activeMixerAction?.getClip?.().name ?? null; }
      if (!root) return;
      const { r, feet } = bones(root);
      if (!r) return;
      const rp = r.getWorldPosition(new V());
      const fy = feet.map((f) => { const w = f.getWorldPosition(new V()); const g = ground(w); return g == null ? null : +(w.y - g).toFixed(3); });
      const t = performance.now();
      const move = last && last.who === who ? +rp.distanceTo(last.rp).toFixed(3) : 0;
      frames.push({ t: +((t - t0) / 1000).toFixed(3), phase, who, scene: c.activeTrack?.id ?? null, st: +(c.activeElapsed ?? 0).toFixed(3), clip, root: rp.toArray().map((v) => +v.toFixed(3)), feet: fy, move });
      last = { who, rp };
    };
    const t0 = performance.now();
    requestAnimationFrame(sample);
    try {
      // 1. Flamebook (cheats: placed beside it).
      phase = 'flamebook';
      const book = e.worldManager.getSpawnedEntities().find((x) => x.def.id === 'flamebook_01');
      if (book && !(IS.getState().collected || []).includes('flamebook_01')) {
        const p = book.def.position; of.placeAtSpawn({ position: [p[0] + 1.0, p[1] + 0.3, p[2]], rotationY: Math.PI / 2 });
        await sleep(600);
        I.pressVirtualKey('KeyE'); await sleep(120); I.releaseVirtualKey('KeyE'); await sleep(800);
      }
      // 2. Altar lock, then Book 1A plays.
      phase = 'altar';
      of.placeAtSpawn({ position: [546.04, 38.9, 297.6], rotationY: 0 });
      await sleep(400);
      for (let i = 0; i < 4 && !c.isPlaying(); i += 1) { I.pressVirtualKey('KeyE'); await sleep(120); I.releaseVirtualKey('KeyE'); await sleep(900); }
      phase = 'book_1a';
      await waitFor(() => !c.isPlaying(), 30000, 100);
      // 3. The seal slides (7 s); she then walks to the stairs like a player: turn to the top step, hold W.
      phase = 'seal';
      await sleep(opts.sealWait ?? 7500);
      phase = 'walk_stairs';
      const goal = [547.38, 37.91, 300.19];
      const t1 = performance.now();
      I.pressVirtualKey('KeyW');
      while (performance.now() - t1 < 15000 && !c.isPlaying()) {
        const f = new V(); of.getFeetPosition(f);
        const yaw = Math.atan2(-(goal[0] - f.x), -(goal[2] - f.z));
        if (window.__mouseTurnTo) await window.__mouseTurnTo(yaw); else { of.facingYaw = of.cameraYaw = yaw; }
        await sleep(60);
      }
      I.releaseVirtualKey('KeyW');
      // 4. Book 1B, watched in real time.
      phase = 'book_1b';
      await waitFor(() => !c.isPlaying(), 40000, 100);
      phase = 'after';
      await sleep(1500);
    } finally {
      running = false;
      try { I.releaseVirtualKey('KeyW'); } catch { /* not held */ }
    }
    // Flags (19ss): jumps (move > 0.3 m in one frame), flying (lower foot > 0.3 m up), sinking (lower foot < -0.15 m).
    const flags = [];
    for (const f of frames) {
      const lo = f.feet.every((y) => y != null) ? Math.min(...f.feet) : null;
      if (f.move > 0.3) flags.push([f.t, f.phase, f.who, f.st, 'jump', f.move, f.clip]);
      if (lo != null && lo > 0.3) flags.push([f.t, f.phase, f.who, f.st, 'flying', lo, f.clip]);
      if (lo != null && lo < -0.15) flags.push([f.t, f.phase, f.who, f.st, 'sinking', lo, f.clip]);
    }
    window.__churchOut = { frames, flags };
    return { frames: frames.length, flags: flags.length, phases: [...new Set(frames.map((f) => f.phase))] };
  };
})();
