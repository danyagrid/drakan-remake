// Any level: uses everything a player can use (pick up, pull, unlock, step on, walk through, break, kill) in up to four rounds, so
// that what one thing opens can be used in the next, and lists what could not be used and what never answered. Needs
// playthrough_l2_l3.js (toolkit). Shortcut as there: Rynn is put next to each target, so it proves the scripts, not the paths.
//   __useAll()  on ?level=<id>&cheats&bgtick ; poll window.__ua (live) until window.__uaDone
// Level exits are noted, not taken. Deaths a script waits for are dealt by the test in round two.
window.__useAll = async (rounds = 4) => {
  const T = window.__ptKit(), { e, IS, L, sleep, waitFor } = T;
  const R = window.__ua = { used: 0, notUsed: {}, exits: [], errors: [], now: '' }; window.__uaDone = false;
  const got = new Map(), sent = new Set(), opened = new Set(), down = new Set(), shown = new Set();
  const receive = L.receive.bind(L);
  L.receive = (id, msg, depth, from) => { if (!got.has(id)) got.set(id, new Set()); got.get(id).add(msg); if (from) sent.add(from.id); return receive(id, msg, depth, from); };
  e.switchLevel = async (id) => { if (!R.exits.includes(id)) R.exits.push(id); };
  const onErr = (ev) => R.errors.push(String(ev.message ?? ev.reason)); addEventListener('error', onErr); addEventListener('unhandledrejection', onErr);
  const eye = setInterval(() => {
    for (const id of IS.getState().openDoors) opened.add(id);
    for (const f of L.fields) if (f.fading >= 0) down.add(f.node.id);
    for (const s of e.worldManager.getSpawnedEntities()) if (s.root.visible) shown.add(s.def.id);
  }, 150);
  const nodes = [...L.nodes.values()], exits = new Set(nodes.filter((n) => n.kind === 'level_exit').map((n) => n.id));
  await sleep(1500); await waitFor(() => !e.cutscenePlayer.isPlaying() && e.sceneDepth === 0, 60000); await T.onFoot();
  const done = new Set(), calm = async () => { await waitFor(() => !e.cutscenePlayer.isPlaying() && e.sceneDepth === 0, 60000); await T.onFoot(); };
  const answered = (n) => sent.has(n.id) || (n.links ?? []).some((l) => got.has(l));
  const kinds = {
    pick: (n) => /^(key|crystal|weapon|bow|armor|potion|magic_potion|arrows|elemental_crystal|item|power_up)$/.test(n.kind) && T.ent(n.entity),
    lever: (n) => n.kind === 'switch' && (n.links ?? []).length > 0, lock: (n) => n.kind === 'lock', plate: (n) => n.kind === 'pressure_plate', way: (n) => n.kind === 'detector',
  };
  const use = {
    pick: async (n) => {
      const has = () => IS.getState().collected.includes(n.entity) || !T.ent(n.entity);
      if (!T.ent(n.entity).root.visible) return 'hidden';
      const r = await T.interact(n.entity, has, [1.1, 0.7, 2]); return r.ok ? null : r.info;
    },
    lever: async (n) => { const was = IS.getState().activeLevers.includes(n.entity); const r = await T.interact(n.entity, () => IS.getState().activeLevers.includes(n.entity) !== was || sent.has(n.id)); return r.ok ? null : r.info; },
    lock: async (n) => {
      const p = n.position;
      for (const dy of [-1.3, 0]) for (const d of [1]) for (const a of [0, 1.57, 3.14, 4.71]) {
        await T.put([p[0] + Math.sin(a) * d, p[1] + dy, p[2] + Math.cos(a) * d], a, 260);
        if (sent.has(n.id)) return null;
        await T.tap('KeyE'); if (await waitFor(() => sent.has(n.id), 500)) return null;
      }
      return `no answer (lock code ${n.fields?.['Lock Code'] ?? '-'})`;
    },
    plate: async (n) => {
      const p = L.plates.find((x) => x.node.id === n.id); if (!p) return 'not a plate in the engine';
      if (n.fields?.['Triggered by Rynn Only?'] === undefined && n.hidden) return 'hidden';
      await T.put([p.x, p.y + 0.2, p.z]); return (await waitFor(() => sent.has(n.id), 2500)) ? null : `state ${p.state ?? '?'}`;
    },
    way: async (n) => {
      if (!(n.links ?? []).length) return null;
      const who = n.fields?.['Detect Which?'] ?? e.effectClasses[n.class]?.fields?.['Detect Which?'] ?? 2; // 1 and 3 want Arokh
      const last = (n.links ?? []).every((l) => exits.has(l)), n0 = R.exits.length;
      if ((who === 1 || who === 3) && !e.flightMode.root) return null; // no Arokh in this level: a creature's own
      return (await (who === 1 || who === 3 ? T.fly : T.cross)(n.id, () => sent.has(n.id) || L.done.has(n.id) || (last && R.exits.length > n0), 300)) ? null : `task ${n.fields?.Task ?? 0}, enabled ${L.enabled.get(n.id) !== false}`;
    },
  };
  for (let round = 1; round <= rounds; round += 1) {
    let fresh = 0;
    // What stands in barrels and vases can only be taken once they are broken.
    if (round === 1) for (const d of IS.getDestructibles()) if (d.alive) { IS.damageDestructible(d.id, 9999); await sleep(20); }
    for (const what of Object.keys(kinds)) for (const n of nodes.filter(kinds[what])) {
      if (done.has(n.id)) continue;
      const name = `${n.id} ${what} ${n.entity ?? n.class}`;
      R.now = `round ${round}: ${name}`;
      await calm();
      let why; try { why = await use[what](n); } catch (err) { why = 'ERR ' + err.message; }
      if (why === null) { done.add(n.id); fresh += 1; R.used += 1; delete R.notUsed[name]; } else R.notUsed[name] = why;
    }
    if (round === 1) {
      // Quest things that come from other levels: a detector's "Trigger Only If Carrying Item..." and the locks' keys.
      const here = new Set(nodes.filter((n) => n.entity).map((n) => n.class)), codeOf = (c) => e.effectClasses[c]?.fields?.['Lock Code'];
      const give = (cls) => { if (cls && !here.has(cls) && !e.inventory.carries(cls)) { e.inventory.addItem(cls, 'crystal', cls, 1); (R.given ??= []).push(cls); } };
      for (const n of nodes) give(n.fields?.['Trigger Only If Carrying Item...']?.class);
      const made = nodes.filter((n) => n.kind !== 'lock').map((n) => n.fields?.['Lock Code'] ?? codeOf(n.class));
      for (const n of nodes) if (n.kind === 'lock') { const code = n.fields?.['Lock Code'] ?? codeOf(n.class); if (!made.includes(code)) give(Object.keys(e.effectClasses).find((c) => e.effectClasses[c].kind !== 'lock' && codeOf(c) === code)); }
    }
    if (round === 2) {
      R.now = 'the fights';
      for (const q of e.enemyManager.getEnemies()) if (q.state !== 'dead') { e.enemyManager.applyDamage(q.id, 99999, 'player', 0, 0); await sleep(30); }
      for (const n of nodes) if (/^(enemy_|boss)/.test(n.kind) && n.entity && !e.enemyManager.getEnemies().some((q) => q.id === n.entity)) e.enemyDragons.receiveMessage(n.entity, 5);
      await sleep(9000); fresh += 1; // (Alwarren's hammer shows 5 s after its giant fell)
    }
    if (!fresh) break;
  }
  await calm(); await sleep(3000); clearInterval(eye);
  const from = new Map(); for (const n of nodes) if (n.kind !== 'object_group') for (const l of n.links ?? []) from.set(l, [...(from.get(l) ?? []), n.id]);
  R.doorsShut = nodes.filter((n) => n.kind === 'door' && from.has(n.id) && !opened.has(n.entity)).map((n) => `${n.id} ${n.entity} <- ${from.get(n.id)} got ${[...(got.get(n.id) ?? [])]}`);
  R.fieldsUp = L.fields.filter((f) => from.has(f.node.id) && !down.has(f.node.id)).map((f) => `${f.node.id} ${f.node.entity} <- ${from.get(f.node.id)}`);
  R.neverShown = nodes.filter((n) => n.entity && from.has(n.id) && T.ent(n.entity) && !shown.has(n.entity) && !/effect|fire|water|light/.test(n.kind)).map((n) => `${n.id} ${n.entity} <- ${from.get(n.id)}`);
  R.silent = nodes.filter((n) => from.has(n.id) && !got.has(n.id) && !/effect|fire|water|light|sound|note|waypoint|sky/.test(n.kind)).map((n) => `${n.id} ${n.kind} ${n.entity ?? n.class} <- ${from.get(n.id)}`);
  R.scenes = T.scenes; R.now = 'done';
  removeEventListener('error', onErr); removeEventListener('unhandledrejection', onErr); T.end(); window.__uaDone = true; return R;
};
