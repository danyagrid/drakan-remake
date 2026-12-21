// Scene checker, observed side: paste into the game page (dev server, ?cheats) and call
//   await window.__sceneCheck('ruined_village', '381_1_1')
// It plays the scene chain at a fixed 30 fps without waiting for drawing, logs every actor per frame and returns the
// flags the detectors raise. Reads the game only; changes nothing on disk. See pipeline/tools/scenecheck/README.md.
(() => {
  const FPS = 30;
  const e = window.__engine;
  const V = e.rendererManager.camera.position.constructor;
  const Q = e.rendererManager.camera.quaternion.constructor;
  const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
  const down = new V(0, -1, 0);
  const deg = (r) => (r * 180) / Math.PI;

  function groundAt(p) {
    // From about head height: higher starts hit roofs and eaves and read as "sunk".
    const from = new V(p.x, p.y + 0.9, p.z);
    e.collisionWorld.raycast(from, down, 12, hit);
    return hit.hit ? hit.point.y : null;
  }

  function bonesOf(root) {
    let bones = null;
    root.traverse((o) => { if (!bones && o.isSkinnedMesh) bones = o.skeleton.bones; });
    return bones || [];
  }

  // One frame of one actor.
  function sample(a) {
    const r = a.root;
    const s = { held: !!a.heldBy, vis: !!(r && r.visible), pos: null, hips: null, low: null, ground: null, quats: null, clips: [], yaw: 0 };
    if (!r) return s;
    r.updateWorldMatrix(true, true);
    const p = new V(); r.getWorldPosition(p); s.pos = p;
    const q = new Q(); r.getWorldQuaternion(q);
    s.yaw = deg(Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)));
    const bones = a._bones || (a._bones = bonesOf(r));
    if (bones.length) {
      const h = new V(); bones[0].getWorldPosition(h); s.hips = h;
      let low = Infinity; const w = new V();
      for (const b of bones) { b.getWorldPosition(w); if (w.y < low) low = w.y; }
      s.low = low;
      s.quats = bones.map((b) => b.quaternion.clone());
      s.ground = groundAt(h);
    }
    if (a.mixer) {
      for (const [name, act] of a.actions) {
        if (act.isRunning() || (act.enabled && act.getEffectiveWeight() > 0.05 && act.isScheduled())) {
          s.clips.push({ name, t: act.time, w: act.getEffectiveWeight(), once: act.loop === 2200 });
        }
      }
    }
    return s;
  }

  function poseDelta(a, b) {
    if (!a || !b) return 0;
    let sum = 0;
    for (let i = 1; i < a.length; i += 1) sum += deg(a[i].angleTo(b[i]));
    return sum / Math.max(1, a.length - 1);
  }

  // Expected clip of an actor at time t (body channel) from the scene data.
  function expectedClip(data, t) {
    let cur = null;
    for (const c of data.clips || []) if ((c.channel || 0) === 0 && c.time <= t) cur = c;
    return cur;
  }

  function detect(scene, logs) {
    const flags = [];
    const cutTimes = new Set();
    const add = (actor, kind, t0, t1, info) => flags.push({ actor, kind, from: +t0.toFixed(2), to: +t1.toFixed(2), info });
    for (const [name, rec] of logs) {
      const { data, frames } = rec;
      const keyCuts = (data.keys || []).filter((k) => k.curve === 'cut').map((k) => k.time);
      const nearCut = (t) => keyCuts.some((c) => Math.abs(c - t) < 1.5 / FPS);
      const firstVisible = frames.findIndex((f) => f.s.vis);
      const hasModel = !!data.model;
      const firstShow = (data.events || []).find((ev) => typeof ev.visible === 'boolean');
      const shownByEvent = firstShow && firstShow.visible === true ? firstShow.time : null;
      // A hide event at the start is the original's own choice, not a late actor.
      const hiddenByData = firstShow && firstShow.visible === false && firstShow.time <= 0.05;
      if (hasModel && firstVisible > 0 && !hiddenByData) {
        const tv = frames[firstVisible].t;
        if (shownByEvent === null || Math.abs(shownByEvent - tv) > 0.1) {
          add(name, 'late', 0, tv, `hidden until ${tv.toFixed(2)} s (first key ${data.keys?.[0]?.time ?? '-'}, show event ${shownByEvent ?? 'none'})`);
        }
      }
      // Run detectors frame by frame; merge consecutive frames into one flag.
      const runs = {};
      const open = (kind, t, info) => { if (!runs[kind]) runs[kind] = { t0: t, t1: t, info, n: 0 }; runs[kind].t1 = t; runs[kind].n += 1; runs[kind].info = info; };
      const close = (kind, minFrames = 1) => { const r = runs[kind]; if (r) { if (r.n >= minFrames) add(name, kind, r.t0, r.t1, r.info); delete runs[kind]; } };
      let still = 0; let yawV = [];
      for (let i = 1; i < frames.length; i += 1) {
        const f = frames[i].s; const g = frames[i - 1].s; const t = frames[i].t;
        if (!f.vis || !g.vis || !f.pos || f.held || g.held) { ['snap', 'hipsnap', 'sunk', 'float', 'frozen', 'jitter'].forEach((k) => close(k)); still = 0; continue; }
        // Root jumps outside a cut key.
        const jump = f.pos.distanceTo(g.pos);
        if (jump > 0.5 && !nearCut(t)) add(name, 'snap', t, t, `root jumped ${jump.toFixed(2)} m`);
        // Body (first bone) jumps while the root does not: clip switch snapping the body back.
        if (f.hips && g.hips) {
          const hj = f.hips.distanceTo(g.hips) - jump;
          if (hj > 0.35 && !nearCut(t)) add(name, 'hipsnap', t, t, `body jumped ${hj.toFixed(2)} m (clips ${f.clips.map((c) => c.name).join('+')})`);
        }
        // Sunk / floating: lowest bone against the ground under the body.
        if (f.low !== null && f.ground !== null && data.class !== 'camera') {
          const gap = f.low - f.ground;
          if (gap < -0.2) open('sunk', t, `lowest bone ${(-gap).toFixed(2)} m under ground`); else close('sunk', 8);
          if (gap > 0.6 && !f.held) open('float', t, `lowest bone ${gap.toFixed(2)} m above ground`); else close('float', 15);
        }
        // Frozen: no pose change for 1 s while the data says a repeating clip plays.
        const d = poseDelta(f.quats, g.quats);
        const exp = expectedClip(data, t);
        if (f.quats && d < 0.02 && exp && exp.loop !== false && exp.duration > 0.2) { still += 1; if (still > FPS) open('frozen', t, `no movement while '${exp.clip}' should play (engine clips ${f.clips.map((c) => c.name + (c.once ? '(once)' : '')).join('+') || 'none'})`); }
        else { still = 0; close('frozen'); }
        // Jitter: pose change spikes against its neighbours.
        if (i > 3 && i + 3 < frames.length && f.quats) {
          const ds = [];
          for (let j = i - 3; j <= i + 3; j += 1) if (j !== i && frames[j].s.quats && frames[j - 1].s.quats) ds.push(poseDelta(frames[j].s.quats, frames[j - 1].s.quats));
          const avg = ds.reduce((x, y) => x + y, 0) / Math.max(1, ds.length);
          if (d > 1.5 && d > 4 * avg) add(name, 'jitter', t, t, `pose change ${d.toFixed(1)}° vs ${avg.toFixed(1)}° around (clips ${f.clips.map((c) => c.name).join('+')})`);
        }
        // Whole-body swing: root yaw reversing back and forth with no rotation keys doing it.
        let dy = f.yaw - g.yaw; if (dy > 180) dy -= 360; if (dy < -180) dy += 360;
        if (!f.held && !g.held) yawV.push({ t, dy });
      }
      ['sunk', 'float', 'frozen'].forEach((k) => close(k, k === 'frozen' ? 1 : 8));
      // Swing: count yaw velocity sign changes above 0.3°/frame in 2 s windows.
      for (let i = 0; i + 2 * FPS < yawV.length; i += FPS) {
        let rev = 0; let last = 0; let amp = 0;
        for (let j = i; j < i + 2 * FPS; j += 1) { const v = yawV[j].dy; if (Math.abs(v) > 0.3) { const sg = Math.sign(v); if (last && sg !== last) rev += 1; last = sg; amp = Math.max(amp, Math.abs(v)); } }
        if (rev >= 3) add(name, 'swing', yawV[i].t, yawV[i + 2 * FPS - 1].t, `root yaw reversed ${rev}x, up to ${(amp * FPS).toFixed(0)}°/s`);
      }
      // Carried object moving while the carrier stands still.
      if (!data.clips && data.keys && data.keys.length > 1) {
        for (let i = 1; i < frames.length; i += 1) {
          const f = frames[i].s; const g = frames[i - 1].s;
          if (!f.vis || !f.pos || !g.pos) continue;
          const sp = f.pos.distanceTo(g.pos) * FPS;
          if (sp < 0.3) continue;
          let nearest = null; let nd = 2.5;
          for (const [on, orec] of logs) {
            if (on === name || !orec.data.clips) continue; const of = orec.frames[i]?.s; if (!of || !of.vis || !of.pos) continue;
            const dd = of.pos.distanceTo(f.pos); if (dd < nd) { nd = dd; nearest = { on, of, og: orec.frames[i - 1].s }; }
          }
          if (nearest && poseDelta(nearest.of.quats, nearest.og.quats) < 0.05) open('carrier', frames[i].t, `${name} moves ${sp.toFixed(1)} m/s next to ${nearest.on}, who does not move`);
          else close('carrier', 5);
        }
        close('carrier', 5);
      }
      // End position against the last key.
      const lastKey = (data.keys || []).at(-1); const lf = frames.at(-1).s;
      if (lastKey && lf.pos && lf.vis && !lf.held) {
        const d = Math.hypot(lf.pos.x - lastKey.position[0], lf.pos.y - lastKey.position[1], lf.pos.z - lastKey.position[2]);
        if (d > 0.3) add(name, 'endpos', frames.at(-1).t, frames.at(-1).t, `ends ${d.toFixed(2)} m from its last key`);
        if (lf.hips && lf.pos) {
          const off = Math.hypot(lf.hips.x - lf.pos.x, lf.hips.z - lf.pos.z);
          if (off > 0.8) add(name, 'endbody', frames.at(-1).t, frames.at(-1).t, `body ends ${off.toFixed(2)} m away from its root (root motion not carried over?)`);
        }
      }
    }
    // Two actors for one object.
    const byObj = {};
    for (const [name, rec] of logs) if (rec.data.object != null && rec.frames.some((f) => f.s.vis)) (byObj[rec.data.object] ||= []).push(name);
    for (const o in byObj) if (byObj[o].length > 1) add(byObj[o].join(','), 'duplicate', 0, 0, `object ${o} shown twice`);
    // Kept actors from earlier scenes standing where this scene shows the same object.
    return flags;
  }

  async function waitFor(cond, ms = 20000) {
    const t0 = performance.now();
    while (!cond()) { if (performance.now() - t0 > ms) return false; await new Promise((r) => setTimeout(r, 50)); }
    return true;
  }

  window.__sceneCheck = async (level, first, maxScenes = 6) => {
    const c = e.cutscenePlayer;
    e.scenesSeen.clear();
    const results = [];
    const chain = e.playSceneChain(`levels/${level}/cutscenes/${first}.json`);
    for (let n = 0; n < maxScenes; n += 1) {
      const ok = await waitFor(() => c.activeKind === 'camera' && c.activeTrack && !results.some((r) => r.id === c.activeTrack.id));
      if (!ok) break;
      const track = c.activeTrack; const sp = c.actors;
      const logs = new Map();
      for (const a of sp.actors) if (a.root) logs.set(a.data.name in Object.fromEntries(logs) ? `${a.data.name}#${a.data.actorId}` : a.data.name, { data: a.data, frames: [], live: a });
      // Kept actors (from earlier scenes) count as actors too, for the duplicate check.
      const steps = Math.ceil(track.duration * FPS) - 1;
      for (let i = 0; i < steps && c.activeTrack === track; i += 1) {
        c.update(1 / FPS);
        const t = c.activeElapsed;
        for (const rec of logs.values()) rec.frames.push({ t, s: sample(rec.live) });
      }
      const kept = [];
      if (sp.keepIn) sp.keepIn.children.forEach((k) => kept.push(k.userData.sceneObject));
      const flags = detect(track, logs);
      for (const o of kept) for (const rec of logs.values()) if (rec.data.object === o && rec.frames.some((f) => f.s.vis)) flags.push({ actor: rec.data.name, kind: 'duplicate', from: 0, to: 0, info: `a kept copy of object ${o} from an earlier scene stays` });
      results.push({ id: track.id, duration: track.duration, actors: logs.size, flags });
      if (c.activeTrack === track) c.update(1);
    }
    await Promise.race([chain, new Promise((r) => setTimeout(r, 3000))]);
    window.__sceneCheckResult = results;
    return results.map((r) => ({ id: r.id, actors: r.actors, flags: r.flags.length }));
  };
})();
