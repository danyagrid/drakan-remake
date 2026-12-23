# STATUS_PIPELINE (Claude) — 23 Dec 2026, Wave 6: music, temple scenes, book level, stairs, test tools
- Music: MS ADPCM decoded (186 of 197 DLS waves had played as PCM noise); scene music actions play; 11 kHz lowpass
  replaces a separate 22 kHz context (it started songs on random clicks); DLS decay and exclusive regions as the
  reference synthesizer. Music zones: Initial State 0 = enabled; the fade-time reading is still open.
- T-pose: clips fade only over a live clip; posewatch 0 dip frames.
- "Book 1B": Rynn's head no longer vanishes on the stairs (skinned scene actors are never frustum-culled); repeats
  of a travelling root restart with a cut (no flying frames, measured in a real-time temple flow).
- Book level "Backstory": the ten paintings take turns (objects a played scene shows/hides are not baked into the
  static world; this also removes 1.2a's leftover cart and wheels). Keyless scene Rynn stands where the player is.
- Missing temple stairs: breakable floors export every Model List piece (Temple Stairs_R 7, Brick Floor 12 10).
- Steps: original files at each record's own volume, no random pitch; timing and 3D placement open. Rynn's stair
  clips are never read by her code (binary): the original never plays them. How she climbs steps: open.
- Tools: scenecheck/headcheck.js, churchflow.js, geoparity.js + origtris.py (original objects vs drawn, every
  scene step: RV scenes 1.1, 1.2a, 1.3, Arokh, Book 1A/1B clean). Methods 19nn-19vv in the testing guide.
- Checks: build 0 errors; bundle w27 VALID 1316 files; regression playthrough 26/26 (w26).
- Gemini area changed by the owner's decision: render/AnimationSystem.ts (clip fades, clamped one-shot clips).
- Commits: 00956ec, a211411. Open: stair climbing rule, step timing, breakable floor piece order, music zone
  fades. Not pushed.
