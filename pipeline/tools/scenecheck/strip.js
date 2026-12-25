// Film strip of a scene: await __strip('381_1_1', [35.4, 35.6, ...], { cols: 4, w: 240, h: 150, look: 'Huege P1' }) puts the frames next to
// each other over the page (screenshot it). `look`: film this actor from `dist` m in front instead of the scene's own camera.
window.__strip = async (id, times, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), dt = 1 / 60;
  document.getElementById('zz')?.remove();
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(100); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(50);
  const tr = c.activeTrack; if (!tr) return 'not played';
  const g = document.createElement('div'); g.id = 'zz'; g.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#222;display:flex;flex-wrap:wrap;align-content:flex-start;gap:2px';
  e.setPaused(true); const real = e.render; e.render = () => {}; const cam = e.rendererManager.camera; let n = 0;
  try {
    for (const want of [...times].sort((a, b) => a - b)) {
      while (c.activeTrack === tr && c.activeElapsed < want) { c.update(dt); if (++n % 90 === 0) await sleep(0); }
      if (c.activeTrack !== tr) break;
      const keep = [cam.position.clone(), cam.quaternion.clone()];
      const a = o.look && c.actors.actors.find((x) => x.data.name === o.look);
      if (a?.root) {
        let hip = null; a.root.traverse((x) => { if (x.isBone && !hip) hip = x; }); const p = (hip ?? a.root).getWorldPosition(new V());
        const d = o.dist ?? 3, y = o.angle ?? 0.8; cam.position.set(p.x + Math.sin(y) * d, p.y + 0.4, p.z + Math.cos(y) * d); cam.lookAt(p);
      }
      cam.updateMatrixWorld(); e.rendererManager.render();
      const w = o.w ?? 230, h = o.h ?? 150, k = document.createElement('canvas'); k.width = w; k.height = h; const x = k.getContext('2d');
      const src = e.rendererManager.renderer.domElement, s = Math.min(src.width / w, src.height / h);
      x.filter = 'brightness(' + (o.bright ?? 1.8) + ')'; x.drawImage(src, (src.width - w * s) / 2, (src.height - h * s) / 2, w * s, h * s, 0, 0, w, h); x.filter = 'none'; x.fillStyle = '#ff0'; x.font = '12px sans-serif'; x.fillText(want.toFixed(2), 4, 12);
      g.appendChild(k); cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]);
    }
  } finally { e.render = real; delete e.render; e.setPaused(false); }
  document.body.appendChild(g); for (let i = 0; i < 40 && c.isPlaying(); i++) { c.skip(); await sleep(100); }
  return g.children.length;
};
