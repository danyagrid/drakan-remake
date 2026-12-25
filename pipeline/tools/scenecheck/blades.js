// Blur and fire on Rynn's weapons (class Tracer 0x3C, Flame Effect 0x43). Any level, cheats, free play.
//   await __blade('long_sword', hold)  -> most links of the blur during a swing, flames alive; hold: freezes the picture in mid-swing
//   __bladeOn()                        -> lets the picture run again
window.__bladeOn = () => { const e = window.__engine; delete e.effects.fixedUpdate; delete e.animationSystem.update; };
window.__blade = async (id, hold = false) => {
  const e = window.__engine, sl = (ms) => new Promise((r) => setTimeout(r, ms)), cv = document.querySelector('canvas'), E = e.effects;
  window.__bladeOn(); e.inventory.addWeapon(id); e.inventory.equippedWeaponId = id; e.inventory.emitChanged(); await sl(2600);
  const held = e.onFootMode.heldWeapon, mine = () => E.worn.filter((w) => w.thing === held), blur = mine().find((w) => w.ribbon), fire = mine().find((w) => w.fire);
  const flames = () => { if (!fire) return 0; const s = E.sheetOf(fire.fire.cls); return E.sprites.filter((x) => x.sheet === s).length; };
  let links = 0, burning = flames(), rest = blur ? blur.ribbon.links.length : 0;
  cv.dispatchEvent(new MouseEvent('mousedown', { button: 0, buttons: 1, bubbles: true })); await sl(40); window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
  for (const t0 = performance.now(); performance.now() - t0 < 1500;) {
    await sl(6); links = Math.max(links, blur ? blur.ribbon.links.length : 0); burning = Math.max(burning, flames());
    if (hold && (blur ? blur.ribbon.links.length >= 6 : performance.now() - t0 > 500)) { E.fixedUpdate = () => {}; e.animationSystem.update = () => {}; break; }
  }
  return { id, held: e.onFootMode.heldWeaponId, blur: blur && { links, rest, polygons: blur.ribbon.most, fade: blur.ribbon.fade, picture: !!blur.ribbon.mesh.material.map }, fire: fire && { cls: fire.fire.cls, burning } };
};
