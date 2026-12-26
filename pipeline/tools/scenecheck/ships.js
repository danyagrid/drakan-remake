// The pirate ships of the night Islands: they lie still until the script's "Move to WayPoint", sail their way and are taken away at its end; a saved one goes on.
// await __ships() on islands_night -> [{ id, waits, sails, metres, seconds, gone, kept }]
window.__ships = async () => {
  const e = window.__engine, A = e.ambient, keep = e.fixedUpdate, out = []; e.fixedUpdate = () => {}; const eye = e.rendererManager.camera.position, dt = 1 / 30;
  try {
    for (const s of A.ships) {
      const a = s.root.position.clone(); for (let t = 0; t < 5; t += dt) A.fixedUpdate(dt, null, eye); const waits = s.root.position.distanceTo(a) < 0.01;
      const timer = [...e.levelLogic.nodes.values()].find((n) => n.kind === 'timer' && n.links?.includes(s.id)); e.levelLogic.receive(s.id, 7, 0);
      let t = 0; for (; t < 10; t += dt) A.fixedUpdate(dt, null, eye); const m = s.root.position.distanceTo(a), st = JSON.parse(JSON.stringify(A.getState())); const at = s.root.position.clone();
      s.gone = 0; s.going = false; A.applyState(st); const kept = s.going && s.root.position.distanceTo(at) < 0.05;
      for (; t < 400 && s.gone < s.length; t += dt) A.fixedUpdate(dt, null, eye);
      out.push({ id: s.id, timer: !!timer, waits, sails: +m.toFixed(1), metres: +s.length.toFixed(0), seconds: +t.toFixed(0), gone: !s.root.visible, kept });
    }
    return out;
  } finally { e.fixedUpdate = keep; }
};
