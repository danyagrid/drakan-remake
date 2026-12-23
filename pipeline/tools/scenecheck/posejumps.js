// Pose jumps and judder in play: drives Rynn (real input) and an enemy through every kind of move, frame by frame, and
// measures what is shown. Load like probe.js (README.md) on a `&cheats&god` page with the opening scenes over, then:
//   await __poseJumps({ level spot: at: [x, y, z] })   -> per move: the largest jumps and when, short-lived states
// It stops the game's own loop and steps it itself (60 or 144 frames a second, always the same), draws nothing, and
// needs a page reload afterwards. A jump: a bone turns much further in one frame than in the frames around it.
(() => {
  const tick = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

  window.__poseJumps = async (opts = {}) => {
    const e = window.__engine, A = e.animationSystem, inp = e.input, of = e.onFootMode;
    const at = opts.at || of.feetPos.toArray();
    e.loop.stop();
    const real = e.rendererManager.renderer.render;
    e.rendererManager.renderer.render = () => {};
    let acc = 0;
    const frame = (dt) => {
      acc += dt;
      while (acc >= 1 / 60 - 1e-9) { e.fixedUpdate(1 / 60); acc -= 1 / 60; }
      e.render(Math.max(0, acc * 60), dt);
    };
    const bonesOf = (root) => { const out = []; root.traverse((o) => { if (o.isBone) out.push(o); }); return out; };
    const rig = new Map();
    const sample = (id) => {
      const en = A.actors.get(id);
      if (!rig.has(id)) rig.set(id, bonesOf(en.root));
      const V = e._playerPos.constructor;
      return { q: rig.get(id).map((b) => b.quaternion.clone()), p: en.root.getWorldPosition(new V()), state: en.activeClipState, over: en.upperBodyAction ? en.upperBodyAction.getClip().name : '' };
    };
    const judge = (name, frames, id, fps) => {
      const jumps = [], v = [];
      for (let i = 1; i < frames.length; i++) {
        let m = 0, w = 0;
        for (let j = 0; j < frames[i].q.length; j++) {
          const d = 2 * Math.acos(Math.min(1, Math.abs(frames[i].q[j].dot(frames[i - 1].q[j])))) * 57.2958;
          if (d > m) { m = d; w = j; }
        }
        v.push({ m, w });
      }
      for (let i = 3; i < v.length - 3; i++) {
        const near = Math.max(...[v[i - 3], v[i - 2], v[i + 2], v[i + 3]].map((x) => x.m));
        if (v[i].m > 9 * (60 / fps) && v[i].m > 2.2 * near) {
          const a = frames[i], b = frames[i + 1];
          jumps.push({ deg: +v[i].m.toFixed(0), t: +((i + 1) / fps).toFixed(2), what: `${a.state}${a.over ? '+' + a.over : ''} > ${b.state}${b.over ? '+' + b.over : ''}`, bone: rig.get(id)[v[i].w].name });
        }
      }
      const short = []; let since = 0;
      for (let i = 1; i < frames.length; i++) if (frames[i].state !== frames[i - 1].state) {
        if (since && i - since < 0.1 * fps) short.push(`${frames[i - 1].state} ${((i - since) / fps).toFixed(2)}s`);
        since = i;
      }
      jumps.sort((x, y) => y.deg - x.deg);
      return { move: name, jumps: jumps.length, worst: jumps.slice(0, 4).map((j) => `${j.deg}deg @${j.t} ${j.what} (${j.bone})`), shortStates: short.slice(0, 6), nShort: short.length };
    };

    const K = (c, on) => (on ? inp.pressVirtualKey(c) : inp.releaseVirtualKey(c));
    const click = (b, on) => (on ? inp.pressVirtualMouse(b) : inp.releaseVirtualMouse(b));
    const allUp = () => { for (const c of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'Space', 'AltLeft']) K(c, false); click(0, false); click(2, false); };
    const tap = (t, f) => [[t, () => f(true)], [t + 0.05, () => f(false)]];
    const every = (from, to, gap, f) => { const l = []; for (let t = from; t < to; t += gap) l.push(...f(t)); return l; };
    const hurt = (t) => [[t, () => { const c = e.combatSystem, g = c.invulnerable; c.invulnerable = false; c.setHp(100); c.applyDirectDamage(1, 'test', false, 0, 0); c.invulnerable = g; }]];
    const W = (t0, t1) => [[t0, () => K('KeyW', true)], [t1, () => K('KeyW', false)]];
    const moves = {
      'start and stop running': every(0.3, 4, 0.7, (t) => W(t, t + 0.35)),
      'run and walk': [...W(0.3, 4), ...every(0.8, 3.6, 0.6, (t) => [[t, () => K('ShiftLeft', true)], [t + 0.3, () => K('ShiftLeft', false)]])],
      'change direction': every(0.3, 4, 0.8, (t) => [['KeyW', 0], ['KeyD', 0.2], ['KeyS', 0.4], ['KeyA', 0.6]].flatMap(([k, d]) => [[t + d, () => K(k, true)], [t + d + 0.2, () => K(k, false)]])),
      'small mouse turns standing': every(0.3, 4, 1 / 60, (t) => [[t, () => { inp.mouseDeltaX += Math.sin(t * 5) * 9 * (Math.floor(t * 20) % 3 ? 1 : 0.1); }]]),
      'jump standing and running': [...tap(0.4, (on) => K('Space', on)), ...W(1.8, 4), ...tap(2.4, (on) => K('Space', on))],
      'roll': [...W(0.3, 3), ...tap(0.8, (on) => K('AltLeft', on)), ...tap(2.2, (on) => K('AltLeft', on))],
      'three swings standing': every(0.4, 3.4, 0.1, (t) => tap(t, (on) => click(0, on))),
      'swings while running': [...W(0.2, 2.6), ...every(0.6, 2.4, 0.1, (t) => tap(t, (on) => click(0, on)))],
      'stop running mid-swing': [...W(0.2, 0.9), ...tap(0.7, (on) => click(0, on)), ...W(1.8, 2.6), ...tap(1.7, (on) => click(0, on))],
      'hit again and again standing': [...hurt(0.5), ...hurt(0.8), ...hurt(1.3), ...hurt(1.45)],
      'hit while running': [...W(0.2, 3), ...hurt(0.8), ...hurt(1.2), ...hurt(1.5)],
      'guard up and down': [...every(0.4, 3, 0.6, (t) => [[t, () => click(2, true)], [t + 0.35, () => click(2, false)]])],
      'swing then guard': [...tap(0.4, (on) => click(0, on)), [0.6, () => click(2, true)], [2, () => click(2, false)]],
    };
    const out = [];
    for (const [name, list] of Object.entries(moves)) {
      if (opts.only && !name.includes(opts.only)) continue;
      allUp();
      of.placeAtSpawn({ position: at, rotationY: 0 });
      acc = 0;
      for (let i = 0; i < 45; i++) frame(1 / 60);
      const todo = [...list].sort((a, b) => a[0] - b[0]), end = todo[todo.length - 1][0] + 1.2, frames = [];
      for (let t = 0; t < end; t += 1 / 60) {
        while (todo.length && todo[0][0] <= t) todo.shift()[1]();
        frame(1 / 60);
        frames.push(sample('player'));
        if (frames.length % 30 === 0) await tick();
      }
      out.push(judge(name, frames, 'player', 60));
    }
    allUp();

    // One enemy of each kind near Rynn: woken, chasing, attacking, hit several times. 144 frames a second.
    const kinds = new Set();
    for (const en of e.enemyManager.getEnemies()) {
      if (kinds.has(en.type) || en.state === 'dead' || (opts.only && !'enemy'.includes(opts.only))) continue;
      if (!A.actors.get(en.id)?.mixer) continue;
      kinds.add(en.type);
      of.placeAtSpawn({ position: at, rotationY: 0 });
      const keep = { p: en.position.clone(), v: en.root.visible };
      en.position.set(at[0], at[1], at[2] - 6.5); en.root.visible = true; en.root.position.copy(en.position);
      e.enemyManager.wake?.(en.id); e.enemyManager.wakeEnemy?.(en.id); if ('dormant' in en) en.dormant = false;
      acc = 0;
      const frames = [], roots = [];
      for (let i = 0; i < 144 * 7; i++) {
        if ([500, 540, 640, 660, 800].includes(i)) { en.hp = Math.max(en.hp, 50); e.enemyManager.applyDamage(en.id, 1, 'player', 0, 1); }
        e.combatSystem.setHp(100);
        frame(1 / 144);
        const s = sample(en.id); frames.push(s); roots.push(s.p);
        if (i % 30 === 0) await tick();
      }
      // Judder: while it moves at a steady pace, frames in which it stood still (it moves only on some frames).
      let moving = 0, still = 0;
      for (let i = 4; i < roots.length - 4; i++) {
        const mean = roots[i + 4].distanceTo(roots[i - 4]) / 8;
        if (mean * 144 < 0.8) continue;
        moving += 1; if (roots[i].distanceTo(roots[i - 1]) < 0.2 * mean) still += 1;
      }
      const j = judge(`enemy ${en.type}`, frames, en.id, 144);
      out.push({ ...j, movingFrames: moving, stoodStill: still, states: [...new Set(frames.map((f) => f.state))].join(' ') });
      en.position.copy(keep.p); en.root.position.copy(keep.p); en.root.visible = keep.v;
    }
    e.rendererManager.renderer.render = real;
    window.__poseJumpsOut = out;
    return out;
  };
})();
