// Giants that throw: every giant of the level hunts Arokh, flying slow circles 30 m from it, and what it lifts and throws is written down (dragon.rfl 0x100f7be0).
//   await __throwers({ secs: 25 }) -> [{ id, near: liftable things within 30 m, lifted, thrown, hits, hurt, states }]        needs goto.js
(() => {
  window.__throwers = async ({ secs = 25, only = /giant/, first = 99, foot = false, circle = 0.3 } = {}) => {
    const e = window.__engine, wait = (s) => new Promise((r) => setTimeout(r, s * 1000)), out = [], F = e.flightMode, T = e.throwing, M = e.enemyManager;
    for (const g of M.enemies.filter((x) => only.test(x.id) && x.state !== 'dead').slice(0, first)) {
      const c = g.position.clone(); let near = 0;
      if (foot) { if (e.controlModes.getActiveModeId() !== 'on_foot') e.controlModes.setMode('on_foot'); } else if (e.controlModes.getActiveModeId() !== 'flight') { F.state = 'waiting'; F.moveTo([c.x, c.y + 12, c.z], 0); e.controlModes.setMode('flight'); }
      F.state = 'air'; if (!foot) { F.pos.set(c.x, c.y + 12, c.z); F.prev.copy(F.pos); } await wait(3); T.hooks.each((t) => { if (t.center.distanceTo(c) < 30) near += 1; });
      const row = { id: g.id, near, lifted: 0, thrown: 0, hits: 0, hurt: 0, states: {} }, carry = T.carry.bind(T), hurl = T.hurl.bind(T), dm = F.damage.bind(F), had = new Set(), fire = e.enemyPowers.fire.bind(e.enemyPowers);
      T.carry = (id, at) => { const k = carry(id, at); if (k) had.add(id); return k; }; T.hurl = (...a) => { row.thrown += 1; return hurl(...a); };
      e.enemyPowers.fire = (...a) => { row.thrown += 1; row.own = a[1]; return fire(...a); };
      F.damage = (a) => { row.hits += 1; row.hurt += a; F.hp = 200; }; g.state = 'chase'; const d = g.position.clone(); row.moved = 0;
      const began = performance.now();
      for (let t = 0; t < secs; t = (performance.now() - began) / 1000) {
        const a = t * circle;
        if (!foot) { F.state = 'air'; F.prev.copy(F.pos); F.pos.set(c.x + Math.sin(a) * 26, c.y + 10, c.z + Math.cos(a) * 26); F.hp = 200; }
        const s = g.act?.name === 'lift' ? 'lift' + g.act.step : g.state; row.states[s] = +((row.states[s] ?? 0) + 0.05).toFixed(2); row.moved = Math.max(row.moved, +g.position.distanceTo(d).toFixed(1));
        if (window.__see && T.flights.length) window.__see(g, T.flights[0]);
        await wait(0.05);
      }
      T.carry = carry; T.hurl = hurl; F.damage = dm; e.enemyPowers.fire = fire; row.lifted = had.size; out.push(row);
    }
    return { level: e.activeLevelId, out };
  };
})();
