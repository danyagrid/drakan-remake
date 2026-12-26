// Every scene of a level, started by the game's own function in a freshly loaded level: once played to its end, once skipped after a second. Game and
// scene step on a private clock (30 pictures a second), nothing is drawn. Needs goto.js.  await __allScenes({ only: ['id'], ways: ['full', 'skip'] })
// Per scene: it starts, all its figures, clips and sounds are there, camera and figures never leave the numbers, it ends by itself at its time, the next
// one of a chain follows; after it: controls back, she is seen, alive, on the ground, camera with her, picture not dark, nothing of the scene left
// over; and skipping leaves the level in the same state as watching. window.__as = rows so far.
window.__allScenes = async (o = {}) => {
  const e = window.__engine, z = (ms) => new Promise((r) => setTimeout(r, ms)), proto = Object.getPrototypeOf(e), c = e.cutscenePlayer, CP = Object.getPrototypeOf(c), out = window.__as = [];
  const level = o.level ?? e.activeLevelId, get = (id) => fetch(`/export/levels/${level}/cutscenes/${id}.json`).then((r) => r.json());
  const list = (await fetch(`/export/levels/${level}/level.json`).then((r) => r.json())).extras.cutscenes, datas = {}; for (const s of list) datas[s.id] = await get(s.id);
  const later = new Set(Object.values(datas).map((d) => d.next).filter(Boolean)), ce = console.error, ok = (v) => Number.isFinite(v.x + v.y + v.z), errs = []; const V = e.onFootMode.feetPos.constructor;
  const lost = (x) => errs.push('page: ' + String(x.reason?.stack ?? x.message).slice(0, 300)); addEventListener('error', lost); addEventListener('unhandledrejection', lost);
  const flat = (x, at = '', into = {}) => { if (x && typeof x === 'object') { if (Array.isArray(x) && x.every((y) => typeof y !== 'object')) into[at] = x.every((y) => typeof y === 'number') ? x : [...x].sort().join(); else for (const k in x) flat(x[k], at + '/' + k, into); } else into[at] = x; return into; };
  const exits = new Set([...e.levelLogic.nodes.values()].filter((n) => n.kind === 'level_exit').map((n) => n.fields?.ExitSequence?.sequence).filter(Boolean));
  for (const s of list) {
    if (later.has(s.id) || (o.only && !o.only.includes(s.id))) continue;
    const cam = (datas[s.id].keyframes ?? []).length >= 2, row = { id: s.id, used: s.used, cam, bad: [], notes: [] }, states = {}, steps = {}; out.push(row);
    for (const way of cam ? (o.ways ?? ['full', 'skip']) : ['full']) {
      const bad = (w, x = '') => { if (row.bad.length < 14) row.bad.push(`${way}: ${w} ${x}`); }; errs.length = 0;
      await window.__goto(level); console.error = (...a) => errs.push(a.map(String).join(' ').slice(0, 300));
      const left = [], shown = []; e.switchLevel = async (id) => { left.push(id); }; e.openMenu = async () => { left.push('menu'); };
      const before = new Set(e.rendererManager.scene.children.map((x) => x.uuid)), hiddenBefore = new Set(e.worldManager.getSpawnedEntities().filter((x) => !x.root.visible).map((x) => x.def.id));
      c.playScene = (track, actors, done, abort) => { shown.push({ track, actors, t: 0, black: 0, end: false }); const x = shown.at(-1); return CP.playScene.call(c, track, actors, (p, q, sk) => { x.end = true; x.skipped = sk; x.at = x.t; x.nextSound = actors.nextSound; x.sounds = actors.sounds.length; done(p, q, sk); }, abort); };
      e.fixedUpdate = () => {}; e.render = () => {}; e.rendererManager.render = () => {};
      steps[way] = 0; const tick = () => { steps[way]++; proto.fixedUpdate.call(e, 1 / 60); proto.fixedUpdate.call(e, 1 / 60); proto.render.call(e, 1, 1 / 30); };
      try {
        e.scenesSeen.delete(s.id); let over = false; const p = e.playScene(s.id).then(() => { over = true; }, (x) => { over = true; bad('threw', String(x.stack).slice(0, 250)); });
        if (!cam) { await z(300); await p; for (let i = 0; i < ((s.duration ?? datas[s.id].duration ?? 0) + 2) * 30; i++) { tick(); if (i % 300 === 0) await z(0); } }
        else {
          let idle = 0, seenIt = null; const t0 = performance.now();
          while (!over && performance.now() - t0 < 240000) {
            if (!c.isPlaying()) { await z(20); if (++idle > 1000) { bad('nothing plays for 20 s'); break; } continue; } idle = 0;
            const x = shown.at(-1);
            if (x !== seenIt) { seenIt = x;
              for (const a of x.actors.actors) { if (a.data.model && (a.data.keys?.length || a.data.place) && !a.root) bad('figure missing', `${x.track.id} ${a.data.name} ${a.data.model}`); for (const k of a.data.clips ?? []) if (a.root && !a.actions.has(k.clip)) bad('clip missing', `${x.track.id} ${a.data.name} ${k.clip}`); } }
            for (let i = 0; i < 90 && c.isPlaying() && shown.at(-1) === x; i++) {
              tick(); x.t += 1 / 30; if (e.screenFader.opacity > 0.98) x.black += 1 / 30; if (!c.isPlaying()) break;
              const k = e.rendererManager.camera; if (!ok(k.position) || !(k.fov > 1 && k.fov < 170)) { bad('camera', `${x.track.id} ${x.t.toFixed(1)} s`); break; }
              for (const a of x.actors.actors) if (a.root && !ok(a.root.position)) { bad('figure not a number', `${a.data.name} ${x.t.toFixed(1)} s`); break; }
              if (way === 'skip' && x.t > 1) { c.skip(); if (c.isPlaying()) { x.noSkip = true; } }
              if (x.t > x.track.duration + 2) { bad('does not end', x.track.id); c.skip(); break; }
            }
            await z(0);
          }
          if (!over && performance.now() - t0 >= 240000) bad('not over after 240 s of real time');
          if (!shown.length) bad('did not start');
          for (const x of shown) { if (!x.end) bad('was cut off', `${x.track.id} at ${x.t.toFixed(1)} of ${x.track.duration} s`); else if (way === 'full') { if (Math.abs(x.t - x.track.duration) > 0.2) bad('wrong length', `${x.track.id} ${x.t.toFixed(1)} of ${x.track.duration}`); if (x.nextSound < x.sounds) bad('sounds never played', `${x.track.id} ${x.sounds - x.nextSound} of ${x.sounds}`); }
            if (x.noSkip) row.notes.push(`${x.track.id} cannot be skipped`); if (x.black > x.track.duration * 0.5 && way === 'full') bad('picture dark', `${x.track.id} ${x.black.toFixed(0)} of ${x.track.duration} s`); }
          for (let id = s.id, i = 0; id; id = datas[id].next, i++) if (shown[i]?.track.id !== id) bad('chain', `${id} expected, ${shown[i]?.track.id ?? 'nothing'} played`);
        }
        // Skipped, the level goes on for as long as the scene would have taken: only then may both ways be compared (its clocks run on).
        if (way === 'skip') for (let i = 0; steps.skip < steps.full - 180; i++) { tick(); if (i % 90 === 0) await z(0); if (c.isPlaying()) c.skip(); }
        // afterwards: 6 s of play with no key pressed
        const F = e.onFootMode, at = F.feetPos.clone(); for (let i = 0; i < 180; i++) { tick(); if (i % 60 === 0) await z(30); if (c.isPlaying() && way === 'skip') c.skip(); }
        if (left.length) row.notes.push(`leads to ${[...new Set(left)]}`);
        else if (cam && level !== 'intro') {
          const flying = e.controlModes.getActiveModeId() === 'flight'; if (c.isPlaying() || e.sceneDepth) { row.notes.push('another scene follows'); }
          else {
            if (!e.controlModes.isEnabled()) bad('controls stay off'); if (document.body.classList.contains('in-scene')) bad('screen still says scene');
            if (e.combatSystem.isDead()) { const foe = e.enemyManager.enemies.filter((x) => x.state !== 'dead' && x.root.visible && x.position.distanceTo(F.feetPos) < 14).map((x) => x.id); if (foe.length) row.notes.push(`${way}: she stood idle for 6 s beside ${foe} and was killed`); else bad('she is dead', 'and no enemy near'); } if (e.screenFader.opacity > 0.05) { if (exits.has(s.id)) row.notes.push('plays at an exit: dark until the next level'); else bad('picture stays dark', e.screenFader.opacity.toFixed(2)); }
            const who = flying ? e.flightMode.pos : F.feetPos, d = e.rendererManager.camera.position.distanceTo(who); if (!(d < (flying ? 30 : 9))) bad('camera is not with her', d.toFixed(1) + ' m');
            if (!flying) { if (Math.abs(F.feetPos.y - at.y) > 1.5) bad('falls after it', (F.feetPos.y - at.y).toFixed(1) + ' m'); if (!F.isGrounded() && !F.isSwimming()) bad('not on the ground'); }
            const more = e.rendererManager.scene.children.filter((x) => !before.has(x.uuid) && /^scene:/.test(x.name)); if (more.length) bad('scene left over', more.map((x) => x.name).join());
          }
          const g = e.snapshotGame(); if (g) states[way] = { ...flat({ quests: g.quests, inventory: g.inventory, world: { ...g.world, liveScenes: 0, effects: 0 } }), '/mode': g.player.mode, '/at': g.player.position, '/arokhAwake': g.story.arokhAwakened };
        }
      } catch (x) { bad('check broke', String(x.stack).slice(0, 300)); }
      finally { for (const k of ['fixedUpdate', 'render', 'switchLevel', 'openMenu']) delete e[k]; delete c.playScene; delete e.rendererManager.render; console.error = ce; }
      const own = [...new Set(errs)].filter((x) => !/AudioContext/.test(x)); if (own.length) bad('errors', own.slice(0, 3).join(' | '));
    }
    if (states.full && states.skip) {
      const near = (a, b) => (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1) : typeof a === 'number' && typeof b === 'number' ? true : a === b);
      row.differs = [...new Set([...Object.keys(states.full), ...Object.keys(states.skip)])].filter((k) => !/\/(ropes|timers)\//.test(k) && !near(states.full[k], states.skip[k])).slice(0, 10).map((k) => { const a = String(states.full[k]).split(','), b = String(states.skip[k]).split(','); return a.length + b.length > 8 ? `${k}: only watched ${a.filter((x) => !b.includes(x)).slice(0, 12)} / only skipped ${b.filter((x) => !a.includes(x)).slice(0, 12)}` : `${k}: ${a} / ${b}`; });
    }
  }
  removeEventListener('error', lost); removeEventListener('unhandledrejection', lost); return out;
};
