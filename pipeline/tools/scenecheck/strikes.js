// Rynn's swings against the original's table (0x1005d990, 0x100691f0): which clip for which keys, how long (the weapon's own speed), when the swoosh
// comes, and what a blade on each creature sounds like. Needs moves.js.
//   __strikes(['long_sword', '2_handed']) -> rows [ok | FAIL, weapon + keys, { clip, seconds, swoosh }]
//   __hitSounds() -> { surfaces: { creature: surface }, played: [[creature, surface, file]], bad: [...] }
window.__strikes = (ids = ['long_sword', 'scimitar', 'battle_hammer', '2_handed'], cls) => {
  const R = __mv(), e = R.e, A = e.audioManager, C = R.C, S = [], pf = A.playFile, out = {}; e.fixedUpdate = () => {};
  const WANT = { W: ['1handedRMUB', '2handedRMUB', [.15, .15]], S: ['1handedRMUB', '2handedRMUB', [.15, .15]], A: ['strafeLattackUB', 'strafeLattackUB', [.2, .2]], D: ['strafeRattackUB', 'strafeRattackUB', [.1, .1]],
    'W+A': ['strafeLattackUB', 'strafeLattackUB', [.2, .2]], 'W+D': ['strafeRattackUB', 'strafeRattackUB', [.1, .1]], 'S+D': ['strafeRattackUB', 'strafeRattackUB', [.1, .1]], '': ['1HandedRM', '2handedRM', [.15, .15]] };
  const p = __open().p, two = C.twoHanded;
  A.playFile = function (f, ...r) { S.push([R.t, String(f).split('/').pop()]); return pf.call(this, f, ...r); };
  try {
    for (const id of ids) {
      const inv = C.inventory; inv.addWeapon(id); for (let k = 0; k < 40 && inv.getEquippedWeapon().id !== id; k++) inv.cycleWeapon(1);
      if (inv.getEquippedWeapon().id !== id) { R.ok(id, false, 'not in hand'); continue; }
      R.step(3); const speed = C.weaponSpeeds[id] ?? 1, both = two.has(id) ? 1 : 0;
      for (const [keys, want] of Object.entries(WANT)) {
        R.put(p); if (keys) R.down(...keys.split('+').map((k) => 'Key' + k)); R.step(keys ? .5 : .1); S.length = 0; const t0 = R.t; R.click(); R.step(1 / 60);
        const n = e.animationSystem.actors.get('player'), clip = n.upperBodyAction?.getClip().name.split('#')[0] ?? n.actionClip?.getClip().name ?? '?', named = (C.lastSwing ?? clip); let over = 0;
        for (let i = 0; i < 150 && C.isSwinging(); i++) { R.step(1 / 60); over = R.t - t0; }
        const sw = S.find((x) => /whoosh/.test(x[1])), at = sw ? sw[0] - t0 : null, due = want[2][both] / speed;
        R.ok(`${id} ${keys || 'standing'}`, at !== null && Math.abs(at - due) < .04, { clip, want: want[both], seconds: +over.toFixed(2), swoosh: at && +at.toFixed(2), due: +due.toFixed(2), file: sw?.[1] });
      }
    }
  } catch (x) { R.ok('threw', false, x.stack); } finally { A.playFile = pf; delete e.fixedUpdate; R.end(); delete e.fixedUpdate; }
  return R.rows;
};
window.__hitSounds = () => {
  const e = window.__engine, C = e.combatSystem, H = C.hitSounds, V = e._playerPos.constructor, seen = {}, played = [], bad = [];
  for (const x of e.enemyManager.getEnemies()) {
    const kind = x.kind?.cls ?? x.id; x.root.visible = true; x.root.position.copy(x.position); x.root.updateMatrixWorld(true); // (far ones are not placed)
    const s = new Set(); for (const h of [.2, .5, .8]) for (const a of [0, 1.57, 3.14, 4.71]) { const at = new V(x.position.x + Math.cos(a) * .6, x.position.y + x.hitHeight * h, x.position.z + Math.sin(a) * .6); s.add(H.surfaceOf(x.root, at)); }
    (seen[kind] ??= new Set()); for (const q of s) seen[kind].add(q);
    H.last = null; H.strike(x.root, x.position.clone().setY(x.position.y + x.hitHeight * .6));
    if (!H.last) bad.push([kind, 'silent']); else played.push([kind, H.last.surface, H.last.file.split('/').pop(), +H.last.rate.toFixed(3), +H._near.distanceTo(x.position.clone().setY(x.position.y + x.hitHeight * .6)).toFixed(2)]);
  }
  return { surfaces: Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, [...v]])), played: [...new Map(played.map((r) => [r[0], r])).values()], bad };
};
// Nothing of a level is heard while its loading screen is up.
//   await __loadingMusic(['mines', 'grotto']) -> { level: { screen: s, songUnderIt: [...], songAfter } }
window.__loadingMusic = async (ids) => {
  const e = window.__engine, out = {}, frame = () => new Promise((r) => setTimeout(r, 10)), AT = e.atmosphere, A = e.audioManager;
  for (const id of ids) {
    const songs = new Set(), sounds = new Set(), pf = A.playFile, pl = A.playLoop; let done = false, ms = 0; const t0 = performance.now(), up = () => !e.levelShown;
    A.playFile = function (f, ...r) { if (up()) sounds.add(f + (A.waiting ? ' (waits)' : '')); return pf.call(this, f, ...r); }; A.playLoop = function (f, ...r) { if (up()) sounds.add(f + (A.waiting ? ' (waits)' : '')); return pl.call(this, f, ...r); };
    const go = e.switchLevel(id, true).finally(() => { done = true; });
    while (!done) { if (up()) { ms = performance.now() - t0; if (e.music.currentSongId) songs.add(e.music.currentSongId); } await frame(); if (!up()) break; }
    A.playFile = pf; A.playLoop = pl; for (let i = 0; i < 300 && !e.music.currentSongId; i++) await frame();
    out[id] = { screen: +(ms / 1000).toFixed(1), songUnderIt: [...songs], soundsUnderIt: [...sounds], songAfter: e.music.currentSongId }; await Promise.race([go, frame()]);
    for (let i = 0; i < 40 && e.cutscenePlayer.isPlaying(); i++) { e.cutscenePlayer.skip(); await new Promise((r) => setTimeout(r, 100)); }
  }
  return out;
};
