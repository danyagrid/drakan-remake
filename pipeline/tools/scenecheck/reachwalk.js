// Can Rynn WALK there? A flood fill over the level with the engine's own capsule (CollisionWorld.resolveCapsule, the
// same call OnFootMode makes every frame: radius 0.35 m, height 1.65 m, step 0.495 m, gravity), from a start point.
// Written after the owner found the cellar and the way past the church unreachable (22 Dec 2026), which the
// playthrough never noticed because it places Rynn next to each target instead of walking there.
// Universal: no names, ids or positions built in (the caller gives start and targets). Reads the game state; moves
// nothing (it works on copies of positions). Walking, falling, swimming and running jumps (from ledge edges and
// against rims or walls that block the walk); no ladders.
// Load like probe.js (README.md), then:
//   const r = await __reachWalk({ start: [x, y, z], targets: { key: [x, y, z], ... }, step: 0.7, maxNodes: 80000,
//                                 box: [[x0, y0, z0], [x1, y1, z1]] })
//   r.reached = { name: { reached, nearest: [x, y, z], dist, route: [[x, y, z], ...] (every opts.thin m, default 4) } }, r.nodes, r.frontierCut (true if maxNodes ran out)
//   __reachWalkCells(): every visited cell as [x, y, z] (for a picture of the reachable area).
(() => {
  const DIRS = [];
  for (let i = 0; i < 8; i++) DIRS.push([Math.sin((i * Math.PI) / 4), Math.cos((i * Math.PI) / 4)]);
  let cells = [];
  window.__reachWalk = async (opts) => {
    const e = window.__engine, CW = e.collisionWorld, V = e._playerPos.constructor;
    const H = opts.height ?? 1.65; // OnFootMode CAPSULE_HEIGHT
    const MAX_STEP = opts.maxStep ?? 0.495; // rynnBody MAX_STEP_HEIGHT
    const step = opts.step ?? 0.7, maxNodes = opts.maxNodes ?? 80000, speed = 4, dt = 1 / 60;
    const box = opts.box ?? [[-1e9, -1e9, -1e9], [1e9, 1e9, 1e9]];
    const res = { grounded: false, hitWall: false, hitCeiling: false, groundNormal: new V() };
    // Swimming (OnFootMode.stepSwimming): in a water volume she floats with her feet 1.02 m under the surface (Space
    // holds her there; under water her air runs out, so routes stay at the surface). Volumes from the level data.
    const water = opts.water ?? (e.worldManager.getLevel?.()?.waterVolumes ?? []);
    const swimY = (p) => {
      // Sloped cells carry corner heights (WorldManager.waterSurfaceOf); flat volumes are level at surfaceY.
      const surf = (w) => {
        const [a, b] = w.bounds;
        if (p.x < a[0] || p.x > b[0] || p.z < a[2] || p.z > b[2]) return -Infinity;
        if (!w.corners) return w.surfaceY;
        const u = (p.x - a[0]) / (b[0] - a[0]), v = (p.z - a[2]) / (b[2] - a[2]), [ha, hb, hc, hd] = w.corners, m = w.triangles ?? 3;
        if (w.diagonal === 'ad') return v >= u ? (m & 1 ? ha + (hc - ha) * v + (hd - hc) * u : -Infinity) : (m & 2 ? ha + (hb - ha) * u + (hd - hb) * v : -Infinity);
        return u + v <= 1 ? (m & 1 ? ha + (hb - ha) * u + (hc - ha) * v : -Infinity) : (m & 2 ? hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v) : -Infinity);
      };
      for (const w of water) {
        const s = surf(w);
        if (p.y <= s && p.y >= w.bounds[0][1] - 0.5) return s - 1.02;
      }
      return null;
    };
    const steep = (p) => { if (opts.slopes === false || !CW.footing) return false; const f = CW.footing(p.x, p.y, p.z, 0.3, 0.3); return !!f && f.steep; };
    const DOWN = new V(0, -1, 0), bankFrom = new V(), bank = { hit: false, point: new V(), normal: new V(), distance: 0 };
    // Drops: she may step off a ledge and fall as long as she lands slower than her fall damage speed (opts.maxFall,
    // default Rynn's "Fall Start Dmg Speed"), with the level's own gravity (original Level Properties).
    const of = e.onFootMode;
    const G = opts.gravity ?? of.levelGravity ?? of.balance?.gravity?.value ?? 11.72;
    const maxFall = opts.maxFall ?? of.balance?.fallDamageSpeed?.value ?? 12.4;
    const JUMP = opts.jumpVelocity ?? of.balance?.jumpVelocity?.value ?? 5.47;
    const RUN = opts.runSpeed ?? of.balance?.runSpeed?.value ?? 4.4;
    const settle = (p) => {
      const v = new V(0, 0, 0);
      for (let i = 0; i < 240; i++) {
        v.y -= G * dt; p.addScaledVector(v, dt);
        if (-v.y > maxFall) return false; // would land hurt (or worse): not a route
        CW.resolveCapsule(p, v, 0.35, H, MAX_STEP, i > 0 && res.grounded, res);
        const sy = swimY(p);
        if (sy !== null && p.y <= sy) {
          // Shallow water: where the bottom is higher than her floating height she wades on it instead.
          bank.hit = false; CW.raycast(bankFrom.set(p.x, sy + H, p.z), DOWN, H, bank);
          if (bank.hit && bank.point.y > sy) { p.y = bank.point.y; p.swim = false; return true; }
          p.y = sy; p.swim = true; return true;
        }
        if (res.grounded && i > 2) { p.swim = false; return true; }
        if (p.y < box[0][1] - 5) return false;
      }
      return res.grounded;
    };
    // Debug: opts.debug = [x, z] lists why each step from the node nearest that point was refused.
    const dbgLog = [];
    const dbg = (why, p, q) => { if (opts.debug && Math.hypot(p.x - opts.debug[0], p.z - opts.debug[1]) < step * 0.6) dbgLog.push([why, +q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)]); };
    const UP = new V(0, 1, 0), seg = new V(), headAt = new V(), up = { hit: false, point: new V(), normal: new V(), distance: 0 };
    const start = new V(...opts.start);
    if (!settle(start)) return { error: 'start is not on ground' };
    const key = (p) => `${Math.round(p.x / step)},${Math.round(p.z / step)},${Math.round(p.y / 1.2)}`;
    const seen = new Map([[key(start), start.clone()]]);
    const parent = new Map();
    const queue = [start.clone()];
    let n = 0, yieldAt = performance.now();
    let head = 0;
    // Stop as soon as every target has a visited cell next to it (opts.untilReached, default on): the search is
    // breadth-first, so that route is already the shortest found; flooding the rest of the box only costs time.
    const tlist = Object.values(opts.targets ?? {});
    const hit = tlist.map(() => false);
    const untilReached = opts.untilReached ?? true;
    const near = opts.near ?? 1.5; // how near counts as there; less (0.6) where a thin wall stands between start and goal
    while (head < queue.length && seen.size < maxNodes) {
      const p = queue[head++];
      if (untilReached && tlist.length) {
        for (let i = 0; i < tlist.length; i++) {
          const t = tlist[i];
          if (!hit[i] && Math.hypot(p.x - t[0], p.z - t[2]) + Math.abs(p.y - t[1]) * 0.5 < near) hit[i] = true;
        }
        if (hit.every(Boolean)) break;
      }
      let edge = false;
      const blockedDirs = []; // blocked by a rim or wall: jump that way too (onto a rim, a dais, a step too high to walk)
      for (const [dx, dz] of DIRS) {
        const q = p.clone(), v = new V(dx * speed, 0, dz * speed);
        let ok = true, grounded = true;
        const frames = Math.ceil(step / speed / dt);
        for (let i = 0; i < frames; i++) {
          v.x = dx * speed; v.z = dz * speed; v.y -= G * dt;
          q.addScaledVector(v, dt);
          CW.resolveCapsule(q, v, 0.35, H, MAX_STEP, grounded, res);
          grounded = res.grounded;
        }
        if (!settle(q)) ok = false;
        // Too steep to stand on (CollisionWorld.footing, 25 Dec 2026): up to it is a wall, down it she slides and only goes lower.
        q.slide = ok && !q.swim && steep(q);
        if (ok && ((q.slide && q.y > p.y - 0.02) || (p.slide && q.y > p.y - 0.02 && !q.swim && q.slide))) { dbg('steep', p, q); continue; }
        if (!ok) { edge = true; dbg('nosettle', p, q); continue; }
        // Headroom: the capsule can be pushed into a wedge lower than Rynn (a slope under a ceiling); she cannot stand there.
        up.hit = false; CW.raycast(headAt.set(q.x, q.y + 0.1, q.z), UP, H - 0.1, up);
        if (up.hit) { dbg('headroom', p, q); continue; }
        // No popping through a floor or wall: the line from her waist before the step to her waist after it is clear.
        // Swimming up to the surface: the horizontal part at her old height, then straight up to where she floats.
        const rise = q.swim && q.y > p.y + 0.3;
        seg.set(q.x - p.x, rise ? 0 : q.y - p.y, q.z - p.z); const segLen = seg.length();
        if (segLen > 1e-3) {
          up.hit = false; CW.raycast(headAt.set(p.x, p.y + 0.9, p.z), seg.normalize(), segLen, up);
          if (up.hit) { dbg('passthrough', p, q); continue; }
        }
        if (rise) {
          up.hit = false; CW.raycast(headAt.set(q.x, p.y + 0.9, q.z), UP, q.y - p.y, up);
          if (up.hit) { dbg('rise', p, q); continue; }
        }
        if (Math.hypot(q.x - p.x, q.z - p.z) < step * 0.5) { blockedDirs.push([dx, dz]); dbg('blocked', p, q); continue; } // blocked
        if (q.x < box[0][0] || q.x > box[1][0] || q.z < box[0][2] || q.z > box[1][2] || q.y < box[0][1] || q.y > box[1][1]) { dbg('box', p, q); continue; }
        const k = key(q);
        if (!seen.has(k)) { const c = q.clone(); c.swim = q.swim; c.slide = q.slide; seen.set(k, c); parent.set(k, key(p)); queue.push(c); }
      }
      // Running jumps from a ledge edge (opts.jumps !== false): take-off speed and gravity as the game's own values
      // (balance jumpVelocity, the level's gravity), run speed forward, the capsule each frame; a landing counts when
      // she lands below her fall damage speed and stands there with headroom.
      if ((edge || blockedDirs.length) && !p.swim && !p.slide && opts.jumps !== false) {
        for (const [dx, dz] of edge ? DIRS : blockedDirs) {
          const q = p.clone(), v = new V(dx * RUN, JUMP, dz * RUN);
          let landed = false, fast = false;
          for (let i = 0; i < 180; i++) {
            v.x = dx * RUN; v.z = dz * RUN; v.y -= G * dt;
            const vyBefore = v.y;
            q.addScaledVector(v, dt);
            CW.resolveCapsule(q, v, 0.35, H, MAX_STEP, false, res);
            if (res.grounded && vyBefore < 0 && i > 3) { landed = true; fast = -vyBefore > maxFall; break; }
            if (q.y < p.y - 30) break;
          }
          if (landed && steep(q)) { q.slide = true; if (q.y > p.y - 0.3) continue; }
          if (!landed || fast) { dbg(fast ? 'jumpfast' : 'jumpnoland', p, q); continue; }
          if (Math.hypot(q.x - p.x, q.z - p.z) < 1.2 && Math.abs(q.y - p.y) < 0.3) continue; // landed back on the same ledge
          up.hit = false; CW.raycast(headAt.set(q.x, q.y + 0.1, q.z), UP, H - 0.1, up);
          if (up.hit) { dbg('jumphead', p, q); continue; }
          if (q.x < box[0][0] || q.x > box[1][0] || q.z < box[0][2] || q.z > box[1][2] || q.y < box[0][1] || q.y > box[1][1]) continue;
          const k = key(q);
          if (!seen.has(k)) { const c = q.clone(); c.swim = false; c.jump = true; c.slide = q.slide; seen.set(k, c); parent.set(k, key(p)); queue.push(c); }
        }
      }
      if (++n % 400 === 0) window.__reachWalkProgress = n;
      if (performance.now() - yieldAt > 30) { await new Promise((r) => setTimeout(r, 0)); yieldAt = performance.now(); }
    }
    cells = [...seen.values()];
    const out = { nodes: seen.size, frontierCut: head < queue.length, reached: {}, debug: opts.debug ? dbgLog : undefined };
    for (const [name, t] of Object.entries(opts.targets ?? {})) {
      let best = null, bd = Infinity;
      for (const c of cells) {
        const d = Math.hypot(c.x - t[0], c.z - t[2]) + Math.abs(c.y - t[1]) * 0.5;
        if (d < bd) { bd = d; best = c; }
      }
      // The walked route to it, thinned to a point every ~4 m (follow it with real input to confirm).
      const route = [];
      for (let k = best ? key(best) : null, i = 0; k && i < 5000; k = parent.get(k), i++) route.push(seen.get(k));
      route.reverse();
      const thin = route.filter((c, i) => i === 0 || i === route.length - 1 || i % Math.max(1, Math.round((opts.thin ?? 4) / step)) === 0)
        .map((c) => c.toArray().map((x) => +x.toFixed(2)));
      const swims = route.some((c) => c.swim);
      const jumps = route.filter((c) => c.jump).map((c) => c.toArray().map((x) => +x.toFixed(2)));
      out.reached[name] = { reached: bd < near, nearest: best ? best.toArray().map((x) => +x.toFixed(2)) : null, dist: +bd.toFixed(2), route: thin, swims, jumps };
    }
    window.__reachWalkOut = out;
    return out;
  };
  window.__reachWalkCells = () => cells.map((c) => c.toArray().map((x) => +x.toFixed(2)));
})();

// Walk Rynn to a point with real input (W held, facing steered toward it every frame), as a player would.
//   await __walkTo([x, y, z], timeoutMs) -> { end: [x, y, z], dist, stuck }
// "stuck": no progress for 1.5 s. Follow a __reachWalk route with it to prove the route by hand.
// Turn with the mouse as a player does (owner, 23 Dec 2026: "can you also move camera and rynn with it?"): real
// mousemove events with movementX, as with the mouse captured after a click into the game (the test marks the pointer
// captured; it cannot click for itself). The input turns the camera and the camera turns Rynn (original controls).
// The camera follows the mouse in the render step only, so this needs a visible page; a hidden page (&bgtick) gets the
// facing set directly, and the result says so (turnedBy: 'set').
const MOUSE_SENS = 0.0028; // OnFootMode MOUSE_SENSITIVITY
window.__mouseTurnStep = (yaw, maxPx = 45) => {
  const e = window.__engine, of = e.onFootMode;
  if (document.hidden) { of.facingYaw = yaw; of.cameraYaw = yaw; return 'set'; }
  e.input.pointerLocked = true;
  let d = yaw - of.cameraYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  const px = Math.max(-maxPx, Math.min(maxPx, Math.round(-d / MOUSE_SENS)));
  if (px) window.dispatchEvent(new MouseEvent('mousemove', { movementX: px, movementY: 0 }));
  return 'mouse';
};
window.__mouseTurnTo = async (yaw, ms = 1500) => {
  const of = window.__engine.onFootMode, t0 = performance.now();
  let how = 'mouse';
  while (performance.now() - t0 < ms) {
    const d = Math.atan2(Math.sin(yaw - of.cameraYaw), Math.cos(yaw - of.cameraYaw));
    if (Math.abs(d) < 0.03) break;
    how = window.__mouseTurnStep(yaw);
    if (how === 'set') break;
    await new Promise((r) => requestAnimationFrame(() => r()));
  }
  return how;
};
window.__walkTo = async (t, timeout = 6000) => {
  const e = window.__engine, of = e.onFootMode;
  const flat = () => Math.hypot(of.feetPos.x - t[0], of.feetPos.z - t[2]);
  let best = flat(), bestAt = performance.now(), stuck = false, turnedBy = 'mouse';
  const t0 = performance.now();
  e.input.pressVirtualKey('KeyW');
  let space = false;
  try {
    while (flat() > 0.5 && performance.now() - t0 < timeout) {
      const yaw = Math.atan2(-(t[0] - of.feetPos.x), -(t[2] - of.feetPos.z));
      turnedBy = window.__mouseTurnStep(yaw);
      // In water a player holds Space to stay at the surface (and climb out where the bank is low enough).
      if (of.swimming && !space) { e.input.pressVirtualKey('Space'); space = true; }
      else if (!of.swimming && space) { e.input.releaseVirtualKey('Space'); space = false; }
      // A background tab (a parallel run, &bgtick) gets no animation frames: wait one game step by timer there.
      await new Promise((r) => (document.hidden ? setTimeout(r, 16) : requestAnimationFrame(() => r())));
      const d = flat();
      if (d < best - 0.05) { best = d; bestAt = performance.now(); }
      else if (performance.now() - bestAt > 1500) { stuck = true; break; }
    }
  } finally {
    e.input.releaseVirtualKey('KeyW');
    if (space) e.input.releaseVirtualKey('Space');
  }
  await new Promise((r) => setTimeout(r, 150));
  return { end: of.feetPos.toArray().map((x) => +x.toFixed(2)), dist: +flat().toFixed(2), stuck, turnedBy };
};
