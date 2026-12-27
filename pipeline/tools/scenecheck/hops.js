// Can Rynn really make a row of jumps (crates, ledges)? With her own movement code, from many places and moments.
//   await __hops([[from, to], ...], { tries: 40 }) -> per hop: how many tries land on the target's height, and the best try. from / to: [x, y, z]
window.__hops = async (hops, o = {}) => {
  const e = window.__engine, F = e.onFootMode, I = F.input, V = e._playerPos.constructor, DT = 1 / 60, out = [], own = e.fixedUpdate; e.combatSystem.invulnerable = true; e.fixedUpdate = () => {};
  const keys = (...k) => { I.keysDown.clear(); k.forEach((x) => I.keysDown.add(x)); };
  try {
    for (const [from, to] of hops) {
      let good = 0, n = 0, best = -99, how = null; const late = [];
      for (const back of o.back ?? [0, 0.15, 0.3, 0.45]) for (const side of o.side ?? [-0.3, 0, 0.3]) for (const wait of o.wait ?? [0, 3, 6, 9]) {
        const dx = to[0] - from[0], dz = to[2] - from[2], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l; n++;
        F.feetPos.set(from[0] - ux * back - uz * side, from[1] + 0.05, from[2] - uz * back + ux * side); F.prevFeetPos.copy(F.feetPos); F.velocity.set(0, 0, 0); keys(); for (let i = 0; i < 25; i++) F.fixedUpdate(DT);
        const y0 = F.feetPos.y; if (Math.abs(y0 - from[1]) > 0.4) { late.push('slid off'); continue; }
        F.cameraYaw = F.facingYaw = Math.atan2(-dx, -dz); keys('KeyW'); let top = -99, ok = false;
        for (let i = 0; i < 100 && !ok; i++) { if (i === wait) { I.keysPressed?.add?.('Space'); I.keysDown.add('Space'); } if (i === wait + 8) I.keysDown.delete('Space'); F.fixedUpdate(DT); I.keysPressed?.clear?.(); if ((F.feetPos.x - to[0]) * ux + (F.feetPos.z - to[2]) * uz > -(o.brake ?? 0.35)) I.keysDown.delete('KeyW'); /* a player lets go above it */ top = Math.max(top, F.feetPos.y); if (F.grounded && i > wait + 5 && F.feetPos.y > to[1] - 0.25 && Math.hypot(F.feetPos.x - to[0], F.feetPos.z - to[2]) < (o.near ?? 1.2)) ok = true; }
        keys(); if (ok) good++; if (top > best) { best = top; how = [back, side, wait, F.feetPos.toArray().map((q) => +q.toFixed(2)).join()]; }
      }
      out.push([`${from} -> ${to}`, `${good} of ${n}`, 'highest ' + best.toFixed(2), how, late.length ? `${late.length} slid off` : '']);
    }
  } finally { e.fixedUpdate = own; keys(); }
  return out;
};
