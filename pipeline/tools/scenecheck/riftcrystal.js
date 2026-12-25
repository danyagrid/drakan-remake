// The Rift Crystal's own puzzles, run on ?level=rift_crystal&cheats&bgtick: the two switches in all six positions until the
// crystal shows, the four plates and the four after them. await __rift(1) ... (3), each under 45 s.
window.__rift = async (part) => {
  const T = (window.__rt ??= window.__ptKit()), { L, IS, e, sleep, waitFor } = T, out = [];
  if (!window.__rg) { window.__rg = []; const rc = L.receive.bind(L); L.receive = (i, m, d, f) => { window.__rg.push(i + ':' + m); return rc(i, m, d, f); }; await sleep(2500); await T.onFoot(); }
  const vis = (id) => T.ent(id)?.root.visible;
  if (part === 1) {
    out.push('crystal ' + vis('rift_crystal_01') + ', stand-in ' + vis('fakey_rift_crystal_01'));
    for (const s of ['a', 'a', 'a', 'b', 'a', 'a']) {
      window.__rg.length = 0;
      const was = IS.getState().activeLevers.includes(`puzzleswitch${s}_01`);
      const r = await T.interact(`puzzleswitch${s}_01`, () => IS.getState().activeLevers.includes(`puzzleswitch${s}_01`) !== was);
      await sleep(1200);
      const pl = L.plates.find((q) => q.node.id === 45); // the plate in the middle checks the combination
      await T.put([pl.x, pl.y + 0.2, pl.z]); await waitFor(() => pl.down, 2000); await sleep(3200);
      // what each counter starts: 65 crystal, 66 earthquake, 67 ice, 68, 69, 70 fire
      out.push('plate down ' + pl.down + ', answers ' + [[65, 118], [66, 119], [67, 120], [68, 121], [69, 122], [70, 123]].filter(([, w]) => window.__rg.includes(w + ':1')).map(([c]) => c));
      out.push(s + ' ' + (r.ok ? '' : r.info) + ' lock ' + L.counters.get(97) + ' counters ' + [65, 66, 67, 68, 69, 70].map((i) => L.counters.get(i)) + ' crystal ' + vis('rift_crystal_01') + ' field ' + vis('smallforcefield_01') + ' 118 ' + window.__rg.filter((g) => /^(118|1532|130|131):/.test(g)));
      if (vis('rift_crystal_01')) break;
    }
  } else if (part === 2) {
    const step = async (ids, sum) => { for (const id of ids) { const p = L.plates.find((q) => q.node.id === id); await T.put([p.x, p.y + 0.2, p.z]); await waitFor(() => p.down, 2000); out.push(id + ' down ' + p.down + ' ' + sum + '=' + L.counters.get(sum)); } };
    await step([464, 763, 764, 765], 773); await sleep(1500);
    out.push('second four ' + [766, 767, 768, 783].map((i) => L.plates.find((q) => q.node.id === i).down));
    await step([766, 767, 768, 783], 784); await sleep(1500);
    out.push('got ' + window.__rg.filter((g) => /^(75[1-4]|762|759):/.test(g)));
  } else {
    const r = await T.interact('rift_crystal_01', () => IS.getState().collected.includes('rift_crystal_01'), [1.4, 1, 2]);
    out.push('crystal taken ' + r.ok + ' ' + r.info + ' carried ' + JSON.stringify(e.inventory.items ?? null).slice(0, 200));
  }
  return out;
};
