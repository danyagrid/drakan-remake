// Light per surface (24 Dec 2026). Any level.
//   __surfaceLight()  -> how many drawn meshes of the static world bring their light, and which area Rynn and every actor stand in
//   await __lightStays()  -> moves Rynn far away and compares the picture of one place: only shadows and her may differ
window.__surfaceLight = () => {
  const e = window.__engine, out = { baked: 0, looked: 0, without: [], actors: {} };
  e.rendererManager.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const lit = [].concat(o.material).some((m) => m.isMeshStandardMaterial || m.isMeshLambertMaterial);
    if (!lit) return;
    if (o.geometry.attributes._light) { out.baked += 1; return; }
    o.updateWorldMatrix(true, false);
    const p = o.getWorldPosition(e._playerPos.clone());
    if (e.placeLight.at(p) >= 0) out.looked += 1; else if (o.visible) out.without.push([o.name || o.parent?.name, ...p.toArray().map((v) => +v.toFixed(1))].join(' '));
  });
  out.missing = out.without.length; out.without = [...new Set(out.without)].slice(0, 25);
  const area = e.placeLight.at(e._playerPos); out.rynn = [area, e.placeLight.values[area]?.light.getHexString(), e.placeLight.values[area]?.dir.toArray().map((v) => +v.toFixed(2))];
  return out;
};
