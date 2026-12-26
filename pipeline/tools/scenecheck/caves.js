// Rynn through the cave entrances (original 0x10034310, case 7): in by A, Arokh waits at A; out by A, he stays; in by A and out by B, he comes to her.
//   await __caves() -> { ways: [[from, to, how far he is from A's place while she is inside, from her at the end, went meanwhile (m)]], wrong: [...] }
window.__caves = async () => {
  const e = window.__engine, f = e.flightMode, I = e.interactableSystem, L = e.levelLogic, V = e._playerPos.constructor, real = e.fixedUpdate, was = f.getSaveState(), ways = [], wrong = [];
  const doors = I.triggers.filter((t) => { const n = L.byEntity.get(t.id); return n && t.box && t.box.axes[1][0] ** 2 + t.box.axes[1][1] ** 2 > 0.5 && L.num(n, 'Task', 6) === 7; });
  const cross = (t, out) => { const n = L.byEntity.get(t.id), z = t.box.axes[1], c = t.box.center; L.done.delete(n.id); t.fired = t.inside = t.blocked = false; t.contact = t.away = 0; const p = new V();
    for (let d = -6; d <= 6; d += 0.1) { const s = out ? d : -d; p.set(c[0] + z[0] * s, c[1], c[2] + z[1] * s); e._playerPos.copy(p); I.evaluateTriggers(p, 1 / 60, false); f.updateAlways(1 / 60); } return p; };
  const rest = () => { let i = 0; do f.updateAlways(1 / 60); while (++i < 3600 && f.state === 'called'); return i / 60; };
  const L0 = L.sendLinks, saved = L.done && new Set(L.done); L.sendLinks = () => {}; e.fixedUpdate = () => {}; const riding = f.active; f.active = false; f.state = 'waiting';
  try {
    for (let i = 0; i < doors.length; i += 1) for (const j of doors.length > 1 ? [i, (i + 1) % doors.length] : [i]) {
      f.captive = false; f.known = true; f.caveId = null; const a = doors[i], b = doors[j], c = a.box.center, z = a.box.axes[1];
      f.moveTo([c[0] + z[0] * 40, c[1] + 5, c[2] + z[1] * 40], 0);
      cross(a, false); const inId = f.caveId; rest(); const at = f.pos.clone(), n = L.byEntity.get(a.id), m = (n.links ?? []).map((q) => L.nodes.get(q)).find((q) => q?.links?.includes(n.id));
      const spot = m ? new V(...m.position) : new V(c[0] + z[0] * 12, c[1], c[2] + z[1] * 12), dA = Math.hypot(at.x - spot.x, at.z - spot.z);
      const her = cross(b, true).clone(); rest(); const bn = L.byEntity.get(b.id), comes = L.num(bn, 'Does Cave Entrance Teleport?', 1) === 1, dHer = f.pos.distanceTo(her), went = f.pos.distanceTo(at);
      ways.push([n.id, bn.id, +dA.toFixed(1), +dHer.toFixed(1), +went.toFixed(1), comes]);
      if (inId !== n.id || f.caveId !== null || dA > 9 || (i === j || !comes ? went > 0.5 : dHer > 45)) wrong.push([n.id, bn.id]); await new Promise((r) => setTimeout(r, 0));
    }
  } finally { L.sendLinks = L0; L.done.clear(); saved.forEach((x) => L.done.add(x)); e.fixedUpdate = real; f.active = riding; f.applySaveState(was); }
  return { riding, ways, wrong };
};
