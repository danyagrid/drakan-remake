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
