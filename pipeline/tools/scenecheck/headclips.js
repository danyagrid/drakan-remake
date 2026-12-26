// Which clip moves the head, jaw and arms of everybody in a scene, against the original's rule: a new clip takes every channel below its own with it
// (drakan.exe 0x004167d0, 0x00416a10; owner, 26 Dec 2026: "rynns head is broken in the first cutscene": her talk of 13.6 s went on through the fight).
//   await __headClips(['381_1_1']) -> { id: [[from s, to s, name, channel, 'plays', 'should play']] }; only what is wrong for longer than its blend
window.__headClips = async (ids) => {
  const e = window.__engine, c = e.cutscenePlayer, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), all = {};
  for (const id of ids) {
    for (let i = 0; i < 80 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await sleep(50); }
    e.scenesSeen.delete(id); void e.playScene(id); for (let i = 0; i < 100 && !(c.isPlaying() && c.activeTrack && c.actors); i++) await sleep(40);
    const tr = c.activeTrack; if (!tr) { all[id] = 'runs live in the level (no camera)'; continue; }
    e.setPaused(true); e.render = () => {}; const open = new Map(), rows = []; let n = 0;
    try {
      while (c.activeTrack === tr && c.activeElapsed < tr.duration - 0.05) {
        c.update(1 / 20); if (++n % 60 === 0) await sleep(0); if (c.activeTrack !== tr || !c.actors) break; const t = c.activeElapsed;
        for (const a of c.actors.actors) {
          if (!a.mixer || !a.root) continue; const jointOf = (ch) => (ch ? a.root.getObjectByName('channel_' + ch)?.parent : a.root) ?? null, under = (x, top) => { for (let j = x; j; j = j.parent) if (j === top) return true; return false; };
          const want = new Map(); let blend = 0;
          for (const k of a.data.clips ?? []) { if (k.ours || k.time > t) continue; const ch = k.channel ?? 0, top = jointOf(ch); if (!top) continue; for (const o of [...want.keys()]) if (o !== ch && under(jointOf(o), top)) want.delete(o); if (ch) want.set(ch, k); if (t - k.time < (k.blend ?? 0) + 0.2) blend = 1; }
          if (blend) continue; const plays = new Map(); for (const [act, ch] of a.channelOf) if (ch && act.isScheduled() && !act.paused && act.getEffectiveWeight() > 0.3 && !a.leaving?.has(act)) plays.set(ch, act.getClip().name.split('#')[0]);
          for (const ch of new Set([...want.keys(), ...plays.keys()])) { const w = want.get(ch)?.clip ?? 'the clip under it', p = plays.get(ch) ?? 'the clip under it', key = a.data.name + a.data.actorId + ch + p + w; if (w === p || (want.get(ch)?.loop === false)) continue; const r = open.get(key); if (r && t - r[1] < 1) r[1] = +t.toFixed(2); else { const q = [+t.toFixed(2), +t.toFixed(2), a.data.name, ch, p, w]; open.set(key, q); rows.push(q); } }
        }
      }
    } finally { delete e.render; e.setPaused(false); for (let i = 0; i < 60 && c.isPlaying(); i++) { c.skip(); await sleep(50); } }
    all[id] = rows;
  }
  return all;
};
