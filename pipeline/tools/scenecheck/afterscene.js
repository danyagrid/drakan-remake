// After every scene: is the level as the scene left it? In the original a scene moves the level's own objects, so what it moved lies
// where its last key put it, who is seen at its end stands there, and Arokh can only be ridden while his mind is on.
// Owner, 26 Dec 2026: "you can ride him after the cutscene and the game bugs", "volcano ships are broken", "detect such things in the future".
// await __afterScene({ only?: ['70_9_2'], from?, to? }) -> { scenes, wrong: [[scene, who, what, ...]], fine }   Needs goto.js.
window.__afterScene = async (o = {}) => {
  const e = window.__engine, F = e.flightMode, wrong = [], left = [], z = (ms) => new Promise((r) => setTimeout(r, ms)), lv = e.activeLevelId; let fine = 0;
  const V = e.rendererManager.camera.position.constructor, far = (a, b) => Math.hypot(a.x - b[0], a.y - b[1], a.z - b[2]);
  const flat = (a, b) => Math.hypot(a.x - b[0], a.z - b[2]);
  const list = (e.worldManager.getLevel().extras.cutscenes ?? []).filter((s) => s.used !== false && s.hasCamera !== false).map((s) => s.id).filter((id) => !o.only || o.only.includes(id)).slice(o.from ?? 0, o.to ?? 999);
  e.combatSystem.invulnerable = true;
  for (const id of list) {
    let d = await e.assetProvider.loadJson(`levels/${lv}/cutscenes/${id}.json`); if (!d || (d.keyframes ?? []).length < 2) continue;
    e.scenesSeen.delete(id); let done = false; e.playScene(id).then(() => { done = true; });
    for (let i = 0; i < 400 && !done; i++) { if (e.cutscenePlayer.isPlaying()) e.cutscenePlayer.skip(); await z(40); }
    if (!done) { wrong.push([id, '-', 'never ends']); continue; }
    await z(150);
    if (e.leaving || e.activeLevelId !== lv) { left.push(id); for (let i = 0; i < 200 && (e.leaving || !e.levelPlaced); i++) await z(100); await __goto(lv); continue; } // it ends on the level's exit (the awakening)
    if (o.save) { // the same must hold after saving and loading
      const g = e.snapshotGame(); if (!g) { left.push(id + ' (no save possible here)'); continue; }
      await e.loadActiveLevel(lv, false, false, JSON.parse(JSON.stringify(g))); for (let i = 0; i < 200 && !e.levelPlaced; i++) await z(100); await z(1500); e.combatSystem.invulnerable = true;
    }
    const seen = new Map(); // object -> its last scene of the chain
    for (;;) { for (const a of d.actors) if (typeof a.object === 'number') seen.set(a.object, [a, !d.next]); if (!d.next) break; d = await e.assetProvider.loadJson(`levels/${lv}/cutscenes/${d.next}.json`); if (!d) break; }
    const say = (a, ...w) => wrong.push([id, a.name, ...w]);
    for (const [obj, [a, last]] of seen) {
      let vis = a.visibleAtStart !== false, ai = null, ridden = null;
      for (const q of a.events ?? []) { if ('visible' in q) vis = q.visible; if ('ai' in q) ai = q.ai; if ('attachTo' in q && q.joint === 'channel_19') ridden = q.attachTo !== 0; }
      const k = a.keys?.[a.keys.length - 1], to = k?.position, kind = a.class ?? ''; if (!to || /^(rynn|camera)$/i.test(kind) || kind.includes('light') || /effect|particle/.test(e.levelLogic.nodes.get(obj)?.kind ?? '')) continue;
      const kept = e.sceneNpcs.children.find((r) => r.userData.sceneObject === obj), ent = a.entity ? e.worldManager.getSpawnedEntities().find((x) => x.def.id === a.entity) : null, before = wrong.length;
      if (/^dragon$/i.test(kind) && a.entity) {
        if (!vis) { if (F.root?.visible && !F.active) say(a, 'seen though the scene took him away'); }
        else if (ridden) { if (!F.active) say(a, 'she should sit on him'); else if (flat(F.pos, to) > 3) say(a, 'rides elsewhere', +flat(F.pos, to).toFixed(1)); }
        else if (ai === false) {
          if (F.canMount(F.pos.clone())) say(a, 'can be ridden while his mind is off');
          if (e.canCallArokh()) say(a, 'can be called while his mind is off');
          if (!kept || !kept.visible) say(a, 'not where the scene left him'); else if (far(kept.position, to) > 0.3) say(a, 'moved', +far(kept.position, to).toFixed(2));
          if (F.root?.visible) say(a, 'there twice');
        } else if (F.root && !F.active) { if (flat(F.pos, to) > 1) say(a, 'stands elsewhere', +flat(F.pos, to).toFixed(1)); if (!F.root.visible) say(a, 'gone'); }
      } else if (ent?.def.type === 'prop_static') {
        if (ent.root.visible !== vis) say(a, vis ? 'gone' : 'still there'); if (vis && far(ent.root.position, to) > 0.1) say(a, 'lies elsewhere', +far(ent.root.position, to).toFixed(2));
      } else if (!a.entity && a.model && vis && last) {
        if (a.model.startsWith('models/cutscene/')) { if (!kept) say(a, 'vanishes'); else if (far(kept.position, to) > (a.clips?.some((c) => c.rootMotion?.includes('accumulate')) ? 2 : 0.6)) say(a, 'moved', +far(kept.position, to).toFixed(2)); }
        else say(a, 'a thing of the level that only the scene moves: there twice, or gone afterwards');
      }
      if (wrong.length === before) fine++;
    }
    if (F.active) e.controlModes.setMode('on_foot');
  }
  return { scenes: list.length, fine, wrong, left };
};
