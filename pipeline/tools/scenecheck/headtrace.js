// Why does a head jerk? await __headTrace('381_1_1', [['Rynn', 9.0, 9.12], ...], { rate: 165 }) -> per picture: time, head turned (rad), each joint of the neck down
// to the root turned in its own space, clips [name, time, weight], heading of the root.
window.__headTrace = async (id, want, o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), rate = o.rate ?? 165, out = {};
  for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
  e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 200 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
  const tr = c.activeTrack; e.setPaused(true); e.render = () => {}; const was = new Map(); let n = 0; const end = Math.max(...want.map((w) => w[2]));
  try { while (c.activeTrack === tr && c.activeElapsed < end + 0.01) { c.update(1 / rate); if (++n % 150 === 0) await sleep(0); const t = c.activeElapsed;
    for (const [name, from, to] of want) { if (t < from - 0.02 || t > to) continue; const a = c.actors.actors.find((x) => x.data.name === name); if (!a?.root) continue; let h = null; a.root.traverse((b) => { if (!h && b.isBone && /head/i.test(b.name)) h = b; });
      const chain = []; for (let b = h; b; b = b.parent) { chain.push(b); if (b === a.root) break; } const now = chain.map((b) => b.quaternion.clone()), w = was.get(name); was.set(name, now); if (!w || t < from) continue;
      const turned = chain.map((b, i) => [b === a.root ? 'ROOT' : b.name, +now[i].angleTo(w[i]).toFixed(3)]).filter((x) => x[1] > 0.02); if (!turned.length) continue;
      (out[name + ' ' + from] ??= []).push([+t.toFixed(3), turned.map((x) => x.join(' ')).join(', '), [...a.actions.entries()].filter(([, x]) => x.isScheduled() && x.getEffectiveWeight() > 0.001).map(([k, x]) => k + ' ' + x.time.toFixed(2) + ' w' + x.getEffectiveWeight().toFixed(2)).join(' | '), 'left ' + a.seams?.left?.toFixed(2)]); } }
  } finally { delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(50); } }
  return out;
};
