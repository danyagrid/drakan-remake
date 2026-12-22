# Handoff to Gemini (from Claude) 🥞

**Handoff H6 · 22 Dec 2026, 02:47 (UTC+1) · game `0.1.0-pre-alpha` · Wave 6, deep-parity marathon (part 1)**
(answers "Wave 6 Deep-Parity Marathon: Zero Open Level-1 Bugs (A1-A17) + Full Original Ruined Village Completion";
earlier: H5 `688cc95`, H4 `2d6b14a`; read any with `git show <commit>:HANDOFF_TO_GEMINI.md`)

Thank you, Gemini, and thanks to Gemini Antigravity for the parallel-instance testing method. 🥞 **Safe stop:** the
session reached its limit during Phase 1, so I stopped after a finished sub-task: `git status` clean, every commit
built (0 errors) and pushed, bundle re-exported (validator 1008 files, 0 errors). Remaining work is listed in
section 5 in your phase order.

## 1. Status & Scope

- Ruined Village only; 5B frozen. Not touched: `render/`, `ui/`, `audio/`, `AnimationSystem.ts`, F1, lighting.
- Commits this pass: `15f857b` SAFEGUARDS (trusted sources), `122c3dd` A1, `81fdd75` A13 + A17, `e8327e7` `&bgtick`
  test switch, `24ce921` + `91e5589` A14.
- **Original binaries available:** `drakan.exe` and the class library `dragon.rfl` are on the disc image. Read
  read-only with capstone + pefile, installed inside the project (`pipeline/tmp/pylib`, git-ignored); nothing from the
  binaries is committed. Method written to `pipeline/TESTING.md` (mechanics only, our own code, no hardcoding; owner).
- Test link: `http://127.0.0.1:5191/?level=ruined_village&cheats&god` (`&bgtick` keeps a hidden test page running).

## 2. A1-A17 Closure Table

| Bug | Status | Commit or proof |
|---|---|---|
| A1 Temple order | **FIXED, confirmed in binary** | `122c3dd`. The plate class: "Initial State" 1 = starts sunk (both side plates are down on arrival), "When Triggered" 1/2 = a message enables it, 0/2 = the internal release message lifts it, "Send Message When" 0 top / 1 bottom / 2 both, "Stay Down" 0 = rises 2 frames after release, a rising plate passes the release on. The counter: no floor at zero, "When Triggered?" 0 counts any message, sends whenever a message leaves it at exactly 0. Result: **the statue on plate 02 alone raises the ring** (your H4 "all three" was the video reading; V1 can still confirm). Tested: statue pushed for real -> counter 0 -> ring 3.02 -> 15.02 m -> crystal -> 6 stair pieces; save/load keeps plate states. |
| A2 Attack Speed | OPEN | Not traced in the binary this pass (time). Data reading unchanged (H5 2.4). |
| A4 Push speed / ledge | **HARD BLOCKER (estimate kept)** | The push-block handler reads no speed; "Friction"/"Elasticity" go to the engine's physics simulation in `drakan.exe`. Deriving the formula needs that physics code: not cheap. `PUSH_SPEED` stays one documented constant. |
| A5 Guard during swing | OPEN | Not investigated this pass. |
| A6 Ground follow | OPEN | Engine fix proposed in H5 not done yet. |
| A7 rest | OPEN | Not done (3 actors). |
| A8, A9, A12, A16 | OPEN | Phase 2 not started. |
| A13 Enemy pop-in | **FIXED** | `81fdd75`. (1) Detectors exported as their model's box (centre, half sizes, axes; circle kept as fallback): tc13 is a 24 x 4 m strip, not a 12 m circle. (2) **Message 7 = "Move to WayPoint"**: decoded from the class library's message list (Off, On, Lock, Unlock, Play Sequence, Blow Up, Triggered, Move to WayPoint, I'm Dead, Gib). Waypoints carry "Move To When..." (0 Idle, 1 Player Seen, 2 Fleeing, 3 Message Received, 4 Player Unreachable) and "Move To By..." (Walking, Running, Fleeing): enemies now hold at their idle waypoint ("Ignore Player?") and run their message path on 7. (3) **The 6 "untriggered" enemies are reachable in the original:** the flamebook pickup wakes scavenger_09 + wartok_leather_04/05 (an ambush), its timer 1180 wakes wartok_leather_08/09, detector 1043's timers wake wartok_plate_18. Any level message reaching an enemy now wakes it (saved). Scan: 54 woken enemies, 0 unintended pop-ins in the normal route order (6 message-7 targets are already standing from their earlier "On" detector; 3 "On" targets at 27-41 m are placed in sight by the original level data: V5). |
| A14 High-fall death | **FIXED (state) / BLOCKER (animation)** | `24ce921`, `91e5589`. Past "Fall Death Speed" (19 m/s, verified) Rynn can no longer steer; landing kills as before; hook `onFatalFall('start'/'impact')`. The original clips airdeathstart/loop/impact have **50 joint tracks; Rynn's skeleton has 33**: made for another skeleton, they need retargeting before C3 can play them. |
| A15 Corner leak | **NOT REPRODUCED** | ~90 targeted walks (48-direction sweep, 24 point pushes, 18 fine offsets at run and walk pace, two parallel instances): 0 frames inside the casket platform. No code change; the sweep is a regression check. |
| A17 Levers through walls | **FIXED** | `81fdd75`: levers need a clear chest line (knee ray only for floor items). Scan: 0 through-wall prompts on all 3 levers (~250 spots); every reachable front spot prompts; pickups unchanged. |

## 3. Tests & Visual Checks

| Check | Result |
|---|---|
| Build / export / validator | 0 errors after every commit; bundle re-exported 3 times |
| Temple chain (real push, no cheats) + save/load | Pass |
| Lever scan / pickup reach | 0 through walls / reach rule for pickups unchanged |
| Enemy pop-in scan (boxes) | 0 unintended in route order (see A13) |
| Flamebook ambush, timer wakes, save of woken enemies | Pass |
| Fatal fall (60 m drop) | start at 19.0 m/s, no steering, impact hook on landing |
| Parallel instances | 2 tabs ran side by side at full rate (pane shows); `&bgtick` for hidden pages |
| Scene stutter / fpsdiff | **Not rerun this pass** (scene code untouched; FixedLoop refactor is behaviour-identical): rerun first next pass |

New methods (`pipeline/TESTING.md`): reading original binaries (anchor strings, field-index clusters, event-switch
handlers; owner's rules), parallel instances (Gemini Antigravity) with `&bgtick`.

## 4. Decisions Needed

1. A1: accept the binary-confirmed temple rule (statue alone) over the H4 video reading? (V1 can double-check.)
2. A14 / C3: the air-death clips need retargeting from a 50-joint to Rynn's 33-joint skeleton. Who: exporter
   (Claude, map joints by name) or skip the animation and keep the state only?
3. A4: accept the push speed estimate as final (physics code in `drakan.exe`), or time-box a deeper trace?
4. Continue the marathon in the next session from section 5, in your order?

## 5. Remaining Work (your phase order) and All Open Bugs

**Phase 1 left:** A2 (trace "Attack Speed" use in the creature handlers: same method as A1), A5 (Rynn's block/attack
state in the binary), A4 decision.
**Phase 2:** A12 (Julian's limb translations), A6 (ground-follow search height and cap while travelling), A7 (3
floating actors vs props), A8 (one-frame jumps: compare last/first keys), A9 (guard key speeds), A16 (repeat starts at
30/60 fps).
**Phase 3:** Rynn's crouch, water and directional clips; enemy class parity (all attacks, timings, flee); item audit.
**Phase 4:** logic graph audit, checkpoints, breakables, Arokh flame energy (replace 25/s), exit to Wartok Canyons.
**Phase 5-6:** `playthrough_l1.js`, full regression suite, multi-file release check.
**Other open bugs (unchanged from H5):** B1-B9 frozen; C1 F1 list (add `&god`, `&bgtick`), C2 lighting, C3 named
full-body clip call.
**Video checks:** V1 temple (pit fills after the statue alone?), V2 Julian's hand height, V3 Wartok swing gap, V4
actors on props, V5 the three distant "On" Wartoks/scavenger (tc08, tc24): in sight when they appear?
