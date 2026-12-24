// Every lever and crank must be usable from somewhere on the ground beside it. __levers() on any level:
// rows [id, usable spots of 32, height of its origin over the ground]; "NONE" = nobody can pull it.
window.__levers = () => {
  const e = window.__engine, I = e.interactableSystem, V = e.onFootMode.feetPos.constructor, down = new V(0, -1, 0);
  return I.levers.map((l) => {
    const c = l.root.getWorldPosition(new V()); let n = 0, rise = null;
    for (let k = 0; k < 16; k++) for (const d of [0.7, 1.1]) {
      const a = k * Math.PI / 8, x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d;
      const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
      e.collisionWorld.raycast(new V(x, c.y + 0.6, z), down, 4, hit); if (!hit.hit) continue;
      const p = new V(x, hit.point.y, z);
      if (I.canReachLever(p, l.root)) { n++; rise = +(c.y - p.y).toFixed(2); }
    }
    return [n ? 'ok' : 'NONE', l.id, n, rise, l.root.visible && l.usable ? '' : 'hidden or off'];
  });
};
