# Status: pipeline and game systems (Claude), 22 Dec 2026
- Wave 6 deep-parity marathon (Ruined Village only; other levels frozen). Handoff H8: `HANDOFF_TO_GEMINI.md`.
- Closed: A1 (122c3dd), A6+A16 (e597252), A7 (fbad55c), A12 (part 4: scene clips exported exactly), A13+A17
  (81fdd75), A14 state (24ce921). Authentic: A8, A9. Not locatable / no rule: A2, A5. Blocker until the executable is
  inspected: A4. A15 not reproduced. Open: A14 animation (retarget + C3).
- Phase 3: enemies take Break Off Radius, Walk Speed, Max Turn Speed, Armor % and all attack clips from their
  classes (0afe4a2); a placed weapon keeps its own damage (6fe62f8).
- Phase 4 logic audit: scripted waypoint stops send their messages; boulders roll (pushed or freed by a message) and
  hurt Rynn by speed. Area-culling togglers authentic; lights, map markers, faders, sounds listed for Gemini (H8).
- b92c74c animation timing; 1dd6b4f scene floors; 79265cd Rynn's extra clips (need Gemini's C3 call).
- Tools: animtiming.js, playthrough_l1.js (A-E all OK), collide.js; `&bgtick` covers throttled panes.
- `pipeline/ORIGINAL_ENGINE_NOTES.md`: retail-game findings + "to inspect" list (enemy defence, flee, boulders...).
- Open finds: F1 atmosphere/music never wired; F2 dismount press ignored once; F3 block push unsourced; F4 weapon
  durability / heavy hit unused; waving Wartok (waypoint 1184) on no exported path.
- Regression (part 4): build 0 errors; validator 1010 files 0 errors; playthrough A-E OK, save/reload no diff; scene
  floors 1.1 1, 1.2a 3, 1.3 2, 201 4 (all <= baseline); animtiming 0; behaviour as before; collide 0 leaks.
  Not rerun in part 4: fpsdiff (no frame-rate code changed), release build.
- Original binaries read read-only (pipeline/tmp/pylib); nothing from them in git.
