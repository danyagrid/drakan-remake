// Use-through-walls and enemy pop-in scans (testing guide rules; A13 / A17). Reads the game, changes nothing but Rynn's
// place. Load like probe.js (README.md) on a fresh `&cheats&god&bgtick` page with the opening scenes skipped.
//
//   __reachScan({ radii, angles })   -> window.__reachOut, poll window.__reachDone
//     Every lever and uncollected pickup: Rynn stands at each spot of rings around it (on the ground there), facing
//     it; the engine's prompt is compared with a clear line from her chest to the object.
//       throughWall: prompt for this object while the chest line is blocked (A17);
//       missing:     clear line within 1.4 m and no prompt at all (another object's prompt does not count);
//       unusable:    a pickup with no prompt from any spot 0.6-1 m away;
//       enclosed:    pickups inside an unbroken barrel or jug (no prompt until it is broken; not scanned).
//   __leverSides()                    -> per lever: spots where it can be used although she would have to walk a long way
//     round to stand at it (another room, floor or side of a gate). Gates and doors count as they are now.
//   __popinScan({ maxDist })          -> returns the list (also window.__popinOut)
//     Every creature trigger and each dormant enemy it wakes: a clear line from eye height in the trigger to the
//     enemy's chest means it appears in plain sight of someone standing there.
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const three = async () => import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => /deps\/three\.js/.test(n)));

  // A clear line from a to b in the collision world (stops 0.25 m short of b: the object's own collision).
  const clearLine = (cw, V, a, b, hit) => {
    const dir = new V().subVectors(b, a);
    const d = dir.length();
    if (d < 0.3) return true;
    dir.divideScalar(d);
    cw.raycast(a, dir, d - 0.25, hit);
    return !hit.hit;
  };

  // A clear line from a to the middle of an object: nothing solid before the line enters the object's own box.
  const clearToBox = (cw, THREE, a, box, hit) => {
    const V = THREE.Vector3, c = box.getCenter(new V()), dir = new V().subVectors(c, a);
    const d = dir.length();
    if (d < 1e-3) return true;
    dir.divideScalar(d);
    const at = new THREE.Ray(a, dir).intersectBox(box, new V());
    const entry = at ? at.distanceTo(a) : d;
    if (entry < 0.05) return true;
    cw.raycast(a, dir, entry, hit);
    return !hit.hit || hit.distance >= entry - 0.05;
  };

  window.__reachScan = async (opts = {}) => {
    const e = window.__engine, IS = e.interactableSystem, of = e.onFootMode, cw = e.collisionWorld;
    const THREE = await three(), V = THREE.Vector3;
    const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
    const radii = opts.radii || [0.6, 0.8, 1.0, 1.4, 1.8, 2.2];
    const angles = opts.angles || 8;
    const out = { throughWall: [], missing: [], unusable: [], enclosed: [], objects: 0, spots: 0 };
    window.__reachOut = out; window.__reachDone = false;
    const objs = [
      ...IS.levers.map((l) => ({ id: l.id, kind: 'lever', root: l.root })),
      ...IS.pickups.filter((p) => !p.collected && p.root.visible).map((p) => ({ id: p.id, kind: 'pickup', root: p.root })),
    ].filter((o) => {
      if (o.kind === 'pickup' && IS.insideIntactProp && IS.insideIntactProp(o.root)) { out.enclosed.push(o.id); return false; }
      return true;
    });
    const step = async () => { const g0 = e.elapsedSec; for (let i = 0; i < 40 && e.elapsedSec - g0 < 0.06; i++) await sleep(15); };
    for (const o of objs) {
      out.objects += 1;
      // Aim at the middle of the object's box: origins sit at floor level, inside the lever's own base.
      const bx = new THREE.Box3().setFromObject(o.root);
      const c = bx.isEmpty() ? o.root.getWorldPosition(new V()) : bx.getCenter(new V());
      const floorY = bx.isEmpty() ? c.y : bx.min.y;
      let closeOk = false;
      for (const r of radii) {
        for (let k = 0; k < angles; k++) {
          const ang = (k / angles) * Math.PI * 2;
          const sx = c.x + Math.sin(ang) * r, sz = c.z + Math.cos(ang) * r;
          // The floor at the spot: from level with the object down to 1.7 m below it (a potion on a table or shelf), cast
          // from just above the object so a hut roof is not read as the floor; no wall tops.
          cw.raycast(new V(sx, floorY + 0.6, sz), new V(0, -1, 0), 2.3, hit);
          if (!hit.hit || hit.point.y > floorY + 0.5 || hit.normal.y < 0.6) continue;
          const gy = hit.point.y;
          const yaw = Math.atan2(-(c.x - sx), -(c.z - sz));
          of.placeAtSpawn({ position: [sx, gy + 0.05, sz], rotationY: yaw });
          of.facingYaw = of.cameraYaw = yaw;
          await step(); await step();
          const f = of.feetPos;
          if (Math.hypot(f.x - sx, f.z - sz) > 0.25) continue; // pushed out: the spot is inside something
          out.spots += 1;
          const chest = new V(f.x, f.y + 1.2, f.z);
          const clear = (!bx.isEmpty() ? clearToBox(cw, THREE, chest, bx, hit) : clearLine(cw, V, chest, c, hit)) ||
            (o.kind === 'pickup' && (!bx.isEmpty() ? clearToBox(cw, THREE, new V(f.x, f.y + 0.5, f.z), bx, hit) : clearLine(cw, V, new V(f.x, f.y + 0.5, f.z), c, hit)));
          const ps = IS.getPromptState();
          const mine = ps.visible && ps.targetId === o.id;
          const d = Math.hypot(f.x - c.x, f.z - c.z);
          if (mine && !clear) out.throughWall.push(`${o.id} r${r} a${k}`);
          if (!ps.visible && clear && d <= 1.4) out.missing.push(`${o.id} r${r} a${k}`);
          if (mine && r <= 1.0) closeOk = true;
        }
      }
      if (o.kind === 'pickup' && !closeOk) out.unusable.push(o.id);
    }
    window.__reachDone = true;
    return out;
  };

  // The game's own rule (older builds have only the general one).
  const usableFrom = (p, root) => { const IS = window.__engine.interactableSystem; return IS.canReachLever ? IS.canReachLever(p, root) : IS.canReach(p, root, false); };

  window.__leverSides = () => {
    const e = window.__engine, IS = e.interactableSystem, cw = e.collisionWorld, V = e._playerPos.constructor;
    const hit = { hit: false, distance: 0, point: new V(), normal: new V() }, S = 0.25, N = 22;
    const ray = (o, d, len) => { cw.raycast(o, d, len, hit); return hit.hit; };
    const out = {};
    for (const l of IS.levers) {
      const c = l.root.getWorldPosition(new V()), nodes = new Map(), key = (i, j, k) => `${i},${j},${k}`;
      for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
        let top = c.y + 3.6, k = 0; // every floor from 2.6 m above to 3 m below the lever
        while (top > c.y - 3 && k < 6) {
          if (!ray(new V(c.x + i * S, top, c.z + j * S), new V(0, -1, 0), top - c.y + 3)) break;
          const y = hit.point.y;
          if (hit.normal.y > 0.6 && !ray(new V(c.x + i * S, y + 0.1, c.z + j * S), new V(0, 1, 0), 1.5)) nodes.set(key(i, j, k), { i, j, k, y, walk: Infinity });
          top = y - 0.05; k += 1;
        }
      }
      const at = (n, h) => new V(c.x + n.i * S, n.y + h, c.z + n.j * S);
      const open = (a, b) => {
        if (Math.abs(a.y - b.y) > 0.5) return false;
        return [0.6, 1.2].every((h) => { const p = at(a, h), d = at(b, h).sub(p), len = d.length(); return !ray(p, d.divideScalar(len), len); });
      };
      // Walking distance from the lever itself (spots within 0.8 m with a clear line at chest height).
      const queue = [];
      for (const n of nodes.values()) {
        const d = Math.hypot(n.i, n.j) * S;
        if (d < 0.8 && d > 0.2 && Math.abs(n.y - c.y) < 0.6 && IS.canReach(at(n, 0), l.root, false)) { n.walk = d; queue.push(n); }
      }
      while (queue.length) {
        queue.sort((a, b) => a.walk - b.walk);
        const n = queue.shift();
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) for (let k = 0; k < 6; k++) {
          const m = nodes.get(key(n.i + di, n.j + dj, k)), w = n.walk + Math.hypot(di, dj) * S;
          if (m && w < m.walk - 1e-6 && open(n, m)) { m.walk = w; queue.push(m); }
        }
      }
      const wrong = []; let usable = 0;
      for (const n of nodes.values()) {
        const d = Math.hypot(n.i, n.j) * S;
        if (d < 0.3 || d > 2.65 || Math.abs(n.y - c.y) > 2.4 || !(IS.canReachLever ? IS.canReachLever(at(n, 0), l.root) : IS.canReach(at(n, 0), l.root, false))) continue;
        usable += 1;
        if (n.walk > d + 2) wrong.push({ x: +(c.x + n.i * S).toFixed(2), y: +n.y.toFixed(2), z: +(c.z + n.j * S).toFixed(2), away: +d.toFixed(2), up: +(n.y - c.y).toFixed(2), walk: Number.isFinite(n.walk) ? +n.walk.toFixed(1) : 'no way' });
      }
      out[l.id] = { usable, wrongSide: wrong.length, examples: wrong.filter((_, q) => q % Math.max(1, Math.floor(wrong.length / 5)) === 0).slice(0, 5) };
    }
    return out;
  };

  window.__popinScan = async (opts = {}) => {
    const e = window.__engine, cw = e.collisionWorld, THREE = await three(), V = THREE.Vector3;
    const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
    const maxDist = opts.maxDist || 80;
    const ents = e.worldManager.getSpawnedEntities();
    const byId = new Map(ents.map((x) => [x.def.id, x]));
    const out = [];
    let pairs = 0;
    // Where Rynn first touches the trigger: its box outline on the ground (every ~1.5 m), or the circle of an old bundle.
    const entryEyes = (t) => {
      const tp = t.def.position, b = t.def.params.box, pts = [];
      if (b) {
        const [h0, h1] = b.half, [a0, a1] = b.axes, c = b.center;
        const n0 = Math.max(1, Math.round((2 * h0) / 1.5)), n1 = Math.max(1, Math.round((2 * h1) / 1.5));
        const at = (u, v) => [c[0] + a0[0] * u + a1[0] * v, c[2] + a0[1] * u + a1[1] * v];
        for (let i = 0; i <= n0; i++) { const u = -h0 + (2 * h0 * i) / n0; pts.push(at(u, -h1), at(u, h1)); }
        for (let i = 1; i < n1; i++) { const v = -h1 + (2 * h1 * i) / n1; pts.push(at(-h0, v), at(h0, v)); }
      } else {
        const r = t.def.params.radius || 3;
        for (let k = 0; k < 16; k++) pts.push([tp[0] + Math.sin(k / 16 * Math.PI * 2) * r, tp[2] + Math.cos(k / 16 * Math.PI * 2) * r]);
      }
      const eyes = [];
      for (const [x, z] of pts) {
        cw.raycast(new V(x, tp[1] + 3, z), new V(0, -1, 0), 8, hit);
        if (hit.hit && hit.normal.y > 0.6) eyes.push(new V(x, hit.point.y + 1.6, z));
      }
      return eyes;
    };
    for (const t of ents.filter((x) => x.def.type === 'trigger' && x.def.params.event === 'creature')) {
      const eyes = entryEyes(t);
      for (const id of t.def.params.targets || []) {
        const en = byId.get(id);
        if (!en || en.def.params.dormant !== true) continue;
        pairs += 1;
        const p = en.def.position, chest = new V(p[0], p[1] + 1.0, p[2]);
        let seen = 0, near = Infinity;
        for (const eye of eyes) {
          const d = eye.distanceTo(chest);
          if (d <= maxDist && clearLine(cw, V, eye, chest, hit)) { seen += 1; near = Math.min(near, d); }
        }
        // In sight from at least half of the places she can step in from: it appears in front of her.
        if (eyes.length && seen / eyes.length >= 0.5) {
          out.push(`${id} seen from ${t.def.id}: ${seen}/${eyes.length} entry points, nearest ${near.toFixed(1)} m (message ${t.def.params.message})`);
        }
      }
    }
    window.__popinOut = { pairs, inSight: out };
    return window.__popinOut;
  };
})();
