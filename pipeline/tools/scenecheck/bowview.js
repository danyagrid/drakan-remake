// The view along the bow (original 0x1005d990: the second button with a bow in her hand): on, off, and everything that must end it.
//   await __bowView() -> { usual, on: [fov, metres from the hand at the string (0.10 is right), 'seen' or 'hidden' (27 Dec 2026: nothing of her is hidden, 0x1002e850; until b18 she and the bow were)], shot: {far: metres to what she looks at, miss: metres the arrow passes from it, off: degrees}, off: [...], ends: {sword, swim, dead, scene, mount: fov}, block }
window.__bowView = async (o = {}) => {
  const e = window.__engine, F = e.onFootMode, inv = e.inventory, cam = e.rendererManager.camera ?? e.camera, V = e._playerPos.constructor, sl = (ms) => new Promise((r) => setTimeout(r, ms)), I = F.input, out = {};
  const take = async (id) => { inv.addWeapon(id); inv.equippedWeaponId = id; inv.emitChanged(); await sl(2500); };
  const press = async () => { I.mouseButtonsPressed.add(2); I.mouseButtonsDown?.add?.(2); await sl(120); I.mouseButtonsDown?.delete?.(2); await sl(900); };
  const state = () => { const p = F.feetPos; return [+cam.fov.toFixed(1), +cam.position.distanceTo(F.handNode?.getWorldPosition(new V()) ?? p).toFixed(2), F.inHead ? 'hidden' : 'seen']; };
  const bow = o.bow ?? 'long_bow'; await take(bow); out.usual = state(); await press(); out.on = state(); out.block = e.combatSystem.isBlocking();
  const shoot = e.effects.shoot.bind(e.effects); let dir = null, from = null; e.effects.shoot = (c, f, d, ...r) => { dir = d.clone(); from = f.clone(); return shoot(c, f, d, ...r); };
  const sight = cam.getWorldDirection(new V()); { const k = Object.keys(e.effectClasses).find((c) => /^arrows/.test(c) && e.effectClasses[c].fields?.['My Ammo Object']); inv.addItem(k, 'arrows', k, 20); inv.selectNext(true); out.pack = [k, inv.getSelected(true)?.id ?? null]; } e.combatSystem.shootBow(); await sl(200); if (dir) { const eye = cam.getWorldPosition(new V()), h = { hit: false, distance: 0, point: new V(), normal: new V() }; e.collisionWorld.raycast(eye, sight, 60, h); const far = h.hit ? h.distance : 60, spot = eye.clone().addScaledVector(sight, far), to = spot.clone().sub(from), miss = to.clone().sub(dir.clone().multiplyScalar(to.dot(dir))).length(); out.shot = { far: +far.toFixed(1), miss: +miss.toFixed(2), off: +((dir.angleTo(sight) * 180) / Math.PI).toFixed(1) }; } e.effects.shoot = shoot;
  await press(); out.off = state(); out.ends = {};
  const ends = async (name, does, undo) => { inv.equippedWeaponId = bow; inv.emitChanged(); await sl(2500); if (!F.isLookingAlong()) await press(); const on = +cam.fov.toFixed(1); await does(); await sl(900); out.ends[name] = [on, +cam.fov.toFixed(1), F.isLookingAlong()]; await undo?.(); await sl(300); };
  await ends('sword', async () => { const s = inv.weapons?.find?.((w) => (w.id ?? w) !== bow); inv.equippedWeaponId = s?.id ?? s ?? 'unarmed'; inv.emitChanged(); });
  await ends('hidden', () => F.setHidden(true), () => F.setHidden(false));
  if (o.scene) await ends('scene', async () => { e.scenesSeen.delete(o.scene); void e.playScene(o.scene); await sl(3000); out.played = e.cutscenePlayer.isPlaying(); out.inScene = +cam.fov.toFixed(1); e.cutscenePlayer.skip?.(); await sl(2500); });
  await ends('dead', async () => { F.setDead(true); }, () => { F.setDead(false); });
  return out;
};
