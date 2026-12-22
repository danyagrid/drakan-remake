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
//     - antigravity: the lowest skin point rises > 0.2 m within 0.5 s with more than 0.15 m of it added by our engine
//       (not by the original keys or clip), no jump/flight/magic clip and no holder (gravity: a suspect, then judged
//       against the original).
//     - camclip: an actor's vertices cut by the camera's near plane, or the camera inside its bounds ("the camera going
//       through them"); gap = share of clipped vertices.
//     - skinsunk: the lowest skin point more than 0.15 m under the floor for 0.3 s (bones stay above it longer).
//     - seams (__seamCheck, files only, no playing): a body clip change the scene gives no blend must not move the
//       pose more than 0.15 m (lowest skin point). Owner: "imagine you hadn't had the video access".
//     - hover / landfloat: from the lowest skin vertex, not bones (see skinChecks): a body over the floor, or one that
//       touched it and was lifted again. Owner, 22 Dec 2026: "the enemies are falling on the ground but then floating".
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

  // Clip seams, from the files alone (no video, no playing): every body clip change the scene gives no blend must not
  // move the pose. Each actor is posed at the end of the clip it leaves (its time at the switch) and the start of the
  // clip it switches to; the lowest skin point (height under the origin) and every bone (in the actor's own frame) are
  // compared. More than 0.15 m is a visible pop (1.1: the Wartoks' "deathrear" ends 0.73 m under the origin,
  // "deathidle" starts 0.44 m under it, blend 0: they popped up 0.3 m; owner, 22 Dec 2026: "imagine you hadn't had the
  // video access"). Usage: await __seamCheck('levels/<level>/cutscenes/<id>.json') -> list; stops the scene after.
  window.__seamCheck = async (scene, limit = 0.15) => {
    const e = window.__engine, c = e.cutscenePlayer;
    for (let k = 0; k < 4 && c.isPlaying(); k++) { c.skip(); await new Promise((r) => setTimeout(r, 700)); }
    e.playSceneChain(scene);
    await new Promise((r) => { const t = setInterval(() => { if (c.isPlaying() && c.actors && c.actors.actors && c.actors.actors.length) { clearInterval(t); r(); } }, 20); });
    e.setPaused(true);
    const out = [];
    const V = (x) => x.clone();
    for (const a of c.actors.actors) {
      if (!a.mixer || !a.root || !a.actions) continue;
      const body = ((a.data && a.data.clips) || []).filter((x) => (x.channel || 0) === 0).sort((x, y) => x.time - y.time);
      const inv = a.root.matrixWorld.clone();
      const pose = (clip, time) => {
        const act = a.actions.get(clip);
        if (!act) return null;
        a.mixer.stopAllAction();
        act.reset().play(); act.setEffectiveWeight(1);
        const d = act.getClip().duration;
        act.time = Math.max(0, Math.min(d, time));
        a.mixer.update(0);
        a.root.updateMatrixWorld(true);
        inv.copy(a.root.matrixWorld).invert();
        let low = Infinity;
        const v = a.root.position.clone();
        const bones = [];
        a.root.traverse((o) => {
          if (o.isBone) bones.push(V(o.getWorldPosition(v)).applyMatrix4(inv));
          if (o.isSkinnedMesh && o.visible) { o.skeleton.update(); const n = o.geometry.attributes.position.count; for (let i = 0; i < n; i += 3) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).applyMatrix4(inv); if (v.y < low) low = v.y; } }
        });
        return { low, bones, duration: d };
      };
      for (let i = 0; i + 1 < body.length; i++) {
        const A = body[i], B = body[i + 1];
        if ((B.blend || 0) > 0.05) continue;
        const speedA = typeof A.speed === 'number' && A.speed > 0 ? A.speed : 1;
        const pa = pose(A.clip, (A.startAt || 0) + (B.time - A.time) * speedA);
        const pb = pose(B.clip, B.startAt || 0);
        if (!pa || !pb) continue;
        const lowJump = Math.abs(pa.low - pb.low) * a.root.scale.y;
        let boneJump = 0;
        for (let j = 0; j < Math.min(pa.bones.length, pb.bones.length); j++) boneJump = Math.max(boneJump, pa.bones[j].distanceTo(pb.bones[j]) * a.root.scale.y);
        if (lowJump > limit) out.push({ kind: 'seam', t: +B.time.toFixed(2), id: (a.data && a.data.name) || '?', from: A.clip, to: B.clip, lowJump: +lowJump.toFixed(2), boneJump: +boneJump.toFixed(2) });
      }
    }
    e.setPaused(false);
    for (let k = 0; k < 4 && c.isPlaying(); k++) { c.skip(); await new Promise((r) => setTimeout(r, 700)); }
    return out;
  };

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
      // A lasting defect first flagged out of view is flagged again when it comes into view (1.2a Heuge Y4 floated from
      // 40 s off screen and was in the middle of the shot at 47-52 s; owner: "your Wartoks are flying?").
      else if (seenNow && since.has(key + '!') && !since.has(key + '!seen') && t - since.get(key) >= seconds) { since.set(key + '!seen', t); sceneFlags.push({ ...flag(), onCamera: true, cameIntoView: true }); }
      if (seenNow && since.has(key + '!')) since.set(key + '!seen', since.get(key + '!seen') ?? t);
    };
    // A screen faded (nearly) to black hides everything: the original hides cut keys behind its fades (1.1 ends in a
    // fade, and Rynn's 1 m cut key at 59.98 s is inside it). The engine's fader when there is one, else any fixed
    // full-window element that is almost opaque (a generic fade overlay).
    const veiled = () => {
      if (e.screenFader && typeof e.screenFader.opacity === 'number') return e.screenFader.opacity > 0.9;
      for (const el of document.querySelectorAll('body > div')) {
        const cs = getComputedStyle(el);
        if (cs.position === 'fixed' && cs.display !== 'none' && +cs.opacity > 0.9 && el.offsetWidth >= innerWidth && el.offsetHeight >= innerHeight && /rgb\(0, 0, 0\)|#000/.test(cs.backgroundColor)) return true;
      }
      return false;
    };
    // Visible band between letterbox bars: any fixed or absolute, near-opaque (>= 80 %) black, full-width element touching the top or bottom edge
    // and lower than a third of the screen hides what is drawn under it.
    const band = () => {
      let top = 0, bottom = innerHeight;
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (!/fixed|absolute/.test(cs.position) || cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.9) continue;
        const bg = /^rgba?\(0, 0, 0(?:, ([\d.]+))?\)$/.exec(cs.backgroundColor);
        if (!bg || (bg[1] !== undefined && +bg[1] < 0.8)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < innerWidth * 0.98 || r.height <= 0 || r.height > innerHeight / 3) continue;
        if (r.top <= 1) top = Math.max(top, r.bottom);
        else if (r.bottom >= innerHeight - 1) bottom = Math.min(bottom, r.top);
      }
      return [1 - 2 * bottom / innerHeight, 1 - 2 * top / innerHeight]; // NDC y range shown
    };
    let bandAt = -1, bandNow = [-1, 1];
    const seenAt = (p) => {
      if (veiled()) return false;
      if (performance.now() - bandAt > 500) { bandNow = band(); bandAt = performance.now(); }
      const s2 = p.clone().project(e.rendererManager.camera);
      return s2.z < 1 && Math.abs(s2.x) < 1.05 && s2.y > bandNow[0] - 0.05 && s2.y < bandNow[1] + 0.05;
    };
    // In the shot: any of up to 8 body points (root and joints spread over the skeleton) on screen with no level
    // geometry between it and the camera. One root point missed falling bodies still in the picture and counted actors
    // behind terrain as seen (owner's retest, 22 Dec 2026).
    const _occHit = { hit: false, distance: 0, point: new (e._playerPos.constructor)(), normal: new (e._playerPos.constructor)() };
    const inShot = (root) => {
      const pts = [root.getWorldPosition(root.position.clone()).add({ x: 0, y: 0.8, z: 0 })];
      const bones = [];
      root.traverse((o) => { if (o.isBone) bones.push(o); });
      const step = Math.max(1, Math.floor(bones.length / 7));
      for (let i = 0; i < bones.length && pts.length < 8; i += step) pts.push(bones[i].getWorldPosition(root.position.clone()));
      const cam = e.rendererManager.camera.position;
      return pts.some((p) => {
        if (!seenAt(p)) return false;
        const d = p.clone().sub(cam), len = d.length();
        if (len < 0.5) return true;
        e.collisionWorld.raycast(cam.clone(), d.divideScalar(len), len - 0.3, _occHit);
        return !_occHit.hit;
      });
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
        const seen = seenAt(p.clone().setY(p.y + 1));
        if (d > 0.3 && d < 50 && seen && !camCut) sceneFlags.push({ kind: 'onscreenjump', t, id: m.id, gap: +d.toFixed(2), clips: names.join(' | '), key: nextCut.time });
      }
      continuity(m, a, t, names);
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
          if (bones.length) skinChecks(m, a, t, names, hit.point.y);
        }
      }
    }
    // Skin, not bones: the lowest skinned vertex (every 3rd, 10 times a second per actor). Bones sit inside the body,
    // so a lying body 0.3 m over the floor kept its bones under the float limit (owner, 22 Dec 2026: "the enemies are
    // falling on the ground but then floating").
    //  - hover: the lowest skin point more than 0.12 m over the ground for 0.5 s (standing, walking and lying all keep
    //    some skin on the floor; only a jump or a flight leaves it that long, and those clips are named so);
    //  - landfloat: it touched the ground (< 0.08 m) and then rose more than 0.2 m for 0.3 s (fell, then was lifted).
    // Continuity (owner, 22 Dec 2026: "Rynn's movement should be consistent without any unexpected jumps and movements,
    // like in the original game"): what the viewer sees move must come from the keys or the clips.
    //  - motionjump: the body (its first bone) moves faster than 6 m/s and over 0.15 m in one frame after moving less
    //    than a third of that the frame before, with the camera holding still (no camera cut), on camera;
    //  - engineshift: the engine's own height correction (`lift`) changes more than 0.15 m within 1 s on camera while the
    //    body stays in place: motion in neither the keys nor the clips (the ground fix lifting a body that fell, easing
    //    up after a crouch).
    const cont = new Map();
    const camLast = { p: null, q: null, t: -1 };
    function cameraCut(t) {
      const cam = e.rendererManager.camera;
      if (camLast.t === t) return camLast.cut;
      const p = cam.getWorldPosition(cam.position.clone()), q = cam.getWorldQuaternion(cam.quaternion.clone());
      let cut = false;
      if (camLast.p) {
        const dot = Math.min(1, Math.abs(camLast.q.x * q.x + camLast.q.y * q.y + camLast.q.z * q.z + camLast.q.w * q.w));
        cut = camLast.p.distanceTo(p) > 1 || 2 * Math.acos(dot) * 180 / Math.PI > 15;
      }
      camLast.p = p; camLast.q = q; camLast.t = t; camLast.cut = cut;
      if (cut) camLast.cutAt = t;
      // A jump one frame (<= 35 ms) from a camera cut reads as part of the cut.
      return cut || (camLast.cutAt !== undefined && t >= camLast.cutAt && t - camLast.cutAt <= 0.035);
    }
    function continuity(m, a, t, names) {
      if (!a.root || a.heldBy) return;
      const cut = cameraCut(t);
      const bones = bonesOf(m.root);
      const pt = (bones[0] || a.root).getWorldPosition(a.root.position.clone());
      const st = cont.get(m.id) || { p: null, t: -1, v: 0, h: 0, seen: false, lifts: [] };
      cont.set(m.id, st);
      if (st.p && t > st.t) {
        const dt = t - st.t, d = Math.hypot(pt.x - st.p.x, pt.y - st.p.y, pt.z - st.p.z), v = d / dt;
        // Seen in both frames: an actor arriving from where it waited out of shot is not a jump in view.
        if (!cut && seenNow && st.seen && v > 6 && d > 0.15 && d < 20 && st.v < v / 3) sceneFlags.push({ kind: 'motionjump', t, id: m.id, gap: +d.toFixed(2), clips: names.join(' | '), onCamera: true });
        st.v = v;
        st.h = Math.hypot(pt.x - st.p.x, pt.z - st.p.z) / dt;
      }
      st.p = pt; st.t = t; st.seen = !!seenNow;
      if (typeof a.lift === 'number') {
        st.lifts.push([t, a.lift]);
        while (st.lifts.length && t - st.lifts[0][0] > 1) st.lifts.shift();
        // Only a body that stays in place (standing, kneeling, lying): one moving along keys follows the terrain under
        // them on purpose (straight keys over hills; owner's 1.2a frame, Wave 6).
        if (cut || st.h > 0.5 || !seenNow) st.lifts = [[t, a.lift]]; // (only a change the viewer watches)
        let lo = Infinity, hi = -Infinity;
        for (const [, l] of st.lifts) { lo = Math.min(lo, l); hi = Math.max(hi, l); }
        hold(m.id + ':engineshift', seenNow && hi - lo > 0.15, t, 0, () => ({ kind: 'engineshift', t, id: m.id, gap: +(hi - lo).toFixed(2), clips: names.join(' | ') }));
        if (hi - lo <= 0.15) since.delete(m.id + ':engineshift!');
      }
    }
    // Camera clipping (owner, 22 Dec 2026: "the camera going through them"): any drawn vertex of an actor that lies in
    // the camera's view but nearer than the near plane (+5 cm) is cut open on screen; a camera inside an actor's
    // bounding box is inside the body. Flagged after 0.1 s, with the share of clipped vertices.
    let _cv = null;
    function camClip(m, a, t, names) {
      if (veiled()) return;
      const cam = e.rendererManager.camera;
      _cv = _cv || cam.position.clone();
      cam.updateMatrixWorld();
      const view = cam.matrixWorldInverse;
      const near = cam.near + 0.05;
      const tanY = Math.tan((cam.fov || 60) * Math.PI / 360), tanX = tanY * (cam.aspect || 1);
      let clipped = 0, total = 0, inside = false;
      const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      m.root.traverse((o) => {
        if (!o.isSkinnedMesh || !o.visible) return;
        const n = o.geometry.attributes.position.count;
        for (let i = 0; i < n; i += 3) {
          o.getVertexPosition(i, _cv); _cv.applyMatrix4(o.matrixWorld);
          const w = [_cv.x, _cv.y, _cv.z];
          for (let k = 0; k < 3; k++) { if (w[k] < box.min[k]) box.min[k] = w[k]; if (w[k] > box.max[k]) box.max[k] = w[k]; }
          _cv.applyMatrix4(view);
          total++;
          const d = -_cv.z;
          if (d > -0.3 && d < near && Math.abs(_cv.x) < tanX * near + 0.3 && Math.abs(_cv.y) < tanY * near + 0.3) clipped++;
        }
      });
      const cp = cam.getWorldPosition(_cv);
      inside = cp.x > box.min[0] && cp.x < box.max[0] && cp.y > box.min[1] && cp.y < box.max[1] && cp.z > box.min[2] && cp.z < box.max[2];
      hold(m.id + ':camclip', clipped > 0 || inside, t, 0.1, () => ({ kind: 'camclip', t, id: m.id, gap: total ? +(clipped / total).toFixed(2) : 0, inside, clips: names.join(' | ') }));
    }
    const skinLast = new Map();
    const AIR_CLIP = /jump|fly|hover|swim|leap|fall|thrown|launch/i;
    const MAGIC_CLIP = /magic|spell|cast|levitat|float|teleport|summon|soul|spirit/i;
    function skinChecks(m, a, t, names, groundY) {
      const st = skinLast.get(m.id) || { at: -1, touched: -1 };
      if (t - st.at < 0.1 && t >= st.at) return;
      st.at = t;
      skinLast.set(m.id, st);
      let low = Infinity;
      const v = a.root.position.clone();
      m.root.traverse((o) => {
        if (!o.isSkinnedMesh || !o.visible) return;
        const n = o.geometry.attributes.position.count;
        for (let i = 0; i < n; i += 3) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); if (v.y < low) low = v.y; }
      });
      if (low === Infinity) return;
      camClip(m, a, t, names);
      const gap = low - groundY;
      const air = names.some((n) => AIR_CLIP.test(n));
      if (gap < 0.08) st.touched = t;
      // Gravity (owner, 22 Dec 2026: "that's how gravity works in real life too ... unless it's magical, should be
      // considered as suspicious"): the lowest skin point rising more than 0.2 m within 0.5 s while no jump, flight or
      // magic clip plays, no key lifts the actor (keyed height) and nobody holds it. A suspect, not a verdict: the
      // original (files, then video at the same time) decides, and where it does the same, ours stays as it is.
      const keyedY = a.root.position.y - (a.lift || 0) - (a.fallY || 0) - (a.drift ? a.drift.y : 0);
      st.hist = (st.hist || []).filter((h) => t - h[0] <= 0.5 && t >= h[0]);
      st.hist.push([t, low, keyedY, a.root.position.y, groundY]);
      const h0 = st.hist[0];
      const magic = names.some((n) => AIR_CLIP.test(n) || MAGIC_CLIP.test(n)) || /magic|spell|soul|spirit|ghost/i.test(m.id);
      const rise = low - h0[1], keyRise = keyedY - h0[2];
      // Only what our engine adds counts (lift, drift, settling: origin rise beyond the keys'). A rise drawn by the
      // original clip itself (a stride's flight phase, a lunge, a carried pose) or by the original keys is their data;
      // keys jumping are motionjump/onscreenjump's business.
      // Following the ground uphill is not antigravity: only what the engine adds beyond the ground's own rise counts.
      const engineRise = (a.root.position.y - keyedY) - (h0[3] - h0[2]) - Math.max(0, groundY - h0[4]);
      hold(m.id + ':antigravity', !magic && !a.heldBy && rise > 0.2 && engineRise > 0.15, t, 0, () => ({ kind: 'antigravity', t, id: m.id, gap: +rise.toFixed(2), clips: names.join(' | '), keyRise: +keyRise.toFixed(2), engineRise: +engineRise.toFixed(2) }));
      if (rise <= 0.2) since.delete(m.id + ':antigravity!');
      hold(m.id + ':hover', !air && gap > 0.12 && gap < 50, t, 0.5, () => ({ kind: 'hover', t, id: m.id, gap: +gap.toFixed(2), clips: names.join(' | ') }));
      hold(m.id + ':skinsunk', gap < -0.15, t, 0.3, () => ({ kind: 'skinsunk', t, id: m.id, gap: +gap.toFixed(2), clips: names.join(' | ') }));
      hold(m.id + ':landfloat', !air && st.touched >= 0 && gap > 0.2 && gap < 50, t, 0.3, () => ({ kind: 'landfloat', t, id: m.id, gap: +gap.toFixed(2), clips: names.join(' | '), touchedAt: +st.touched.toFixed(2) }));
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
