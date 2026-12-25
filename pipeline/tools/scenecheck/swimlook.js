// Swimming where she looks: way against look, speed, tilt, and that nothing throws her out of the water. __boot('moves','swimlook'), await __swimLook()
window.__swimLook = async () => {
  const e = window.__engine, o = e.onFootMode, V = e._playerPos.constructor, R = __mv(), rows = [], bad = [];
  try {
    // Open water: ground 9 to 20 m below the surface and nothing in the way 9 m round (the volumes reach below the sea floor).
    const W = e.collisionWorld, ray = (p, d, far) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(p, d, far, h); return h.hit ? h.distance : null; };
    let mid = null, depth = 0;
    for (const v of e.worldManager.activeLevel?.waterVolumes ?? []) {
      const lo = v.bounds.min ?? new V(...v.bounds[0]), hi = v.bounds.max ?? new V(...v.bounds[1]);
      for (let x = lo.x + 2; x < hi.x && !mid; x += 16) for (let z = lo.z + 2; z < hi.z && !mid; z += 16) {
        const g = ray(new V(x, v.surfaceY + 0.2, z), new V(0, -1, 0), 200); if (g === null || g < 9 || g > 20) continue;
        const c = new V(x, v.surfaceY - g / 2, z); let free = true;
        for (let k = 0; k < 12 && free; k++) for (const up of [-1, 0, 1]) { const d = new V(Math.cos(k * Math.PI / 6), up, Math.sin(k * Math.PI / 6)).normalize(); if (ray(c, d, 9) !== null && up >= 0) free = false; }
        for (let k = 0; k < 8 && free; k++) { const f = ray(new V(x + 10 * Math.cos(k * Math.PI / 4), v.surfaceY + 0.2, z + 10 * Math.sin(k * Math.PI / 4)), new V(0, -1, 0), 200); if (f === null) free = false; } // not at the edge of the map
        if (free) { mid = c; depth = g; }
      }
      if (mid) break;
    }
    if (!mid) return { skipped: 'no open deep water' };
    for (const deg of [-60, -45, -20, 0, 20, 45, 60]) for (const yaw of [0, 1.6, 3.1]) {
      R.put(mid, yaw); o.feetPos.copy(mid); o.feetPos.y = mid.y + (deg < 0 ? depth / 2 - 2.6 : deg > 0 ? 1 - depth / 2 : -0.8); o.velocity.set(0, 0, 0); R.step(0.1); o.cameraPitch = -deg * Math.PI / 180; o.cameraYaw = yaw; R.down('KeyW'); R.step(0.7);
      const a = o.feetPos.clone(); R.step(0.45); const w = o.feetPos.clone().sub(a), len = w.length(); R.up();
      const got = Math.asin(Math.max(-1, Math.min(1, w.y / Math.max(1e-3, len)))) * 57.3;
      rows.push([deg, yaw, +got.toFixed(1), +(len / 0.45).toFixed(2), +(o.swimPitch * 57.3).toFixed(1), o.isSwimming()]);
      if (!o.isSwimming()) bad.push([deg, yaw, 'not swimming']); else if (Math.abs(got - deg) > 6 && len > 0.7) bad.push([deg, yaw, 'way off the look', got]); else if (len <= 0.7) bad.push([deg, yaw, 'hardly moved', len]);
    }
    return { depth, mid: mid.toArray(), rows, bad };
  } finally { R.end(); }
};
