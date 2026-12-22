# STATUS_PIPELINE (Claude) · 22 Dec 2026, 11:50 (UTC+1) · Wave 6 marathon part 5 · handoff H9 (local, not pushed)
- Export v9 report 17: Ruined Village + book, bundle VALID (1010 files, 155 glb, 0 errors).
- Closed: F2 (test artifact, 9/9 dismounts), F3 (no push on a blocked hit), F4 (weapon durability and breaking), A14
  (air deaths are Arokh's), waypoint 1184 ("Player Seen" path), enemy ducking (Defense % data).
- Scenes: speed-0 clips hold (1.3 kneel), finished clips no longer stay mixed (1.1 flips), vertical fall carried
  into lying poses (1.1 Rynn on the ground, not floating).
- Open: A4 push speed (executable); 1.1 lunge 0.5 m over a dip at 40.5 s; Wartoks 0.5 m up at 14.6 s; body contact
  nudge 0.085 m/s.
- Gemini's area: T-pose blend after swings (AnimationSystem clampWhenFinished, prepared fix in H9); heavy-hit clip (C3).
- Checks: posewatch.js (weight dips, pose jumps, scene speed / stale / float / sunk from game files alone);
  playthrough 25/25 steps pass; dismount check uses game time.
