// After the optional rising (SoulReturn) with W held and other keys: do her feet carry her, or does she glide? Also while she gets up.
//   await __afterRise({ keys: ['KeyW'] }) -> { up: [[s, m slid, ...]], walk: [[from, to, clip, m]], clips }
window.__afterRise = async (o = {}) => {
  const e = __engine, z = (ms) => new Promise((r) => setTimeout(r, ms)), P = e.onFootMode, A = e.animationSystem, keys = o.keys ?? ['KeyW'], V = P.feetPos.constructor;
  const key = (k, d) => window.dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: k, key: k, bubbles: true }));
  // o.plain: no death at all, the same keys: what the measure says of a healthy run
  if (o.held) for (const k of keys) key(k, 1);
  if (o.checkpoint) { await z(500); { const f = P.feetPos; Object.assign(e.checkpoint, { valid: true, position: [f.x, f.y + 0.05, f.z], rotationY: P.getFacingYaw() }); } } await z(300); if (o.plain) {  } else if (!o.falls) e.combatSystem.applyDirectDamage(1e6, 'test', false, 0, 0); await z(50); if (!o.plain && !e.soulReturn.isRunning()) e.soulReturn.begin(1.5);
  const bones = (b) => { const l = []; b.traverse((x) => { if (x.isBone && /foot|toe|ankle|heel|hoof|paw|claw/i.test(x.name)) l.push(x); }); return l; };
  const up = [], walk = [], clips = [], line = []; let lineAt = 0, far = 0, slip = 0; let was = null, over = -1, slid = 0, on = null, dt = 1 / 60; const real = e.animationSystem.update; let t = 0, bonesNow = null, bodyWas = null;
  const look = () => { const b = P.getBody(); if (!b || !A.actors.get('player')) { was = null; return; } if (!bonesNow || bonesNow.b !== b) bonesNow = { b, l: bones(b) }; b.updateWorldMatrix(true, true); const p = bonesNow.l.map((x) => x.getWorldPosition(new V())), low = Math.min(...p.map((q) => q.y)), ph = e.soulReturn.phase; const n = A.actors.get('player'), clip = (n.activeMixerAction?.getClip().name ?? '') + '/' + (n.action ?? '') ;
    if (clips.at(-1)?.[1] !== clip) clips.push([+t.toFixed(2), clip, ph]);
    if (was && was.length === p.length) { let least = Infinity; p.forEach((q, i) => { if (q.y < low + .08) least = Math.min(least, Math.hypot(q.x - was[i].x, q.z - was[i].z)); });
      const moved = Math.hypot(P.feetPos.x - bodyWas.x, P.feetPos.z - bodyWas.z);
      if (ph === 'none' && (o.plain || t > 3)) { far += moved; slip += Math.min(least, .3); if (t >= lineAt) { line.push([+t.toFixed(2), +(far / .2).toFixed(1), +(slip / .2).toFixed(1), clip, A.actors.get('player').locomotion, +P.avatarBody.position.y.toFixed(2)]); lineAt = t + .2; far = slip = 0; } }
      if (ph === 'rising' && least < .3) { slid += least; if (up.length === 0 || t - up.at(-1)[0] > .5) up.push([+t.toFixed(2), +slid.toFixed(2)]); }
      if (ph === 'none' && (o.plain || t > 3)) { if (over < 0) over = t; if (least > .35 * dt && moved > .2 * dt) { if (!on) on = [t, t, clip, 0]; on[1] = t; on[3] += least; } else { if (on && on[1] - on[0] > .2) walk.push(on.map((x) => (typeof x === 'number' ? +x.toFixed(2) : x))); on = null; } } }
    was = p; bodyWas = P.feetPos.clone(); };
  e.render = () => {}; const loop = async () => { while (over < 0 || t < over + (o.after ?? 3)) { if (t > 40) break; e.fixedUpdate(dt); e.animationSystem.update(dt); P.keepOnFloor(e.combatSystem.rising, dt); e.soulReturn.update(dt); e.screenFader?.update(dt); e.flashFader?.update(dt); look(); t += dt; if (over >= 0 && !o.held && !loop.k) { loop.k = 1; for (const k of keys) key(k, 1); } if (!P.getBody() || !A.actors.get('player') || Math.round(t * 60) % 20 === 0) await z(P.getBody() ? 0 : 200); } };
  e.setPaused(true); try { await loop(); } finally { e.setPaused(false); delete e.render; for (const k of keys) key(k, 0); }
  if (on && on[1] - on[0] > .2) walk.push(on.map((x) => (typeof x === 'number' ? +x.toFixed(2) : x)));
  return { cp: e.checkpoint?.valid, over: +over.toFixed(2), up, walk, clips, line, body: +P.avatarBody.position.y.toFixed(3) };
};
