// Shot arrows stay where they hit and can be taken back: __arrowBack(n) shoots n arrows of each kind at the ground before her and walks over them.
(() => {
  window.__arrowBack = async (n = 30) => {
    const e = window.__engine, P = e.powers, F = e.effects, wait = (s) => new Promise((r) => setTimeout(r, s * 1000)), out = {};
    if (e.controlModes.getActiveModeId() !== 'on_foot') e.controlModes.setMode('on_foot');
    const packs = { arrows: 'standard_arrow', flame_arrows: 'flame_arrow', explosive_arrows: 'explosive_arrow' };
    for (const [pack, cls] of Object.entries(packs)) {
      const feet = P._p.clone(); e.onFootMode.getFeetPosition(feet);
      let broken = 0, taken = 0;
      const play = P.hooks.play; P.hooks.play = (f) => { if (/break/.test(f)) broken += 1; return play(f); };
      const before = e.inventory.itemCount(pack);
      let most = 0, look = null;
      for (let i = 0; i < n; i += 1) {
        F.shoot(cls, feet.clone().setY(feet.y + 1.4), feet.clone().set(0.35 * Math.sin(i), -1, 0.35 * Math.cos(i)).normalize(), true, null);
        await wait(0.06); most = Math.max(most, F.stuck.length);
        if (F.stuck[0] && !look) look = F.stuck[0].root.position.toArray().map((v) => +v.toFixed(2));
      }
      for (let i = 0; i < 40 && (F.stuck.length || F.solids.some((s) => s.mine)); i += 1) await wait(0.1);
      P.hooks.play = play;
      taken = e.inventory.itemCount(pack) - before;
      out[pack] = { shot: n, mostStuck: most, taken, broken, left: F.stuck.length, look };
    }
    // One in a wall she cannot reach: it stays; without the wall it is gone.
    const feet = P._p.clone(); e.onFootMode.getFeetPosition(feet);
    F.shoot('standard_arrow', feet.clone().setY(feet.y + 1.4), feet.clone().set(0.8, -0.25, 0.5).normalize(), true, null);
    await wait(3); out.far = F.stuck.length;
    return out;
  };
})();
