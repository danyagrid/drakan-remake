// Rynn's clips as rows of pictures (or any clip file): await __clipStrip([{ clip: 'death', times: 10 }, { clip: '6_4kneel', file: 'models/cutscene/rynn.glb', from: 3, to: 6 }])
window.__clipStrip = async (rows, o = {}) => {
  const R = __mv(), e = R.e, V = R.P.feetPos.constructor, spot = __open(), real = e.render; e.render = () => {}; e.fixedUpdate = () => {}; const entry = e.animationSystem.actors.get('player'), info = [];
  document.getElementById('zz')?.remove(); const el = document.createElement('div'); el.id = 'zz'; el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#222;overflow:auto;font:11px sans-serif;color:#ff0'; const cam = e.rendererManager.camera, w = o.w ?? 64, h = o.h ?? 90;
  try {
    R.put(o.at ? new V(...o.at) : spot.p, 0); entry.mixer.stopAllAction();
    for (const r of rows) {
      const clips = r.file ? (await e.assetProvider.loadGltf(r.file)).animations : null, clip = clips ? clips.find((c) => c.name === r.clip) : e.animationSystem.resolveSourceClip(entry, r.clip); if (!clip) { info.push([r.clip, 'missing']); continue; }
      const a = entry.mixer.clipAction(clip); a.reset().play(); a.paused = true; const n = r.times ?? 10, t0 = r.from ?? 0, t1 = r.to ?? clip.duration; info.push([r.clip, +clip.duration.toFixed(2)]);
      const line = document.createElement('div'); line.style.cssText = 'display:flex;gap:1px;margin-bottom:2px'; el.appendChild(line);
      for (let i = 0; i < n; i++) {
        a.time = t0 + (t1 - t0) * i / (n - 1); entry.mixer.update(0); const p = R.P.feetPos, y = (r.side ?? 1.3); const keep = [cam.position.clone(), cam.quaternion.clone()];
        R.P.avatarGroup.position.copy(p); cam.position.set(p.x - Math.sin(y) * 2.8, p.y + 1, p.z - Math.cos(y) * 2.8); cam.lookAt(new V(p.x, p.y + 0.8, p.z)); cam.updateMatrixWorld(); e.rendererManager.render();
        const s = e.rendererManager.renderer.domElement, c = document.createElement('canvas'), f = Math.min(s.width / w, s.height / h) * 0.9; c.width = w; c.height = h; const x = c.getContext('2d'); x.filter = 'brightness(2.4)'; x.drawImage(s, (s.width - w * f) / 2, (s.height - h * f) / 2, w * f, h * f, 0, 0, w, h); x.filter = 'none'; x.fillStyle = '#ff0'; x.fillText(a.time.toFixed(2), 2, 10); line.appendChild(c); cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]);
      }
      a.stop();
    }
  } finally { R.end(); delete e.render; if (e.render !== real) e.render = real; }
  document.body.appendChild(el); return info;
};
