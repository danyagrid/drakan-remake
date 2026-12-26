// Creatures that walk or run in play: how fast does the foot that carries them slide over the ground (owner, 26 Dec 2026: "the big wartok is still gliding")?
// Needs goto.js.  await __feetPlay({ only: /wartok_plate/, seconds: 6, rate: 144, max: 6 })
//   -> [id, clip, m/s he goes, m/s his carrying foot slides, share of the two, pictures, tempo of the clip]
window.__feetPlay = async (o = {}) => {
  const e = window.__engine, E = e.enemyManager, P = e.onFootMode, A = e.animationSystem, V = P.feetPos.constructor, step = Object.getPrototypeOf(e).fixedUpdate, paint = Object.getPrototypeOf(e).render, rate = o.rate ?? 144, dt = 1 / rate, out = [];
  e.fixedUpdate = () => {}; e.render = () => {}; const m = e.rendererManager; m.render = () => {}; const god = e.combatSystem.invulnerable; e.combatSystem.invulnerable = true;
  try {
    let done = 0; for (const en of [...E.enemies]) {
      if (!(o.only ?? /./).test(en.id) || en.state === 'dead' || done >= (o.max ?? 6)) continue; const at = en.position.clone(), h = { hit: false, distance: 0, point: new V(), normal: new V() }; let ok = false;
      for (let k = 0; k < 16 && !ok; k++) { const a = k * Math.PI / 8, d = new V(Math.sin(a), 0, Math.cos(a)); e.collisionWorld.raycast(at.clone().setY(at.y + 1), d, 11, h); if (h.hit) continue; const q = at.clone().addScaledVector(d, 10); e.collisionWorld.raycast(q.clone().setY(q.y + 2), new V(0, -1, 0), 5, h); if (!h.hit || h.normal.y < 0.8) continue; P.placeAtSpawn({ position: [q.x, h.point.y + 0.05, q.z], rotationY: a }); ok = true; }
      if (!ok) continue; done++; const act = () => A.actors.get(en.id), feet = [], rows = {}; let over = 0, was = null; const drawn = (b) => { let q = b; while (q.parent && (q.isBone || q.parent.isBone)) q = q.parent; q = q.parent ?? q; return new V().setFromMatrixPosition(q.matrixWorld); }; // (his drawn body: his own place steps 60 times a second)
      for (let t = 0; t < (o.seconds ?? 6); t += dt) {
        over += dt; while (over >= 1 / 60 - 1e-9) { step.call(e, 1 / 60); over -= 1 / 60; } paint.call(e, Math.min(1, over * 60), dt); const n = act(), root = n?.root ?? n?.model ?? en.mesh; if (!n) break; const clip = n.activeMixerAction?.getClip().name ?? '';
        if (!feet.length) (root.traverse ? root : en.mesh).traverse((b) => { if (b.isBone && /foot|toe|ankle|heel|hoof|paw|claw/i.test(b.name)) feet.push(b); }); if (!feet.length) break; feet[0].updateWorldMatrix(true, true);
        const f = feet.map((b) => { b.updateWorldMatrix(true, false); return new V().setFromMatrixPosition(b.matrixWorld); }), y = en.position.y; const r = (rows[clip] ??= []); r.push({ f, y, p: drawn(feet[0]), next: was === clip, tempo: n.activeMixerAction?.timeScale }); was = clip;
        if (Math.round(t * rate) % 60 === 0) await new Promise((q) => setTimeout(q, 0));
      }
      for (const [clip, r] of Object.entries(rows)) { if (r.length < 30) continue; const low = feet.map((_, k) => Math.min(...r.map((x) => x.f[k].y - x.y))), least = Math.min(...low); let far = 0, sec = 0, way = 0;
        for (let i = 1; i < r.length; i++) { const a = r[i - 1], b = r[i]; if (!b.next) continue; const w = Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z); if (w < 0.3 * dt || w > 0.4) continue; let v = Infinity; feet.forEach((_, k) => { if (low[k] < least + 0.12 && a.f[k].y - a.y < low[k] + 0.04 && b.f[k].y - b.y < low[k] + 0.04) v = Math.min(v, Math.hypot(a.f[k].x - b.f[k].x, a.f[k].z - b.f[k].z)); }); if (v < 1) { far += v; way += w; sec += dt; } }
        if (sec > 0.1) out.push([en.id, clip, +(way / sec).toFixed(2), +(far / sec).toFixed(2), +(far / way).toFixed(2), Math.round(sec * rate), +(r.at(-1).tempo ?? 0).toFixed(2)]); }
    }
  } finally { delete e.fixedUpdate; delete e.render; delete m.render; e.combatSystem.invulnerable = god; }
  return out.sort((a, b) => b[4] - a[4]);
};
