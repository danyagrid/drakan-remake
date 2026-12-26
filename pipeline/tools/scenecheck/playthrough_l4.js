// Level 4 (Grotto): every scripted step from the start to the way out to the Islands. Needs playthrough_l2_l3.js (toolkit; the same
// shortcuts: Rynn is placed next to the next target, deaths a script needs are dealt by the test).
//   __playthroughL4()  on ?level=grotto&cheats&bgtick ; poll window.__pt, window.__ptDone
window.__playthroughL4 = async () => {
  const T = window.__ptKit(), { e, IS, L, sleep, waitFor } = T;
  const field = (id) => L.fields.find((x) => x.node?.id === id), down = (id) => waitFor(() => !field(id) || field(id).fading >= 0, 15000);
  const lever = (id) => T.interact(id, () => IS.getState().activeLevers.includes(id));
  await T.step('start in the saddle, dismount', async () => {
    const at = e.controlModes.getActiveModeId();
    // From the Mines she arrives in the air: down to the ground first (C), as a player does.
    // E over flat ground lands; else a little lower or further, and E again.
    const A = e.flightMode, hold = async (k, ms) => { e.input.pressVirtualKey(k); await sleep(ms); e.input.releaseVirtualKey(k); };
    // First to the level's own starting place, where the ground is wide (blindly he chose a ledge, then the lake: he cannot land on either).
    const start = e.worldManager.activeLevel?.spawns?.player?.position ?? null; let near = null;
    if (start && at === 'flight' && A.state !== 'ground') {
      for (let i = 0; i < 160 && A.state !== 'ground'; i++) {
        const dx = start[0] - A.pos.x, dy = start[1] + 6 - A.pos.y, dz = start[2] - A.pos.z; near = Math.hypot(dx, dz); if (near < 4 && dy > -8) break;
        A.aimYaw = Math.atan2(-dx, -dz); const up = dy > 2 ? 'Space' : dy < -2 ? 'KeyC' : null; if (near > 3) e.input.pressVirtualKey('KeyW'); if (up) e.input.pressVirtualKey(up);
        await sleep(125); e.input.releaseVirtualKey('KeyW'); if (up) e.input.releaseVirtualKey(up);
      }
    }
    for (let i = 0; i < 20 && at === 'flight' && A.state !== 'ground'; i++) { await T.tap('KeyE'); await sleep(200); if (A.state === 'landing') { await waitFor(() => A.state !== 'landing', 9000); continue; } await hold(i % 2 ? 'KeyC' : 'KeyW', 900); if (i % 4 === 3) A.aimYaw += Math.PI / 2; }
    for (let i = 0; i < 6 && e.controlModes.getActiveModeId() === 'flight'; i++) { await T.tap('KeyE'); await sleep(2000); }
    const now = e.controlModes.getActiveModeId(); await T.onFoot(); return { ok: at === 'flight' && now === 'on_foot', info: `${at} -> ${now}${near === null ? '' : `, ${near.toFixed(1)} m from the start`}` };
  });
  await T.step('pressure plate: the fly-through, the first force field goes', async () => {
    const n = L.plates.find((x) => x.node.id === 169); await T.put([n.x, n.y + 0.2, n.z]); // its tile, not its anchor 2 m beside it
    // no camera of its own: it runs while the game goes on (LiveScenes), and Arokh flies ahead by himself
    const seen = await waitFor(() => e.liveScenes.getState().some(([id]) => id === '58_grotto_fly_through_1'), 20000);
    const a0 = T.ent('arokh_01').root.position.clone(); await sleep(3000); const flew = T.ent('arokh_01').root.position.distanceTo(a0);
    return { ok: seen && flew > 5 && await down(460), info: `scene ${seen}, Arokh flew ${flew.toFixed(1)} m in 3 s, field ${field(460) ? field(460).fading.toFixed(1) : 'gone'}` };
  });
  await T.step('the boulders roll', async () => {
    await T.cross(438, () => T.ent('boulder_damage_player_03')?.root.visible); const ok = await waitFor(() => T.ent('boulder_damage_player_03')?.root.visible, 1500);
    return { ok, info: `boulder shown ${ok}` };
  });
  await T.step('the trolls of the hall wake', async () => { await T.cross(443, () => L.done.has(443)); const has = () => e.enemyManager.getEnemies().find((q) => q.id === 'troll_plate_01'); await waitFor(has, 3000); const x = has(); return { ok: !!x, info: `troll_plate_01 ${x?.state}` }; });
  await T.step('ice sword', () => T.interact('ice_sword_01', () => IS.getState().collected.includes('ice_sword_01')));
  await T.step('lever 1 opens the portcullis', async () => { const r = await lever('lever_01'); return { ok: r.ok && await waitFor(() => T.open('portcullis_01'), 6000), info: r.info }; });
  await T.step('lever 2: the second force field goes', async () => { const r = await lever('lever_02'); return { ok: r.ok && await down(459), info: r.info }; });
  await T.step('the ice dragon dies (death dealt by the test): the ice breaks, the power-up shows', async () => {
    e.enemyDragons.receiveMessage('ice_dragon_01', 5);
    const ran = await waitFor(() => [413, 414, 415, 416].some((i) => T.moved(i)), 12000), ok = await waitFor(() => T.ent('ice_quickening_powerup_01')?.root.visible, 25000);
    return { ok: ran && ok, info: `ice moves ${ran}, power-up ${ok}, counter ${L.counters.get(417)}` };
  });
  await T.step('Arokh takes it: the quickening scene, the last force field goes', async () => {
    const n = T.node(428); L.dragonAt(e.onFootMode.feetPos.clone().set(...n.position), 4); const ok = await T.scene('38_quickening', 9000);
    return { ok: ok && await down(454), info: T.scenes.join(', ') };
  });
  await T.step('way out: the Islands load', () => T.exit(171, 'islands'));
  return T.end();
};
