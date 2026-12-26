// W + D with the view turning left (owner, 26 Dec 2026: "its smooth it only jumps to the left"): where her body and her joints go, picture by picture, over many
// rounds of the clip, on the game's own loop at 144 pictures a second. Whatever leaves its even way in one picture or within 0.1 s is listed.
//   await __wdLeft({ keys: ['KeyW','KeyD'], rate: 144, turn: 1.6, seconds: 8 }) -> { clips, jumps: [[s, joint, 'side' | 'ahead' | 'up' | 'turn', m, clip, clip time]] }
window.__wdLeft = async (o = {}) => {
  const e = window.__engine, P = e.onFootMode, C = e.combatSystem, A = e.animationSystem, I = e.input, L = e.loop, V = P.feetPos.constructor, rate = o.rate ?? 144, keys = o.keys ?? ['KeyW', 'KeyD'], held = new Set(), real = {}, out = [], clips = [], cam = e.rendererManager.camera;
  for (const k of ['isKeyDown', 'wasKeyPressed', 'consumeMouseDelta']) real[k] = I[k]; let dx = 0, t = 0; I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = () => false; I.consumeMouseDelta = (v) => { v.x = dx; v.y = 0; return v; };
  const draw = e.rendererManager.render, em = e.enemyManager, others = em.enemies; em.enemies = []; e.rendererManager.render = () => {}; C.invulnerable = true; const spot = __open(9).p.clone(); P.placeAtSpawn({ position: [spot.x, spot.y + 0.05, spot.z], rotationY: 0 });
  if (o.weapon !== undefined) { const bag = e.inventory; if (o.weapon) bag.addWeapon(o.weapon); bag.equippedWeaponId = o.weapon; bag.emitChanged?.(); P.finishHandNow?.(); }
  L.running = false; await new Promise((r) => setTimeout(r, 120)); let now = performance.now(); L.lastTimestampMs = now; const bones = []; P.avatarGroup.traverse((b) => { if (b.isBone) bones.push(b); }); const rows = [];
  try {
    const tick = (look) => { dx = (-look / rate) / 0.0022; now += 1000 / rate; t += 1 / rate; L.step(now); };
    for (let i = 0; i < rate; i++) tick(0); t = 0; const W = o.warm ?? 0.6;
    for (let n = 0; t < (o.seconds ?? 8); n++) {
      for (const k of keys) held.add(k); tick(t < W ? 0 : (o.turnAt ? o.turnAt(t - W) : -(o.turn ?? 1.6)) * -1); if (n % 100 === 0) await new Promise((r) => setTimeout(r, 0));
      const G = P.avatarGroup; G.updateMatrixWorld(true); cam.updateMatrixWorld(true); const y = G.rotation.y, c = Math.cos(-y), s = Math.sin(-y), a = A.actors.get('player'), at = a.activeMixerAction;
      const j = bones.map((b) => { const w = b.getWorldPosition(new V()).sub(G.position); return [w.x * c + w.z * s, w.y, -w.x * s + w.z * c]; }), base = at?.getClip().name ?? ''; if (clips.at(-1)?.[1] !== base) clips.push([+t.toFixed(2), base]);
      let moved = false; if (G.position.distanceTo(spot) > 9) { P.feetPos.copy(spot); P.prevFeetPos.copy(spot); moved = true; }
      rows.push({ t, y, j, x: G.position.x, z: G.position.z, yy: G.position.y, cy: P.cameraYaw, base, ct: at?.time ?? 0, moved, eye: G.position.clone().applyMatrix4(cam.matrixWorldInverse) });
    }
  } finally { Object.assign(I, real); for (const k in real) delete I[k]; e.rendererManager.render = draw; delete e.rendererManager.render; em.enemies = others; L.lastTimestampMs = performance.now(); L.running = true; L.rafId = requestAnimationFrame(L.tickBound); }
  const min = o.min ?? 0.03, say = (r, who, what, d) => out.push([+r.t.toFixed(2), who, what, +d.toFixed(3), r.base, +r.ct.toFixed(2)]);
  const w = Math.round(0.06 * rate); let quiet = 0;
  for (let i = 3 * w; i < rows.length - 3 * w; i++) { // over 0.06 s: is the way far more than before and after?
    if (rows.slice(i - 3 * w, i + 3 * w).some((r) => r.moved) || i < quiet) continue; const f = (g) => { const a = g(rows[i]) - g(rows[i - w]), b = g(rows[i - w]) - g(rows[i - 2 * w]), d = g(rows[i + w]) - g(rows[i]); return a - (b + d) / 2; };
    let top = null; bones.forEach((b, k) => { if (k && !/_wrynn$|_head$|_chest$|pelvis|spine/i.test(b.name)) return; ['side', 'up', 'ahead'].forEach((n, q) => { const v = f((r) => r.j[k][q]); if (Math.abs(v) > min && (!top || Math.abs(v) > Math.abs(top[2]))) top = [b.name, n, v]; }); });
    for (const [n, g] of [['body in the picture, side', (r) => r.eye.x], ['body turn', (r) => r.y]]) { const v = f(g); if (Math.abs(v) > (n === 'body turn' ? 0.03 : min)) top = [n, 'root', v]; }
    if (top) { say(rows[i], ...top); quiet = i + w; }
  }
  if (o.rows) return { clips, bones: bones.map((b) => b.name), rows: rows.map((r) => [+r.t.toFixed(3), r.base, +r.ct.toFixed(3), +r.y.toFixed(3), +r.eye.x.toFixed(3), ...r.j[0].map((v) => +v.toFixed(3))]) };
  return { clips, jumps: out.slice(0, 60), n: out.length };
};
