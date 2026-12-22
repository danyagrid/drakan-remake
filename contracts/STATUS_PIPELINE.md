# STATUS_PIPELINE (Claude) — 22 Dec 2026, Wave 6 part 7 (scene floor, slope creep, wall leaks)
- A16: scene drops onto lower ground are taken at once up to 2 m at every frame rate (`ScenePlayer.ts`
  `followsAtOnce`). fpsdiff 0 in 1.1, 1.3, awakening, book 1b; 1.2a keeps 4 small differences, all off screen.
- F3: the "push while blocking" was slope creep in the capsule (0.08 m/s with 0 hits). Walkable ground now pushes the
  capsule straight up (`CollisionWorld.ts`); 12 slopes from 14 to 48 degrees: 0 drift.
- A15: new `leak.js` wall-leak scan: 295 walks into walls and corners (level and temple), 31,736 steps, 0 crossings.
- Checkers `stutter.js` / `baseline.js` pause the game loop while driving a scene: two passes agree exactly.
- Posewatch on all 5 Level 1 scenes: 0 weight dips; on-camera flags explained. Open: awakening Rynn 0.47 m under the
  floor at 50.8-51.9 s (clip change 1_6c -> 1_6f).
- Regression: playthrough 25/26 (death step needs a page without &god; with damage on, she dies in zone 476 at once),
  collide 0 inside, behaviour unchanged, animtiming 0.
- Handbook updated (`pipeline/handbook/`): work log (duplicate chapters 14-19 merged), mechanics B16/C12/F3,
  testing guide (leak.js, __blockDrift, new traps).
- Open: F2 dismount press; flame drain rule (binary, two routes tried); 1.1 camera at 46 s (video);
  video checks V1-V8; Gemini: T-pose blend, C3, F1 atmosphere.
- Commits local, not pushed (owner decides).
