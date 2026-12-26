// 26 Dec 2026 (owner: "if you go under the lift it should kill you??"): Rynn stands under every lift of the level while it comes down, and in every death box.
// The original: only "Damage" of the lift counts (0x100390f0; 0 for most, 1000 for the one on the Islands), a death box gives its "Damage (hp/s)" (0x100a3920).
//   await __lifts({ part: "lifts" | "boxes" })
window.__lifts = async (o = {}) => {
  const e = window.__engine, F = e.onFootMode, C = e.combatSystem, L = e.levelLogic, sl = (ms) => new Promise((r) => setTimeout(r, ms)), out = []; let bad = 0; e.skipAllScenes = true; e.controlModes.setMode('on_foot'); await sl(1500);
  const V = e._playerPos.constructor, say = (ok, s) => { if (!ok) bad++; out.push(`${ok ? 'ok  ' : 'FAIL'} ${s}`); }, movers = [...(L.movers.values?.() ?? L.movers)], hits = [], real = C.applyDirectDamage;
  C.applyDirectDamage = function (n, by, ...r) { hits.push([Math.round(n), by]); return undefined; };
  try {
    if (o.part !== "boxes") for (const m of movers) { const id = m.ent.def.id; if (!/lift|elevator/.test(`${id} ${m.node.class}`)) continue; const root = m.ent.root, hurts = L.num(m.node, 'Damage', 0);
      // its underside: the lowest point of its shape
      const box = new V(9e9, 9e9, 9e9), top = new V(-9e9, -9e9, -9e9), p = new V(); root.updateMatrixWorld(true); root.traverse((q) => { const a = q.isMesh && q.geometry.attributes.position; if (a) for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i).applyMatrix4(q.matrixWorld); box.min(p); top.max(p); } });
      L.startMover(m, 0x1000); const under = root.position.y - box.y, y0 = root.position.y; let least = 9e9, most = -9e9, t = performance.now(), touched = 0; hits.length = 0; const mid = new V((box.x + top.x) / 2, 0, (box.z + top.z) / 2), off = root.position.clone().setY(0).sub(mid);
      while (performance.now() - t < 12000) { const bottom = root.position.y - under; least = Math.min(least, root.position.y); most = Math.max(most, root.position.y); F.feetPos.set(root.position.x - off.x, bottom - 1.55, root.position.z - off.z); F.velocity.set(0, 0, 0); touched++; await sl(16); }
      const sum = hits.filter((h) => h[1] === id).reduce((a, h) => a + h[0], 0), others = [...new Set(hits.filter((h) => h[1] !== id).map((h) => h[1]))];
      say(hurts > 0 && most - least > 0.5 ? sum > 0 : sum === 0, `${id} (${m.node.class}, damage ${hurts}) moved ${(most - least).toFixed(1)} m: under it ${sum} damage by the lift; others ${others.join('+') || 'none'}`); }
    if (o.part !== "lifts") for (const h of L.hazards) { const on = L.enabled.get(h.node.id); hits.length = 0; const [x, y, z] = h.node.position; const t = performance.now(); while (performance.now() - t < 700) { F.feetPos.set(x, y + Math.min(0, h.min.y) * 0.5, z); F.velocity.set(0, 0, 0); await sl(16); }
      const sum = hits.filter((q) => q[1] !== 'fall').reduce((a, q) => a + q[0], 0); say(on ? sum > 0 : true, `box ${h.node.id} (${h.node.class}, ${h.damage} hp/s) ${on ? 'on' : 'off'}: ${sum} damage in 0.7 s, ${hits.length} times`); }
  } finally { C.applyDirectDamage = real; }
  return [`${bad} wrong`, ...out];
};
