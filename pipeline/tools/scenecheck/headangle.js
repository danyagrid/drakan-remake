// Where her head points in each clip of moving about, against the way she faces: await __headAngle() -> [clip, turn, nod, tilt (degrees, mean), and the most they swing].
// Joint axes differ, so everything is measured against the head in the "idle" clip.
window.__headAngle = async (clips = ['idle', 'run', 'walk', 'gstrafe_l', 'gstrafe_r', 'backpedal']) => {
  const e = window.__engine, a = e.animationSystem.actors.get('player'), Q = e.onFootMode.avatarGroup.quaternion.constructor, V = e._playerPos.constructor, real = e.render, fx = e.fixedUpdate, out = []; e.render = () => {}; e.fixedUpdate = () => {};
  let head = null; a.root.traverse((o) => { if (!head && o.isBone && /head/i.test(o.name)) head = o; }); const root = e.onFootMode.avatarGroup, inv = new Q(), q = new Q(); let rest = null;
  const at = () => { root.updateMatrixWorld(true); root.getWorldQuaternion(inv).invert(); return head.getWorldQuaternion(q).clone().premultiply(inv); };
  try {
    a.mixer.stopAllAction();
    for (const name of clips) {
      const clip = e.animationSystem.resolveSourceClip(a, name); if (!clip) { out.push([name, 'missing']); continue; }
      const act = a.mixer.clipAction(clip); act.reset().play(); act.paused = true; const rows = [];
      for (let i = 0; i < 16; i++) { act.time = clip.duration * i / 16; a.mixer.update(0); const h = at(); if (!rest) rest = h.clone().invert(); const d = h.multiply(rest), f = new V(0, 0, -1).applyQuaternion(d), u = new V(0, 1, 0).applyQuaternion(d); rows.push([Math.atan2(-f.x, -f.z), Math.asin(Math.max(-1, Math.min(1, f.y))), Math.atan2(u.x, u.y)].map((v) => v * 57.3)); }
      act.stop(); const mean = [0, 1, 2].map((k) => Math.round(rows.reduce((s, r) => s + r[k], 0) / rows.length)), swing = [0, 1, 2].map((k) => Math.round(Math.max(...rows.map((r) => r[k])) - Math.min(...rows.map((r) => r[k])))); out.push([clip.name, ...mean, swing]);
    }
  } finally { delete e.render; if (e.render !== real) e.render = real; delete e.fixedUpdate; if (e.fixedUpdate !== fx) e.fixedUpdate = fx; e.onFootMode.registerAnimation(); }
  return { joint: head.name, out };
};
