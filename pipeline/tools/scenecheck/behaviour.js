// Character behaviour test: real mouse and key events on the game page, Rynn's pose and position measured over time.
// Load like probe.js (see README.md), then: await window.__behav(). Gives Rynn two swords (cheat page only).
(() => {
  window.__behav = async () => {
    const e = window.__engine, inv = e.inventory, cv = document.querySelector('canvas');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const act = e.animationSystem.actors.get('player'); const root = act.mixer.getRoot();
    let arm, fore; root.traverse((o) => { if (o.name === 'j_15_ruparm') arm = o; if (o.name === 'j_16_rforearm') fore = o; });
    const Q = arm.quaternion.constructor, V = root.position.constructor;
    const rel = (b) => { const q = new Q(), r = new Q(); b.getWorldQuaternion(q); root.getWorldQuaternion(r); return r.invert().multiply(q); };
    const pos = () => { const p = new V(); root.getWorldPosition(p); return p; };
    const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
    const down = (button) => cv.dispatchEvent(new MouseEvent('mousedown', { button, buttons: button === 2 ? 2 : 1, bubbles: true, clientX: 400, clientY: 300 }));
    const up = (button) => window.dispatchEvent(new MouseEvent('mouseup', { button, bubbles: true }));
    const playing = () => [...act.mixer._actions].filter((a) => a.isRunning() && a.getEffectiveWeight() > 0.3).map((a) => a.getClip().name).join('+');
    async function watch(ms, f) { const out = []; const t0 = performance.now(); while (performance.now() - t0 < ms) { out.push(f()); await sleep(100); } return out; }
    const uniq = (s, k) => [...new Set(s.map((x) => x[k]))];
    const res = {};
    inv.addWeapon('short_sword'); inv.addWeapon('long_sword'); await sleep(300);
    // Block standing: guard up and steady the whole hold.
    down(2); await sleep(400); const q0 = rel(arm), f0 = rel(fore);
    let s = await watch(2600, () => ({ b: e.combatSystem.isBlocking() && e.onFootMode.isBlocking(), a: rel(arm).angleTo(q0) * 57.3, f: rel(fore).angleTo(f0) * 57.3, c: playing() }));
    up(2); await sleep(400);
    res.blockStand = { allBlocking: s.every((x) => x.b), armRangeDeg: +Math.max(...s.map((x) => x.a)).toFixed(1), foreRangeDeg: +Math.max(...s.map((x) => x.f)).toFixed(1), clips: uniq(s, 'c'), afterRelease: e.combatSystem.isBlocking() };
    // Block while walking: still blocking; legs should walk (clip list), not slide.
    down(2); key('keydown', 'KeyW'); let p0 = pos(); await sleep(300); const q1 = rel(arm);
    s = await watch(1500, () => ({ b: e.combatSystem.isBlocking(), a: rel(arm).angleTo(q1) * 57.3, c: playing() }));
    key('keyup', 'KeyW'); await sleep(200); const s2 = await watch(800, () => ({ b: e.combatSystem.isBlocking(), c: playing() }));
    up(2); await sleep(400);
    res.blockWalk = { allBlocking: s.every((x) => x.b) && s2.every((x) => x.b), speedMs: +(pos().distanceTo(p0) / 2.0).toFixed(2), armRangeDeg: +Math.max(...s.map((x) => x.a)).toFixed(1), clips: uniq(s.concat(s2), 'c') };
    // Attack standing (rooted) and walking.
    p0 = pos(); down(0); await sleep(60); up(0);
    s = await watch(900, () => ({ c: playing() })); res.attackStand = { movedM: +pos().distanceTo(p0).toFixed(2), clips: uniq(s, 'c') };
    await sleep(500);
    key('keydown', 'KeyW'); await sleep(500); p0 = pos(); down(0); await sleep(60); up(0);
    s = await watch(900, () => ({ c: playing() })); key('keyup', 'KeyW');
    res.attackWalk = { speedMs: +(pos().distanceTo(p0) / 0.96).toFixed(2), clips: uniq(s, 'c') };
    await sleep(600);
    // Block, then attack during the block.
    down(2); await sleep(500); down(0); await sleep(60); up(0);
    s = await watch(1000, () => ({ b: e.combatSystem.isBlocking(), c: playing() })); up(2);
    res.blockThenAttack = { blockingStates: uniq(s, 'b'), clips: uniq(s, 'c') };
    await sleep(500);
    // Weapon switching: wheel, ] [, V.
    const eq = () => inv.getSnapshot().equippedWeaponLabel; const w = [eq()];
    cv.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true })); await sleep(250); w.push(eq());
    for (const k of ['BracketRight', 'BracketLeft', 'KeyV']) { key('keydown', k); key('keyup', k); await sleep(250); w.push(eq()); }
    res.switching = w;
    // Switch weapon while blocking.
    down(2); await sleep(400); key('keydown', 'KeyV'); key('keyup', 'KeyV');
    s = await watch(800, () => ({ b: e.combatSystem.isBlocking(), c: playing() })); up(2);
    res.switchWhileBlocking = { weapon: eq(), blockingStates: uniq(s, 'b'), clips: uniq(s, 'c') };
    // Jump.
    await sleep(400); const y0 = pos().y; key('keydown', 'Space'); await sleep(80); key('keyup', 'Space');
    s = await watch(900, () => pos().y - y0); res.jump = { maxRiseM: +Math.max(...s).toFixed(2) };
    return res;
  };
})();
