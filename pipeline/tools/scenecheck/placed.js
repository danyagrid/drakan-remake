// 26 Dec 2026 (owner: "environment sounds is still pretty broken"): every sound the level placed, as loud, as far, from where and when the original plays it
// (dragon.rfl 0x101554a0 to 0x10155b10, drakan.exe 0x00430060). It measures what the browser is really told, not the player's own numbers.
//   await __placed()
window.__placed = async () => {
  const e = window.__engine, V = e.rendererManager.camera.position.constructor, sl = (ms) => new Promise((r) => setTimeout(r, ms)), out = []; let bad = 0;
  const say = (ok, s) => { if (ok === false) bad++; out.push(`${ok === null ? 'none' : ok ? 'ok  ' : 'FAIL'} ${s}`); };
  const lv = e.activeLevelId, doc = await e.assetProvider.loadJson(`levels/${lv}/atmosphere.json`), rec = (await e.assetProvider.loadJson('audio/original.json')).sounds, A = e.atmosphere, M = e.audioManager, ctx = M.getContext();
  await sl(500); if (ctx?.state !== 'running') return ['1 wrong', `FAIL sound clock ${ctx?.state}`];
  // The original's loudness, written out anew here (not our loudness.ts), hundredths of a decibel.
  const want = (f, d) => { const r = rec[f].dropoff * 4, near = r * 0.06; if (d >= r) return -5000; let mb = rec[f].volume; if (d > near) mb -= 200 * (d - near) / near; if (d > r * 0.9) mb += 2000 * Math.log10(Math.max(1e-5, 1 - (d - r * 0.9) / (r * 0.1))); return Math.max(-5000, mb); };
  // Every way from a source to the loudspeakers: gains and panners are followed through the graph.
  const G = window.__graph ??= (() => { const next = new Map(), c = AudioNode.prototype.connect, st = AudioBufferSourceNode.prototype.start, begun = []; AudioNode.prototype.connect = function (to, ...a) { (next.get(this) ?? next.set(this, new Set()).get(this)).add([to, a[1] ?? 0]); return c.call(this, to, ...a); }; AudioBufferSourceNode.prototype.start = function (...a) { begun.push({ node: this, at: performance.now() }); return st.apply(this, a); }; return { next, begun }; })();
  const names = new Map(), la = e.assetProvider.loadAudioBuffer; e.assetProvider.loadAudioBuffer = async function (p, ...a) { const b = await la.call(this, p, ...a); if (b) names.set(b, p); return b; };
  const lin = (node, ear) => { let l = 0, r = 0; const go = (n, gl, gr) => { if (!G.next.has(n) && n !== node) { l += gl; r += gr; return; } /* a main volume, joined up before we looked */ for (const [to, input] of G.next.get(n) ?? []) { if (to === ctx.destination) { l += gl; r += gr; continue; } if (to instanceof GainNode) go(to, gl * to.gain.value, gr * to.gain.value); else if (to instanceof PannerNode) { const d = Math.hypot(to.positionX.value - ear.x, to.positionY.value - ear.y, to.positionZ.value - ear.z), k = d >= to.maxDistance ? 0 : 1 - to.rolloffFactor * Math.max(0, d - to.refDistance) / (to.maxDistance - to.refDistance); go(to, gl * k, gr * k); } else if (to instanceof ChannelMergerNode) go(to, input === 0 ? gl : 0, input === 1 ? gr : 0); else go(to, gl, gr); } }; go(node, 1, 1); return Math.max(l, r); };
  const upd = A.update, lis = M.listen, ear = new V(), right = new V(1, 0, 0), on = e.onFootMode; const quiet = () => { A.update = () => {}; M.listen = () => {}; };
  const tell = A.soundMessage; // the level's own timers switch some of them all the time (Alwarren's flames): they are held while we measure
  try {
    if (tell) A.soundMessage = () => {}; quiet(); await A.loadLevel(lv, null, null); // afresh with its files named (the ones already read have no name)
    M.files?.clear?.();
    const step = (dt) => { lis.call(M, ear, right); upd.length >= 4 ? upd.call(A, dt, ear, new V(0, 0, -1), new V(0, 1, 0), ear) : upd.call(A, dt, ear, ear); };
    const settle = async (n = 26) => { for (let i = 0; i < n; i++) { step(0.05); await sl(25); } };
    A.start(); const seen = new Set(), wrong = { loud: [], waits: [], far: [], side: [] }; let measured = 0;
    // 1. Loops, each at two distances from the edge of its box, on the side where nothing else of the same file is nearer.
    const E3 = e.rendererManager.camera.rotation.constructor, Q = e.rendererManager.camera.quaternion.constructor;
    const nearest = (s, p) => { const q = new Q().setFromEuler(new E3(...(s.rotation ?? [0, 0, 0]), 'XYZ')), h = (s.scale ?? [1, 1, 1]).map((x) => Math.abs(x) * 2), l = p.clone().sub(new V(...s.position)).applyQuaternion(q.clone().invert()); return new V(Math.max(-h[0], Math.min(h[0], l.x)), Math.max(-h[1], Math.min(h[1], l.y)), Math.max(-h[2], Math.min(h[2], l.z))).applyQuaternion(q).add(new V(...s.position)); };
    const loops = doc.sounds.filter((s) => s.playMode === 1 && (s.location ?? 0) === 0), kinds = loops.filter((s) => s.files.length === 1 && !seen.has(s.files[0]) && seen.add(s.files[0])).slice(0, 7);
    for (const s of kinds) { const f = s.files[0], R = rec[f].dropoff * 4; for (const share of [0.03, 0.5]) {
      const h = (s.scale ?? [1, 1, 1]).map((x) => Math.abs(x) * 2); ear.set(s.position[0], s.position[1] + Math.max(...h) + R * share, s.position[2]); await settle();
      const best = Math.max(...loops.filter((q) => q.files[0] === f).map((q) => want(f, nearest(q, ear).distanceTo(ear)))), got = 2000 * Math.log10(Math.max(1e-9, ...G.begun.filter((b) => b.node.loop && names.get(b.node.buffer) === f).map((b) => lin(b.node, ear)))) - 2000 * Math.log10(Math.max(1e-9, M.volume ?? 1));
      measured++; if (Math.abs(got - best) > 150 && !(best <= -4500 && got <= -4000)) wrong.loud.push(`${f.split('/').pop()} at ${(R * share).toFixed(1)} m from its edge: ${(got / 100).toFixed(1)} dB, should be ${(best / 100).toFixed(1)}`);
    } }
    say(kinds.length ? !wrong.loud.length : null, `${measured} loudnesses of ${kinds.length} loops at 3 % and half of their range${wrong.loud.length ? ': ' + wrong.loud.slice(0, 4).join('; ') : ''}`);
    // 2. Loops that wait for a message are silent before it, sound after it and stop on Off.
    const waits = doc.sounds.filter((s) => s.playMode === 4), asked = [], pp = M.playPlaced; if (pp) M.playPlaced = function (f, at, ...a) { asked.push([f, at?.clone?.() ?? null]); return pp.call(this, f, at, ...a); };
    // By its place: several of them share a file, and other things of the level play it too.
    for (const s of waits.slice(0, 4)) { ear.set(...s.position); const n0 = G.begun.length, a0 = asked.length; await settle(12); const mine = () => pp ? asked.slice(a0).some(([f, at]) => s.files.includes(f) && at && at.distanceTo(ear) < 0.05) : G.begun.slice(n0).some((b) => s.files.includes(names.get(b.node.buffer)) && lin(b.node, ear) > 0.001);
      if (mine()) wrong.waits.push(`${s.node} sounds without its message`); if (!tell) continue; tell(s.node, true); await settle(12); if (!mine()) wrong.waits.push(`${s.node} silent after On`); tell(s.node, false); if (A.awakeSounds().includes(s.node)) wrong.waits.push(`${s.node} goes on after Off`); const n = asked.length; await settle(8); if (asked.slice(n).some(([f, at]) => s.files.includes(f) && at?.distanceTo(ear) < 0.05)) wrong.waits.push(`${s.node} begins again after Off`); }
    if (pp) delete M.playPlaced;
    say(waits.length ? !wrong.waits.length : null, `${waits.length} loops that wait for a message${wrong.waits.length ? ': ' + wrong.waits.join('; ') : ''}`);
    // 3. Single sounds: each as loud as its own record, never two of one object at once.
    const single = doc.sounds.filter((s) => s.playMode === 2 && s.files.length > 1 && (s.location ?? 0) === 0).sort((a, b) => new Set(b.volumes).size - new Set(a.volumes).size)[0]; if (!single) say(null, 'single sounds with silence between: none here'); else {
      ear.set(...single.position); const n0 = G.begun.length, bads = []; let count = 0; const heard = new Set(); for (let i = 0; i < 160; i++) { step(1.5); await sl(12); for (const b of G.begun.slice(n0)) { const f = names.get(b.node.buffer); if (b.done || b.node.loop || !single.files.includes(f)) continue; b.done = true; count++; heard.add(f); const got = 2000 * Math.log10(Math.max(1e-9, lin(b.node, ear))) - 2000 * Math.log10(Math.max(1e-9, M.volume ?? 1)); const same = doc.sounds.filter((q) => q.playMode === 2 && q.files.includes(f)).map((q) => want(f, nearest(q, ear).distanceTo(ear))); if (!same.some((w) => Math.abs(w - got) < 150)) bads.push(`${f.split('/').pop()} ${(got / 100).toFixed(1)} dB, should be ${(rec[f].volume / 100).toFixed(1)}`); } }
      say(count ? !bads.length : null, `${count} single sounds of ${single.class}, ${heard.size} different ones of ${single.files.length}${bads.length ? ': ' + [...new Set(bads)].slice(0, 4).join('; ') : ''}`);
    }
    // 4. Left and right: a loop 12 m to the right of the camera is 20 dB weaker in the left ear.
    const wide = kinds.map((s) => [s, rec[s.files[0]].dropoff * 4]).filter(([, R]) => R > 24)[0]; if (!wide || !M.playPlaced) say(wide ? false : null, wide ? 'no left and right' : 'left and right: no loop heard far enough here'); else { const at = new V(ear.x + 12, ear.y, ear.z), n0 = G.begun.length, stop = M.playPlaced(wide[0].files[0], at, true, () => {}); await sl(500); lis.call(M, ear, right); await sl(300); const b = G.begun.slice(n0).find((q) => q.node.loop); const outs = []; const walk = (n, g) => { for (const [to, input] of G.next.get(n) ?? []) if (to instanceof ChannelMergerNode) outs[input] = g; else if (to instanceof GainNode) walk(to, g * to.gain.value); }; if (b) walk(b.node, 1); stop(); const dB = 20 * Math.log10(outs[0] / outs[1]); say(Math.abs(dB + 20) < 1, `12 m to the right: the left ear hears it ${dB.toFixed(1)} dB weaker (should be -20)`); }
    const live = A.awakeSounds ? `${doc.sounds.length} objects` : ''; out.push('     ' + live);
  } finally { A.update = upd; if (tell) A.soundMessage = tell; delete M.listen; e.assetProvider.loadAudioBuffer = la; }
  return [`${bad} wrong`, ...out];
};
