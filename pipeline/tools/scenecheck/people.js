// The people of a level that are creatures to the original (the slaves of the Mines): are they there, what do they play, do they leave her alone as their way points say?
// await __people(/slave/) -> { rows: [{ id, state, clips, moved, gap, hp, hurtHer }] }   then __peopleViews(/slave/, n) gives camera places for __shots
window.__people = async (re = /slave|hueges/, secs = 6) => {
  const e = __engine, M = e.enemyManager, F = e.onFootMode, all = [...M.enemiesById.values()].filter((x) => re.test(x.id)), rows = [], dt = 1 / 60, keep = e.fixedUpdate;
  if (e.controlModes.getActiveModeId() !== 'on_foot') { e.controlModes.setMode('on_foot'); await new Promise((r) => setTimeout(r, 500)); } // some levels start in the saddle
  e.fixedUpdate = () => {}; const step = (n) => { for (let i = 0; i < n; i += 1) keep.call(e, dt); };
  try {
    for (const x of all) {
      const from = x.position.clone(), yaw = x.root.rotation.y, clips = {}; let hurt = 0;
      const spot = from.clone(); spot.x -= Math.sin(yaw) * 1.6; spot.z -= Math.cos(yaw) * 1.6; F.placeAtSpawn({ position: spot.toArray(), rotationY: 0 });
      e.combatSystem.heal?.(1000); const hp = e.combatSystem.getHp();
      for (let i = 0; i < secs * 6; i += 1) { step(10); const c = x.anim?.current?.getClip?.().name ?? x.mixer?.current ?? x.anim?.currentName ?? x.clip ?? '?'; clips[c] = (clips[c] ?? 0) + 1; hurt = Math.max(hurt, hp - e.combatSystem.getHp()); F.feetPos.copy(spot); }
      const g = e.collisionWorld.groundHeight?.(x.position.x, x.position.z, x.position.y + 1);
      rows.push({ id: x.id, state: x.state, clips, moved: +x.position.distanceTo(from).toFixed(2), gap: g == null ? null : +(x.position.y - g).toFixed(2), hp: x.hp, visible: x.root.visible, hurtHer: +hurt.toFixed(1), keys: rows.length ? undefined : Object.keys(x).filter((k) => /anim|clip|mix/i.test(k)) });
    }
  } finally { e.fixedUpdate = keep; }
  return { rows };
};
window.__peopleViews = (re, n = 9) => [...__engine.enemyManager.enemiesById.values()].filter((x) => re.test(x.id)).slice(0, n).map((x) => { x.root.visible = true; const p = x.position, y = x.root.rotation.y; return { name: x.id + ' ' + x.state, at: [p.x - Math.sin(y) * 2.6 + Math.cos(y) * 1.3, p.y + 1.7, p.z - Math.cos(y) * 2.6 - Math.sin(y) * 1.3], look: [p.x, p.y + 0.9, p.z] }; });
// The same with normal time and pictures: she stands beside each of them for a while. await __peoplePictures(/slave/, 9)
window.__peoplePictures = async (re, n = 9, from = 0) => {
  const e = __engine, F = e.onFootMode, all = [...e.enemyManager.enemiesById.values()].filter((x) => re.test(x.id)).slice(from, from + n), shots = [], hurt = {}, m = e.rendererManager;
  if (e.controlModes.getActiveModeId() !== 'on_foot') { e.controlModes.setMode('on_foot'); await new Promise((r) => setTimeout(r, 500)); } // some levels start in the saddle
  const V = m.camera.position.constructor;
  for (const x of all) {
    const p = x.position, y = x.root.rotation.y, hp = e.combatSystem.getHp(); F.placeAtSpawn({ position: [p.x + Math.cos(y) * 2, p.y + 0.3, p.z - Math.sin(y) * 2], rotationY: 0 }); const seenClips = new Set(), iv = setInterval(() => { const a = e.animationSystem?.actors?.get(x.id); if (a) seenClips.add(a.actionClip?.name ?? a.actionClip ?? a.activeClipState); }, 150);
    await new Promise((r) => setTimeout(r, 6000)); clearInterval(iv);
    const v = window.__peopleViews(new RegExp('^' + x.id + '$'))[0], cam = m.camera, keep = e.render; e.render = () => {}; e.rendererManager.renderer.toneMappingExposure *= 1;
    cam.position.set(...v.at); cam.lookAt(new V(...v.look)); cam.updateMatrixWorld(); m.render(); m.render();
    const c = document.createElement('canvas'); c.width = 360; c.height = 260; const g = c.getContext('2d'); g.filter = 'brightness(2)'; g.drawImage(m.renderer.domElement, 0, 0, 360, 260); shots.push({ img: c, name: v.name });
    e.rendererManager.renderer.toneMappingExposure /= 1; e.render = keep; delete e.render; const a = e.animationSystem?.actors?.get(x.id); hurt[x.id] = +(hp - e.combatSystem.getHp()).toFixed(1) + ' ' + x.state + ' ' + [...seenClips].join('/');
  }
  return { hurt, sheet: window.__grid(shots, 5, 360, 260) };
};
