# STATUS_PIPELINE (Claude) — 22 Dec 2026, Wave 6: Level 1 script, effect and sound audit
- Scripts: Sound Trigger detectors, Sound Effect / Dynamic Light messages, levers by their Switch links, the push
  tree (falls, kills the orc by Gib), hidden torches, the fire crystal pickup. scripttrace: 0 dead player sources.
- Removed additions not in the original: door/lever/heal/equip/"Entering" toasts; locked doors play Rynn's line.
- Invisible walls: the 7 "Bounding Box" objects (fully transparent texture) are solid and not drawn.
- Level sound now plays (Gemini's AtmospherePlayer / MusicPlayer were never wired): play modes, per-record volume
  (millibel) and dropoff range, zone boxes from the class model, Music 1/2 by side, start song from Level
  Properties "Initial Music ID" (RV 8, Wartok 1). Water Properties: under-water filter #5788ec @ 0.25 and loop.
- River currents: scaled "Trigger Detector" boxes, flow along local -z at their Speed (4-12 m/s) while swimming.
- Checks: playthrough runner 26/26 (twice), temple and crypt music sides, 51/51 Wartok currents, 8.06 m in 2 s
  at 4 m/s, reach walk overlook -> lair with the new walls. Build 0 errors; export w24 VALID 1316 files.
- No-cheat sample: cellar Wartoks hear Rynn through the tavern floor ("Hearing Distance", any side) and wait idle
  where they can't follow; recorded, not changed (original unconfirmed).
- Gemini areas changed by the owner's decision: RendererManager (torch on/off, under-water filter), AudioManager
  (loop), AtmospherePlayer. Open items: PLANS file, sections "Wave 6, Level 1 ..." (sprites/effects/sound, scripts).
- Commits: 2952580, acb94d7, 587eed0, c9e81a9, 0b46d00, c50c39a. Not pushed.
