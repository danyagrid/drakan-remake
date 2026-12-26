// What is heard while the game opens, by the browser's real rules (owner, 25 Dec 2026: "intros have no sound", "main menu song starts while intro is playing").
// Runs before the page: headless.mjs --sound real --press 2.5 --early pipeline/tools/scenecheck/openingsound.js --url ".../?cheats" --run "__openingSound(60)"
// -> [[s, stage, loudest output since the last line, song number, sounds started]] one line per change and per second; stage: start | logo 1-3 | title | menu | difficulty | scene <id> | level
(() => {
  const t0 = performance.now(), taps = [], started = []; let stage = null, n = 0; const rows = window.__heard = [];
  const connect = AudioNode.prototype.connect, meters = new WeakMap();
  AudioNode.prototype.connect = function (to, ...r) {
    if (to === this.context.destination && !(this instanceof AnalyserNode)) { let m = meters.get(this.context); if (!m) { m = new AnalyserNode(this.context, { fftSize: 2048 }); meters.set(this.context, m); taps.push(m); } connect.call(this, m); }
    return connect.call(this, to, ...r);
  };
  const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer?.duration > 3) started.push(`${this.buffer.duration.toFixed(1)} s ${this.context.state}`); return start.apply(this, a); };
  const now = () => {
    const e = window.__engine, s = document.querySelector('.ol-stage'); if (s) { if (s !== stage) { stage = s; n++; } return `logo ${n}`; }
    if (document.querySelector('.ol')) return 'before the logos'; if (!e) return 'start';
    const d = document.querySelector('.menu-difficulty'); if (d && !d.hidden && d.offsetParent) return 'difficulty'; if (e.menu?.el && !e.menu.el.hidden) return 'menu';
    if (e.cutscenePlayer?.isPlaying()) return `scene ${e.cutscenePlayer.activeTrack?.id ?? '?'} at ${Math.floor(e.cutscenePlayer.activeElapsed)}`; return e.levelPlaced ? 'level' : 'loading';
  };
  let was = '', loud = 0, last = 0; const buf = new Float32Array(2048);
  setInterval(() => {
    for (const m of taps) { m.getFloatTimeDomainData(buf); for (const x of buf) if (Math.abs(x) > loud) loud = Math.abs(x); }
    const t = (performance.now() - t0) / 1000, w = now(); if (w === was && t - last < 1) return;
    rows.push([+t.toFixed(1), was, +loud.toFixed(3), window.__engine?.music?.currentSongId ?? 0, started.splice(0)]); was = w; loud = 0; last = t;
  }, 40);
  window.__openingSound = async (s = 60) => { while (performance.now() - t0 < s * 1000) await new Promise((r) => setTimeout(r, 200)); return rows; };
})();
