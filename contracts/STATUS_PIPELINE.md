# STATUS_PIPELINE (Claude) — 22 Dec 2026, Wave 6, scene floor contact (1.1-1.3, awakening, book)
- Fixed: 1.2a spear Wartok (Heuge P2) hopped 0.42 m in "attacklow" and sank 0.27 m after "duck"; now on the floor (7504712, 78ac607).
- Fixed: 1.2a Heuge Y4 walked 3-12 m in the air; Heuge Y3 hung 3 m over a slope (78ac607).
- Fixed: 1.1 Wartok Chain/Plate 1 at the original level-object scale 1.5 (cb2c256; optional actor `scale` in ASSET_CONTRACT).
- Kept as authored: awakening Rynn 3 m up at 107.7-115.6 s (original cut key, levitation); 1.2a run speeds (A9).
- Open: 1.2a Fvillager1 keyed 0.84 m over open ground (30-47 s); Julian 0.94 m in 1.2a's last 0.4 s; Julian two heads not reproduced.
- For Gemini (render/skins): white rabbit in 1.2a at 31-33 s (not in the original); Crimson Knight gold (original blue).
- New checks: airscan.js (every actor, ground under the lowest skin point, in-picture state), baseline.js (build compare),
  posewatch re-flags defects when they come into view, letterbox-aware; TESTING.md rules for both.
- 1.1 posewatch: 8 flags, none on camera. Air scan over 5 scenes: no unexplained in-view float left.
- REFERENCES_DRAKAN2PC.md: OOTF-relevant files and hints of the Drakan2PC repo (GPL-3.0, hints only).
- Commits (local, not pushed): cb2c256, 78ac607, 7504712; earlier 4898537, 7e47139, 4492571, 5ce40dc, 355798f, b9a82f9, 81f5013, 93d032e.
- Next: A16 fpsdiff 30/60, A12, Phase 1 binary verdicts (A2, A4, A5), Phases 3-6.
