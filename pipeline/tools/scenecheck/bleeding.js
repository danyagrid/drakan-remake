// A creature that lost a limb bleeds (original 0x10088070): one of each kind loses one, then two. Seconds until dead against health / rate.
//   await __bleeding() -> { rows: [[kind, class, rate per s, health, seconds until dead, expected]], wrong: [...] }
window.__bleeding = async (o = {}) => {
  const e = window.__engine, m = e.enemyManager, all = m.enemies.slice(), real = e.fixedUpdate, V = e._playerPos.constructor, rows = [], seen = new Set(), wrong = []; e.fixedUpdate = () => {};
  try {
    for (const x of all) {
      if (!x.kind || x.state === 'dead' || x.hang || seen.has(x.variant ?? x.type)) continue; seen.add(x.variant ?? x.type);
      const n = seen.size % 2 ? 1 : 2, rate = n * (x.kind.fields['Bleeding Damage (hp/s)'] ?? 0), hp = x.hp, keep = x.root.visible; m.enemies.length = 0; m.enemies.push(x); x.root.visible = true;
      for (let i = 0; i < n; i++) m.loseLimb(x.id); const away = x.position.clone().add(new V(0, 300, 0)); let t = 0; for (; t < 60 && x.state !== 'dead'; t += 1 / 60) m.fixedUpdate(1 / 60, away, true, () => {});
      const want = rate > 0 ? hp / rate : null, got = x.state === 'dead' ? +t.toFixed(1) : null; rows.push([x.id, x.kind.rfl, rate, hp, got, want && +want.toFixed(1)]);
      if (want ? got === null || Math.abs(got - want) > 0.7 : got !== null) wrong.push(x.id); x.root.visible = keep; await new Promise((r) => setTimeout(r, 0));
    }
  } finally { m.enemies.length = 0; m.enemies.push(...all); e.fixedUpdate = real; }
  return { rows, wrong };
};
