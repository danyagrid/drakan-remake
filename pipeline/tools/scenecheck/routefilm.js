// Pictures of creatures at their way points: await __routeFilm([['wartok_leather_06', 1160]], { cols: 6, every: 0.5 }) then screenshot; document.getElementById('zz').remove()
// Each row: the creature is put on that way point, then `cols` pictures `every` seconds apart; the text is clip, phase, feet above the ground (m).
window.__routeFilm = async (rows, o = {}) => {
  const e = window.__engine, m = e.enemyManager, R = e.enemyRoutes, V = e._playerPos.constructor, far = new V(0, -900, 0), real = e.fixedUpdate, draw = e.render, keep = [m.sleepDistSq, m.cullDistSq], cam = e.rendererManager.camera, all = m.enemies.slice();
  document.getElementById('zz')?.remove(); const el = document.createElement('div'); el.id = 'zz'; el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#222;overflow:auto;font:11px sans-serif;color:#ff0'; const w = o.w ?? 190, h = o.h ?? 150, info = [];
  e.fixedUpdate = () => {}; e.render = () => {}; m.sleepDistSq = m.cullDistSq = 1e12; const step = (s) => { for (let i = 0; i < s * 60; i++) { m.fixedUpdate(1 / 60, far, true, () => {}); e.animationSystem.update(1 / 60); } };
  try {
    for (const [id, point, pre] of rows) {
      const x = m.enemiesById.get(id), r = R.routes.get(id), p = R.points.get(point); if (!x || !p) { info.push([id, 'missing']); continue; } m.enemies.length = 0; m.enemies.push(x);
      R.leave(id); r.links = [point]; x.state = 'idle'; x.search = null; x.position.copy(p.at); x.velocity.set(0, 0, 0); R.begin(id, p.when); step(pre ?? 0.8);
      const line = document.createElement('div'); line.style.cssText = 'display:flex;gap:1px;margin-bottom:2px'; el.appendChild(line);
      for (let k = 0; k < (o.cols ?? 6); k++) {
        const f = new V(-Math.sin(x.facingYaw), 0, -Math.cos(x.facingYaw)), s = new V(f.z, 0, -f.x), tall = x.capsuleHeight, eye = x.position.clone().addScaledVector(f, tall * 1.2).addScaledVector(s, tall * 0.8); eye.y += tall * 0.7; const at = x.position.clone(); at.y += tall * 0.45; cam.position.copy(eye); cam.lookAt(at); cam.updateMatrixWorld(true);
        x.root.visible = true; draw.call(e, 0, 0); cam.position.copy(eye); cam.lookAt(at); cam.updateMatrixWorld(true); e.rendererManager.renderer.render(e.rendererManager.scene, cam);
        let low = 9; x.root.updateMatrixWorld(true); x.root.traverse((b) => { if (/^j_\d+_/.test(b.name) && !/weapon|sheath/i.test(b.name)) low = Math.min(low, b.getWorldPosition(new V()).y - x.position.y); });
        const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), src = e.rendererManager.renderer.domElement, sw = Math.min(src.width, src.height * w / h); g.drawImage(src, (src.width - sw) / 2, 0, sw, src.height, 0, 0, w, h); g.fillStyle = '#ff0'; g.fillText(`${id} ${r.clip ?? '-'} ${r.point ? r.phase : 'none'} ${low.toFixed(2)}`, 3, 11); line.appendChild(c); step(o.every ?? 0.5);
      }
      info.push([id, p.clips, r.phase]);
    }
  } finally { m.enemies.length = 0; m.enemies.push(...all); [m.sleepDistSq, m.cullDistSq] = keep; e.fixedUpdate = real; e.render = draw; }
  document.body.appendChild(el); return info;
};
