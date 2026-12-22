// Pose watch: finds characters that fall toward the bind pose (T-pose) or jump in pose, in gameplay and in scenes.
// Load in the dev page (`window.__engine`), then:
//   await __poseWatch({ seconds: 10 })            // watches every animated character while you (or a script) play
//   await __poseWatch({ seconds: 60, scene: 'levels/ruined_village/cutscenes/381_1_1.json' })
// Two families of problems (owner, 22 Dec 2026: "find *similar* issues, not exactly the same"):
//  1. weight dips: the enabled clips of a character add up to less than 1, so three.js fills the rest with the bind
//     pose (T-pose blend). Found after a swing whose clip stops at its end before the next clip has faded in.
//  2. pose jumps: a bone turns more in one frame than its clip keys explain (a stutter: restart, wrong time, clip
//     switch with no blend). Jumps where the data itself cuts (blend 0 or a cut key) are listed with the clip names so
//     they can be checked against the data; they are not judged here.
//  3. scene data checks, from the game files alone (owner: "find the issue without the video, just the game files"):
//     - speed: a clip the scene file gives speed 0 is a held pose and must not advance (Rynn stood up by Julian in 1.3
//       because speed 0 was read as 1);
//     - stale: a body clip that is not the one the scene file has playing now still weighs > 5 % more than 2 s after
//       the switch (a finished clip held under all later ones: Rynn's root flipped 180 degrees in 1.1);
//     - float / sunk: a character's lowest bone more than 0.35 m above, or 0.25 m below, the ground under it for
//       over 0.5 s (Rynn lay 0.9 m up in the air after her fall in 1.1). Riders, flyers and held props are skipped.
//     - float covers props and sprites too (bounding box when there is no skeleton): anything nobody holds must rest
//       on something. Owner, 22 Dec 2026: "the sprites are still flying around".
//     - footslide: the planted foot slides more than 0.8 m/s for 0.25 s (moonwalk: a walk cycle out of step with the
//       speed the keys move the actor). Owner, 22 Dec 2026: "you can also try to fix moon walk".
//     - onscreenjump: an actor's `cut` position key moves it more than 0.3 m while the camera is on it and does not cut
//       at the same moment: a visible teleport. A cut key off camera is how the original repositions actors (Heuge Y2
//       1.44 m in 1.1, unseen), so only on-camera ones count. 1.1 review, 22 Dec 2026.
// Result: window.__poseWatchOut = { frames, dips: [...], jumps: [...], scene: [...], summary }.
(() => {
  const DIP = 0.98;       // total weight below this counts as a dip
  const JUMP_DEG = 20;    // one-frame turn of a bone above this counts as a jump
  const RATIO = 4;        // ... and also more than RATIO x that bone's median turn per frame

  function mixersNow(e) {
    const out = [];
    const A = e.enemyManager && e.enemyManager.animationSystem;
    if (A && A.actors) {
      for (const [id, en] of A.actors) {
        if (en.mixer && en.root && en.root.visible) out.push({ id, mixer: en.mixer, root: en.root, state: en.action || en.locomotion });
      }
    }
    const c = e.cutscenePlayer;
    if (c && c.isPlaying && c.isPlaying() && c.actors && c.actors.actors) {
      for (const a of c.actors.actors) {
        if (a.root && a.root.visible !== false) out.push({ id: 'scene:' + ((a.data && (a.data.name || a.data.id)) || '?'), mixer: a.mixer, root: a.root, state: 'scene', live: a });
      }
    }
    return out;
  }

  function weightOf(mixer) {
    let w = 0;
    const names = [];
    for (const a of mixer._actions) {
      if (!a.enabled || !a.isScheduled()) continue; // only clips the mixer is applying (paused ones still count)
      const ew = a.getEffectiveWeight();
      if (ew > 0.001) { w += ew; names.push(a.getClip().name + ':' + ew.toFixed(2) + (a.paused ? 'p' : a.isRunning() ? '' : 's')); }
    }
    return { w, names };
  }

  const bonesCache = new WeakMap();
  function bonesOf(root) {
    let b = bonesCache.get(root);
    if (!b) {
      b = [];
      root.traverse((o) => { if (o.isBone) b.push(o); });
      bonesCache.set(root, b);
    }
    return b;
  }

  window.__poseWatch = async (opts = {}) => {
    const e = window.__engine;
    const seconds = opts.seconds || 10;
    if (opts.scene) { e.playSceneChain(opts.scene); await new Promise((r) => setTimeout(r, 300)); }
    const sceneFlags = [];
    const since = new Map(); // id:kind -> first scene time the condition held
    const col = e.flightMode && e.flightMode.collision;
    let seenNow = null; // whether the actor being checked is in the shot (set per actor before its checks)
    const hold = (key, on, t, seconds, flag) => {
      if (!on) { since.delete(key); return; }
      if (!since.has(key)) since.set(key, t);
      if (t - since.get(key) >= seconds && !since.has(key + '!')) { since.set(key + '!', t); sceneFlags.push({ ...flag(), onCamera: seenNow }); }
    };
    const inShot = (root) => {
      const p = root.getWorldPosition(root.position.clone()).setY(root.getWorldPosition(root.position.clone()).y + 0.8);
      const s2 = p.project(e.rendererManager.camera);
      return s2.z < 1 && Math.abs(s2.x) < 1.05 && Math.abs(s2.y) < 1.05;
    };
    function sceneChecks(m, t, names) {
      const a = m.live, clips = (a.data && a.data.clips) || [];
      seenNow = a.root ? inShot(a.root) : null;
      const body = clips.filter((c) => (c.channel || 0) === 0 && c.time <= t).pop();
      if (body && a.body) {
        const want = typeof body.speed === 'number' && body.speed >= 0 ? body.speed : 1;
        const name = a.body.getClip().name;
        const finished = a.body.paused || (a.body.loop === 2200 && a.body.time >= a.body.getClip().duration - 1e-3); // LoopOnce held
        const wrong = name === body.clip && !finished && Math.abs(a.body.getEffectiveTimeScale() - want) > 1e-3;
        if (true) {
          hold(m.id + ':speed', wrong, t, 0.1, () => ({ kind: 'speed', t, id: m.id, clip: name, data: want, playing: +a.body.getEffectiveTimeScale().toFixed(3) }));
        }
        for (const act of (m.mixer ? m.mixer._actions : [])) {
          const cn = act.getClip().name;
          const ch = a.channelOf && a.channelOf.get(act);
          const stale = act !== a.body && act !== a.rest && (ch === undefined || ch === 0) && act.enabled && act.isScheduled() &&
            act.getEffectiveWeight() > 0.05 && cn !== body.clip && t - body.time > 2;
          hold(m.id + ':stale:' + cn, stale, t, 0, () => ({ kind: 'stale', t, id: m.id, clip: cn, weight: +act.getEffectiveWeight().toFixed(2), body: body.clip }));
        }
      }
      const keys = (a.data && a.data.keys) || [];
      const nextCut = keys.find((k) => k.curve === 'cut' && k.time > t && k.time - t < 0.05 && k.position);
      if (nextCut && a.root && a.visible !== false && !since.has(m.id + ':kd' + nextCut.time)) {
        since.set(m.id + ':kd' + nextCut.time, t);
        const p = a.root.getWorldPosition(a.root.position.clone());
        const d = Math.hypot(p.x - nextCut.position[0], p.z - nextCut.position[2]);
        const cp = e.cutscenePlayer, track = cp.activeTrack || {};
        const camData = (track.actors || []).find((x) => x.class === 'camera') ||
          ((cp.actors.actors.find((x) => x.data && x.data.class === 'camera') || {}).data);
        const camCut = ((camData && camData.keys) || []).some((k) => Math.abs(k.time - nextCut.time) < 0.06 && k.curve === 'cut');
        const s2 = p.clone().setY(p.y + 1).project(e.rendererManager.camera);
        const seen = s2.z < 1 && Math.abs(s2.x) < 1 && Math.abs(s2.y) < 1;
        if (d > 0.3 && d < 50 && seen && !camCut) sceneFlags.push({ kind: 'onscreenjump', t, id: m.id, gap: +d.toFixed(2), clips: names.join(' | '), key: nextCut.time });
      }
      // Foot slide ("moonwalk"): the planted foot (the lower one, hardly moving up or down) should stay where it is.
      if (!a.heldBy && a.root && m.mixer) {
        const feet = bonesOf(m.root).filter((b) => /foot|toe/i.test(b.name));
        if (feet.length >= 2) {
          const now = performance.now() / 1000;
          const ps = feet.map((b) => b.getWorldPosition(b.position.clone()));
          let lo = 0; for (let i = 1; i < ps.length; i++) if (ps[i].y < ps[lo].y) lo = i;
          const key = m.id + ':foot';
          const last = footLast.get(key);
          footLast.set(key, { p: ps[lo].clone(), i: lo, now });
          if (last && last.i === lo && now - last.now > 0.001 && now - last.now < 0.2) {
            const dt = now - last.now;
            const h = Math.hypot(ps[lo].x - last.p.x, ps[lo].z - last.p.z) / dt;
            const v = Math.abs(ps[lo].y - last.p.y) / dt;
            hold(key + 'slide', h > 0.8 && v < 0.3, t, 0.25, () => ({ kind: 'footslide', t, id: m.id, gap: +h.toFixed(2), clips: names.join(' | ') }));
          }
        }
      }
      if (col && !a.heldBy && a.root) {
        let min = Infinity;
        const v = a.root.position.clone();
        const bones = bonesOf(m.root);
        for (const b of bones) { b.getWorldPosition(v); if (v.y < min) min = v.y; }
        if (!bones.length) {
          // A prop or sprite (spear, axe, sword, effect): no skeleton, so its bounding box. Nothing holds it, so it
          // must rest on something (1.1 review: spears hung in mid-air and the float check never saw them).
          m.root.updateWorldMatrix(true, true);
          m.root.traverse((o) => { if (o.isMesh || o.isSprite || o.isPoints) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); if (bb.min.y < min) min = bb.min.y; } });
        }
        const rp = a.root.getWorldPosition(v.clone());
        const hit = { hit: false, distance: 0, point: v.clone(), normal: v.clone() };
        // From just above the lowest bone: a ray from higher up finds roofs and branches over the actor.
        col.raycast(rp.clone().setY(min + 0.5), v.clone().set(0, -1, 0), 12, hit);
        if (hit.hit && min < Infinity && !/arokh|dragon|camera|light|timer|fade/i.test(m.id)) {
          const gap = min - hit.point.y;
          const prop = !bones.length;
          hold(m.id + ':float', gap > (prop ? 0.15 : 0.35) && gap < 6, t, prop ? 0.2 : 0.5, () => ({ kind: 'float', t, id: m.id, gap: +gap.toFixed(2), clips: names.join(' | ') }));
          hold(m.id + ':sunk', gap < -0.25, t, 0.5, () => ({ kind: 'sunk', t, id: m.id, gap: +gap.toFixed(2), clips: names.join(' | ') }));
        }
      }
    }
    const footLast = new Map();
    const prev = new Map(); // id -> Map(bone uuid -> quaternion)
    const turns = new Map(); // id:bone -> array of per-frame turns
    const dips = [], jumps = [];
    let frames = 0;
    const t0 = performance.now();
    const elapsedScene = () => (e.cutscenePlayer && e.cutscenePlayer.isPlaying() ? +(e.cutscenePlayer.activeElapsed || 0).toFixed(2) : null);
    await new Promise((resolve) => {
      const step = () => {
        frames++;
        for (const m of mixersNow(e)) {
          const { w, names } = m.mixer ? weightOf(m.mixer) : { w: 1, names: [] }; // props have no mixer
          if (m.mixer && w < DIP) dips.push({ frame: frames, t: elapsedScene(), id: m.id, weight: +w.toFixed(2), state: m.state, clips: names.join(' | ') });
          if (m.live && e.cutscenePlayer.isPlaying()) sceneChecks(m, elapsedScene(), names);
          const bones = bonesOf(m.root);
          let pm = prev.get(m.id);
          if (!pm) { pm = new Map(); prev.set(m.id, pm); }
          for (const b of bones) {
            const q = b.quaternion;
            const old = pm.get(b.uuid);
            if (old) {
              const dot = Math.min(1, Math.abs(old.x * q.x + old.y * q.y + old.z * q.z + old.w * q.w));
              const deg = (2 * Math.acos(dot) * 180) / Math.PI;
              const key = m.id + ':' + b.name;
              let arr = turns.get(key);
              if (!arr) { arr = []; turns.set(key, arr); }
              arr.push(deg);
              if (deg > JUMP_DEG) jumps.push({ frame: frames, t: elapsedScene(), id: m.id, bone: b.name, deg: +deg.toFixed(1), clips: names.join(' | ') });
              old.copy(q);
            } else pm.set(b.uuid, q.clone());
          }
        }
        if (performance.now() - t0 < seconds * 1000 && !(opts.scene && frames > 30 && !e.cutscenePlayer.isPlaying())) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
    // Keep only jumps well above that bone's usual turn per frame (a fast swing is not a stutter).
    const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 0; };
    const kept = jumps.filter((j) => j.deg > RATIO * median(turns.get(j.id + ':' + j.bone) || []));
    // One line per actor and frame (many bones jump together).
    const byFrame = new Map();
    for (const j of kept) {
      const k = j.id + '@' + j.frame;
      const cur = byFrame.get(k);
      if (!cur || j.deg > cur.deg) byFrame.set(k, { ...j, bones: (cur ? cur.bones : 0) + 1 });
      else cur.bones++;
    }
    const dipActors = {};
    for (const d of dips) dipActors[d.id] = (dipActors[d.id] || 0) + 1;
    const out = {
      frames, seconds,
      dips: dips.slice(0, 200),
      jumps: [...byFrame.values()].slice(0, 200),
      scene: sceneFlags.slice(0, 200),
      summary: { dipFrames: dips.length, dipActors, jumpEvents: byFrame.size, sceneFlags: sceneFlags.length },
    };
    window.__poseWatchOut = out;
    return out.summary;
  };
})();
