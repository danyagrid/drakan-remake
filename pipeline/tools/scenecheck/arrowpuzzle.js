// The Volcano's arrow puzzle from the turning platform to the open way to the Riftworld. Load at ?level=volcano; run in two or
// three calls: await __arrow(1), await __arrow(2), await __arrow(3).
window.__arrow = async (part) => {
  const e = window.__engine, L = e.levelLogic, T = (window.__at ??= window.__ptKit());
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const at = (id) => { const s = T.ent(id); return s ? s.root.position.toArray().map((v) => +v.toFixed(2)) : null; };
  const out = {};
  if (!window.__got) {
    window.__got = [];
    const rc = L.receive.bind(L);
    L.receive = (i, m, d, f) => { if (i > 1100 && i < 1700) window.__got.push(i + ':' + m); return rc(i, m, d, f); };
  }
  const shots = async (ms) => {
    const seen = {}; const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      for (const s of e.effects.solids) if (/arrow/.test(s.cls)) seen[s.cls] = s.root.position.toArray().map((v) => +v.toFixed(1)).join() + ' r' + s.radius.toFixed(2);
      await wait(50);
    }
    return seen;
  };
  if (part === 1) {
    await wait(2500); await T.onFoot(); await T.put([210, 105.2, 461], 0, 800);
    out.before = at('catching_fire_object_01');
    L.sendFrom(1106, 1); await wait(11500); out.quarter = at('catching_fire_object_01');
    L.sendFrom(1106, 1); await wait(11500); out.half = at('catching_fire_object_01');
  } else if (part === 2) {
    window.__got.length = 0;
    L.sendFrom(1112, 1); out.shot1 = await shots(9000);
    out.target = at('catching_fire_object_01'); out.second = T.ent('arrow_detect_object_01')?.root.visible;
    out.buttons = ['trigger_button_01', 'trigger_button_02'].map((b) => T.ent(b)?.root.visible);
    out.flame = e.effects.emitters.get(1148) && [e.effects.emitters.get(1148).on, e.effects.emitters.get(1148).position.toArray().map((v) => +v.toFixed(1))];
    out.got = window.__got.join(' ');
  } else {
    window.__got.length = 0;
    L.sendFrom(1315, 1); out.shot2 = await shots(20000);
    out.ice = T.ent('ice_cover_test_01')?.root.visible; out.detect = !!T.ent('arrow_detect_object_01')?.root.parent;
    out.got = window.__got.join(' ');
    out.exit = L.enabled.get(1147);
  }
  out.scenes = T.scenes;
  return out;
};
