// 27 Dec 2026 (owner, Firefox: "the health bar is still invisible"; a dark disc with the number): the globe and Arokh's mark must not hang on pictures the
// browser fetches for the style sheet.   await __globe() -> [faults, what was found]
window.__globe = async () => {
  const bad = [], got = {}, sl = (ms) => new Promise((r) => setTimeout(r, ms)); await sl(1500);
  const px = (q, x, y) => { const c = document.querySelector(q); return c?.getContext ? [...c.getContext('2d').getImageData(x, y, 1, 1).data] : null; };
  got.red = px('.hud-orb-red', 69, 90); got.redSide = px('.hud-orb-red', 20, 62); got.claw = px('.hud-orb-claw', 150, 150);
  if (!got.red || got.red[3] < 200 || got.red[0] < 2 * got.red[1]) bad.push('no red in the globe');
  if (!got.redSide || got.redSide[3] < 200) bad.push('left half missing'); if (!got.claw || got.claw[3] < 100) bad.push('no claw');
  const m = document.querySelector('canvas.arokh-mark'); got.mark = m && m.width; if (!m || ![...m.getContext('2d').getImageData(0, 0, m.width, m.height).data].some((v) => v)) bad.push("no picture in Arokh's mark");
  for (const q of document.querySelectorAll('#hud-root, #hud-root *')) for (const p of [null, '::before', '::after']) { const b = getComputedStyle(q, p).backgroundImage; if (/blob:/.test(b)) bad.push(`${q.className}${p ?? ''} hangs on ${b.slice(0, 24)}`); }
  return [bad, got];
};
