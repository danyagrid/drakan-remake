// What stays in memory while going from level to level: pictures and models on the graphics card and in the loader's caches, in MB.
// Needs goto.js. await in pieces: __memory(['mines', ...]) ; rows in window.__mem, window.__memDone. Growth without end = a phone runs out of memory.
window.__memory = async (levels) => {
  const e = window.__engine, A = e.assetProvider, out = window.__mem = []; window.__memDone = false;
  const now = async (name) => {
    const tex = new Set(), geo = new Set(), by = {}; let audio = 0;
    const add = (m, k) => { let t = 0, g = 0; m.traverse?.((o) => { if (o.geometry && !geo.has(o.geometry)) { geo.add(o.geometry); for (const a of Object.values(o.geometry.attributes)) g += a.array?.byteLength ?? 0; g += o.geometry.index?.array.byteLength ?? 0; } for (const x of [o.material].flat()) if (x) for (const v of Object.values(x)) if (v?.isTexture && !tex.has(v)) { tex.add(v); const i = v.image; if (i?.width) t += i.width * i.height * 4 * 1.33; } }); (by[k] ??= [0, 0, 0]); by[k][0]++; by[k][1] += t; by[k][2] += g; };
    for (const [p, q] of A.gltfCache) { const r = await q; if (r) add(r.scene, p.split('/')[0]); }
    for (const q of A.audioCache.values()) { const b = await q; if (b) audio += b.length * b.numberOfChannels * 4; }
    const i = e.rendererManager.renderer.info.memory, mb = (v) => +(v / 1048576).toFixed(1);
    out.push([name, { onCard: [i.geometries, i.textures], files: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, [v[0], mb(v[1]), mb(v[2])]])), sounds: [A.audioCache.size, mb(audio)], heap: performance.memory ? mb(performance.memory.usedJSHeapSize) : null }]);
  };
  await now('start'); for (const l of levels) { await __goto(l); await new Promise((r) => setTimeout(r, 1500)); await now(l); }
  window.__memDone = true; return out;
};
