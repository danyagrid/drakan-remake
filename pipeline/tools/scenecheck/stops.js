// 27 Dec 2026: she stands 0.2 s after the key is let go (0x10069500), measured through whole steps as in play, also right after a landing.
//   await __stops() -> [[case, seconds until she stands, speed before]]
window.__stops = async () => {
  const e = window.__engine, F = e.onFootMode, I = F.input, DT = 1 / 60, out = [], own = e.fixedUpdate; await new Promise((r) => setTimeout(r, 1000)); e.fixedUpdate = () => {};
  const step = (n) => { for (let i = 0; i < n; i++) F.fixedUpdate(DT); }, speed = () => Math.hypot(F.velocity.x, F.velocity.z), at = F.feetPos.clone();
  try { for (const [name, keys, jump] of [['running', ['KeyW'], 0], ['walking', ['KeyW', 'ShiftLeft'], 0], ['sideways', ['KeyD'], 0], ['after a jump', ['KeyW'], 1]]) {
    F.feetPos.copy(at); F.velocity.set(0, 0, 0); I.keysDown.clear(); step(30); keys.forEach((k) => I.keysDown.add(k)); step(jump ? 20 : 40);
    if (jump) { F.grounded = false; F.velocity.y = 3; F.jumped = true; let i = 0; do step(1); while (!F.grounded && i++ < 200); }
    const was = speed(); I.keysDown.clear(); let n = 0; while (speed() > 0.05 && n < 120) { step(1); n++; } out.push([name, +(n * DT).toFixed(2), +was.toFixed(1), F.grounded]);
  } } finally { I.keysDown.clear(); F.feetPos.copy(at); e.fixedUpdate = own; }
  return out;
};
