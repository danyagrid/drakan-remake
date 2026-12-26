// Arokh breathing flame while he flies W+D and the view is turned to the left: pictures from the player's view and from the side, and how far the
// flame leaves his head. await __arokhFlame({ look: 1.2, keys: ['KeyW','KeyD'] }) -> [{ sheet }, { rows: [s, body yaw, view yaw, neck to flame deg, bank] }] (wartok_canyons; --draw 1)
window.__arokhFlame = async (o = {}) => {
  const e = window.__engine, F = e.flightMode, I = e.input, cam = e.rendererManager.camera, V = cam.position.constructor, held = new Set(o.keys ?? ['KeyW', 'KeyD']); let dx = 0;
  if (e.controlModes.getActiveModeId() !== 'flight') { F.reveal?.(); F.startInSaddle(); e.controlModes.setMode('flight'); e.onFootMode.setHidden(true); }
  const real = ['isKeyDown', 'wasKeyPressed', 'wasMousePressed', 'isMouseDown', 'consumeMouseDelta', 'consumeWheelDelta'];
  I.isKeyDown = (c) => held.has(c); I.wasKeyPressed = () => false; I.wasMousePressed = () => false; I.isMouseDown = (b) => b === (o.button ?? 2); I.consumeMouseDelta = (v) => { v.x = dx; v.y = 0; dx = 0; return v; }; I.consumeWheelDelta = () => 0;
  const step = Object.getPrototypeOf(e).fixedUpdate, paint = Object.getPrototypeOf(e).render; e.fixedUpdate = () => {}; e.render = () => {}; e.enemyManager.enemies = []; const rows = []; let flame = null; const was = F.hooks.flame; F.hooks.flame = (from, dir, dt, c) => { flame = { from: from.clone(), dir: dir.clone() }; was(from, dir, dt, c); };
  F.state = 'air'; F.timer = 5; F.hoverFrom = -9; F.anim.play('hover', 0); F.pos.y += o.up ?? 25; F.prev.copy(F.pos); F.velocity.set(0, 0, 0);
  const cv = document.createElement('canvas'), W = 360, H = 200, cols = 4, x = cv.getContext('2d'), s = e.rendererManager.renderer.domElement; cv.width = W * cols; cv.height = H * 6; let n = 0;
  const snap = (say) => { x.filter = 'brightness(1.6)'; x.drawImage(s, (n % cols) * W, Math.floor(n / cols) * H, W, H); x.filter = 'none'; x.fillStyle = '#ff0'; x.font = '12px sans-serif'; x.fillText(say, (n % cols) * W + 4, Math.floor(n / cols) * H + 14); n++; };
  let neck = null, head = null; F.root.traverse((b) => { if (b.name === 'j_21_head') head = b; if (b.name === 'j_18_neck2') neck = b; });
  try { for (let i = 0; i < 240; i++) { const t = i / 60; F.energy = 100; const r = t > 1 && t < (o.till ?? 3) ? o.look ?? 1.2 : 0; dx = -r / 60 / 0.0022; step.call(e, 1 / 60); paint.call(e, 1, 1 / 60);
      if (i >= 40 && i % 17 === 0 && n < 24) { snap(t.toFixed(2) + ' view'); F.root.updateMatrixWorld(true); const h = head.getWorldPosition(new V()), k = neck.getWorldPosition(new V()), fwd = h.clone().sub(k).normalize(); const deg = (a) => +(a * 57.3).toFixed(0);
        rows.push([+t.toFixed(2), deg(F.yaw), deg(F.aimYaw), flame ? deg(fwd.angleTo(flame.dir)) : null, deg(F.rotor.rotation.z)]);
        const p = cam.position.clone(), q = cam.quaternion.clone(), a = F.root.rotation.y; cam.position.copy(F.root.position).add(new V(-Math.sin(a) * 9 + Math.cos(a) * 3, 9, -Math.cos(a) * 9 - Math.sin(a) * 3)); cam.lookAt(F.root.position.clone().add(new V(-Math.sin(a) * 3, 1.5, -Math.cos(a) * 3))); cam.updateMatrixWorld(true); e.rendererManager.render(); snap('from before and above'); cam.position.copy(p); cam.quaternion.copy(q); }
      if (i % 10 === 0) await new Promise((z) => setTimeout(z, 0)); }
  } finally { for (const k of real) delete I[k]; F.hooks.flame = was; delete e.fixedUpdate; delete e.render; }
  return [{ sheet: cv.toDataURL('image/jpeg', 0.85) }, { rows }];
};
