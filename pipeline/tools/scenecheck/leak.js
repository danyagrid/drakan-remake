// Wall-leak scan (A15, convex corners): does anyone pass THROUGH level geometry? Universal: no names, ids or places.
// Rynn is placed on floor spots next to walls (found by rays) and walks with the real W key at several angles into
// the wall, sliding along it and around corners. Every frame her position is logged, and so is every creature's
// within 30 m. Each step from one frame to the next is then cast as a ray at knee and chest height: a ray that hits
// level collision inside the step means the body crossed a wall in that frame (a leak). Sliding along a wall or around
// a corner never crosses one, so it is not flagged.
// Load like probe.js (README.md) on a fresh `&cheats&god&bgtick` page with the opening scenes skipped, then:
//   __leakScan({ spots: 60, angles: [-60, -30, 0, 30, 60], seconds: 1.6, seed: 1, near: [x, y, z], radius: 25 })
//   poll window.__leakDone; result in window.__leakOut = { walks, steps, leaks: [...] }
// `near` + `radius` focus the spots on one area (for example a room the owner named); without them, spots are spread
// over the whole level. Reads the game; changes nothing but Rynn's place.
(() => {
  window.__leakScan = async (opts = {}) => {
    const e = window.__engine, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const V = e.rendererManager.camera.position.constructor;
    const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
    const spots = opts.spots || 60, angles = opts.angles || [-60, -30, 0, 30, 60], seconds = opts.seconds || 1.6;
    let seed = opts.seed || 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
    const cw = e.collisionWorld;
    const out = { walks: 0, steps: 0, leaks: [], spotsUsed: 0 };
    window.__leakOut = out; window.__leakDone = false;

    // Level extent from the world collision bounds (fallback: 400 m around Rynn).
    const p0 = e._playerPos.clone();
    const R = opts.radius || 200;
    const centre = opts.near ? new V(...opts.near) : p0;

    // A spot: floor under a random point, with a wall within 3 m in some direction at chest height.
    const findSpot = () => {
      for (let tries = 0; tries < 60; tries++) {
        const x = centre.x + (rnd() * 2 - 1) * R, z = centre.z + (rnd() * 2 - 1) * R;
        cw.raycast(new V(x, centre.y + 80, z), new V(0, -1, 0), 200, hit);
        if (!hit.hit || hit.normal.y < 0.7) continue;
        const floor = hit.point.clone();
        // Not under a roof that is too low to stand in.
        cw.raycast(new V(floor.x, floor.y + 0.1, floor.z), new V(0, 1, 0), 2.2, hit);
        if (hit.hit) continue;
        const chest = new V(floor.x, floor.y + 1.0, floor.z);
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2, d = new V(Math.sin(a), 0, Math.cos(a));
          cw.raycast(chest, d, 3, hit);
          if (hit.hit && hit.distance > 0.7 && Math.abs(hit.normal.y) < 0.5) return { floor, wallDir: d.clone(), wallDist: hit.distance };
        }
      }
      return null;
    };

    const crosses = (a, b) => {
      for (const h of [0.4, 1.0]) {
        const from = new V(a.x, a.y + h, a.z), to = new V(b.x, b.y + h, b.z);
        const d = to.clone().sub(from), len = d.length();
        if (len < 1e-4 || len > 3) continue; // > 3 m in one frame is a teleport (placement), not a walk
        cw.raycast(from, d.normalize(), len, hit);
        if (hit.hit && hit.distance < len - 0.02 && Math.abs(hit.normal.y) < 0.5) return { h, at: hit.point.clone(), step: len };
      }
      return null;
    };
    const fmt = (p) => [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)];

    for (let s = 0; s < spots; s++) {
      const spot = findSpot();
      if (!spot) continue;
      out.spotsUsed++;
      for (const deg of angles) {
        const base = Math.atan2(spot.wallDir.x, spot.wallDir.z) + (deg * Math.PI) / 180;
        e.onFootMode.placeAtSpawn({ position: [spot.floor.x, spot.floor.y, spot.floor.z], rotationY: base + Math.PI }); // forward is -Z
        await sleep(200);
        const trace = [e._playerPos.clone()];
        const enemyTrace = new Map();
        key('keydown', 'KeyW');
        const t0 = performance.now();
        while (performance.now() - t0 < seconds * 1000) {
          await new Promise((r) => requestAnimationFrame(r));
          trace.push(e._playerPos.clone());
          for (const en of e.enemyManager.getEnemies()) {
            const p = en.position || (en.root && en.root.position);
            if (!p || en.hp <= 0 || en.state === 'dead' || p.distanceTo(trace[trace.length - 1]) > 30) continue;
            if (!enemyTrace.has(en)) enemyTrace.set(en, []);
            enemyTrace.get(en).push(p.clone());
          }
        }
        key('keyup', 'KeyW');
        out.walks++;
        const check = (who, tr) => {
          for (let i = 1; i < tr.length; i++) {
            out.steps++;
            const c = crosses(tr[i - 1], tr[i]);
            if (c) { out.leaks.push({ who, from: fmt(tr[i - 1]), to: fmt(tr[i]), wallAt: fmt(c.at), height: c.h, stepM: +c.step.toFixed(3) }); return; }
          }
        };
        check('Rynn', trace);
        for (const [en, tr] of enemyTrace) check(en.id, tr);
      }
    }
    window.__leakDone = true;
    return out;
  };
})();
