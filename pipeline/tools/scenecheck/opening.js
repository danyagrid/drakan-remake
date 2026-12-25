// The whole start of the game as a player sees it: logos, title, menu, New Game. await __opening({ skip: [0,1,2,'title'] }) -> what came when, and whether anything is left over.
// Start it right after loading the page without ?level= (a page script cannot press trusted keys, so skipping uses synthetic ones).
window.__opening = async (o = {}) => {
  const z = (ms) => new Promise((r) => setTimeout(r, ms)), t0 = performance.now(), log = [], say = (x) => log.push([+((performance.now() - t0) / 1000).toFixed(1), x]), key = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
  const until = async (f, s) => { const t = performance.now(); while (!f() && performance.now() - t < s * 1000) await z(30); return f(); }, skip = new Set(o.skip ?? []);
  for (let i = 0; i < 3; i++) { const st = await until(() => { const x = document.querySelector('.ol-stage'); return x && x !== window.__lastStage ? x : null; }, 25); if (!st) { say('no logo ' + i); break; } window.__lastStage = st; say('logo ' + i); if (skip.has(i)) { await z(400); key(); } else await until(() => !st.isConnected, 20); }
  const e = window.__engine; await until(() => e.cutscenePlayer.isPlaying(), 20); say(e.cutscenePlayer.isPlaying() ? 'title' : 'NO title'); if (skip.has('title')) { await z(800); e.cutscenePlayer.skip(); } await until(() => !e.menu.el.hidden, 25); say(e.menu.el.hidden ? 'NO menu' : 'menu');
  await z(600); say({ hud: getComputedStyle(document.getElementById('hud-root')).visibility + '/' + getComputedStyle(document.getElementById('hud-root')).opacity + '/' + getComputedStyle(document.getElementById('hud-root')).display, controls: e.controlModes.isEnabled(), logos: document.querySelectorAll('.ol').length });
  if (o.start !== false) { e.menu.choose({ level: o.level ?? 'ruined_village' }); await until(() => e.activeLevelId !== 'intro' && e.cutscenePlayer.isPlaying(), 40); say([e.activeLevelId, 'scene ' + e.cutscenePlayer.isPlaying(), document.body.className, 'dark ' + (e.screenFader.snapshot() ? JSON.stringify(e.screenFader.snapshot()) : 'no'), 'reached ' + e.saves.getProgress().reached.includes('intro')]); }
  return log;
};
