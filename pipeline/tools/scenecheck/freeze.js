// Which code was running when a page froze? Writes the timer and the system step it is in to localStorage, which a second tab of the same origin can still read:
//   first tab:   await __freeze(); then the test that freezes          second tab:   __frozenAt()
// "task" is written for every timer, "stack" at most every 50 ms: an endless loop leaves "in ..." standing, a page that is only paused by the browser leaves "out".
// "stack" can be 50 ms old, so read it together with "task". Slows the game a little; reload to end it.
// (25 Dec 2026: the first version wrote at every call. The queue of writes grew to 10 GB in the page and nearly stopped the PC: a recorder must have a limit.)
window.__freeze = async () => {
  const e = window.__engine, put = (k, v) => localStorage.setItem('zz_fr_' + k, v); const stack = []; let last = 0, inside = false;
  for (const k of Object.keys(localStorage)) if (k.startsWith('zz_fr_')) localStorage.removeItem(k);
  for (const n of ['setTimeout', 'setInterval', 'requestAnimationFrame']) {
    const real = window[n].bind(window);
    window[n] = (f, ...a) => typeof f !== 'function' ? real(f, ...a) : real((...b) => { put('task', `in ${n} ${performance.now() | 0} ${String(f).slice(0, 80)}`); try { return f(...b); } finally { put('task', 'out'); } }, ...a);
  }
  const wrap = (o, name) => { for (let p = o; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) for (const f of Object.getOwnPropertyNames(p)) {
    if (f === 'constructor' || Object.hasOwn(o, f) && typeof o[f] !== 'function' || o[f]?.zz) continue; const d = Object.getOwnPropertyDescriptor(p, f); if (typeof d.value !== 'function') continue;
    const real = d.value; const w = function (...a) {
      const my = stack.length; stack.push(name + '.' + f); const t = performance.now(); if (t - last > 50) { last = t; inside = true; put('stack', `in ${t | 0} ${stack.join(' > ')}`); }
      try { return real.apply(this, a); } finally { stack.length = my; if (!my && inside) { inside = false; put('stack', 'out'); } }
    }; w.zz = true;
    try { o[f] = w; } catch { /* read only */ } } };
  for (const k of Object.keys(e)) { const v = e[k]; if (v && typeof v === 'object' && !v.isObject3D && !v.isVector3 && !Array.isArray(v) && !(v instanceof Map) && !(v instanceof Set) && !(v instanceof Node) && typeof (v.update ?? v.step ?? v.fixedUpdate ?? v.play) === 'function') wrap(v, k); }
  setInterval(() => put('level', `${performance.now() | 0} ${e.activeLevelId} ${e.cutscenePlayer.isPlaying()} ${JSON.stringify(e.onFootMode.feetPos)}`), 500);
};
window.__frozenAt = () => JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('zz_fr_')).map((k) => [k.slice(6), localStorage.getItem(k)])), null, 1);
