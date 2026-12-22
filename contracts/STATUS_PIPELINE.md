# Status: pipeline and game systems (Claude), 22 Dec 2026
- Wave 6 deep-parity marathon (Ruined Village only; other levels frozen). Handoff H7: `HANDOFF_TO_GEMINI.md`.
- Closed: A1 (122c3dd), A6+A16 (e597252), A7 (fbad55c), A13+A17 (81fdd75), A14 state (24ce921). Authentic: A8, A9.
  Not locatable / no rule: A2, A5. Blocker until the executable is inspected: A4. Open: A12 (retarget plan), A15 not
  reproduced, A14 animation (retarget + C3).
- b92c74c: roll, landing and flinches at the original clips' length and speed (roll 0.857 s / 3.675 m/s, verified).
- 1dd6b4f: key-moved scene walkers follow the terrain; cut keys reset the floor height (1.2a flags 13 -> 5).
- 79265cd: Rynn's crouch, crouch_defend, flip_forward/back and sheathe clips exported (need Gemini's C3 call).
- New tools: animtiming.js (7cec283), playthrough_l1.js stages A-E all OK (fabe6de); collide.js pushable fix.
- `&bgtick` also steps the game when a visible page's frames stall (app pane throttling: 1.5-10 fps).
- New `pipeline/ORIGINAL_ENGINE_NOTES.md`: findings from the retail game in own words + "to inspect" list.
- Found, fix prepared (plans file, "bug hunt"): F1 level atmosphere/music never wired; F2 dismount press ignored
  once; F3 block push unsourced; F4 weapon durability / heavy hit unused.
- Regression: build 0 errors; validator 1008 files 0 errors; fpsdiff 2nd pass = baseline; floors no new flags;
  animtiming 0; behaviour as before; collide 0 leaks; release over HTTP OK.
- Original binaries read read-only (pipeline/tmp/pylib); nothing from them in git.
