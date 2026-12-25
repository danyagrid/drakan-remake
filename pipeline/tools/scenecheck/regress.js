// The whole set in one go, on a page with ?level=ruined_village&cheats. Needs boot.js.   __regress({ only: ['ground'] })
// Results in window.__reg = { name: [count, [lines that are not ok]] } and window.__regDone. Runs about ten minutes; keep the page visible.
window.__regress = async (o = {}) => {
  const z = (ms) => new Promise((r) => setTimeout(r, ms)), out = window.__reg = {}; window.__regDone = false;
  const poor = (r, name) => { // whatever a check returns: the parts that say FAIL, NONE, ok false or bad
    const bad = []; let n = 0;
    const walk = (v) => {
      if (Array.isArray(v)) { if (typeof v[0] === 'string' && /^(ok|FAIL|NONE)$/.test(v[0])) { n++; if (v[0] !== 'ok') bad.push(v); return; } v.forEach(walk); }
      else if (v && typeof v === 'object') { if ('ok' in v && typeof v.ok === 'boolean') { n++; if (!v.ok) bad.push(v); } if (Array.isArray(v.bad)) { n++; bad.push(...v.bad); } for (const k in v) if (k !== 'bad') walk(v[k]); }
    };
    if (typeof r === 'string' && !/^[\[{]/.test(r)) { for (const l of r.split('\n').filter(Boolean)) { const g = JSON.parse(l.slice(l.indexOf('{'))); n += g.n; if (g.wrong?.length || g.hit + (g.none?.length ?? 0) < g.n) bad.push(l.slice(0, 200)); } return [n, bad]; } // traps
    if (name === 'stairs') { for (const q of r) { n++; if (q.air || q.speed < 3) bad.push(q); } return [n, bad]; }
    if (name === 'walls') { for (const q of JSON.parse(r)) { n++; if (q.hits && q.walkedBeforeHit < 0.5) bad.push(q); } return [n, bad]; }
    walk(typeof r === 'string' ? JSON.parse(r) : r); if (!n) n = r?.runs ?? r?.out?.length ?? (Array.isArray(r) ? r.length : 0); /* rows without a verdict of their own: at least how many */ return [n, JSON.parse(JSON.stringify(bad)).slice(0, 8)];
  };
  const one = async (name, f) => { if (o.only && !o.only.includes(name)) return; window.__regNow = name; try { const r = await f(); (window.__regRaw ??= {})[name] = r; out[name] = poor(r, name); } catch (x) { out[name] = ['threw', String(x.stack).slice(0, 300)]; } };
  const play = async (level, start) => { await __goto(level); window.__ptDone = false; start(); for (let i = 0; i < 900 && !window.__ptDone; i++) await z(400); return window.__ptDone ? (await z(1500), window.__pt) : [{ ok: false, info: 'not finished', last: window.__pt?.at(-1) }]; };
  await __L('goto'); for (const f of ['moves', 'moves_more', 'moves_arokh', 'owner_bugs', 'reactions', 'levers', 'walls', 'safespot', 'stairs', 'guard', 'doors', 'mash', 'traps', 'pieces', 'corpses', 'neck', 'playthrough_l1', 'playthrough_l2_l3', 'playthrough_l4', 'soak']) await __L(f);
  const inv = __engine.inventory; inv.addWeapon('long_sword'); for (let i = 0; i < 8 && inv.getEquippedWeapon().id !== 'long_sword'; i++) { inv.cycleWeapon(1); await z(100); } await z(1500); // special attacks need a weapon
  await one('ground', () => __ground()); await one('special attacks', () => __sa()); await one('guard', () => __guard()); await one('stairs', () => __stairs());
  await one('owner_bugs', () => __ownerBugs()); await one('reactions', () => __reactions()); await one('levers', () => __levers()); await one('walls', () => __walls(5));
  await one('pieces', () => __pieces({ max: 8 })); await one('corpses', () => __corpses({ max: 8 })); await one('neck', () => __neck({ rounds: 60 })); await one('mash', () => __mash({ rounds: 200 })); await one('doors', () => __doors());
  await one('level 2', () => play('wartok_canyons', () => __playthroughL2())); await one('level 3', () => play('mines', () => __playthroughL3())); await one('level 4', () => play('grotto', () => __playthroughL4()));
  for (const l of ['wartok_canyons', 'mines', 'alwarren', 'islands', 'volcano', 'succubus_lair']) { if (!o.only || o.only.includes('levels')) { await __goto(l); await one2(`${l} levers`, () => __levers()); await one2(`${l} traps`, () => __traps()); } }
  async function one2(n, f) { const keep = o.only; o.only = undefined; await one(n, f); o.only = keep; }
  window.__regDone = true; return out;
};
