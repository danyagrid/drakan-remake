// A scene in a wide picture as contact sheets: await __wideFilm('381_1_1', { from: 0, to: 61, every: 1 }) -> [{ sheet: dataURL }] (shotsave.py); run with --draw 400, --size 1260,540; { look: 'Rynn', near: 1.2, turn: 0.6 } looks one of them in the face instead
window.__wideFilm = async (id, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), W = o.w ?? 420, H = Math.round(W * 9 / 21), cols = o.cols ?? 4, per = cols * (o.rows ?? 8), shots = {};
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
  const tr = c.activeTrack; e.setPaused(true); const draw = e.render.bind(e); e.render = () => {}; let cv = null, x = null, n = 0, next = o.from ?? 0; const s = e.rendererManager.renderer.domElement;
  try { while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.to ?? 1e9) - 0.02) {
    c.update(1 / 60); if (c.activeTrack !== tr) break; if (c.activeElapsed < next) continue; next += o.every ?? 1;
    if (o.look) { const k = c.actors.actors.find((q) => q.data.name === o.look), cam = e.rendererManager.camera, V = cam.position.constructor; let h = null; k.root.updateWorldMatrix(true, true); k.root.traverse((b) => { if (b.isBone && /head/i.test(b.name) && !/hair/i.test(b.name)) h ??= b; }); const p = h.getWorldPosition(new V()), turn = o.turn ?? 0, d = new V(-Math.sin(turn), 0.15, -Math.cos(turn)).applyQuaternion(k.root.quaternion).multiplyScalar(o.near ?? 2); cam.position.copy(p).add(d); cam.lookAt(p); cam.updateMatrixWorld(true); }
    Object.getPrototypeOf(e.rendererManager).render.call(e.rendererManager); /* also when the runner draws every Nth only */ if (n % per === 0) { cv = document.createElement('canvas'); cv.width = W * cols; cv.height = H * (o.rows ?? 8); x = cv.getContext('2d'); }
    const k = n % per, X = (k % cols) * W, Y = Math.floor(k / cols) * H; x.filter = 'brightness(1.8)'; x.drawImage(s, X, Y, W, H); x.filter = 'none'; x.fillStyle = '#ff0'; x.font = '12px sans-serif'; x.fillText(c.activeElapsed.toFixed(2), X + 4, Y + 13); x.strokeStyle = '#f004'; const m = (W - H * 4 / 3) / 2; x.strokeRect(X + m, Y, W - 2 * m, H); n++;
    if (n % per === 0) shots['sheet_' + (n / per - 1)] = cv.toDataURL('image/jpeg', 0.8); if (n % 4 === 0) await sleep(0);
  } if (n % per) shots['sheet_' + Math.floor(n / per)] = cv.toDataURL('image/jpeg', 0.8);
  } finally { delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(50); } }
  return Object.values(shots).map((sheet) => ({ sheet }));
};
