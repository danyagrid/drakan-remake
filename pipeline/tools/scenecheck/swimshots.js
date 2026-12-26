// How she lies in the water, through the game's own camera (another one shows parts the game does not draw: dark squares in the sea). Run with --draw 1.
//   await __swimShots([442, 98.25, 906]) -> [{ sheet }] (shotsave.py)
window.__swimShots = async ([x, s, z] = [442, 98.25, 906]) => {
  const e = window.__engine, P = e.onFootMode, R = __mv(), rm = e.rendererManager, src = rm.renderer.domElement, cv = document.createElement('canvas'); cv.width = 1600; cv.height = 340; const g = cv.getContext('2d'); let n = 0; const real = e.fixedUpdate; e.fixedUpdate = () => {};
  const shot = (name) => { e.render(1, .05); g.drawImage(src, n * 400, 0, 400, 320); g.fillStyle = '#ff0'; g.font = '14px sans-serif'; g.fillText(`${name}: feet ${(s - P.feetPos.y).toFixed(2)} m under, ${P.locomotionState}`, n * 400 + 6, 334); n++; };
  try { R.put(new P.feetPos.constructor(x, s - 1.38, z), 0); P.feetPos.set(x, s - 1.38, z); P.cameraPitch = 0.12; for (let i = 0; i < 40; i++) { R.step(.05); e.render(1, .05); } shot('rest'); R.down('KeyW'); for (let i = 0; i < 30; i++) { R.step(.05); e.render(1, .05); } shot('swims'); for (let i = 0; i < 8; i++) { R.step(.05); e.render(1, .05); } shot('swims on'); R.up(); R.down('Space'); for (let i = 0; i < 30; i++) { R.step(.05); e.render(1, .05); } shot('Space'); R.up(); }
  finally { e.fixedUpdate = real; R.end(); }
  return [{ sheet: cv.toDataURL('image/jpeg', .85) }];
};
