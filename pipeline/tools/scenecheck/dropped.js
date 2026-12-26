// Weapons fall out of hands (limb lost, death), lie on the ground, creatures' own are not for Rynn, knights' blades are; saved
// games keep them. Orcs hide behind big things. Placed clubs and axes stay where they are.
// await __dropped(['mines', 'volcano'])   await __covers('mines')
window.__dropped = async (levels) => {
  const out = {};
  for (const level of levels) {
    if (window.__engine.activeLevelId !== level) await __goto(level);
    const e = window.__engine, m = e.enemyManager, I = e.interactableSystem, real = e.fixedUpdate, r = out[level] = { bad: [], kinds: {}, none: [] };
    const sounds = [], play = I.audioManager.playFile.bind(I.audioManager); I.audioManager.playFile = (f, at) => { sounds.push(f.split('/').pop()); return play(f, at); };
    e.fixedUpdate = () => {};
    const step = async (s) => { for (let i = 0; i < s * 60; i++) I.updateAnimationsAndDebris(1 / 60, null); await new Promise((q) => setTimeout(q, 0)); };
    try {
      const seen = {}, list = m.enemies.filter((x) => x.state !== 'dead' && x.kind && (seen[x.kind.cls + JSON.stringify(x.kind.fields['Weapon Object'] ?? 0)] = (seen[x.kind.cls + JSON.stringify(x.kind.fields['Weapon Object'] ?? 0)] ?? 0) + 1) <= 2);
      let turn = 0;
      for (const x of list) {
        const rfl = x.kind.rfl, wants = [0x31, 0x44, 0x58].includes(rfl), held = x.root.getObjectByName('held_weapon'), w = x.kind.fields['Weapon Object']?.class;
        if (x.body && rfl === 0x44) x.body.blades = 1;
        const before = I.pickups.length, limb = turn++ % 2 === 0; sounds.length = 0;
        if (limb) { e.gore.onLimbLost(x.id); e.gore.onLimbLost(x.id); } else m.applyDamage(x.id, 9999, 'test', 0, 1);
        await step(2.5);
        const mine = I.pickups.slice(before).filter((p) => p.params.from === x.id), name = `${x.kind.cls}/${w ?? '-'}/${limb ? 'limb' : 'death'}`;
        if (!wants || !held) { if (mine.length) r.bad.push([name, 'must keep it']); else r.none.push(name); continue; }
        const shields = mine.filter((m) => m.params?.hung === 'shield' || m.record?.params?.hung === 'shield').length; if (shields) { const k = mine.findIndex((m) => (m.params ?? m.record?.params)?.hung === 'shield'); mine.splice(k, 1); r.shields = (r.shields ?? 0) + 1; } if (mine.length !== 1) { r.bad.push([name, x.id, 'fell', mine.length]); continue; }
        const p = mine[0], low = (() => { let y = Infinity; p.root.updateMatrixWorld(true); p.root.traverse((o) => { if (!o.isMesh) return; const a = o.geometry.attributes.position, v = x.position.clone(); for (let i = 0; i < a.count; i++) y = Math.min(y, v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).y); }); return y; })();
        const g = m.collisionWorld.footing(p.root.position.x, p.root.position.y, p.root.position.z, 0.6, 1), off = g ? +(low - g.y).toFixed(3) : null;
        if (off === null || Math.abs(off) > 0.03) r.bad.push([name, 'off the ground', off]);
        if (held.visible) r.bad.push([name, 'still in its hand']);
        const cls = e.effectClasses[w].fields, sound = cls['Dropped Sound']?.sound?.split('/').pop();
        if (sound && !sounds.includes(sound)) r.bad.push([name, 'no sound', sounds.slice()]);
        const from = p.root.position.clone(); from.x += 0.7; const fwd = p.root.position.clone().sub(from).normalize();
        const others = I.pickups.slice(); I.pickups.length = 0; I.pickups.push(p); I.selectBestInteractable(from, fwd); const offered = I._bestKind === 'pickup'; I.pickups.length = 0; I.pickups.push(...others);
        if (offered !== !!cls['Player Weapon']) r.bad.push([name, 'offered', offered]);
        r.kinds[name] = { label: p.label, sound: sound ?? null, off, offered };
      }
      // A saved game keeps what lies there, but not the weapon of one that lives.
      const dead = m.getDefeatedIds(), loose = I.getState().loose.map((t) => JSON.parse(JSON.stringify(t))), want = loose.filter((t) => !t.params.from || dead.includes(t.params.from));
      const game = e.snapshotGame(); r.saved = [loose.length, want.length];
      if (game) { await e.loadActiveLevel(level, false, false, JSON.parse(JSON.stringify(game))); const now = window.__engine.interactableSystem.pickups.filter((p) => p.loose);
        r.restored = now.length; for (const t of want) { const p = now.find((q) => q.id === t.id); if (!p) r.bad.push(['lost by saving', t.id]); else if (Math.abs(p.root.position.y - t.position[1]) > 0.02 || !p.bodyPivot.children.length) r.bad.push(['moved by saving', t.id]); } if (now.length !== want.length) r.bad.push(['after loading', now.length, want.length]); } else r.bad.push(['no save']);
    } finally { delete I.audioManager.playFile; e.fixedUpdate = real; }
    r.placed = e.interactableSystem.pickups.filter((p) => p.params.takeable === false && !p.loose).map((p) => [p.id, p.root.visible]);
  }
  return out;
};
window.__covers = async (level) => {
  if (window.__engine.activeLevelId !== level) await __goto(level);
  const e = window.__engine, m = e.enemyManager, V = e._playerPos.constructor, A = e.animationSystem, real = e.fixedUpdate, all = m.enemies.slice(), cull = m.cullDistSq, rnd = Math.random;
  const out = { level, covers: m.covers.length, ran: 0, hid: [], none: 0, share: null, limbless: null, bad: [] }; e.fixedUpdate = () => {}; m.cullDistSq = 1e12;
  const orcs = all.filter((x) => x.kind?.rfl === 0x31 && x.state !== 'dead' && x.coverVolume);
  try {
    const x0 = orcs[0]; if (x0) { let n = 0; for (let i = 0; i < 2000; i++) { x0.act = null; m.panic(x0, true); if (x0.seeks) n++; x0.state = 'idle'; } e.enemyPowers.end(x0); x0.scaredFor = 0; out.share = [n / 20, x0.kind.fields['Seek Cover Percentage(0-100)']]; }
    for (const x of orcs.slice(0, 14)) for (const a of [0, 2, 4]) {
      const home = x.position.clone(), at = new V(home.x + Math.sin(a) * 5, home.y, home.z + Math.cos(a) * 5); m.enemies.length = 0; m.enemies.push(x); x.act = null; x.root.visible = true;
      m.panic(x, false); x.seeks = true; let c = null, t = 0, end = '', fell = 0;
      for (; t < 12 * 60; t++) { const y = x.position.y; m.fixedUpdate(1 / 60, at, true, () => {}); A.update(1 / 60); c ??= x.cover; fell = Math.max(fell, y - x.position.y); if (x.state !== 'flee') { end = x.act?.name ?? x.state; break; } }
      out.ran++; if (fell > 0.5) out.bad.push([x.id, a, 'fell', fell]);
      if (c) { const u = [at.x - c.at[0], at.z - c.at[2]], w = [x.position.x - c.at[0], x.position.z - c.at[2]]; out.hid.push([x.id, +(t / 60).toFixed(1), end, c.entity ?? 'scenery', +c.radius.toFixed(1), 'side', +((u[0] * w[0] + u[1] * w[1]) / Math.hypot(...u) / Math.hypot(...w)).toFixed(2)]); } else out.none++;
      if (x.state === 'special') e.enemyPowers.end(x); x.state = 'idle'; x.cover = x.flight = null; x.seeks = false; x.scaredFor = 0; x.position.copy(home); x.velocity.set(0, 0, 0); if (t > 200) await new Promise((q) => setTimeout(q, 0));
    }
  } finally { Math.random = rnd; m.cullDistSq = cull; m.enemies.length = 0; m.enemies.push(...all); e.fixedUpdate = real; }
  return out;
};
