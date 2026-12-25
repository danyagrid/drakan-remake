// Every weapon and bow carries the original's name: in her hand, when taken, and on the prompt of the placed ones.
// await __weaponNames(['ruined_village', 'volcano'])
window.__weaponNames = async (levels) => {
  const out = { bad: [], names: {}, placed: {} };
  for (const level of levels) {
    if (window.__engine.activeLevelId !== level) await __goto(level);
    const e = window.__engine, want = (id) => e.effectClasses[id]?.fields?.DisplayName?.replace(/^<0x[0-9a-f]+>/i, '').trim();
    for (const p of e.interactableSystem.pickups.filter((q) => q.type === 'pickup_weapon')) { const id = p.params.weaponId, n = want(id); out.placed[id] = p.label; if (n && p.label !== n) out.bad.push([level, p.id, p.label, n]); }
    if (Object.keys(out.names).length) continue;
    for (const [id, c] of Object.entries(e.effectClasses)) { if (c.kind !== 'weapon' && c.kind !== 'bow' || !want(id)) continue; const label = e.inventory.addWeapon(id).label; e.inventory.equippedWeaponId = id; const shown = e.inventory.getEquippedWeapon().displayName; out.names[id] = shown; if (label !== want(id) || shown !== want(id)) out.bad.push([id, label, shown, want(id)]); }
  }
  return out;
};
