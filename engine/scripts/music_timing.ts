/**
 * Headless music test: the real MusicPlayer on a make-believe sound clock, no browser and no sound.
 *
 *     npm --prefix engine run test:music -- <bundle folder, e.g. ../pipeline/dist/export_v9>
 *
 * Plays exported songs under good and bad picture rates and compares every note's start with the song file: even
 * timing, right speed, nothing lost at the repeat point or after a stall.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { IAssetProvider } from '../src/assets/IAssetProvider';
import { createMusicPlayer, type MusicSongData } from '../src/audio/MusicPlayer';

const bundle = resolve(process.argv[2] ?? '../pipeline/dist/export_v9');
const readJson = <T>(path: string): T => JSON.parse(readFileSync(join(bundle, path), 'utf8')) as T;

let clock = 0;
let starts: number[] = [];
let gains: Array<{ value: number; at: number }> = [];
const param = (log = false): object => ({
  value: 0,
  setValueAtTime(value: number, at: number) { this.value = value; if (log) gains.push({ value, at }); return this; },
  linearRampToValueAtTime(value: number) { this.value = value; return this; },
  exponentialRampToValueAtTime() { return this; },
  setTargetAtTime() { return this; },
  cancelScheduledValues() { return this; },
  cancelAndHoldAtTime() { return this; },
});
const node = (): Record<string, unknown> => ({
  context: ctx, connect() {}, disconnect() {}, start() {}, stop() {}, buffer: null,
  gain: param(), pan: param(), detune: param(), playbackRate: param(), frequency: param(), Q: param(),
});
const ctx = {
  get currentTime() { return Math.floor((clock * 48000) / 128) * (128 / 48000); }, // sound cards count in blocks of 128
  state: 'running', sampleRate: 48000, destination: {},
  createGain: node, createBiquadFilter: node, createStereoPanner: node, createConvolver: node, createOscillator: node,
  createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
  createBufferSource: () => ({ ...node(), start(at: number) { starts.push(at); } }),
  resume: async () => undefined, close: async () => undefined,
};
Object.assign(globalThis, {
  window: { addEventListener() {}, removeEventListener() {}, AudioContext: function AudioContext() { return ctx; } },
  document: { addEventListener() {}, removeEventListener() {}, hidden: false },
});
const assets = {
  exists: async () => true,
  loadJson: async <T>(path: string) => readJson<T>(path),
  loadAudioBuffer: async () => ({ duration: 60 }),
} as unknown as IAssetProvider;

/** The notes that must sound, in order, with their time since the song's start: `passes` times through the loop. */
const expected = (song: MusicSongData, until: number): number[] => {
  const sounding = song.notes.filter(([, , ch, key, vel]) => {
    const c = song.channels[String(ch)];
    const r = c?.regions.find((g) => key + (c.transpose || 0) >= g.keys[0] && key + (c.transpose || 0) <= g.keys[1]);
    return r && (vel / 127) ** 2 * 10 ** (-Math.abs(r.gainDb || 0) / 20) * 0.45 > 0.0002;
  }).map((n) => n[0]);
  const [lo, hi] = song.loop;
  const out = sounding.filter((t) => t < hi);
  for (let shift = hi - lo; lo + shift < until; shift += hi - lo) out.push(...sounding.filter((t) => t >= lo && t < hi).map((t) => t + shift));
  return out.filter((t) => t < until);
};

let seed = 1;
const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** Real frame lengths; `work` is how late in the frame the music code runs. */
const PACES: Record<string, { frame: (i: number) => number; work: () => number }> = {
  '60 fps': { frame: () => 1 / 60, work: () => rnd() * 0.004 },
  '12 fps uneven': { frame: () => 0.06 + rnd() * 0.06, work: () => rnd() * 0.03 },
  '60 fps, 0.6 s stall every 20 s': { frame: (i) => (i % 1200 === 1199 ? 0.6 : 1 / 60), work: () => rnd() * 0.004 },
};

const index = readJson<{ songs: Array<{ id: number; file: string; name: string }> }>('music/index.json');
let failed = 0;
for (const [name, pace] of Object.entries(PACES)) {
  for (const entry of index.songs) {
    const song = readJson<MusicSongData>(entry.file);
    const until = song.loop[1] + 20; // past the repeat point
    clock = 0; starts = []; gains = []; seed = 1;
    const player = createMusicPlayer(assets);
    await player.playSong(entry.id, 0, 0);
    let frameStart = 0;
    for (let i = 0; frameStart < until; i += 1) {
      const len = pace.frame(i);
      clock = frameStart + pace.work();
      player.update(Math.min(0.1, len)); // FixedLoop caps a frame at 0.1 s
      frameStart += len;
    }
    player.dispose();
    const want = expected(song, until - 1);
    const got = starts.slice().sort((a, b) => a - b);
    const base = got[0] - want[0];
    const n = Math.min(want.length, got.length);
    // Rhythm: error of the gap between neighbouring notes; speed: how far the end has drifted.
    const gaps = Array.from({ length: n - 1 }, (_, i) => Math.abs(got[i + 1] - got[i] - (want[i + 1] - want[i]))).sort((a, b) => a - b);
    const p95 = gaps[Math.floor(gaps.length * 0.95)] * 1000;
    const drift = got[n - 1] - want[n - 1] - base;
    const missing = want.length - got.filter((t) => t - base < until - 1).length;
    const ok = p95 < 3 && Math.abs(drift) < 0.05 && missing <= 0;
    if (!ok) failed += 1;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}, song ${entry.id}: rhythm error ${p95.toFixed(1)} ms, drift ${drift.toFixed(2)} s, missing ${missing} of ${want.length}`);
  }
}
console.log(failed ? `${failed} failed` : 'all passed');
if (failed) process.exitCode = 1;
