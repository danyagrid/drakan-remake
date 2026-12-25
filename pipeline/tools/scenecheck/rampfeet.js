// Does she float on stairs and slopes? Runs up and down ramps and measures her lower foot over the ground right under it: await __rampFeet({ max: 12 })
window.__rampFeet = async (o = {}) => {
  const { e, V, W, P, down } = __stand(), R = __mv(), real = e.render, out = []; e.render = () => {}; e.fixedUpdate = () => {};
  const feet = []; P.avatarBody.traverse((b) => { if (b.isBone && /foot|toe/i.test(b.name)) feet.push(b); }); const v = new V();
  const low = () => { P.avatarGroup.position.copy(P.feetPos); P.avatarGroup.rotation.y = P.facingYaw; P.avatarGroup.updateMatrixWorld(true); let m = 9; for (const f of feet) { f.getWorldPosition(v); const h = down(v.x, v.y + 0.7, v.z, 3); if (h) m = Math.min(m, v.y - h.point.y); } return m; };
  try {
    const at = o.at ?? P.feetPos.toArray(), S = o.span ?? 90, spots = [];
    const flat = e.enemyManager.getEnemies().map((x) => x.position); void flat;
    for (let x = at[0] - S; x <= at[0] + S && spots.length < (o.max ?? 12); x += 3) for (let z = at[2] - S; z <= at[2] + S && spots.length < (o.max ?? 12); z += 3) {
      const a = down(x, at[1] + 12, z, 30); if (!a || a.normal.y > 0.92 || a.normal.y < 0.72) continue; const n = a.normal, l = Math.hypot(n.x, n.z), dx = -n.x / l, dz = -n.z / l; let ok = true;
      for (let k = 1; k <= 5 && ok; k++) { const h = down(x + dx * k, a.point.y + 6, z + dz * k, 9); if (!h || Math.abs(h.normal.y - n.y) > 0.06 || h.point.y < a.point.y + (k - 1) * 0.3) ok = false; } if (ok) spots.push([a.point.clone(), Math.atan2(-dx, -dz), Math.round(Math.acos(n.y) * 57.3)]);
    }
    for (const [p, yaw, deg] of spots) for (const [name, turn] of [['up', 0], ['down', Math.PI]]) {
      const start = name === 'up' ? p : p.clone().add(new V(-Math.sin(yaw) * 4, 0, -Math.cos(yaw) * 4)); if (name === 'down') { const h = down(start.x, start.y + 8, start.z, 12); if (h) start.y = h.point.y; }
      R.put(start, yaw + turn); R.down('KeyW'); R.step(0.35); const rows = [], y0 = P.feetPos.y; let air = 0; R.step(0.65, () => { rows.push(low()); if (!P.isGrounded()) air++; }); R.up(); rows.sort((a, b) => a - b); if (Math.abs(P.feetPos.y - y0) < 0.5) continue;
      out.push([name, deg, 'lowest', +rows[0].toFixed(2), 'middle', +rows[rows.length >> 1].toFixed(2), 'most', +rows.at(-1).toFixed(2), 'air', air, [...new Set(R.clips)].slice(-3).join('>')]);
    }
    const open = __open(); R.put(open.p, 0); R.down('KeyW'); R.step(0.35); const rows = []; R.step(0.65, () => rows.push(low())); R.up(); rows.sort((a, b) => a - b); out.push(['level ground', 0, 'lowest', +rows[0].toFixed(2), 'middle', +rows[rows.length >> 1].toFixed(2), 'most', +rows.at(-1).toFixed(2)]);
  } finally { R.end(); delete e.render; if (e.render !== real) e.render = real; }
  return out;
};
