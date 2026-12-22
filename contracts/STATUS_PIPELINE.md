# STATUS_PIPELINE (Claude) — 22 Dec 2026, Wave 6, scene 1.1 visual pass
- 1.1 fixed: dying Wartoks no longer sink 0.38 m then pop 0.3 m (down-only floor contact from the live pose).
- 1.1 fixed: Huege Y1 0.9 m jump 44 ms before a camera cut (actor cut keys within 0.1 s of a camera cut sync to it).
- 1.1 fixed: Rynn lifted 0.47 m in 1_1standup; Rynn continuous across all 22 camera cuts (position, height, clip).
- Authentic per original data + video: jumps inside the 1.1 end fade, Wartok Chain 1 cut key at 51.38 s, 1_1u slide.
- Open: dead Wartoks ~0.2 frame lower in the original at 45.74 s (settling depth not in data files; needs binary).
- Open: Wartok Plate/Chain 1 keyed 0.5 m above flat terrain (we lower them); camclip Delon 28.0 s, Rynn 54.42 s.
- Open: Julian "two heads" not reproduced (model, scene graph, hand-over, video frames all single-headed).
- New checks: modelcheck.py (doubled/stretched/far-bound geometry), restrule.py (resting heights from files),
  posewatch hover/landfloat/skinsunk/antigravity/camclip/motionjump/engineshift, __seamCheck, fade-aware view test.
- TESTING.md: inspect the original too, detect without video first, continuity, gravity, resting heights.
- numpy 2.5.5 in pipeline/tmp/pylib (project-local, PyPI, no cache, temp inside project).
- Commits (local, not pushed): 4898537, 7e47139, 4492571, 5ce40dc; earlier b9a82f9, 81f5013, 93d032e.
- Next: 1.2a/1.3/awakening/book flags with the new checks, A16 fpsdiff, A12, Phase 1 items, Phases 3-6.
