// The queen's own attacks (original 0x101094f0) and a succubus on the ground (0x1010cdf0): one flyer alone against a target that stands still, no other thinking.
//   await __queenMoves({ species: 'queen' | 'succubus', secs: 60, n: 2 })
//   -> { id, minds: {state: times}, clips, hits, damage, under: deepest place below the ground (m), jump, body: longest way in one step of the model and of its first bone, which one sees (m), shots, log }
window.__queenMoves = async (o = {}) => {
  const e = window.__engine, d = e.enemyDragons, all = d.flyers.slice(), real = e.fixedUpdate, hooks = d.hooks, V = e._playerPos.constructor, out = [], C = e.collisionWorld;
  const kind = o.species ?? 'queen', set = all.filter((f) => f.id.startsWith(kind) && !f.dead && (!o.id || f.id === o.id)); e.fixedUpdate = () => {};
  try {
    for (const f of set.slice(0, o.n ?? 2)) {
      const keep = [f.root.visible, f.root.position.clone(), f.root.rotation.clone()]; f.root.visible = true; f.dormant = false; f.onSight = null; f.way = null; d.flyers.length = 0; d.flyers.push(f);
      // The target stands on level ground in sight.
      let at = null; for (let r = 4; r < 40 && !at; r += 3) for (let a = 0; a < 6.28 && !at; a += 0.5) { const p = f.root.position, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, g = C.footing(x, p.y, z, 2, 40); if (g && !g.steep && d.seesClear(p, new V(x, g.y + 1.2, z))) at = new V(x, g.y + 1.2, z); }
      // None: a target in the air (Rynn on Arokh), where nothing stands between.
      for (let r = 14; r > 3 && !at; r -= 3) for (let a = 0; a < 6.28 && !at; a += 0.5) { const p = f.root.position, q = new V(p.x + Math.cos(a) * r, p.y - 1, p.z + Math.sin(a) * r); if (d.seesClear(p, q)) at = q; }
      if (!at) { out.push({ id: f.id, none: 'no ground in sight' }); d.flyers.length = 0; d.flyers.push(...all); continue; }
      if (o.air) at.y += o.air;
      let hits = 0, damage = 0, shots = 0, under = 0, jump = 0, jumpAt = ''; const minds = {}, clips = {}, log = []; let last = '';
      d.hooks = { ...hooks, distance: (p) => Math.max(0, p.distanceTo(at) - 0.5), hurt: (n) => { hits++; damage += n; }, shoot: () => { shots++; }, play: () => {} };
      let bone = null; f.root.traverse((b) => { if (!bone && b.isBone) bone = b; }); const seenAt = new V(), seenWas = new V(); let body = 0, bodyAt = '', bodyWhen = 0; bone.getWorldPosition(seenWas); const was = new V().copy(f.root.position), near = [];
      for (let i = 0; i < (o.secs ?? 60) * 60; i++) {
        d.fixedUpdate(1 / 60, at, true, () => {}); const p = f.root.position, clip = f.anim.current?.getClip?.().name ?? f.anim.name ?? '';
        const step = p.distanceTo(was); if (step > jump) { jump = step; jumpAt = last + '>' + f.mind; } was.copy(p); f.root.updateMatrixWorld(true); bone.getWorldPosition(seenAt); const moved = seenAt.distanceTo(seenWas); if (i && moved > body) { body = moved; bodyWhen = +(i / 60).toFixed(2); bodyAt = last + '>' + f.mind; } seenWas.copy(seenAt);
        if (f.mind !== last) { minds[f.mind] = (minds[f.mind] ?? 0) + 1; if (log.length < 60) log.push([+(i / 60).toFixed(1), f.mind, +p.distanceTo(at).toFixed(1), +(p.y - at.y).toFixed(1)]); last = f.mind; }
        if (clip) clips[clip] = (clips[clip] ?? 0) + 1;
        const g = C.footing(p.x, p.y + 3, p.z, 0.5, 8); if (g && p.y - g.y < under) { under = p.y - g.y; }
        if (i % 600 === 599) await new Promise((r) => setTimeout(r, 0));
      }
      out.push({ id: f.id, minds, hits, damage, shots, under: +under.toFixed(2), jump: +jump.toFixed(2), jumpAt, body: +body.toFixed(2), bodyAt: bodyAt + ' ' + bodyWhen, stuck: f.mind, log });
      f.root.visible = keep[0]; f.root.position.copy(keep[1]); f.root.rotation.copy(keep[2]); d.flyers.length = 0; d.flyers.push(...all);
    }
  } finally { d.hooks = hooks; d.flyers.length = 0; d.flyers.push(...all); e.fixedUpdate = real; }
  return out;
};
