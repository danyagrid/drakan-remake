// Does she fall through a floor? Random hard play (run, jump, roll, crouch, attack, turn) round given places; told is every step in which her feet pass an
// upward face from above that carries, and every fall of more than `deep` m that starts where a floor lay under her. Needs moves.js.
//   await __fallThrough([[x,y,z], ...], { secs: 20, seed: 1, stay: 9 }) -> { steps, through: [[seconds, place, from, to, floor y, clip]], deep: [...] }
window.__fallThrough = async (places, o = {}) => {
  const e = window.__engine, W = e.collisionWorld, R = __mv(), P = R.P, V = P.feetPos.constructor, hit = { hit: false, distance: 0, point: new V(), normal: new V() }, down = new V(0, -1, 0), sl = () => new Promise((r) => setTimeout(r, 0));
  let s = o.seed ?? 1; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ControlLeft'];
  e.fixedUpdate = () => {}; const real = e.render; e.render = () => {}; e.setPaused(true); const through = [], deep = []; let steps = 0, t = 0; const f3 = (v) => v.toArray().map((q) => +q.toFixed(2));
  try {
    for (const at of places) {
      const start = new V(...at); W.raycast(start.clone().setY(start.y + 0.5), down, 6, hit); if (hit.hit) start.y = hit.point.y; R.put(start, rnd() * 6); R.step(.2); let last = P.feetPos.clone(), from = last.clone(), lowest = last.y, last2 = 0;
      const each = () => { steps++; t += 1 / 60; const f = P.feetPos;
        if (f.y < last.y - 0.005 && f.distanceTo(last) < 3) { // the surface between the last and this place, straight down from the last one
          W.raycast(new V(f.x, last.y + 0.02, f.z), down, last.y - f.y + 0.02 - 0.04, hit); if (hit.hit && hit.normal.y > 0.6 && last.y - f.y > 0.05 && f.y < hit.point.y - 0.04 && t - last2 > 0.3) { through.push([+t.toFixed(2), f3(last), f3(f), +hit.point.y.toFixed(2), +hit.normal.y.toFixed(2), P.grounded]); last2 = t; } }
        if (P.grounded) { from = f.clone(); } else if (from && from.y - f.y > (o.deep ?? 3)) { deep.push([+t.toFixed(2), f3(from), f3(f)]); from = null; }
        last = f.clone(); };
      const until = t + (o.secs ?? 20);
      while (t < until) {
        const n = 1 + Math.floor(rnd() * 3), held = []; for (let i = 0; i < n; i++) held.push(keys[Math.floor(rnd() * keys.length)]); P.facingYaw += (rnd() - .5) * 2.5; if (P.yaw !== undefined) P.yaw = P.facingYaw; if (rnd() < 0.3) R.C.attack?.();
        R.down(...held); R.step(.1 + rnd() * .7, each); R.up(...held); R.step(.03, each);
        if (P.feetPos.distanceTo(start) > (o.stay ?? 9) || Math.abs(P.feetPos.y - start.y) > 4) { R.put(start, rnd() * 6); last = P.feetPos.clone(); from = last.clone(); } if (rnd() < .2) await sl();
      }
    }
  } finally { R.end(); delete e.render; if (e.render !== real) e.render = real; e.setPaused(false); }
  return { steps, through, deep };
};
