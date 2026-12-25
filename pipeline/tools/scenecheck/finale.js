// The last level from the start to the end sequence: the four dragons, the rib doors, Delon, the four heads, the credits.
// Load at ?level=riftworld&cheats&bgtick; __finale() starts it, window.__fin tells how far it is. Deaths are dealt by the test.
window.__finale = async () => {
  const T = window.__ptKit(), { e, L, sleep, waitFor } = T, F = window.__fin = { log: [], done: false };
  const t0 = performance.now(), say = (s) => F.log.push(((performance.now() - t0) / 1000).toFixed(0) + 's ' + s);
  const got = new Set(), rc = L.receive.bind(L);
  L.receive = (i, m, d, f) => { got.add(i + ':' + m); return rc(i, m, d, f); };
  addEventListener('error', (ev) => say('ERROR ' + ev.message));
  let n = 0; const eye = setInterval(() => { for (; n < T.scenes.length; n += 1) say('scene ' + T.scenes[n]); }, 200);
  const calm = () => waitFor(() => !e.cutscenePlayer.isPlaying() && e.sceneDepth === 0, 90000);
  const state = (id) => { const x = e.enemyDragons.flyers.find((q) => q.id === id); return x ? { dead: x.dead, dormant: x.dormant } : null; };
  await sleep(2500); await calm();
  say('start, riding ' + e.flightMode.isActive());
  await waitFor(() => got.has('116:6') || got.has('116:1') || state('ebon_dragon_01')?.dormant === false, 20000);
  say('dragons ' + JSON.stringify([1, 2, 3, 4].map((i) => state('ebon_dragon_0' + i))));
  for (let i = 1; i <= 4; i += 1) { e.enemyDragons.receiveMessage('ebon_dragon_0' + i, 5); await sleep(700); }
  say('counter 142 = ' + L.counters.get(142) + ', doors listen ' + [33, 34].map((i) => L.enabled.get(i)));
  await T.onFoot();
  for (const id of [33, 34]) say('door ' + id + ' ' + await T.cross(id, () => got.has(id === 33 ? '27:1' : '28:1'), 400));
  await sleep(1500); await calm();
  const delon = () => e.enemyManager.getEnemies().find((q) => q.id === 'delon_01');
  await T.cross(26, () => T.scenes.includes('177_10_1a'), 2000);
  await sleep(1000); await calm(); await waitFor(() => delon(), 5000);
  say('Delon ' + delon()?.state);
  e.enemyManager.applyDamage('delon_01', 99999, 'player', 0, 1);
  await waitFor(() => T.scenes.includes('280_10_2a'), 15000);
  await sleep(1000); await calm();
  await waitFor(() => got.has('20:1'), 15000);
  say('heads woken ' + [20, 21, 22, 23].map((i) => [...got].filter((g) => g.startsWith(i + ':')).join('/')).join(' '));
  await sleep(4000);
  say('boss ' + JSON.stringify(e.enemyDragons.boss?.report?.() ?? Object.keys(e.enemyDragons.boss ?? {})));
  F.ready = true;
  await waitFor(() => F.go, 600000);
  for (const h of ['navaros_01', 'navaros_02', 'navaros_03', 'navaros_04']) { e.enemyDragons.boss?.hurt(h, 99999, true); await sleep(700); e.enemyDragons.boss?.hurt(h, 99999, true); await sleep(1500); }
  say('counter 25 = ' + L.counters.get(25));
  await waitFor(() => T.scenes.includes('115_end_sequence'), 20000); window.__finCredits = true;
  await sleep(1000); await calm(); await sleep(2000);
  say('after the end: ' + document.body.innerText.replace(/\s+/g, ' ').slice(0, 160));
  clearInterval(eye); F.done = true;
};
