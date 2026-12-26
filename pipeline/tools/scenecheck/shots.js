// Pictures of a running level as one JPEG sheet (data URL in the result; shotsave.py writes it to a file). For looking at decorations, water, textures.
//   await __shots([{ at: [x,y,z], look: [x,y,z], name }], { w: 480, h: 300, cols: 3, quality: 'high' })      views from given places
//   await __texsheet({ size: 160, cols: 8 })      every texture of the level's meshes, with mesh name and way of blending
window.__grid = (tiles, cols, w, h) => {
  const s = document.createElement('canvas'), x = s.getContext('2d'); s.width = cols * w; s.height = Math.ceil(tiles.length / cols) * h; x.fillStyle = '#c0c'; x.fillRect(0, 0, s.width, s.height);
  tiles.forEach((t, i) => { const X = (i % cols) * w, Y = Math.floor(i / cols) * h; try { x.drawImage(t.img, X, Y, w - 2, h - 2); } catch { /* no picture */ }
    x.fillStyle = '#000a'; x.fillRect(X, Y, w - 2, 13); x.fillStyle = '#fff'; x.font = '11px sans-serif'; x.fillText(t.name, X + 3, Y + 10, w - 8); });
  return s.toDataURL('image/jpeg', 0.8);
};
window.__shots = async (views, o = {}) => {
  const e = __engine, m = e.rendererManager, cam = m.camera, w = o.w ?? 480, h = o.h ?? 300, tiles = [], V = cam.position.constructor;
  if (o.quality) e.setQuality(o.quality);
  const real = e.render, fixed = e.fixedUpdate; e.render = () => {}; if (o.still !== false) e.fixedUpdate = () => {};
  try {
    for (const v of views) {
      cam.position.set(...v.at); cam.up.set(0, 1, 0); cam.lookAt(new V(...v.look)); cam.updateMatrixWorld();
      for (let i = 0; i < 3; i += 1) { m.cullFrameCounter = 0; m.cullIndexDirty = true; m.render(); await new Promise((r) => setTimeout(r, 60)); }
      m.render(); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(m.renderer.domElement, 0, 0, w, h);
      tiles.push({ img: c, name: v.name ?? v.at.map(Math.round).join(',') });
    }
  } finally { delete e.render; delete e.fixedUpdate; if (e.render !== real) e.render = real; if (e.fixedUpdate !== fixed) e.fixedUpdate = fixed; }
  return { sheet: __grid(tiles, o.cols ?? 3, w, h) };
};
window.__texsheet = async (o = {}) => {
  const seen = new Map();
  __engine.rendererManager.scene.traverse((n) => { if (!n.isMesh) return; for (const m of [n.material].flat()) if (m?.map?.image && !seen.has(m.map.uuid)) {
    let p = n, top = n.name; while (p.parent && !top) { p = p.parent; top = p.name; } seen.set(m.map.uuid, { img: m.map.image, name: `${top} ${m.name} ${m.transparent ? 'blend' : m.alphaTest ? 'mask' : 'solid'} ${m.map.image.width}` }); } });
  return { count: seen.size, sheet: __grid([...seen.values()].slice(o.from ?? 0, (o.from ?? 0) + (o.most ?? 64)), o.cols ?? 8, o.size ?? 160, (o.size ?? 160) + 12) };
};
