window.__shooters = (budget = 38000) => { // every generator whose shots do damage: does one hit a body standing in its way?
  const X = __engine.effects, V = __engine.onFootMode.feetPos.constructor, C = X.classes, W = __engine.collisionWorld, out = {}, t0 = performance.now();
  const dmg = (k, seen = []) => { if (!C[k] || seen.includes(k)) return false; const f = C[k].fields ?? {}; if (Object.entries(f).some(([a, b]) => /^Damage( \/ sec| per second| \(per lu\/s\))?$/.test(a) && b > 0)) return true; return Object.values(f).some((v) => (Array.isArray(v) ? v : [v]).some((x) => x?.class && dmg(x.class, [...seen, k]))); };
  const real = X.hooks.hurtPlayer, pl = X.hooks.playAt, sh = X.hooks.shake, fl = X.hooks.flash; let hits = []; X.hooks.hurtPlayer = (a, s) => hits.push(s + ' ' + a); X.hooks.playAt = X.hooks.shake = X.hooks.flash = () => {};
  const others = [...X.emitters.values()], on = others.map((e) => [e, e.on]);
  try { for (const e of others) { if (e.rfl !== 63 || !dmg(e.cls)) continue; const g = (out[e.cls] ??= { n: 0, hit: 0, by: new Set(), miss: [] }); g.n++; if (performance.now() - t0 > budget) { g.miss.push(e.node.id + ' (no time)'); continue; }
    const ax = new V(0, 0, -1).applyQuaternion(e.quaternion), spots = []; for (const d of [1.2, 3, 5, 8]) spots.push(e.position.clone().addScaledVector(ax, d).add(new V(0, -.9, 0)));
    const h = { hit: false, distance: 0, point: new V(), normal: new V() }; for (const d of [0, 1.2, 3, 5, 8]) { const p = e.position.clone().addScaledVector(new V(ax.x, 0, ax.z), d); W.raycast(p, new V(0, -1, 0), 60, h); if (h.hit) spots.push(h.point.clone()); }
    let ok = false; for (const f of spots) { for (const [o] of on) o.on = false; for (const v of Object.values(X)) if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object' && ('age' in v[0])) v.length = 0; hits = []; const keep = { gone: e.gone, life: e.life, next: e.next }; e.gone = false; e.next = 0; X.receive ? X.receive(e.node.id, 1) : 0; e.on = true;
      for (let i = 0; i < 60 * 7 && !hits.length; i++) X.fixedUpdate(1 / 60, f, f); Object.assign(e, keep); if (hits.length) { ok = true; g.by.add(hits[0]); break; } }
    ok ? g.hit++ : g.miss.push(e.node.id); } }
  finally { X.hooks.hurtPlayer = real; X.hooks.playAt = pl; X.hooks.shake = sh; X.hooks.flash = fl; for (const [o, v] of on) o.on = v; }
  return Object.entries(out).map(([k, g]) => `${k}: ${g.hit}/${g.n} by ${[...g.by]} ${g.miss.length ? 'MISS ' + g.miss.join(',') : ''}`).join('\n'); };
