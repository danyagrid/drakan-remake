// Goes to another level in the same page, skips its scenes and waits until it is ready: await __goto('mines')
window.__goto = async (level) => {
  const e = window.__engine, c = e.cutscenePlayer, z = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 300 && (e.restarting || !e.levelPlaced); i++) await z(100); // a passage of the run before may still be loading: two loads at once mix two levels
  await e.loadActiveLevel(level, false, true); await z(1500);
  for (let i = 0; i < 150 && (c.isPlaying() || e.sceneDepth > 0); i++) { if (c.isPlaying()) c.skip(); await z(120); }
  await z(500); return e.worldManager.currentLevelId ?? level;
};
