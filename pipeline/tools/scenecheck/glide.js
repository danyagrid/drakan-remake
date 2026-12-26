// Do creatures glide, turn without stepping, or drop into place? Rides or walks Rynn past every creature of a level on a private clock and looks at each picture. Needs goto.js.
//   await __glide({ only: /giant/, ride: true, seconds: 12 }) -> per creature what is wrong: glides (moves, feet still), pivots (turns, feet still), drops (height leaps), pops (joints leap), clips seen
window.__glide = async (o = {}) => {
  const e = window.__engine, E = e.enemyManager, F = e.flightMode, P = e.onFootMode, V = P.feetPos.constructor, step = Object.getPrototypeOf(e).fixedUpdate, paint = Object.getPrototypeOf(e).render, out = {}, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  e.fixedUpdate = () => {}; e.render = () => {}; const god = e.combatSystem.invulnerable; e.combatSystem.invulnerable = true; const hp = F.damage; F.damage = () => {}; const m = e.rendererManager; m.render = () => {};
  if (o.ride) { F.reveal?.(); F.startInSaddle(); e.controlModes.setMode('flight'); P.setHidden(true); } const n0 = E.enemies.length;
  try {
    for (const en of E.enemies.filter((x) => (o.only ?? /./).test(x.id) && x.state !== 'dead')) {
      const at = en.position.clone(), feet = [], joints = []; en.root.traverse((b) => { if (b.isBone) { joints.push(b); if (/foot$|toe$/.test(b.name)) feet.push(b); } });
      const w = out[en.id] = { cls: en.kind ?? en.type, glide: 0, pivot: 0, drop: 0, pop: 0, most: {}, states: {}, clips: {}, eg: [] }, q = new V(), rows = []; const say = (k, t, x) => { w[k]++; if (w.eg.filter((z) => z[0] === k).length < 2) w.eg.push([k, +t.toFixed(2), x]); };
      const from = o.ride ? 70 : 30, near = o.ride ? 14 : 8, secs = o.seconds ?? 12;
      for (let i = 0; i < secs * 60; i++) { const t = i / 60, u = Math.min(1, t / (secs * 0.5)), r = from + (near - from) * u, a = (o.angle ?? 0.7) + (t > secs * 0.5 ? (t - secs * 0.5) * 0.35 : 0), x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r, y = at.y + (o.ride ? 12 : 0.1);
        if (o.ride) { F.state = 'air'; F.pos.set(x, y, z); F.velocity.set(0, 0, 0); F.throttle = F.climb = F.strafe = 0; F.timer = 5; } else P.feetPos.set(x, y, z), P.velocity.set(0, 0, 0);
        step.call(e, 1 / 60); paint.call(e, 1, 1 / 60); en.root.updateMatrixWorld(true);
        const clip = e.animationSystem.actors.get(en.id)?.activeMixerAction?.getClip().name ?? ''; w.clips[clip] = (w.clips[clip] ?? 0) + 1; w.states[en.state] = (w.states[en.state] ?? 0) + 1;
        rows.push({ t, p: en.position.clone(), seen: en.root.visible, yaw: ((v) => Math.atan2(v.x, v.z))(new V(0, 0, 1).applyQuaternion(en.root.quaternion)), y: en.root.position.y, clip, s: en.state, f: feet.map((b) => en.root.worldToLocal(b.getWorldPosition(q)).toArray()), j: joints.map((b) => en.root.worldToLocal(b.getWorldPosition(q)).toArray()) }); if (i % 60 === 0) await new Promise((r2) => setTimeout(r2, 0)); }
      const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), size = Math.max(1, ...rows[0].j.map((v) => v[1]));
      for (let i = 30; i < rows.length; i++) { const r = rows[i], p = rows[i - 1], b = rows[i - 30], moved = Math.hypot(r.p.x - b.p.x, r.p.z - b.p.z), turned = Math.abs(wrap(r.yaw - b.yaw)); let stepd = 0; for (let k = 0; k < r.f.length; k++) for (let h = i - 30; h < i; h += 3) stepd = Math.max(stepd, d3(rows[h].f[k], r.f[k]));
        if (r.s !== 'dead' && moved > 0.4 && stepd < moved * 0.25) say('glide', r.t, `${moved.toFixed(2)} m in 0.5 s, feet ${stepd.toFixed(2)} m, ${r.clip}, ${r.s}`); if (r.s !== 'dead' && turned > 0.4 && stepd < 0.05 * size) say('pivot', r.t, `${(turned * 57).toFixed(0)} degrees in 0.5 s, feet ${stepd.toFixed(2)} m, ${r.clip}, ${r.s}`);
        if (Math.abs(r.y - p.y) > 0.15 && p.seen) say('drop', r.t, `${(r.y - p.y).toFixed(2)} m, ${r.clip}, ${r.s}`); if (Math.hypot(r.p.x - p.p.x, r.p.z - p.p.z) > 0.3) say('drop', r.t, `leaps ${Math.hypot(r.p.x - p.p.x, r.p.z - p.p.z).toFixed(2)} m sideways, ${r.s}`);
        let top = 0; for (let k = 0; k < r.j.length; k++) top = Math.max(top, d3(r.j[k], p.j[k])); if (top > 0.12 * size && p.seen) say('pop', r.t, `${top.toFixed(2)} m, ${p.clip} > ${r.clip}`); }
      w.moved = +Math.hypot(en.position.x - at.x, en.position.z - at.z).toFixed(1); w.size = +size.toFixed(1);
    }
  } finally { delete e.fixedUpdate; delete e.render; delete m.render; e.combatSystem.invulnerable = god; F.damage = hp; }
  return out;
};
