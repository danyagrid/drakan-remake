// Pictures of the level's water and lava, from above the shore and close by, twice each half a second apart: does it move, does it look like the original's?
//   await __waterShots({ n: 3, full: true: with the materials of high graphics }) -> [{ cells }, { sheet: jpeg, moved: share of changed pixels }, ...] (needs --draw 1)
window.__waterShots = async (o = {}) => {
  const e = window.__engine, V = e.onFootMode.feetPos.constructor, vols = e.worldManager.activeLevel.waterVolumes.filter((v) => !v.unseen), out = [{ cells: vols.length }];
  e.setPaused(true); const cam = e.rendererManager.camera, own = e.render; e.render = () => {};
  const mids = vols.map((v) => new V((v.bounds[0][0] + v.bounds[1][0]) / 2, v.surfaceY, (v.bounds[0][2] + v.bounds[1][2]) / 2)), near = (p) => mids.filter((m) => m.distanceTo(p) < 14).length;
  const places = []; for (let i = 0; i < mids.length; i += Math.max(1, Math.floor(mids.length / 300))) places.push([near(mids[i]), mids[i]]); places.sort((a, b) => b[0] - a[0]);
  const used = []; for (const [, p] of places) { if (used.length < (o.n ?? 3) && used.every((u) => u.distanceTo(p) > 40)) used.push(p); }
  const c = document.createElement('canvas'), W = 640, H = 360; c.width = W; c.height = H * 2; const x = c.getContext('2d', { willReadFrequently: true });
  try {
    for (const [i, p] of used.entries()) {
      e.collisionWorld.updateStreaming?.(p); const px = [];
      for (const k of [0, 1]) {
        cam.position.set(p.x + 5, p.y + 3, p.z + 5); cam.lookAt(p.x - 3, p.y, p.z - 3); cam.updateMatrixWorld();
        e.worldManager.update((e.elapsedTime ?? 100) + i * 10 + k * .5); if (o.full) e.rendererManager.renderer.render(e.rendererManager.scene, cam); else e.rendererManager.render();
        x.drawImage(e.rendererManager.renderer.domElement, 0, k * H, W, H); px.push(x.getImageData(0, k * H, W, H).data);
      }
      let n = 0; for (let j = 0; j < px[0].length; j += 4) if (Math.abs(px[0][j] - px[1][j]) + Math.abs(px[0][j + 1] - px[1][j + 1]) + Math.abs(px[0][j + 2] - px[1][j + 2]) > 6) n++;
      out.push({ sheet: c.toDataURL('image/jpeg', .85), moved: +(n / (W * H)).toFixed(3), at: p.toArray().map((v) => +v.toFixed(1)) });
    }
  } finally { e.render = own; e.setPaused(false); }
  return out;
};
