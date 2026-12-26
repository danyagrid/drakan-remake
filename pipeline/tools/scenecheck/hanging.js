// Crawlers that hang from a ceiling (export v23): each stays up there, lets go over Rynn, comes down on its thread, lands and hunts;
// then two of them are struck or killed on the way. await __hanging() in a level with hanging spiders (Wartok Canyons).
window.__hanging = async (level = 'wartok_canyons', seconds = 25) => {
  if (window.__engine.activeLevelId !== level) await __goto(level);
  const e = window.__engine, m = e.enemyManager, V = e._playerPos.constructor, A = e.animationSystem, W = m.collisionWorld, real = e.fixedUpdate, out = [];
  const defs = [...m.enemies, ...m.dormant.values()].map((x) => x.id ?? x.def?.id ?? x.root.name);
  m.wake([...m.dormant.keys()].filter((id) => typeof m.dormant.get(id).def.params.hangsFrom === 'number'));
  const all = m.enemies.slice(), hung = all.filter((x) => x.hang), cull = m.cullDistSq; e.fixedUpdate = () => {}; e.stepSmoother.clear(); m.cullDistSq = 1e12;
  const n = (v) => +v.toFixed(2), joint = (x) => { x.root.updateMatrixWorld(true); return x.root.getObjectByName('j_00_mspider').getWorldPosition(new V()); };
  try {
    for (const [k, x] of hung.entries()) {
      m.enemies.length = 0; m.enemies.push(x);
      const how = k === 2 ? 'killed' : k === 3 ? 'struck' : 'plain', r = { id: x.id, how, y0: n(x.position.y), phases: [], jump: 0 }, start = x.position.clone();
      const g = W.footing(x.position.x, x.hang.ceiling - 0.1, x.position.z, 0, 80), rynn = new V(start.x + 1.5, g ? g.y : start.y - 5, start.z); r.floor = g ? n(g.y) : null;
      const far = new V(start.x + 40, start.y, start.z);
      for (let i = 0; i < 120; i++) { m.fixedUpdate(1 / 60, far, true, () => {}); A.update(1 / 60); }
      r.waits = x.hang?.phase ?? 'gone'; r.head = n(joint(x).y - x.root.position.y);
      x.state = 'chase'; let was = joint(x), last = '', hits = 0, did = false, t0 = null;
      for (let i = 0; i < seconds * 60; i++) {
        const p = x.hang?.phase ?? x.state; if (!x.hang) t0 ??= i / 60;
        if (p !== last) { if (p === 'let_go') await new Promise((q) => setTimeout(q, 200)); // the thread's model
          r.phases.push(`${n(i / 60)} ${p} ${n(x.position.y)}`); last = p; }
        if (!did && how !== 'plain' && (x.hang?.phase === 'sink' || x.hang?.phase === 'strike') && x.hang.t > 0.05) { did = true; m.applyDamage(x.id, how === 'killed' ? x.hp * 20 + 3 /* it may curl up and take less */ : 1, 'player', 1, 0); }
        m.fixedUpdate(1 / 60, rynn, true, () => { hits++; }); A.update(1 / 60);
        const at = joint(x), d = at.distanceTo(was); if (last !== 'fall' && last !== 'chase' && last !== 'attack' && last !== 'dead' && d > r.jump) { // a leaping attack is not a slip
          r.jump = n(d); r.jumpAt = `${n(i / 60)} ${last}>${x.hang?.phase ?? x.state}`; } was = at;
        if (x.hang?.web) r.web = true;
        if (!x.hang && i > 0 && (x.state === 'dead' ? x.deadFor > 1 : t0 !== null && i / 60 - t0 > 3)) break;
        if (i % 300 === 299) await new Promise((q) => setTimeout(q, 0));
      }
      r.end = `${x.state} ${n(x.position.y)}`; r.hits = hits; r.webLeft = m.crawlers.webs.size;
      r.ok = r.waits === 'hang' && r.head < 0 && !x.hang && r.webLeft === 0 && r.jump < 0.6 && r.web === true && (r.floor === null || Math.abs(x.position.y - r.floor) < 2.5) && (how !== 'killed' || x.state === 'dead');
      out.push(r);
    }
  } finally { m.cullDistSq = cull; m.enemies.length = 0; m.enemies.push(...all); e.fixedUpdate = real; }
  return { level, hung: hung.length, of: defs.length, bad: out.filter((r) => !r.ok).length, out };
};
