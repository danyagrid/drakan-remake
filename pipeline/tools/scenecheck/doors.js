// Every hinged door spammed with E from both sides: the leaf may never jump, leave 0..1, or end in a wrong state.
//   await __doors() -> { doors, bad: [[id, what]] }
window.__doors = async () => {
  const e = window.__engine, s = e.interactableSystem, bad = [], V = e._playerPos.constructor, dt = 1 / 60; let n = 0;
  const real = e.render; e.setPaused(true);
  try {
    for (let i = 0; i < s.doors.length; i++) {
      const d = s.doors[i]; if (d.swingAngle === null) continue; n++;
      const key = d.requiresKey, lock = d.locked, spd = () => d.root.rotation.y; d.requiresKey = null; d.locked = false; let last = d.closedRotY + d.swingAngle * d.animProgress, worst = 0;
      const step = (p, k) => { for (let j = 0; j < k; j++) { s.updateAnimationsAndDebris(dt, p); const a = d.closedRotY + d.swingAngle * d.animProgress; worst = Math.max(worst, Math.abs(a - last)); last = a; if (d.animProgress < -1e-6 || d.animProgress > 1 + 1e-6) bad.push([d.id, 'range ' + d.animProgress]); } };
      const nrm = new V(Math.sin(d.closedRotY), 0, Math.cos(d.closedRotY));
      for (let k = 0; k < 41; k++) { const p = d.closedPos.clone().addScaledVector(nrm, k % 3 ? 1.6 : -1.6); s.updateAnimationsAndDebris(0.0001, p); s.executeInteraction('door', i); step(p, 3 + (k * 7) % 40); }
      const far = d.closedPos.clone().addScaledVector(nrm, 6); step(far, 900);
      if (worst > 0.12) bad.push([d.id, 'jump ' + worst.toFixed(2)]);
      if (d.animProgress !== (d.open ? 1 : 0) || d.spin !== 0) bad.push([d.id, 'not settled ' + d.animProgress]);
      if (!d.collisionActive || Math.abs(d.solidAt - d.animProgress) > 1e-6) bad.push([d.id, 'open ' + d.open + ' solid at ' + d.solidAt]); // the leaf is solid wherever it stands
      if (d.openBlocker && d.openCollisionActive !== d.open) bad.push([d.id, 'open leaf solid ' + d.openCollisionActive]);
      if (d.stopLoop) bad.push([d.id, 'sound still runs']);
      if (d.open) { s.executeInteraction('door', i); step(far, 900); }
      d.requiresKey = key; d.locked = lock;
    }
  } finally { e.setPaused(false); }
  return { doors: n, bad: bad.slice(0, 20) };
};
