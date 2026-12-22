# STATUS_PIPELINE (Claude) — 22 Dec 2026, Wave 6 part 8 (owner's retest: Wartoks, Arokh call, Rynn in scenes)
- Dead Wartoks rose 0.55 m in 1.1: the exporter closed "deathrear"'s loop over 0.5 s. `characters.py` `close_loop`
  now closes only one-frame gaps (<= 0.07 s) and holds the last pose otherwise. New `cliptail.py`: 59 clips -> 0.
- Rynn misplaced for a frame "sometimes": cut keys a few ms off the camera cut. `ScenePlayer.ts` `syncCutsToCamera`
  moves every cut key in the window and the no-blend clip that starts with it. 1.3 jitter flags 6 -> 0 (3 seeds).
- Arokh teleported on every call: `FlightMode.call` now flies him from where he is (<= 150 m, 18 m/s cruise), else
  from the sky in his own direction. Calls from 25, 80 and ~500 m: 0 teleports, lands 4-6 m from Rynn.
- New `jitter.js`: scenes with seeded uneven frame times (jump / getsup flags, body points + occlusion for "seen"),
  `__jumpWatch`, `__arokhCallTest`. posewatch "on camera" uses 8 body points and an occlusion ray.
- Why missed: fixed 1/60 s steps, one root point for "seen", no lying-body check, no teleport check in play.
- Left: keyed jumps from the original data in 1.1/1.2a/awakening (same in every seed; video check V9);
  awakening 51.8-56.5 s Rynn steps in some seeds (same stretch as the 0.47 m under-floor bug).
- Level 1 re-exported to `pipeline/tmp/w8` (validator 0 errors). Build 0 errors.
- Pushed (96dec1b, handoff H11 c4ab564). Open: awakening 51.8-56.5 s; video checks V1-V9; owner: audio/ OK for F1,
  .claude settings commit; Gemini: T-pose blend, C3.
