// One swim in detail, for a place that swimedges.js calls bad: await __swimTrace([x, y, z, yaw, look], secs) -> rows [t, x, y, z, speed, state, clip, floor under her, slope]        needs moves.js
window.__swimTrace = async (at, secs = 3, every = 6) => {
  const e = window.__engine, P = e.onFootMode, V = e._playerPos.constructor, R = __mv(), A = e.animationSystem, rows = []; e.fixedUpdate = () => {};
  const [x, y, z, yaw, look = 0] = at; R.put(new V(x, y, z), yaw); P.feetPos.set(x, y, z); P.velocity.set(0, 0, 0); R.step(0.05); P.cameraYaw = P.facingYaw = yaw; P.cameraPitch = -look; R.down('KeyW'); let n = 0, was = null;
  R.step(secs, () => { const c = A.actors.get('player').activeMixerAction?.getClip().name, s = P.isSwimming() ? 'swims' : P.grounded ? 'stands' : 'air', k = s + c; if (n++ % every && k === was) return; was = k; const h = { hit: false, distance: 0, point: new V(), normal: new V() }, p = P.feetPos; e.collisionWorld.raycast(new V(p.x, p.y + 0.9, p.z), new V(0, -1, 0), 6, h);
    rows.push([+(n / 60).toFixed(2), +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +P.velocity.length().toFixed(1), s, c, h.hit ? +(h.distance - 0.9).toFixed(2) : null, +h.normal.y.toFixed(2)]); });
  R.up(); R.end(); return rows;
};
