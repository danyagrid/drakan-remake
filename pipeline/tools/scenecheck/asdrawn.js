// A scene exactly as a fast screen shows it: the game's own loop (steps, in-between pictures, scene) at 144 pictures a second, one tick after the other.
// Every figure's shown place is compared with what the scene's data alone gives (key, travel of the clip): what OUR code adds shows as a hop or a sink,
// also a slow one (0.3 m over half a second passes every check that looks at one picture only: owner, 26 Dec 2026, "goes under the floor, others are jumping").
//   await __asDrawn(['964_1_2a'], { rate: 144 }) -> { id: [[from, to, name, 'under' | 'air' | 'hop' | 'aside', m, clip, key, in view]] };   raw: 'name' gives his rows; feet: 1 gives [from, to, name, clip, key, m/s the carrying foot slides, pixels/s on a 1440 screen, m]
window.__asDrawn = async (ids, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, L = e.loop ?? e.fixedLoop, V = e._playerPos.constructor, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), rate = o.rate ?? 144, all = {}, cam = e.rendererManager.camera, q = new V();
  if (!L?.step) throw new Error('no loop');
  const low = (root) => { let y = Infinity; root.traverse((m) => { if (!m.isSkinnedMesh) return; const n = m.geometry.attributes.position.count, s = Math.max(1, Math.floor(n / 250)); for (let i = 0; i < n; i += s) y = Math.min(y, m.getVertexPosition(i, q).applyMatrix4(m.matrixWorld).y); }); return y; };
  for (const id of ids) {
    for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
    e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 300 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(30);
    const tr = c.activeTrack; if (!tr) { all[id] = 'does not start'; continue; }
    const draw = e.rendererManager.render; e.rendererManager.render = () => {}; L.running = false; await sleep(150); let now = performance.now(); L.lastTimestampMs = now; const st = new Map(), rows = [], raw = [], slides = []; let looked = 0; const who = new Set(); let n = 0, camWas = null, qWas = null, cut = -1, camStep = 0;
    const shut = (s, k) => { const x = s[k]; s[k] = null; if (x && x.far > (k === 'under' ? 0.12 : 0.1) && x.last - x.from >= (k === 'under' ? 0.1 : k === 'air' ? 0.3 : 0)) rows.push([+x.from.toFixed(2), +x.last.toFixed(2), s.name, k, +x.far.toFixed(2), x.clip, x.key]); };
    try {
      while (c.activeTrack === tr && c.activeElapsed < Math.min(tr.duration, o.to ?? 1e9) - 0.05) {
        now += 1000 / rate; L.step(now); if (++n % 24 === 0) await sleep(0); if (c.activeTrack !== tr || !c.actors) break; const t = c.activeElapsed; cam.updateMatrixWorld();
        const cs = camWas ? cam.position.distanceTo(camWas) : 0; if (camWas && (cs > camStep * 3 + 0.1 || cam.quaternion.angleTo(qWas) > 0.12)) cut = t; camStep = cs; camWas = cam.position.clone(); qWas = cam.quaternion.clone();
        for (const a of c.actors.actors) {
          if (!a.root || a.heldBy) continue; let s = st.get(a); if (!s) { s = { name: a.data.name, adds: [] }; s.feet = []; a.root.traverse((b) => { if (b.isBone) { s.hip ??= b; if (/foot|toe|ankle|heel|hoof|paw|claw/i.test(b.name)) s.feet.push(b); } }); st.set(a, s); }
          if (!a.root.visible || !s.hip || !a.data.keys?.length) { s.adds = []; shut(s, 'under'); shut(s, 'air'); continue; }
          a.root.updateMatrixWorld(true); const p = a.root.position, ks = a.data.keys, k0 = ks[a.keyIndex], k1 = ks[Math.min(a.keyIndex + 1, ks.length - 1)], u = k1 === k0 || k1.curve === 'cut' ? 0 : Math.min(1, Math.max(0, (t - k0.time) / Math.max(1e-4, k1.time - k0.time)));
          const kn = ks[a.keyIndex + 2], kp = ks[Math.max(0, a.keyIndex - 1)], bent = kn && /spline/.test(k1.curve), key = [0, 1, 2].map((i) => { const A = kp.position[i], B = k0.position[i], C = k1.position[i]; if (!bent) return B + (C - B) * u; const D = kn.position[i]; return 0.5 * (2 * B + (C - A) * u + (2 * A - 5 * B + 4 * C - D) * u * u + (3 * B - A - 3 * C + D) * u * u * u); }), add = new V(p.x - key[0] - a.drift.x, p.y - key[1] - a.drift.y, p.z - key[2] - a.drift.z), clip = a.body?.getClip().name ?? '';
          const hip = s.hip.getWorldPosition(new V()), v = hip.clone().project(cam), seen = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.3;
          if (t - cut < 0.02 || !seen) s.adds = [];
          if (seen) { looked++; who.add(s.name); s.adds.push([t, add, a.keyIndex]); while (s.adds[0][0] < t - 0.6) s.adds.shift(); }
          const floor = (n % 10 || !seen) && !(o.raw === s.name) ? undefined : c.actors.floorAt(p.x, Math.max(p.y, hip.y - 0.2) + 0.3, p.z), dip = floor === undefined || floor === null ? undefined : low(a.root) - floor;
          if (o.raw === s.name && t >= (o.from ?? 0)) raw.push([+t.toFixed(3), clip, a.keyIndex, seen ? 1 : 0, +key[1].toFixed(2), +a.drift.y.toFixed(2), +add.y.toFixed(3), +p.y.toFixed(3), +hip.y.toFixed(3), floor === null ? null : +floor.toFixed(2), dip === undefined ? null : +dip.toFixed(2), +(a.lift ?? 0).toFixed(3)]);
          if (dip !== undefined) { if (a.standFoot && dip < -0.12 && seen) { s.under ??= { from: t, far: 0, clip, key: a.keyIndex }; s.under.last = t; if (-dip > s.under.far) { s.under.far = -dip; s.under.clip = clip; } } else shut(s, 'under');
            if (a.standFoot && dip > 0.4 && dip < 6 && seen && Math.abs(v.x) * (cam.aspect / (4 / 3)) < 1) { s.air ??= { from: t, far: 0, clip, key: a.keyIndex }; s.air.last = t; s.air.far = Math.max(s.air.far, dip); s.air.clip = clip; } else shut(s, 'air'); }
          // The foot that carries him (the lowest, the same one as in the picture before, on the floor): how far does it slide, and how large is that on a screen 1440 high?
          { const f = s.feet.map((b) => b.getWorldPosition(new V())), px = 720 / Math.tan(cam.fov * Math.PI / 360) / Math.max(0.5, hip.distanceTo(cam.position)), id = clip + a.keyIndex; let w = s.slide;
            if (f.length && (!w || w.id !== id)) { w = s.slide = { id, clip, key: a.keyIndex, name: s.name, from: t, at: [] }; slides.push(w); }
            if (f.length) { w.at.push({ f, y: p.y, px, ok: seen && t - cut > 0.02 }); w.last = t; } }
          // Within 0.6 s: up or down and how far, by us alone.
          const ys = s.adds.map((x) => x[1].y), hi = Math.max(...ys), lo = Math.min(...ys);
          if (hi - lo > 0.1) { s.hop ??= { from: t, far: 0, clip, key: a.keyIndex }; s.hop.last = t; s.hop.far = Math.max(s.hop.far, hi - lo); } else shut(s, 'hop');
          const f = s.adds[0]?.[1], side = f ? Math.hypot(add.x - f.x, add.z - f.z) : 0; if (side > 0.1) { s.aside ??= { from: t, far: 0, clip, key: a.keyIndex }; s.aside.last = t; s.aside.far = Math.max(s.aside.far, side); } else shut(s, 'aside');
        }
      }
      for (const s of st.values()) for (const k of ['under', 'air', 'hop', 'aside']) shut(s, k);
    } finally { e.rendererManager.render = draw; delete e.rendererManager.render; L.lastTimestampMs = performance.now(); L.running = true; L.rafId = requestAnimationFrame(L.tickBound); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(50); } }
    // A foot carries him while it is within 3 cm of its least height in this clip; the one that slides least counts.
    for (const w of slides) { w.far = w.sec = w.px = 0; const N = w.at[0].f.length, low = [...Array(N).keys()].map((n) => Math.min(...w.at.map((x) => x.f[n].y - x.y))), least = Math.min(...low);
      for (let i = 1; i < w.at.length; i++) { const A = w.at[i - 1], B = w.at[i]; if (!A.ok || !B.ok) continue; let v = Infinity; for (let n = 0; n < N; n++) if (low[n] < least + 0.12 && A.f[n].y - A.y < low[n] + 0.03 && B.f[n].y - B.y < low[n] + 0.03) v = Math.min(v, Math.hypot(A.f[n].x - B.f[n].x, A.f[n].z - B.f[n].z)); if (v < 0.3) { w.far += v; w.sec += 1 / rate; w.px += v * B.px; } } }
    if (o.feet) { all[id] = slides.filter((x) => x.sec > 0.15 && x.far > 0.05).map((x) => [+x.from.toFixed(2), +x.last.toFixed(2), x.name, x.clip, x.key, +(x.far / x.sec).toFixed(2), Math.round(x.px / x.sec), +x.far.toFixed(2)]).sort((x, y) => y[6] * (y[1] - y[0]) - x[6] * (x[1] - x[0])); continue; }
    all[id] = o.raw ? raw : [...rows.sort((x, y) => x[0] - y[0]), ['seen', looked, 'pictures of', who.size, 'figures']];
  }
  return all;
};
