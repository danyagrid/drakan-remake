// The last enemy, by his own rules: wakes, attacks by distance, reels, dies, and the fourth death starts the ending.
// Load in the browser on ?level=riftworld&cheats, then __navaros(). Runs his steps by hand, so it needs no waiting.
window.__navaros = () => {
  const e = window.__engine, n = e.navaros, out = {};
  const V = e._playerPos.constructor, dt = 1 / 60;
  const h = n.heads[0], keep = n.hooks;
  const seen = {}, shots = [];
  let near = Infinity, hurts = 0;
  const target = new V();
  n.hooks = { ...keep, distance: (p) => { const d = p.distanceTo(target); near = Math.min(near, d); return Math.max(0, d - 2); }, hurt: () => { hurts += 1; }, shots: () => {}, play: () => {} };
  const real = e.effects.shoot.bind(e.effects);
  e.effects.shoot = (cls, at, dir) => shots.push([cls, at.toArray().map(Math.round), +dir.angleTo(target.clone().sub(at)).toFixed(2)]);
  const run = (s, stop) => { for (let i = 0; i < s / dt; i += 1) { n.fixedUpdate(dt, target, true); seen[h.state] = (seen[h.state] || 0) + 1; if (stop && stop()) return +(i * dt).toFixed(2); } return s; };
  const place = (out_, up) => { const y = h.yaw; target.set(h.root.position.x - Math.sin(y) * out_, h.root.position.y + up, h.root.position.z - Math.cos(y) * out_); };
  const head = () => h.head.getWorldPosition(new V());
  out.heads = n.heads.length;
  for (const x of n.heads) if (x.state === 'waiting') n.receiveMessage(x.id, 1);
  place(120, 60);
  out.emergeSeconds = run(4, () => h.state === 'idle');
  run(1);
  out.restHeadAbove = +(head().y - h.root.position.y).toFixed(1); // clip "ready": 37 m
  out.firstShotAfter = run(12, () => shots.length > 0);
  out.shots = shots.slice(0, 4);
  run(6);
  const attack = (o, u) => { h.state = 'idle'; h.timer = 0; h.committed = false; place(o, u); near = Infinity; hurts = 0; const p = []; let w = [9, -9]; run(8, () => { p.push(h.state); w = [Math.min(w[0], h.side.at), Math.max(w[1], h.side.at)]; return p.length > 5 && h.state === 'idle' && h.time > 0 && p.some((s) => s !== 'idle'); }); return { states: [...new Set(p)], seconds: +(p.length * dt).toFixed(2), nearest: +near.toFixed(1), hurts, side: w.map((v) => +v.toFixed(2)) }; };
  out.bite = attack(26, 36);
  out.sweep = [attack(30, 20), attack(40, 10), attack(20, 48), attack(45, 25)];
  out.deaths = [];
  const killed = []; e.eventBus.on('enemy:killed', (k) => killed.push(k.entityId));
  for (const x of n.heads) {
    const log = [x.state];
    n.hurt(x.id, 249, false); log.push(x.state);
    n.hurt(x.id, 2, false); log.push(x.state);
    n.hurt(x.id, 500, false); log.push('neck hit: ' + x.hp);
    n.hurt(x.id, 250, true); log.push(x.state);
    run(3); log.push(x.state, 'headless ' + (x.headless && x.headless.visible));
    out.deaths.push(log);
  }
  out.killed = killed;
  out.seen = Object.keys(seen);
  n.hooks = keep; e.effects.shoot = real;
  out.counter = JSON.stringify([...e.levelLogic.counters]);
  return out;
};
