// Things drawn without their picture: a map that never arrived, a plain grey material, a stand-in shape for a model that is missing,
// and files that failed (owner, 26 Dec 2026: "texture not loading"). await __noPicture() -> { pictures, plain: [[what, colour, vertices, place]], standins, failed }
window.__noPicture = async () => {
  const e = window.__engine, z = (m) => new Promise((r) => setTimeout(r, m)), plain = new Map(); let pictures = 0; await z(1500);
  const V = e.rendererManager.camera.position.constructor, name = (o) => { const n = []; for (let p = o; p && n.length < 5; p = p.parent) if (p.name) n.push(p.name); return n.join(' < '); };
  e.rendererManager.scene.traverse((o) => {
    if (!o.isMesh && !o.isSprite && !o.isPoints) return; let v = true; for (let p = o; p; p = p.parent) if (!p.visible) v = false; if (!v || o.layers.mask === 0) return;
    for (const m of [o.material].flat()) {
      if (!m || m.visible === false || m.colorWrite === false || m.opacity === 0) continue; const t = m.map ?? m.uniforms?.map?.value ?? m.uniforms?.tDiffuse?.value; const im = t?.image ?? t?.source?.data;
      if (t && im && (im.width > 0 || im.data)) { pictures++; continue; }
      const k = name(o) + '|' + m.type, p = o.getWorldPosition(new V()); if (!plain.has(k)) plain.set(k, [name(o), m.type, m.color?.getHexString?.() ?? '-', t ? 'picture never came' : 'no picture', o.geometry?.attributes?.position?.count ?? 0, p.toArray().map(Math.round)]);
    }
  });
  const failed = performance.getEntriesByType('resource').filter((r) => r.responseStatus >= 400).map((r) => r.name.split('/export/').pop());
  return { pictures, plain: [...plain.values()], standins: e.worldManager.getSpawnedEntities().filter((s) => s.usedPlaceholder && s.root.visible).map((s) => [s.def.id, s.def.type, s.def.className, s.def.model]), failed };
};
