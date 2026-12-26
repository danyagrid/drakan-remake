// Every ladder of the level: she takes hold, goes up and over the top, holds still when no key is pressed, comes down, and letting go
// with jump drops her beside it (the original: 0.2 m off the rungs, 0.6 m/s away, no push up), without the ladder catching her again. Needs moves.js.
//   await __ladders() -> [ladder, 'ok' or what is wrong, numbers]
window.__ladders = async (max = 40) => {
  const R = __mv(), P = R.P, V = P.feetPos.constructor, rows = []; R.e.fixedUpdate = () => {};
  const speed = (up) => { const y = P.feetPos.y; R.step(2); return (P.feetPos.y - y) / 2 * (up ? 1 : -1); };
  try {
    const all = P.getLadders(); let i = 0;
    for (const L of all.slice(0, max)) {
      const bad = [], info = { h: +L.height.toFixed(1) }, [bx, by, bz] = L.bottom, [nx, , nz] = L.normal; let held = false;
      const hold = (side) => { R.put(new V(bx + nx * .7 * side, by + .05, bz + nz * .7 * side), Math.atan2(nx * side, nz * side)); R.down('KeyW'); for (let k = 0; k < 90 && !P.climb; k++) R.step(1 / 60); return !!P.climb; };
      let side = 1; held = hold(1); if (!held) { side = -1; held = hold(-1); } if (!held) { rows.push([i++, 'not held from below', info]); R.up(); continue; }
      R.step(1.2); if (L.height > 4) { info.up = +speed(true).toFixed(2); if (Math.abs(info.up - .62) > .12) bad.push('speed up'); }
      R.up(); R.step(.7); const y0 = P.feetPos.y; R.step(1); if (P.climb && Math.abs(P.feetPos.y - y0) > .02) bad.push('does not hold still');
      if (P.climb && L.height > 4) { // letting go
        const p0 = P.feetPos.clone(); let top = p0.y, again = false, t = 0; R.tap('Space'); for (; t < 240 && !P.grounded && !P.swimming; t++) { R.step(1 / 60); top = Math.max(top, P.feetPos.y); again ||= !!P.climb; }
        info.away = +Math.hypot(P.feetPos.x - p0.x, P.feetPos.z - p0.z).toFixed(2); info.rose = +(top - p0.y).toFixed(2); info.fell = +(p0.y - P.feetPos.y).toFixed(1);
        if (again) bad.push('caught again'); if (info.rose > .05) bad.push('pushed up'); if (info.away > 1.6) bad.push('thrown off'); if (t >= 240) bad.push('never lands');
        hold(side); R.step(1);
      }
      R.down('KeyW'); let n = 0; for (; n < 60 * (L.height / .5 + 8) && P.climb; n++) R.step(1 / 60); R.up(); R.step(1); info.over = +(P.feetPos.y - by).toFixed(1);
      if (P.climb) bad.push('never over the top'); else if (info.over < L.height - 3) bad.push('fell off at the top');
      rows.push([i++, bad.length ? bad.join(', ') : 'ok', info]); await new Promise((r) => setTimeout(r));
    }
  } finally { R.end(); delete R.e.fixedUpdate; }
  return rows;
};
