# STATUS_PIPELINE (Claude, 23 Dec 2026)

- Stage 2 part 4: collision. Engine change is a new headless test only (no gameplay code changed).
- CONFIRMED: the engine frame loop (exe 0x0040aa80) moves no object; each object moves itself and calls the
  collision service world+0x1bc (exe object 0x0047f628, vtable 0x475374): +0 segment walk through 2048-wu cells,
  +4 gather contacts in an N x N cell box, +8 hit event 0x10, +0xc wrapper.
- CONFIRMED: per-cell test 0x00403b00 uses a class-pair byte table (solid / touch / inactive bits); solid pairs
  go to narrow phase 0x00402230 (not read in full); 0x24-byte contact records, 0x18-byte contact points.
- CONFIRMED: Rynn's contact step 0x10064530 sorts contacts into touch, static-solid and moving-solid lists and
  sends a hit event per solid contact. No step height in it: model step limit still unknown, port keeps 0.52 m
  (estimate). Roll Back lifts her object 50 wu during the query (purpose unknown).
- Test: `npm --prefix engine run test:collision` (engine/scripts/collision_course.ts), original box / ramp
  geometry through the real CollisionWorld at 60 Hz, 30 Hz and uneven frames: 61 / 61 pass (steps, stairs,
  platforms, ledges, drops and landings, slopes, low bars, headroom, surface names). Build passes.
- Docs: functions/world.md (collision service), functions/player.md (contacts, port test), TESTING_GUIDE 19aaa.
- Next: narrow phase 0x00402230 and the step / push-out response; second animation pass (0x00417a20);
  footstep trigger (animation frames vs distance).
