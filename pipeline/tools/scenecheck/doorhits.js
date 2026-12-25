// Every door and gate against Rynn's body: she stands, walks, runs and jumps in its way from both sides while it opens
// and closes, and E is hammered. A closing door must open again on contact (owner's rule), never stand in her, never
// carry her along, and never lock her out of a doorway she could pass with the leaf taken away. Needs moves.js.
//   await __doorHits({ rounds: 40, only: 'id' }) -> { doors, hits, bad: [[id, what, detail]] }
window.__doorHits = async (o = {}) => {
  const e = window.__engine, s = e.interactableSystem, V = e._playerPos.constructor, dt = 1 / 60, bad = [], real = e.fixedUpdate; let n = 0, hits = 0, seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, near = [];
  const R = __mv(); e.fixedUpdate = () => {}; const bodies = s.bodies; s.bodies = () => [];
  try {
    for (const d of s.doors) {
      if (o.only && d.id !== o.only) continue; if (d.swingAngle === null && d.openSpeed === null) continue; n++;
      const keep = [d.requiresKey, d.locked, d.lockAfterClosing, d.open]; d.requiresKey = null; d.locked = d.lockAfterClosing = false;
      const mesh = d.blocker.children[0]; mesh.updateWorldMatrix(true, false); const c = new V().setFromMatrixPosition(mesh.matrixWorld);
      const nrm = new V(Math.sin(d.closedRotY), 0, Math.cos(d.closedRotY)), along = new V(nrm.z, 0, -nrm.x);
      const h = { hit: false, distance: 0, point: new V(), normal: new V() };
      const floor = (p) => { h.hit = false; e.collisionWorld.raycast(new V(p.x, c.y + 0.3, p.z), new V(0, -1, 0), 4, h); return h.hit ? h.point.y : null; };
      const spot = (side, off, x = 0) => { const p = c.clone().addScaledVector(nrm, side * off).addScaledVector(along, x); const y = floor(p); if (y === null) return null; p.y = y; return p; };
      const face = (side) => Math.atan2(nrm.x * side, nrm.z * side); // looks through the door from that side
      const set = (open) => { s.setDoorOpen(d.id, open, false); d.animProgress = open ? 1 : 0; d.spin = 0; s.poseDoor(d, d.animProgress); d.solidAt = d.animProgress; s.placeLeaf(d); };
      let least = 9, shove = 0; const go = (sec) => R.step(sec, (P) => { const was = d.open, b = P.feetPos.clone(); s.updateAnimationsAndDebris(dt, P.feetPos); if (!was && d.open) hits++; least = Math.min(least, Math.max(...[0, 0.25, -0.25].map((u) => s.leafGap(d, d.solidAt, P.feetPos.clone().setY(P.feetPos.y + u))))); });
      for (const side of [1, -1]) {
        const a = spot(side, 1.4), z = spot(-side, 1.2); if (!a || !z || Math.abs(a.y - z.y) > 1) { near.push([d.id, side, a && z ? 'step ' + (a.y - z.y).toFixed(1) : 'no floor']); continue; }
        // through the open doorway, the leaf swung away from her
        const pass = (solid) => { R.put(a, face(side)); s.lastPlayerPos = a.clone(); set(false); d.open = false; s.setDoorOpen(d.id, true, false); set(true); if (!solid) e.collisionWorld.removeChunk(d.collisionChunkId); R.down('KeyW'); R.step(1.6); R.up(); return R.P.feetPos.clone().sub(c).dot(nrm) * side < -0.5; };
        const pair = d.swingAngle === null ? [] : s.doors.filter((x) => x !== d && x.swingAngle !== null && x.closedPos.distanceTo(d.closedPos) < 2.6); for (const x of pair) e.collisionWorld.removeChunk(x.collisionChunkId); // the other leaf of a double door
        const free = pass(false), through = pass(true); for (const x of pair) s.placeLeaf(x);
        if (d.swingAngle !== null && free && !through) bad.push([d.id, side, 'open leaf blocks the doorway']);
        // stands in the doorway while it closes
        const m = spot(side, 0.05); if (m && free) { set(true); R.put(m, face(side)); least = 9; const p0 = R.P.feetPos.clone(); s.setDoorOpen(d.id, false, false); let re = false; for (let k = 0; k < 90 && !re; k++) { go(0.1); re = d.open; } const mv = R.P.feetPos.distanceTo(p0); go(3);
          if (!re && s.leafGap(d, 0, R.P.feetPos) < 0.3) bad.push([d.id, side, 'closed on her', +least.toFixed(2)]); if (re && !d.open) bad.push([d.id, side, 'did not stay open']); if (mv > 0.25) bad.push([d.id, side, 'carried her', +mv.toFixed(2)]); }
      }
      const start = spot(1, 1.4) || spot(-1, 1.4); if (!start) { bad.push([d.id, 'no place to stand']); continue; }
      for (let k = 0; k < (o.rounds || 40); k++) {
        const side = rnd() < 0.5 ? 1 : -1, p = spot(side, rnd() * 1.6, (rnd() - 0.5) * 1.6); if (!p) continue;
        set(rnd() < 0.7); if (s.leafGap(d, d.solidAt, p) < 0.36) continue; R.put(p, face(side) + (rnd() - 0.5) * 2); if (s.leafGap(d, d.solidAt, R.P.feetPos) < 0.3) continue; least = 9;
        const keys = [[], ['KeyW'], ['KeyW'], ['ShiftLeft', 'KeyW'], ['KeyA'], ['KeyD', 'KeyW'], ['KeyS'], ['KeyW', 'Space']][k % 8]; let far = 0;
        for (let j = 0; j < 10; j++) { if (rnd() < 0.5) s.setDoorOpen(d.id, !d.open, false); R.down(...keys); go(0.05 + rnd() * 0.5); if (rnd() < 0.4) R.up(); far = Math.max(far, Math.abs(R.P.feetPos.y - p.y)); }
        R.up(); go(9); const q = R.P.feetPos;
        if (least < 0.15) bad.push([d.id, 'leaf stood in her', +least.toFixed(2), k]); h.hit = false; e.collisionWorld.raycast(new V(q.x, q.y + 0.5, q.z), new V(0, -1, 0), 6, h); if (!h.hit) bad.push([d.id, 'fell out', k, [p, q].map((v) => [v.x, v.y, v.z].map((t) => +t.toFixed(1))), keys.join('+')]);
        if ((d.swingAngle !== null && d.spin !== 0) || (d.animProgress !== (d.open ? 1 : 0) && s.leafGap(d, d.solidAt, q) > 0.6)) bad.push([d.id, 'not settled', +d.animProgress.toFixed(2), d.open, k]);
      }
      [d.requiresKey, d.locked, d.lockAfterClosing] = keep; set(keep[3]); await new Promise((r) => setTimeout(r));
    }
  } finally { R.end(); e.fixedUpdate = real; s.bodies = bodies; }
  return { doors: n, hits, skipped: near, bad };
};
