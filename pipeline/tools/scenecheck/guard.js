// Block, attack and jump and their combinations (original: 0x1005d990, 0x1005ec90). Needs moves.js. Any level with Rynn on foot.
//   await __guard()            -> { rows: [ok|FAIL, name, what she played], biggest turn of a bone per frame }
//   await __guard({ film: 'back flip out of the guard' }) puts a film strip of that case over the page (screenshot it)
window.__guard = async (o = {}) => {
  const R = __mv(), e = R.e, I = R.P.input, spot = __open(), rows = []; let rmb = false;
  I.isMouseDown = (b) => b === 2 && rmb; e.fixedUpdate = () => {}; e.setPaused(true);
  const inv = e.inventory ?? R.C.inventory, bones = []; let film = null, k = 0; const real = e.render; e.render = () => {};
  R.P.avatarGroup.traverse((b) => b.isBone && bones.push(b)); const last = bones.map((b) => b.quaternion.clone()); let snap = 0, snapAt = '';
  const watch = () => { bones.forEach((b, i) => { const a = 2 * Math.acos(Math.min(1, Math.abs(b.quaternion.dot(last[i])))) * 57.3; if (a > snap) { snap = a; snapAt = b.name + ' ' + R.clips.at(-1); } last[i].copy(b.quaternion); }); if (film && k++ % film.every === 0) shot(); };
  const V = R.P.feetPos.constructor;
  const shot = () => { const cam = e.rendererManager.camera, keep = [cam.position.clone(), cam.quaternion.clone()], p = R.P.feetPos, y = R.yaw + 1.2; cam.position.set(p.x + Math.sin(y) * 3.6, p.y + 1.2, p.z + Math.cos(y) * 3.6); cam.lookAt(new V(p.x, p.y + 0.9, p.z)); cam.updateMatrixWorld(); R.P.avatarGroup.position.copy?.(p); e.rendererManager.render(); const c = document.createElement('canvas'), w = 128, h = 140, s = e.rendererManager.renderer.domElement, f = Math.min(s.width / w, s.height / h); c.width = w; c.height = h; const x = c.getContext('2d'); x.filter = 'brightness(2.4)'; x.drawImage(s, (s.width - w * f) / 2, (s.height - h * f) / 2, w * f, h * f, 0, 0, w, h); x.filter = 'none'; x.fillStyle = '#ff0'; x.fillText((R.t - film.t0).toFixed(2) + ' ' + (R.clips.at(-1) ?? ''), 2, 10); film.el.appendChild(c); cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]); };
  const run = (s) => R.step(s, watch);
  const one = (name, act, want) => {
    if (o.film && o.film !== name) return; rmb = false; R.put(spot.p); R.C.swingTimer = 0; R.C.attackCooldownTimer = 0; R.clips.length = 0; bones.forEach((b, i) => last[i].copy(b.quaternion)); snap = 0; let top = 0;
    if (o.film) { const el = document.createElement('div'); document.getElementById('zz')?.remove(); el.id = 'zz'; el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#222;display:flex;flex-wrap:wrap;align-content:flex-start;gap:1px'; film = { el, t0: R.t, every: o.every ?? 5 }; k = 0; }
    const m = act(run) ?? {}; const mv = R.moved(); const got = R.clips.join('>');
    rows.push([want({ ...mv, ...m, clips: got }) ? 'ok' : 'FAIL', name, got + ' | ' + JSON.stringify({ ...mv, ...m }), `snap ${snap.toFixed(0)} ${snapAt}`]);
    if (film) { document.body.appendChild(film.el); film = null; }
  };
  const has = (m, c) => m.clips.includes(c), P = R.P;
  try {
    one('guard up, held, down', (s) => { rmb = true; s(.8); const held = P.isBlocking(); const at = R.clips.at(-1); rmb = false; s(1); return { held, at }; }, (m) => m.held && !P.isBlocking());
    one('jump out of the guard', (s) => { rmb = true; s(.5); R.down('Space'); s(.06); R.up('Space'); const b = P.isBlocking(); let up = 0; const air = []; for (let i = 0; i < 60; i++) { s(1 / 60); up = Math.max(up, P.feetPos.y - R.p0.y); air.push(R.clips.at(-1)); } s(.8); return { b, high: +up.toFixed(2), air: air.includes('jump') ? 'jump' : air[0], again: P.isBlocking() }; }, (m) => !m.b && m.high > .5 && m.air === 'jump' && m.again);
    one('back flip out of the guard', (s) => { rmb = true; s(.5); R.down('KeyS', 'Space'); s(.06); R.up('Space'); s(1.4); R.up('KeyS'); s(.4); return {}; }, (m) => has(m, 'flip_back') && m.ahead < -2.4);
    one('cartwheel out of the guard', (s) => { rmb = true; s(.5); R.down('KeyA', 'Space'); s(.06); R.up('Space'); s(1.5); return {}; }, (m) => has(m, 'cartwheel_l') && m.right < -3);
    one('crouch in the guard', (s) => { rmb = true; s(.5); R.down('KeyC'); s(1); return { b: P.isBlocking(), c: P.isCrouched(), at: R.clips.at(-1) }; }, (m) => m.b && m.c && m.at === 'crouch_defend');
    one('roll back out of the guard', (s) => { rmb = true; s(.5); R.down('KeyC', 'KeyS'); s(1); R.up('KeyC', 'KeyS'); s(.8); return {}; }, (m) => has(m, 'tumble_back') && m.ahead < -2);
    one('roll left out of the guard', (s) => { rmb = true; s(.5); R.down('KeyC', 'KeyA'); s(1); R.up('KeyC', 'KeyA'); s(.8); return {}; }, (m) => has(m, 'tumble_l') && m.right < -2);
    one('jump out of a standing swing', (s) => { R.click(); s(.3); const a = R.C.isSwinging(); R.down('Space'); s(.06); R.up('Space'); const c = R.C.isSwinging(); s(.25); const at = R.clips.at(-1); s(1.3); return { a, c, at }; }, (m) => m.a && !m.c && m.at === 'jump');
    one('swing in the air', (s) => { R.down('Space'); s(.06); R.up('Space'); s(.2); R.click(); s(.2); const at = R.clips.at(-1); s(1.4); return { at }; }, (m) => m.at.includes('+'));
    one('swing while running, then jump', (s) => { R.down('KeyW'); s(.6); R.click(); s(.2); R.down('Space'); s(.06); R.up('Space'); s(.2); const at = R.clips.at(-1); s(.8); return { at, on: R.C.isSwinging() }; }, (m) => /(jump|in_air)\+/.test(m.at)); // (0x1005b310: a running jump plays the clip "in air")
    one('three swings in a row', (s) => { for (let i = 0; i < 3; i++) { R.click(); s(.95); } s(.6); return {}; }, (m) => has(m, 'attack_1'));
    one('swing, then guard at once', (s) => { R.click(); s(.2); rmb = true; s(1.6); return { b: P.isBlocking() }; }, (m) => m.b);
    one('guard, then swing, guard again', (s) => { rmb = true; s(.6); R.click(); s(.3); const a = R.C.isSwinging(); s(1.4); return { a, b: P.isBlocking() }; }, (m) => m.a && m.b);
    one('guard pressed in the air', (s) => { R.down('Space'); s(.06); R.up('Space'); rmb = true; s(.25); const at = R.clips.at(-1); s(1.4); return { at, b: P.isBlocking() }; }, (m) => m.at === 'jump' || m.at === 'fall' ? m.b : false);
    one('run, guard, run on', (s) => { R.down('KeyW'); s(.6); rmb = true; s(.6); rmb = false; s(.4); return { at: R.clips.at(-1) }; }, (m) => m.at === 'run');
    one('jump, land, jump again', (s) => { for (let i = 0; i < 2; i++) { R.down('Space'); s(.06); R.up('Space'); s(1.3); } return {}; }, (m) => m.clips.split('jump').length > 2);
  } finally { rmb = false; R.end(); delete I.isMouseDown; delete e.render; e.setPaused(false); }
  return { weapon: inv?.getEquippedWeapon?.().id, rows };
};
