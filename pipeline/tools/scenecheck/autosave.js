// The autosave at the start of each level: written through a passage, never by the title, the book or a restart, and it must load where she arrived.
// Needs goto.js. Changes the autosave of this browser and puts it back at the end.   await __autosave()   on ?level=ruined_village&cheats
window.__autosave = async (levels = ['mines', 'grotto', 'islands', 'volcano']) => {
  const e = window.__engine, z = (ms) => new Promise((r) => setTimeout(r, ms)), out = [], S = e.saves;
  const old = S.read('auto'), quiet = async () => { const c = e.cutscenePlayer; for (let i = 0; i < 100 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await z(100); } };
  const at = () => { const p = e._playerPos.clone(); if (e.controlModes.getActiveModeId() === 'flight') e.flightMode.getPosition(p); else e.onFootMode.getFeetPosition(p); return p; };
  try {
    for (const l of levels) {
      e.inventory.addWeapon('ice_sword'); await e.switchLevel(l, true); const p = at(), mode = e.controlModes.getActiveModeId(), a = S.read('auto'); await quiet();
      out.push([a?.levelId === l ? 'ok' : 'FAIL', l, 'written', a?.levelId]);
      const loaded = await e.loadGame('auto'); await quiet(); const q = at();
      out.push([loaded && e.activeLevelId === l && p.distanceTo(q) < 1.5 && e.controlModes.getActiveModeId() === mode ? 'ok' : 'FAIL', l, 'loads where she arrived', +p.distanceTo(q).toFixed(2), mode, e.controlModes.getActiveModeId()]);
      out.push([JSON.stringify(e.inventory.getState()).includes('ice_sword') ? 'ok' : 'FAIL', l, 'with her weapons']);
    }
    let last = JSON.stringify(S.read('auto')); await e.restartLevel(); out.push([JSON.stringify(S.read('auto')) === last ? 'ok' : 'FAIL', 'restart leaves it alone']);
    out.push([JSON.stringify(e.inventory.getState()).includes('ice_sword') ? 'ok' : 'FAIL', 'restart keeps what she arrived with']);
    // dead in the saddle before she ever stood on the ground: no checkpoint
    e.inventory.addWeapon('ice_sword'); await e.switchLevel('mines', true); await quiet(); const none = !e.checkpoint.valid; e.combatSystem.applyDirectDamage(9999, 'test', false, 0, 0); await z(300); const dead = e.combatSystem.isDead();
    for (let i = 0; i < 60 && (e.combatSystem.isDead() || e.restarting); i++) { if (i === 8 && !e.soulReturn.isRunning()) e.continueFromCheckpoint(); await z(300); } await quiet();
    out.push([dead && !e.combatSystem.isDead() && e.activeLevelId === 'mines' && JSON.stringify(e.inventory.getState()).includes('ice_sword') ? 'ok' : 'FAIL', 'early death keeps her weapons', none, dead, e.combatSystem.getHp(), e.controlModes.getActiveModeId()]);
    last = JSON.stringify(S.read('auto')); await e.switchLevel('ruined_village_book', true); out.push([JSON.stringify(S.read('auto')) === last ? 'ok' : 'FAIL', 'the book leaves it alone']); await quiet(); await z(3000); await quiet();
  } finally { if (old) S.write('auto', old); }
  return out;
};
