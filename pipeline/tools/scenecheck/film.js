// A film strip of Rynn doing something, on a private clock, to look at. Needs moves.js.
//   await __film([{ name, keys: ['KeyW'], warm: .8, secs: .7, every: 5, side: 1.2, weapon: 'long_sword', pre: (R) => {}, at: [x,y,z], yaw: 0, height, dist, high }]) then screenshot; document.getElementById('zz').remove()
window.__film = async (rows, o = {}) => {
  const R = __mv(), e = R.e, V = R.P.feetPos.constructor, inv = R.C.inventory, spot = __open(), real = e.render; e.render = () => {}; e.fixedUpdate = () => {};
  document.getElementById('zz')?.remove(); const el = document.createElement('div'); el.id = 'zz'; el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#222;overflow:auto;font:11px sans-serif;color:#ff0'; const info = [];
  const cam = e.rendererManager.camera, w = o.w ?? 120, h = o.h ?? 150;
  try {
    for (const r of rows) {
      if (r.weapon) for (let i = 0; i < 14 && inv.getEquippedWeapon().id !== r.weapon; i++) { inv.cycleWeapon(1); }
      R.put(r.at ? new V(...r.at) : spot.p, r.yaw ?? 0); R.step(r.weapon ? 2.5 : .2); r.pre?.(R); R.clips.length = 0; R.down(...(r.keys ?? [])); R.step(r.warm ?? .8);
      const line = document.createElement('div'); line.style.cssText = 'display:flex;gap:1px;margin-bottom:2px'; const name = document.createElement('div'); name.style.width = '70px'; name.textContent = r.name; line.appendChild(name); el.appendChild(line);
      const n = Math.round((r.secs ?? .7) * 60), every = r.every ?? 5;
      for (let i = 0; i < n; i++) {
        R.step(1 / 60); r.each?.(R, i); if (i % every) continue;
        const keep = [cam.position.clone(), cam.quaternion.clone()], p = R.P.feetPos, y = R.P.facingYaw + (r.side ?? 1.2), d = r.dist ?? 2.8;
        R.P.avatarGroup.position.copy(p); cam.position.set(p.x - Math.sin(y) * d, p.y + (r.high ?? 1.3), p.z - Math.cos(y) * d); cam.lookAt(new V(p.x, p.y + 0.95, p.z)); cam.updateMatrixWorld(); e.rendererManager.render();
        const s = e.rendererManager.renderer.domElement, c = document.createElement('canvas'), f = Math.min(s.width / w, s.height / h) * 0.85; c.width = w; c.height = h; const x = c.getContext('2d'); x.filter = `brightness(${o.bright ?? 2.2})`; x.drawImage(s, (s.width - w * f) / 2, (s.height - h * f) / 2, w * f, h * f, 0, 0, w, h); line.appendChild(c); cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]);
      }
      info.push([r.name, R.clips.join('>'), +R.P.velocity.length().toFixed(2)]);
    }
  } finally { R.end(); delete e.render; if (e.render !== real) e.render = real; }
  document.body.appendChild(el); return info;
};
