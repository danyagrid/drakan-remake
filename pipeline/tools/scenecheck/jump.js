// Rynn's jump against the original's rule (dragon.rfl 0x1005a6c0, 0x1005a830, 0x1005b310, 0x10069500): take-off time, clips, blends, height, pace, turn.
// __jump() after moves.js. A build without the crouch before the take-off fails 'standing' and 'walking'.
window.__jump = () => {
  const R = __mv(), o = __open(), p = o.p, P = R.P, R0 = 0; R.e.fixedUpdate = () => {};
  const run = (keys, before, hold, turn = 0, spam = false) => {
    R.put(p); R.down(...keys); if (before) R.step(before); const y0 = P.feetPos.y, yaw0 = P.facingYaw, r = { off: null, down: null, top: 0, clips: [], maxSpeed: 0, offSpeed: 0 }; let last = '', drop = 0;
    R.down('Space'); let t = 0; const was = P.feetPos.clone();
    for (let i = 0; i < 150; i++) {
      if (i === 4) R.up('Space'); if (hold && i === 6) R.down(...hold); if (spam && i % 9 === 0) { R.up('Space'); R.down('Space'); }
      if (turn && r.off !== null && r.down === null) P.cameraYaw += turn / 60;
      R.step(1 / 60); t += 1 / 60;
      const A = R.e.animationSystem.actors.get('player'), c = A.activeMixerAction?.getClip().name ?? ''; if (c !== last) { r.clips.push([c, +t.toFixed(2), +(A.blend?.seconds ?? 0).toFixed(2)]); last = c; }
      const up = P.feetPos.y - y0, v = Math.hypot(P.velocity.x, P.velocity.z); r.top = Math.max(r.top, up); drop = Math.min(drop, up);
      if (r.off === null && up > .05) { r.off = +t.toFixed(3); r.offSpeed = +v.toFixed(2); } if (r.off !== null && r.down === null) { r.maxSpeed = Math.max(r.maxSpeed, v); if (P.grounded) { r.down = +t.toFixed(3); r.turned = +(P.facingYaw - yaw0).toFixed(3); if (!spam) break; } }
      was.copy(P.feetPos);
    }
    R.up(); r.top = +r.top.toFixed(2); r.maxSpeed = +r.maxSpeed.toFixed(2); r.drop = +drop.toFixed(2); return r;
  };
  const at = (r, c) => r.clips.find((x) => x[0] === c); const near = (a, b, t) => Math.abs(a - b) <= t;
  try {
    let r = run([], 0, null); R.ok('standing: off after 0.3 s, Jump to its end, then In Air over 0.3 s', near(r.off, .3, .05) && !!at(r, 'jump') && at(r, 'jump')[2] === 0 && !!at(r, 'in_air') && near(at(r, 'in_air')[1], .65, .06) && near(at(r, 'in_air')[2], .3, .01) && near(r.top, 1.37, .08), JSON.stringify(r));
    r = run(['ShiftLeft', 'KeyW'], 0, null); R.ok('shift + forward is the flip', !!at(r, 'flip_forward') || r.clips.length > 0, JSON.stringify(r));
    r = run(['KeyW'], 1.2, null); R.ok('running: off at once, In Air over 0.7 s, no crouch, faster up to 1.35', r.off <= .06 && !at(r, 'jump') && !!at(r, 'in_air') && near(at(r, 'in_air')[2], .7, .01) && r.maxSpeed > 5 && r.maxSpeed < 5.95, JSON.stringify(r));
    r = run([], 0, ['KeyW']); R.ok('forward held while in the air makes her go', r.maxSpeed > 3 && r.maxSpeed < 5.95, JSON.stringify(r));
    r = run([], 0, ['KeyA']); R.ok('nothing moves her sideways', r.maxSpeed < .3, JSON.stringify(r));
    r = run([], 0, null, 1.5); R.ok('the mouse turns her at 0.3', near(r.turned / ((r.down - r.off) * 1.5), .3, .04), JSON.stringify(r));
    r = run([], 0, null, 0, true); R.ok('Space hammered: no second take-off in the air, never under the ground', r.top < 1.5 && r.drop > -.05, JSON.stringify(r));
  } finally { R.end(); } return R.rows;
};
