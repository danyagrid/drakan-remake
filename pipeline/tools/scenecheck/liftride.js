// 27 Dec 2026: she stands ON every lift while it goes its way: does she stay on it, without jerks? (After changes of how she rests or of the guard against walls.)
//   await __liftRide({ secs: 10 }) -> per lift: how far it moved, how much her height over it changed, longest difference between her step and the lift's
window.__liftRide = async (o = {}) => {
  const e = window.__engine, F = e.onFootMode, L = e.levelLogic, CW = e.collisionWorld, sl = (ms) => new Promise((r) => setTimeout(r, ms)), out = []; e.skipAllScenes = true; e.controlModes.setMode('on_foot'); await sl(1200); e.combatSystem.invulnerable = true;
  const V = F.feetPos.constructor, D = new V(0, -1, 0), hit = { hit: false, point: new V(), normal: new V(), distance: 0 };
  for (const m of [...(L.movers.values?.() ?? L.movers)]) { const id = m.ent.def.id; if (!/lift|elevator/.test(`${id} ${m.node.class}`)) continue; const root = m.ent.root; root.updateMatrixWorld(true);
    const lo = new V(9e9, 9e9, 9e9), hi = lo.clone().negate(), p = new V(); root.traverse((q) => { const a = q.isMesh && q.geometry.attributes.position; if (a) for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i).applyMatrix4(q.matrixWorld); lo.min(p); hi.max(p); } });
    hit.hit = false; CW.raycast(new V((lo.x + hi.x) / 2, hi.y + 0.3, (lo.z + hi.z) / 2), D, hi.y - lo.y + 1, hit); if (!hit.hit) { out.push(`${id}: no floor found on it`); continue; }
    F.feetPos.copy(hit.point); F.prevFeetPos.copy(F.feetPos); F.velocity.set(0, 0, 0); F.input.keysDown.clear(); await sl(700); L.startMover(m, 0x1000);
    const own = e.fixedUpdate, y0 = root.position.y; let low = 9e9, high = -9e9, jerk = 0, a = F.feetPos.y, b = root.position.y, first = a - b, far = 0, n = 0; e.fixedUpdate = function (...r) { const v = own.apply(this, r), y = F.feetPos.y, z = root.position.y; if (n++ > 1) jerk = Math.max(jerk, Math.abs((y - a) - (z - b))); a = y; b = z; low = Math.min(low, y - z); high = Math.max(high, y - z); far = Math.max(far, Math.abs(z - y0)); return v; };
    await sl((o.secs ?? 10) * 1000); e.fixedUpdate = own; out.push(`${high - low < 0.1 ? 'ok  ' : 'FAIL'} ${id}: moved ${far.toFixed(1)} m; her height over it ${(low - first).toFixed(3)} to ${(high - first).toFixed(3)}; longest jerk ${jerk.toFixed(3)} m; steps ${n}`); }
  return out;
};
