// 26 Dec 2026 (owner: "rift crystal i hear only fire cracking"): the level's song plays, and every place that switches the background noise really starts it.
//   await __heard()
window.__heard = async () => {
  const e = window.__engine, F = e.onFootMode, sl = (ms) => new Promise((r) => setTimeout(r, ms)), out = []; let bad = 0; const say = (ok, s) => { if (ok === false) bad++; out.push(`${ok === null ? 'none' : ok ? 'ok  ' : 'FAIL'} ${s}`); };
  const doc = await e.assetProvider.loadJson(`levels/${e.activeLevelId}/atmosphere.json`); // (until 26 Dec 2026 asked for at a wrong address, and the level's own song was not compared)
  const ctx = e.audioManager.getContext?.(); let notes = 0; const loops = [], ps = AudioBufferSourceNode.prototype, st = ps.start; ps.start = function (...a) { notes++; if (this.loop && this.buffer) loops.push(this); return st.apply(this, a); };
  try {
    await sl(6000); say(ctx?.state === 'running' ? true : null, `sound clock ${ctx?.state}`);
    const song = doc?.initialMusic ?? null; say(song === null ? null : song === 0 || (e.music.isPlaying && notes > 5), `song ${e.music.currentSongId} plays ${e.music.isPlaying}, the level's own is ${song}; ${notes} sounds begun in 6 s; volume ${e.music.getVolume?.()} muted ${e.music.isMuted?.()}`);
    const seen = e.atmosphere.ambience?.bind(e.atmosphere); say(seen ? true : null, `background noise at the start: ${JSON.stringify(seen?.() ?? null)}`);
    // "Continue": the game saved here and loaded again must sound the same (the autosave at a level's start kept no song, and no save kept the noise).
    const before = [e.music.currentSongId, JSON.stringify(seen?.() ?? null)], game = JSON.parse(JSON.stringify(e.snapshotGame())), level = e.activeLevelId; await e.loadActiveLevel(level, false, false, game); await sl(7000); notes = 0; await sl(4000);
    say(before[0] === 0 || (e.music.isPlaying && e.music.currentSongId === before[0] && notes > 3), `loaded again: song ${e.music.currentSongId} (was ${before[0]}) plays ${e.music.isPlaying}, ${notes} sounds begun in 4 s; the save holds song ${game.world?.song ?? game.song}`);
    // The save written as a level began, before its song did (all saves up to b16): the level's own song has to start.
    const early = JSON.parse(JSON.stringify(game)); for (const g of [early, early.world]) { delete g.ambience; if ('song' in g) g.song = 0; } await e.loadActiveLevel(level, false, false, early); await sl(7000);
    say(before[0] === 0 || (e.music.isPlaying && e.music.currentSongId === before[0]), `an old save with song 0: song ${e.music.currentSongId} plays ${e.music.isPlaying}`);
    if (seen) say(JSON.stringify(seen()) === before[1], `background noise after loading: ${JSON.stringify(seen())}`); else say(false, 'the save knows no background noise');
    // A loop a message has started goes on after loading, one that was stopped stays silent.
    const w = doc?.sounds?.filter((q) => q.playMode === 4) ?? [], A = e.atmosphere; if (w.length < 2 || !A.soundMessage) say(w.length < 2 ? null : false, `loops that wait for a message: ${w.length} here`); else {
      const [on, off] = w; A.soundMessage(on.node, true); A.soundMessage(off.node, false); const g = JSON.parse(JSON.stringify(e.snapshotGame())), tell = A.soundMessage; A.soundMessage = () => {}; try { await e.loadActiveLevel(level, false, false, g); await sl(4000); const a = A.awakeSounds(); say(a.includes(on.node) && !a.includes(off.node), `after loading loop ${on.node} (started) is awake ${a.includes(on.node)}, ${off.node} (stopped) ${a.includes(off.node)}`); } finally { A.soundMessage = tell; }
    }
  } finally { ps.start = st; }
  return [`${bad} wrong`, ...out];
};
