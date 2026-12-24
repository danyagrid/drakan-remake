// Four views of the running level next to each other: look over light, fog and darkness. __look(quality)
window.__look = async (quality = 'medium', skip = 0) => {
  const e = window.__engine; const sl = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 40 && (e.cutscenePlayer.isPlaying() || e.sceneDepth > 0); i++) { e.cutscenePlayer.skip(); await sl(100); }
  if (e.controlModes.getActiveModeId() === 'flight') { e.controlModes.setMode('on_foot'); e.onFootMode.setHidden(false); }
  e.setQuality(quality); e.combatSystem.invulnerable = true; document.getElementById('zz')?.remove();
  const en = e.worldManager.getSpawnedEntities().filter((s) => /enemy|potion|weapon/.test(s.def.type));
  const g = document.createElement('div'); g.id = 'zz'; g.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#333;display:flex;flex-wrap:wrap;gap:4px';
  const lum = [];
  for (let i = 0; i < 4; i++) {
    const p = en.length ? en[Math.floor(en.length * ((i + 0.3) / 4) + skip) % en.length].def.position : e.checkpoint.position; const yaw = i * 1.4;
    e.onFootMode.placeAtSpawn({ position: [p[0] + 1.2, p[1] + 0.3, p[2] + 1.2], rotationY: yaw }); e.onFootMode.cameraYaw = yaw; await sl(1600);
    const c = document.createElement('canvas'); c.width = 480; c.height = 340; e.rendererManager.render();
    const x = c.getContext('2d'); x.drawImage(e.rendererManager.renderer.domElement, 0, 0, 480, 340); g.appendChild(c);
    const d = x.getImageData(0, 0, 480, 340).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += (d[k] + d[k + 1] + d[k + 2]) / 3; lum.push(Math.round(s / (d.length / 4)));
  }
  document.body.appendChild(g); return lum;
};
