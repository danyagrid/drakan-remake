// Collision test: walks Rynn (real W key) at solid level objects (collidable props, doors) and checks she stops at
// their surface instead of ending inside their box. Load like probe.js (README.md), then:
//   window.__collideTest(<max objects>) ; poll window.__collideOut
// Reports per object: start and end distance to the box, whether she ended inside, how far she actually moved.
(() => {
  window.__collideTest = async (max = 25) => {
    const e = window.__engine, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const V = e.rendererManager.camera.position.constructor;
    const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
    const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
    const boxOf = (root) => {
      const lo = new V(Infinity, Infinity, Infinity), hi = new V(-Infinity, -Infinity, -Infinity), w = new V();
      root.updateWorldMatrix(true, true);
      root.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const b = o.geometry.boundingBox;
        for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
          w.set(x, y, z).applyMatrix4(o.matrixWorld); lo.min(w); hi.max(w);
        }
      });
      return { lo, hi };
    };
    const inside = (p, b, pad = 0.05) => p.x > b.lo.x + pad && p.x < b.hi.x - pad && p.z > b.lo.z + pad && p.z < b.hi.z - pad && p.y + 0.9 > b.lo.y && p.y + 0.3 < b.hi.y;
    const pp = e._playerPos.clone();
    const ents = e.worldManager.getSpawnedEntities().filter((s) => {
      const t = s.def?.type ?? s.type; const prm = s.def?.params ?? {};
      return s.root && s.root.visible && (prm.collidable === true || t === 'door');
    }).map((s) => ({ s, b: boxOf(s.root) }))
      .filter(({ b }) => isFinite(b.lo.x) && b.hi.x - b.lo.x < 40 && b.hi.z - b.lo.z < 40 && b.hi.y - b.lo.y > 0.8)
      .sort((a, b) => a.b.lo.distanceTo(pp) - b.b.lo.distanceTo(pp)).slice(0, max);
    const out = []; window.__collideOut = out; window.__collideDone = false;
    for (const { s, b } of ents) {
      const c = new V((b.lo.x + b.hi.x) / 2, 0, (b.lo.z + b.hi.z) / 2);
      const half = Math.max(b.hi.x - b.lo.x, b.hi.z - b.lo.z) / 2;
      let placed = null;
      for (let k = 0; k < 8 && !placed; k += 1) {
        const ang = (k / 8) * Math.PI * 2; const start = new V(c.x + Math.sin(ang) * (half + 2.5), b.hi.y + 3, c.z + Math.cos(ang) * (half + 2.5));
        e.collisionWorld.raycast(start, new V(0, -1, 0), (b.hi.y - b.lo.y) + 8, hit);
        if (hit.hit && hit.point.y < b.lo.y + 1.0 && hit.point.y > b.lo.y - 1.5) placed = { p: hit.point.clone(), ang };
      }
      if (!placed) { out.push({ id: s.def?.id ?? s.id, skipped: 'no floor beside it' }); continue; }
      const yaw = Math.atan2(c.x - placed.p.x, c.z - placed.p.z) + Math.PI; // engine forward is -Z
      e.onFootMode.placeAtSpawn({ position: [placed.p.x, placed.p.y, placed.p.z], rotationY: yaw });
      await sleep(250);
      const p0 = e._playerPos.clone();
      key('keydown', 'KeyW'); await sleep(2200); key('keyup', 'KeyW'); await sleep(200);
      const p1 = e._playerPos.clone();
      const toward = new V(c.x - p0.x, 0, c.z - p0.z).normalize().dot(new V(p1.x - p0.x, 0, p1.z - p0.z));
      // A pushable moves when walked into: judge against where it is now, not its starting box (Wave 6 false alarm).
      const bNow = boxOf(s.root), slid = new V((bNow.lo.x + bNow.hi.x) / 2 - c.x, 0, (bNow.lo.z + bNow.hi.z) / 2 - c.z).length();
      out.push({ id: s.def?.id ?? s.id, model: s.def?.model, moved: +p0.distanceTo(p1).toFixed(2), towardM: +toward.toFixed(2), endedInside: inside(p1, bNow), ...(slid > 0.05 ? { objectSlidM: +slid.toFixed(2) } : {}) });
    }
    window.__collideDone = true;
    return out;
  };
})();
