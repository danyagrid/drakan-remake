// Running up and down real steps: she must stay on the ground, keep the running clip, and rise smoothly on screen.
// await __stairs([[x, z, yaw, seconds, fromY], ...]) -> frames in the air, clips, most rise of the drawn body in one frame, mean speed. Ruined Village temple is the default.
window.__stairs = async (list = [[546, 319, 0, 1.1, 42], [546, 313.8, Math.PI, 1.1, 42]]) => {
  const { e, P, down } = __stand(), R = __mv(), real = e.render, out = []; e.render = () => {}; e.fixedUpdate = () => {};
  try {
    for (const [x, z, yaw, secs, y] of list) {
      const h = down(x, y, z, 14); if (!h) { out.push([x, z, 'no floor']); continue; }
      R.put(h.point, yaw); R.down('KeyW'); R.step(0.3); let air = 0, still = 0, rise = 0, up = -9, last = null, n = 0; const y0 = P.feetPos.y, x0 = P.feetPos.x, z0 = P.feetPos.z;
      R.step(secs, () => { n++; if (!P.isGrounded()) air++; if (P.animationSystem.actors.get('player').activeMixerAction?.getClip().name === 'idle') still++; up = Math.max(up, P.velocity.y); const b = P.avatarGroup.position.y; if (last !== null) rise = Math.max(rise, Math.abs(b - last)); last = b; }); R.up();
      out.push({ at: [x, z], frames: n, air, idle: still, mostUp: +up.toFixed(2), bodyPerFrame: +rise.toFixed(3), climbed: +(P.feetPos.y - y0).toFixed(2), speed: +(Math.hypot(P.feetPos.x - x0, P.feetPos.z - z0) / secs).toFixed(2) });
    }
  } finally { R.end(); delete e.render; if (e.render !== real) e.render = real; }
  return out;
};
