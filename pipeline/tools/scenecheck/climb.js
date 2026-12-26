// Can she get up where she should not? Runs and jumps at everything solid around open ground, straight and slanting, for some
// seconds, and lists where she ends (or stands for a moment) more than `min` m above her start by going AT a steep thing. Needs moves.js.
//   await __climb({ spots: 40, secs: 5, min: 1.7, box?: metres round her, wall: 0.35 = only at sides steeper than 70 degrees }) -> { tried, up: [[gain, start, end, yaw, what stands there, clips]] }
window.__climb = async (o = {}) => {
  const e = window.__engine, W = e.collisionWorld, R = __mv(), P = R.P, V = P.feetPos.constructor, out = [], sl = () => new Promise((r) => setTimeout(r, 0));
  e.fixedUpdate = () => {}; const real = e.render; e.render = () => {}; e.setPaused(true);
  const ray = (x, y, z, dx, dy, dz, far) => { const h = { hit: false, distance: 0, point: new V(), normal: new V() }; W.raycast(new V(x, y, z), new V(dx, dy, dz), far, h); return h; };
  // places on open ground with something solid 1-4 m away
  const seeds = o.at ?? e.worldManager.getSpawnedEntities().filter((s) => !/light/.test(s.def.type)).map((s) => s.def.position), used = new Set(), spots = [];
  for (const s of seeds) for (let a = 0; a < 8; a++) for (const d of o.at ? [1.5, 3] : [3, 7, 12]) {
    const x = s[0] + Math.sin(a * Math.PI / 4) * d, z = s[2] + Math.cos(a * Math.PI / 4) * d, key = Math.round(x / 3) + ',' + Math.round(z / 3); if (used.has(key)) continue; used.add(key);
    const g = ray(x, s[1] + 2, z, 0, -1, 0, 6); if (!g.hit || g.normal.y < .8 || e.worldManager.isPointUnderwater(x, g.point.y + .3, z)) continue; const y = g.point.y;
    for (let k = 0; k < 12; k++) { const dx = -Math.sin(k * Math.PI / 6), dz = -Math.cos(k * Math.PI / 6), w = ray(x, y + 1, z, dx, 0, dz, 4); if (w.hit && w.distance > .8 && w.normal.y < (o.wall ?? .8)) { spots.push([x, y, z, k * Math.PI / 6 ]); } }
  }
  const pick = []; const n = Math.min(o.spots ?? 40, spots.length); const off = o.from ?? 0; for (let i = 0; i < n; i++) pick.push(spots[(off + Math.floor(i * spots.length / n)) % spots.length]);
  try {
    for (const [x, y, z, yaw] of pick) for (const slant of o.slants ?? [0, .5]) {
      R.put(new V(x, y, z), yaw + slant); const y0 = P.feetPos.y; if (Math.abs(y0 - y) > .4) continue; let stand = 0, best = null; const way = [];
      R.down('KeyW'); let t = 0; const each = () => { t++; const g = P.grounded, h = P.feetPos.y - y0; if (t % 6 === 0) way.push([+(t / 60).toFixed(1), +P.feetPos.x.toFixed(2), +P.feetPos.y.toFixed(2), +P.feetPos.z.toFixed(2), g ? 1 : 0, P.slideState ? 1 : 0]); if (g && h > (o.min ?? 1.7)) { stand++; if (!best || h > best[0]) best = [h, P.feetPos.clone()]; } };
      for (let i = 0; i < (o.secs ?? 5) * 2; i++) { R.step(.44, each); R.down('Space'); R.step(.06, each); R.up('Space'); }
      if (stand > 5) { const b = best[1], under = ray(b.x, b.y + .3, b.z, 0, -1, 0, 1.5); // was it a walk up a normal way? highest single rise within one second
        let rise = 0, at = null; for (let i = 0; i < way.length; i++) for (let j = i + 1; j < way.length && way[j][0] - way[i][0] <= 1.2; j++) if (way[i][4] && way[j][4] && way[j][2] - way[i][2] > rise) { rise = way[j][2] - way[i][2]; at = way.slice(i, j + 1); }
        // The steepest stretch she really got up: at least 1.2 m higher, standing at both ends (owner, 26 Dec 2026: "you can still climb 80 degree sides on ruins").
        let steep = 0, up = null; for (let i = 0; i < way.length; i++) if (way[i][4]) for (let j = i + 1; j < way.length && j < i + 25; j++) { const h = way[j][2] - way[i][2]; if (!way[j][4] || h < 1.2) continue; const deg = Math.atan2(h, Math.hypot(way[j][1] - way[i][1], way[j][3] - way[i][3])) * 57.3; if (deg > steep) { steep = deg; up = [way[i], way[j]].map((w) => w.slice(1, 4)); } }
        out.push({ steep: Math.round(steep), up, gain: +best[0].toFixed(2), rise: +rise.toFixed(2), start: [x, y, z].map((v) => +v.toFixed(1)), end: b.toArray().map((v) => +v.toFixed(1)), yaw: +(yaw + slant).toFixed(2), ny: under.hit ? +under.normal.y.toFixed(2) : null, at: o.way ? at : undefined }); }
      await sl();
    }
  } finally { R.end(); e.render = real; delete e.render; e.setPaused(false); }
  out.sort((a, b) => b.steep - a.steep); return { places: spots.length, tried: pick.length, up: out };
};
