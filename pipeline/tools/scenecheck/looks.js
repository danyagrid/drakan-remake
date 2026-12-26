// Looks at things: pictures of creatures (class pattern) from the front and the side, near enough to judge what hangs on them.
//   await __looks([/troll/, /slave/], { far: 3 }) -> { rows, sheet }        needs goto.js, shots.js
//   await __looksThrow({ secs: 25 }) -> pictures of the first giant that lifts and throws at Arokh; await __looksIce() -> frozen, bursting, lying pieces
(() => {
  const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
  const views = (g, far, high, ways) => {
    const p = g.position, y = g.facingYaw, f = [-Math.sin(y), -Math.cos(y)], r = [Math.cos(y), -Math.sin(y)], b = (g.hitHeight ?? 1.8) / 1.8;
    return ways.map(([a, c]) => ({ at: [p.x + (f[0] * a + r[0] * c) * far * b, p.y + high * b, p.z + (f[1] * a + r[1] * c) * far * b], look: [p.x, p.y + 0.95 * b, p.z], name: g.id }));
  };
  const sheet = async (all, o) => {
    const imgs = await Promise.all(all.map((s) => new Promise((r) => { const i = new Image(); i.onload = () => r({ img: i, name: '' }); i.src = s; })));
    return window.__grid(imgs, 1, o.w * o.n, o.h);
  };
  window.__looks = async (kinds, { far = 2.6, high = 1.3, each = 1, w = 400, h = 320 } = {}) => {
    const e = window.__engine, all = [], rows = [];
    for (const k of kinds) for (const g of e.enemyManager.enemies.filter((x) => k.test(x.id) && x.state !== 'dead').slice(0, each)) {
      const p = g.position, y = g.facingYaw; if (e.controlModes.getActiveModeId() !== 'on_foot') e.controlModes.setMode('on_foot');
      e.onFootMode.placeAtSpawn({ position: [p.x + Math.sin(y) * 9, p.y + 0.5, p.z + Math.cos(y) * 9], rotationY: 0 }); await wait(0.8);
      rows.push([g.id, g.state, g.root.visible]); all.push((await window.__shots(views(g, far, high, [[1, 0.3], [0.3, 1], [-0.8, 0.6]]), { w, h })).sheet);
    }
    return { rows, sheet: await sheet(all, { w, h, n: 3 }) };
  };
  window.__looksThrow = async ({ secs = 25, only = /giant/, w = 420, h = 320 } = {}) => {
    const e = window.__engine, F = e.flightMode, g = e.enemyManager.enemies.find((x) => only.test(x.id) && x.state !== 'dead'), c = g.position.clone(), all = [], rows = [];
    F.state = 'waiting'; F.moveTo([c.x, c.y + 12, c.z], 0); e.controlModes.setMode('flight'); await wait(2); g.state = 'chase';
    const t0 = performance.now(); let last = '';
    while (all.length < 5 && performance.now() - t0 < secs * 1000) {
      F.state = 'air'; F.prev.copy(F.pos); F.pos.set(c.x + 22, c.y + 9, c.z + 10); F.hp = 200;
      const s = g.act?.name === 'lift' ? `${g.act.step}${g.act.step === 2 && g.stateTimer > 0.4 ? 'b' : ''}` : e.throwing.flights.length ? 'fly' : '';
      if (s && s !== last) { last = s; rows.push(s); if (s !== '0') await wait(0.5); all.push((await window.__shots(views(g, 2.4, 1.2, [[1, 0.5], [0.2, 1]]), { w, h, cols: 2 })).sheet); }
      await wait(0.05);
    }
    return { id: g.id, rows, sheet: await sheet(all, { w, h, n: 2 }) };
  };
  window.__looksIce = async ({ w = 420, h = 320 } = {}) => {
    const e = window.__engine, all = [], M = e.enemyManager, g = M.enemies.find((x) => x.state !== 'dead' && !x.hang && !/spider|bat/.test(x.id)), p = g.position;
    e.onFootMode.placeAtSpawn({ position: [p.x + 7, p.y + 0.5, p.z], rotationY: 0 }); await wait(0.6);
    const shot = async () => all.push((await window.__shots(views(g, 2.2, 1.2, [[1, 0.4], [0.2, 1]]), { w, h, cols: 2 })).sheet);
    e.powers.afflict(g.id, 'freeze_effect'); await wait(1.4); await shot(); M.applyDamage(g.id, 1, 'player', 0, 0); await wait(0.2); await shot(); await wait(1.2); await shot();
    return { id: g.id, sheet: await sheet(all, { w, h, n: 2 }) };
  };
})();
