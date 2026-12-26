// Every looping clip of every person in every scene of the level whose legs do not go with his path (cutscene/Strides.ts), and why it was left so. Needs goto.js.
//   await __strideList({ least: .3 }) -> [scene, who, clip, from s, goes m/s, feet slide m/s as made, best slide, at pace, 'paced' or 'left']
window.__strideList = async (o = {}) => {
  const e = window.__engine, c = e.cutscenePlayer, z = (ms) => new Promise((r) => setTimeout(r, ms)), out = [], proto = Object.getPrototypeOf(c), level = e.activeLevelId, done = new Set();
  const list = (await fetch(`/export/levels/${level}/level.json`).then((r) => r.json())).extras.cutscenes; e.switchLevel = async () => {}; e.openMenu = async () => {};
  c.playScene = (track, actors, ...rest) => { if (!done.has(track.id)) { done.add(track.id); for (const a of actors.actors) for (const k of a.data.clips ?? []) if (k.legs && k.legs.before >= (o.least ?? .3)) out.push([track.id, a.data.name, k.clip, +k.time.toFixed(1), ...['goes', 'before', 'best', 'pace'].map((n) => +k.legs[n].toFixed(2)), k.paced ? 'paced' : 'left']); } return proto.playScene.call(c, track, actors, ...rest); };
  const own = e.render; e.render = () => {}; try { for (const s of list) { if (done.has(s.id)) continue; e.scenesSeen.delete(s.id); const p = e.playScene(s.id).catch(() => {}); let over = false; void p.then(() => { over = true; }); for (let i = 0; i < 400 && !over; i++) { if (c.isPlaying()) c.skip(); await z(40); } } } finally { e.render = own; delete c.playScene; delete e.switchLevel; delete e.openMenu; }
  return out;
};
