// Arrives in a level as a player does: through the real exit of the level before, on foot and in Arokh's saddle, with the game running in real time.
// A level opened directly (what the other checks do) never shows such faults. Needs goto.js and playthrough_l2_l3.js.
//   await __arrivals([['mines', 'grotto', 'ride'], ['grotto', 'mines', 'foot'], ...])   window.__ar = rows so far
// Then what a player does first: nothing for 3 s, walk; riding also land (E), get off (E), walk, mount (E), take off (Space); save, load; go back by the exit.
window.__arrivals = async (list) => {
  const e = window.__engine, F = e.onFootMode, A = e.flightMode, I = e.input, out = window.__ar = [], z = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms) => { const t = performance.now(); while (performance.now() - t < ms) { if (f()) return true; await z(60); } return !!f(); };
  const key = async (k, ms = 120) => { I.pressVirtualKey(k); await z(ms); I.releaseVirtualKey(k); await z(120); }, mode = () => e.controlModes.getActiveModeId(), quiet = () => !e.cutscenePlayer.isPlaying() && e.sceneDepth === 0 && !e.restarting && e.levelPlaced;
  const calm = async (ms = 60000) => { const t = performance.now(); let still = 0; while (performance.now() - t < ms && still < 8) { if (e.cutscenePlayer.isPlaying()) e.cutscenePlayer.skip(); still = quiet() ? still + 1 : 0; await z(100); } return still >= 8; };
  const errs = [], ce = console.error; console.error = (...a) => { errs.push(a.map(String).join(' ').slice(0, 250)); ce(...a); };
  for (const [from, to, how] of list) {
    const row = { from, to, how, bad: [], notes: [] }; out.push(row); const bad = (w, x = '') => row.bad.push(`${w} ${x}`.trim()); errs.length = 0;
    const cross = async (here, there, ride) => { // to the exit's detector and through it
      const T = window.__ptKit(), L = e.levelLogic, exit = [...L.nodes.values()].find((n) => n.kind === 'level_exit' && e.entityDef(n.entity)?.params.targetLevel === there); if (!exit) return 'no such exit';
      const det = [...L.nodes.values()].find((n) => n.kind === 'detector' && (n.links ?? []).includes(exit.id)), gone = () => e.activeLevelId !== here || e.restarting || e.leaving;
      if (det) { L.enabled.set(det.id, true); if (ride) { // nose first, from the side the level lies on (where it starts), as a player flies out
        const p = det.position, sp = e.worldManager.getLevel().spawns, home = sp.arokh?.position ?? sp.player.position; if (mode() !== 'flight') { A.resume = 'air'; e.controlModes.setMode('flight'); await z(300); }
        const yaw0 = det.rotation?.[1] ?? 0; for (const a of [yaw0, yaw0 + Math.PI / 2]) { if (gone()) break; const side = Math.sign((home[0] - p[0]) * Math.sin(a) + (home[2] - p[2]) * Math.cos(a)) || 1, yaw = side > 0 ? a : a + Math.PI; // his nose points to (-sin yaw, -cos yaw)
          for (let d = 24; d >= -12 && !gone(); d -= 1.5) { A.state = 'air'; A.velocity.set(0, 0, 0); A.yaw = A.aimYaw = yaw; A.pos.set(p[0] + Math.sin(yaw) * d, p[1] - 1, p[2] + Math.cos(yaw) * d); await z(50); } } } else { await T.onFoot(); const p = det.position, h = { hit: false, distance: 0, point: F.feetPos.clone(), normal: F.feetPos.clone() }; // on the ground in its middle: beside or behind it she would be out of the level
        e.collisionWorld.raycast(F.feetPos.clone().set(p[0], p[1] + 1, p[2]), F.feetPos.clone().set(0, -1, 0), 40, h); F.placeAtSpawn({ position: [p[0], (h.hit ? h.point.y : p[1]) + 0.05, p[2]], rotationY: 0 }); await until(gone, 3000); } }
      if (!gone()) { row.notes.push(`${here}: exit opened by its own message, not by the detector`); e.leaveThrough(e.entityDef(exit.entity)); }
      return (await until(() => e.activeLevelId === there && e.levelPlaced && !e.restarting, 90000)) ? null : `still in ${e.activeLevelId}`;
    };
    const fine = async (where, ride) => {
      if (!(await calm())) bad(where, 'scenes or loading never end'); const p = () => (mode() === 'flight' ? A.pos : F.feetPos), a = p().clone(), m = mode(), lvl = e.activeLevelId, clock = e.elapsedSec; await z(3000); const b = p();
      if (e.elapsedSec - clock < 1) bad(where, `the game stands still (its clock went ${(e.elapsedSec - clock).toFixed(2)} s in 3 s; paused ${e.loop.isPaused()}, running ${e.loop.running}, worker ${!!e.loop.backgroundWorker}, hidden ${document.hidden}, last picture ${(performance.now() - e.loop.lastFrameMs).toFixed(0)} ms ago, menu ${e.menu.isOpen()})`);
      if (e.activeLevelId !== lvl) bad(where, `leaves again at once to ${e.activeLevelId}`); if (e.combatSystem.isDead()) bad(where, 'she is dead');
      if (m !== (ride ? 'flight' : 'on_foot')) bad(where, `came ${ride ? 'riding' : 'on foot'}, is ${m}`); if (!e.controlModes.isEnabled()) bad(where, 'controls off');
      if (e.screenFader.opacity > 0.05) bad(where, 'picture dark'); if (a.y - b.y > (ride ? 3 : 2)) bad(where, `drops ${(a.y - b.y).toFixed(1)} m`);
      if (m === 'on_foot' && !F.isGrounded() && !F.isSwimming()) bad(where, 'not on the ground'); const d = e.rendererManager.camera.position.distanceTo(b); if (d > (m === 'flight' ? 30 : 9)) bad(where, `camera ${d.toFixed(0)} m away`);
    };
    const walks = async (where) => { let far = 0; for (let k = 0; k < 4 && far < 1; k++) { const a = F.feetPos.clone(); F.cameraYaw = F.facingYaw = F.cameraYaw + (k ? Math.PI / 2 : 0); await key('KeyW', 900); far = Math.max(far, Math.hypot(F.feetPos.x - a.x, F.feetPos.z - a.z)); } if (far < 1) bad(where, `cannot walk (${far.toFixed(2)} m)`); };
    try {
      await window.__goto(from); await calm(); const god = e.combatSystem.invulnerable; e.combatSystem.invulnerable = true; // enemies at the door are not the question
      if (how === 'ride') { e.arokhAwakened = true; A.reveal(); if (!A.root) { row.notes.push('no Arokh in this level'); continue; } }
      const why = await cross(from, to, how === 'ride'); if (why) { bad('exit', why); continue; } const saddle = A.startsInSaddle(); await fine('arrival', saddle); /* the level says so (Arokh's "Initial Mode"), not the way she came */
      if (e.activeLevelId !== to) continue;
      if (mode() === 'flight') {
        // As a player: E over flat ground lands, else lower and a little further. The way he takes and the tries are written down.
        let tries = 0; const t0 = performance.now(); for (; A.state === 'air' && tries < 14; tries++) { await key('KeyE'); if (A.state === 'landing') { await until(() => A.state !== 'landing', 9000); continue; } if (tries % 2) await key('KeyC', 900); else await key('KeyW', 900); if (tries % 4 === 3) A.aimYaw += Math.PI / 2; }
        row.land = `${tries} tries, ${((performance.now() - t0) / 1000).toFixed(0)} s, now ${A.state}`;
        if (A.state !== 'ground') bad('landing', row.land); else {
          await z(400); await key('KeyE'); if (!(await until(() => mode() === 'on_foot', 6000))) bad('getting off', `mode ${mode()}, Arokh ${A.state}`);
          else { if (!(await until(() => F.isGrounded(), 2500))) bad('getting off', 'not on the ground'); await walks('after getting off');
            F.placeAtSpawn({ position: [A.pos.x + 2.2 * Math.cos(A.yaw), A.pos.y + 0.3, A.pos.z - 2.2 * Math.sin(A.yaw)], rotationY: 0 }); await z(500); await key('KeyE'); if (!(await until(() => mode() === 'flight' && A.state === 'ground', 8000))) bad('mounting', `mode ${mode()}, Arokh ${A.state}`);
            else { await key('Space', 500); if (!(await until(() => A.state === 'air', 3000))) { const V = A.pos.constructor, h = { hit: false, distance: 0, point: new V(), normal: new V() }; e.collisionWorld.raycast(A.pos.clone().setY(A.pos.y + 2), new V(0, 1, 0), 9, h); (A.noFly || h.hit ? row.notes : row.bad).push(`takes not off, ${A.state}${A.noFly ? ' (no flying here)' : h.hit ? ' (roof ' + (h.distance + 2).toFixed(1) + ' m over him: "Not enough room")' : ''}`); }; } }
        }
      } else await walks('arrival'); const hp = e.combatSystem.getHp(); if (hp < e.combatSystem.getMaxHp()) bad('arrival', `hurt, ${hp} left`);
      await z(600); const was = { m: mode(), at: (mode() === 'flight' ? A.pos : F.feetPos).clone(), inv: JSON.stringify(e.inventory.getState()) };
      if (!e.saveGame('quick')) bad('save', 'refused'); else { if (!(await e.loadGame('quick'))) bad('load', 'refused'); await calm(); await z(800); const now = mode() === 'flight' ? A.pos : F.feetPos;
        if (e.activeLevelId !== to) bad('load', `in ${e.activeLevelId}`); if (mode() !== was.m) bad('load', `was ${was.m}, is ${mode()}`); if (now.distanceTo(was.at) > 6) bad('load', `${now.distanceTo(was.at).toFixed(1)} m from the saved place`); if (JSON.stringify(e.inventory.getState()) !== was.inv) bad('load', 'bag is different'); if (!e.controlModes.isEnabled()) bad('load', 'controls off'); }
      const back = e.worldManager.getSpawnedEntities().some((x) => x.def.type === 'zone_portal' && x.def.params.targetLevel === from && x.def.params.afterIntro !== true);
      if (!back) row.notes.push('no way back'); else { e.combatSystem.invulnerable = true; const no = await cross(to, from, mode() === 'flight'); if (no) bad('way back', no); else { await fine('back again', A.startsInSaddle()); if (mode() === 'on_foot') await walks('back again'); } }
      e.combatSystem.invulnerable = god;
    } catch (x) { bad('check broke', String(x.stack).slice(0, 300)); }
    const own = [...new Set(errs)]; if (own.length) bad('errors', own.slice(0, 3).join(' | '));
  }
  console.error = ce; return out;
};
