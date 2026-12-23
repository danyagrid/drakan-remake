// Scene check: steps a scene frame by frame (pause method), grabs contact sheets, and measures, per frame and per scene actor, whether its head (and chest)
// can be seen: inside the camera's view, farther than the near plane, and not hidden by level geometry.
// Method 19rr (owner, 23 Dec 2026: "go all frames through ... with something faster"). Screenshots only confirm the
// frames it flags. Load in the dev page (`window.__engine`), then:
// Also flags motion faults per actor (19ss): jump (root moves > 0.35 m in one step with no cut key or clip change),
// flying / sinking (lower foot more than 0.3 m above / 0.15 m below the ground), root far from the object, and
// skinned parts that frustum culling could drop. Sheets: window.__headCheckOut.sheets (blob URLs, 8 x 6 frames).
//   await __headCheck('levels/ruined_village/cutscenes/1054_book_1b.json', { from: 0, to: 19.7, step: 1 / 30 })
// Result: window.__headCheckOut = { frames, flagged: [{ t, actor, part, why, dist }] }, grouped in runs.
(() => {
  const E = () => window.__engine;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const findBone = (root, re) => {
    let hit = null;
    root.traverse((o) => { if (!hit && o.isBone && re.test(o.name)) hit = o; });
    return hit;
  };


  // First drawn world triangle on the ray camera -> point, and whether it crosses the camera's near plane
  // (some of its corners behind the camera). Used to tell which faces hide an actor.
  const firstTriangle = (e, cam, to) => {
    const V = cam.position.constructor;
    const O = cam.position.clone(); const D = to.clone().sub(O); const L = D.length(); D.normalize();
    const fwd = new V(); cam.getWorldDirection(fwd);
    let best = null;
    const A = new V(), B = new V(), C = new V(), e1 = new V(), e2 = new V(), p = new V(), q = new V(), s = new V(), c = new V();
    e.rendererManager.scene.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh) return;
      for (let x = o; x; x = x.parent) if (!x.visible) return;
      const g = o.geometry; const pos = g?.attributes?.position; if (!pos) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      c.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld);
      const r = g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
      const along = c.clone().sub(O).dot(D);
      if (along < -r || along > L + r || c.clone().sub(O).sub(D.clone().multiplyScalar(along)).length() > r) return;
      const idx = g.index; const n = idx ? idx.count : pos.count; const M = o.matrixWorld;
      for (let i = 0; i < n; i += 3) {
        A.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(M);
        B.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(M);
        C.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(M);
        e1.subVectors(B, A); e2.subVectors(C, A); p.crossVectors(D, e2);
        const det = e1.dot(p); if (Math.abs(det) < 1e-9) continue;
        const front = det > 0;
        const mat = Array.isArray(o.material) ? o.material[0] : o.material;
        if (!front && mat && mat.side === 0) continue; // culled back face: not drawn
        const inv = 1 / det; s.subVectors(O, A); const u = s.dot(p) * inv; if (u < 0 || u > 1) continue;
        q.crossVectors(s, e1); const v = D.dot(q) * inv; if (v < 0 || u + v > 1) continue;
        const t = e2.dot(q) * inv;
        if (t > 0.01 && t < L - 0.1 && (!best || t < best.t)) {
          const behind = [A, B, C].filter((P) => P.clone().sub(O).dot(fwd) < cam.near).length;
          best = { t: +t.toFixed(2), mesh: o.name, straddles: behind > 0 };
        }
      }
    });
    return best;
  };

  window.__headCheck = async (scene, opts = {}) => {
    const e = E();
    const cp = e.cutscenePlayer;
    const step = opts.step ?? 1 / 30;
    if (!cp.__origUpdate) {
      cp.__origUpdate = cp.update.bind(cp);
      cp.update = (dt) => {
        const k = window.__sceneHold != null && cp.activeElapsed >= window.__sceneHold ? 0 : 1;
        return cp.__origUpdate(dt * k);
      };
    }
    const holdAt = async (t) => {
      window.__sceneHold = t;
      const t0 = performance.now();
      while ((!cp.isPlaying() || cp.activeElapsed < t - 0.0005) && performance.now() - t0 < 20000) await sleep(15);
      await sleep(20); // one more rendered frame at the held time
    };
    while (cp.isPlaying()) { window.__sceneHold = null; await sleep(200); }
    e.screenFader?.clear?.();
    window.__sceneHold = opts.from ?? 0;
    e.playSceneChain(scene);
    await holdAt(opts.from ?? 0);
    const cam = e.rendererManager.camera;
    const V = cam.position.constructor;
    const CW = e.collisionWorld;
    const to = Math.min(opts.to ?? 1e9, cp.activeTrack?.duration ?? 1e9);
    const flagged = [];
    let frames = 0;
    const parts = [['head', /head/i], ['chest', /chest|spine|torso|neck/i]];
    // Contact sheets (19rr): every frame drawn small into a grid, grabbed from the canvas right after a render.
    const COLS = 8, ROWS = 6, TW = 200, TH = 150;
    const sheets = [];
    let sheet = null, sctx = null, slot = 0;
    const renderer = e.rendererManager.renderer;
    const grab = async (t) => {
      if (opts.sheets === false || !renderer) return;
      renderer.render(e.rendererManager.scene, cam);
      const bmp = await createImageBitmap(renderer.domElement, { resizeWidth: TW, resizeHeight: TH });
      if (!sheet) { sheet = new OffscreenCanvas(COLS * TW, ROWS * TH); sctx = sheet.getContext('2d'); slot = 0; }
      const x = (slot % COLS) * TW, y = Math.floor(slot / COLS) * TH;
      sctx.drawImage(bmp, x, y); bmp.close();
      sctx.fillStyle = '#ff0'; sctx.font = '14px monospace'; sctx.fillText(t.toFixed(2), x + 4, y + 16);
      slot += 1;
      if (slot === COLS * ROWS) { sheets.push(URL.createObjectURL(await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.8 }))); sheet = null; }
    };
    // Motion (19ss): root bone and feet per actor, frame to frame.
    const prev = new Map();
    const down = new V(0, -1, 0);
    const groundBelow = (p) => {
      if (!CW?.raycast) return null;
      const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
      CW.raycast(p.clone().setY(p.y + 1.0), down, 4, hit);
      return hit.hit ? hit.point.y : null;
    };
    const near = (list, t, w) => (list || []).some((x) => Math.abs((x.time ?? -99) - t) <= w);
    for (let t = opts.from ?? 0; t <= to; t += step) {
      await holdAt(t);
      frames += 1;
      await grab(t);
      const actors = cp.actors?.actors ?? [];
      cam.updateMatrixWorld();
      for (const a of actors) {
        if (!a.root || !a.root.visible) continue;
        let vis = true;
        for (let p = a.root; p; p = p.parent) if (!p.visible) vis = false;
        if (!vis) continue;
        const name = a.data?.name;
        // Parts that can be culled away by stale bounds (regression guard for the vanished head).
        a.root.traverse((o) => { if (o.isSkinnedMesh && o.frustumCulled) flagged.push({ t: +t.toFixed(3), actor: name, part: o.name, why: 'cullable', dist: 0 }); });
        const rootBone = findBone(a.root, /^j_00/i) || findBone(a.root, /root|pelvis|hip/i);
        const feet = [];
        a.root.traverse((o) => { if (o.isBone && /foot|ankle/i.test(o.name) && feet.length < 2) feet.push(o); });
        if (rootBone) {
          const r = new V(); rootBone.getWorldPosition(r);
          const pr = prev.get(a);
          const explained = near(a.data?.keys?.filter((k) => k.curve === 'cut'), t, step * 1.5) || near(a.data?.clips, t, step * 1.5);
          if (pr && pr.t === +(t - step).toFixed(4) && r.distanceTo(pr.r) > (opts.jump ?? 0.35) && !explained) {
            flagged.push({ t: +t.toFixed(3), actor: name, part: 'root', why: 'jump', dist: +r.distanceTo(pr.r).toFixed(2) });
          }
          prev.set(a, { t: +t.toFixed(4), r });
          const o = a.root.getWorldPosition(new V());
          const far = Math.hypot(r.x - o.x, r.z - o.z);
          if (far > 1.5) flagged.push({ t: +t.toFixed(3), actor: name, part: 'root', why: 'root-far-from-object', dist: +far.toFixed(2) });
        }
        if (feet.length === 2) {
          const ys = feet.map((f) => { const w = new V(); f.getWorldPosition(w); const g = groundBelow(w); return g == null ? null : w.y - g; });
          if (ys.every((y) => y != null)) {
            const lo = Math.min(...ys);
            if (lo > (opts.fly ?? 0.3)) flagged.push({ t: +t.toFixed(3), actor: name, part: 'feet', why: 'flying', dist: +lo.toFixed(2) });
            if (lo < -(opts.sink ?? 0.15)) flagged.push({ t: +t.toFixed(3), actor: name, part: 'feet', why: 'sinking', dist: +lo.toFixed(2) });
          }
        }
        for (const [part, re] of parts) {
          const bone = findBone(a.root, re);
          if (!bone) continue;
          const w = new V();
          bone.getWorldPosition(w);
          const rel = w.clone().sub(cam.position);
          const dist = rel.length();
          const ndc = w.clone().project(cam);
          const inView = ndc.z > -1 && ndc.z < 1 && Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1;
          // Only judge parts the camera is meant to show: inside the view, or just past its edge with the body inside.
          if (!inView) continue;
          let why = null;
          if (dist < cam.near + 0.25) why = 'near';
          else if (CW?.raycast) {
            const hit = { hit: false, distance: 0, point: new V(), normal: new V() };
            CW.raycast(cam.position.clone(), rel.clone().normalize(), dist - 0.15, hit);
            if (hit.hit) {
              const tri = firstTriangle(e, cam, w);
              why = tri ? (tri.straddles ? 'hidden-straddling' : 'hidden-infront') : null;
            }
          }
          if (why) flagged.push({ t: +t.toFixed(3), actor: a.data?.name, part, why, dist: +dist.toFixed(2) });
        }
      }
    }
    window.__sceneHold = null;
    // Group consecutive frames into runs.
    const runs = [];
    for (const f of flagged) {
      const r = runs.find((x) => x.actor === f.actor && x.part === f.part && x.why === f.why && Math.abs(x.to - f.t) <= step * 1.5);
      if (r) { r.to = f.t; r.frames += 1; r.minDist = Math.min(r.minDist, f.dist); }
      else runs.push({ actor: f.actor, part: f.part, why: f.why, from: f.t, to: f.t, frames: 1, minDist: f.dist });
    }
    if (sheet && slot) sheets.push(URL.createObjectURL(await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.8 })));
    window.__headCheckOut = { scene, frames, runs, sheets };
    return { frames, runs: runs.length };
  };
})();
