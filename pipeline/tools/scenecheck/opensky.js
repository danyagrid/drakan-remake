// Rain and snow only where the level lies open to the sky (dragon.rfl 0x10094280). Counts the drops drawn with the camera at each place.
//   await __openSky([[x, y, z, 'cave'], ...]) -> [name, drops drawn, drops there would be without the rule, open share of the columns round it]
window.__openSky = async (places) => {
  const e = window.__engine, E = e.effects, S = E.openSky, sl = (ms) => new Promise((r) => setTimeout(r, ms)), out = []; await sl(500); e.setPaused(true);
  for (const w of E.weather.values()) { w.on = true; w.amount = 1; }
  for (const [x, y, z, name] of places) {
    E.eye.set(x, y + 1.5, z); let n = 0, all = 0; const own = S?.at.bind(S);
    for (const w of E.weather.values()) { w.sheet = null; E.drawWeather(w); const b = w.sheet.batch, add = b.add.bind(b); b.add = () => { n++; }; E.drawWeather(w); if (S) S.at = () => true; b.add = () => { all++; }; E.drawWeather(w); if (S) S.at = own; b.add = add; }
    let open = 0; for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) if (!S || S.at(x + i * 4, z + k * 4, y + 1.5)) open++; out.push([name, n, all, open + ' of 25']);
  }
  return out;
};
