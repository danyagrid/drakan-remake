// Ice: a creature is frozen and then struck. While it still freezes a blow only hurts; frozen or thawing, it bursts and dies (dragon.rfl 0x100b9b50). Unstruck it thaws.
//   await __iceBreak({ n: 3, see }) -> [{ id, early, pieces, dead, hidden, thawed }]
(() => {
  window.__iceBreak = async ({ n = 3, see = null } = {}) => {
    const e = window.__engine, M = e.enemyManager, wait = (s) => new Promise((r) => setTimeout(r, s * 1000)), out = [];
    for (const g of M.enemies.filter((x) => x.state !== 'dead' && x.root.visible && !x.hang).slice(0, n)) {
      const row = { id: g.id, faces: 0 };
      g.hp = g.maxHp = 5000;
      e.powers.afflict(g.id, 'freeze_effect');
      await wait(0.4); M.applyDamage(g.id, 1, 'player', 0, 0); row.early = g.state;
      for (let t = 0; t < 6 && M.isFrozen(g.id); t += 0.1) await wait(0.1);
      row.thawed = !M.isFrozen(g.id) && g.state !== 'dead';
      e.powers.afflict(g.id, 'freeze_effect'); await wait(1.4);
      if (see) await see(g, 'frozen');
      const before = e.effects.solids.length; M.applyDamage(g.id, 1, 'player', 0, 0);
      row.pieces = e.effects.solids.length - before; row.dead = g.state === 'dead'; row.hidden = !g.root.visible;
      if (see) { await wait(0.25); await see(g, 'burst'); await wait(1.5); await see(g, 'lie'); }
      out.push(row);
    }
    return out;
  };
})();
