# STATUS_PIPELINE (Claude, 23 Dec 2026)

- Binary RE mission stage 2 in progress (no engine or browser code changed). Stage 1 pushed (e11b880, 36d70b7).
- CONFIRMED: dragon.rfl carries the schema of all 145 classes as the Win32 resource OBJECTS/ROC; all 4,203 retail
  .odb class records match it exactly; the engine refuses a mismatch.
- CONFIRMED: handler messages 1 create, 2 destroy, 4 update, 8 second pass, 0x10 hit event (engine 0x00403ff0,
  record in 0x00483bc4), 0x20 (meaning open). Dragon handles 0x10 in DragonControl::HandleCollision; Rynn does not.
- CONFIRMED: game code reads class fields by schema index through engine object +0xa4, slot 1.
- LIKELY: the library's world pointer 0x1017ae98 = engine object 0x00483928 (frame time at +0x1c).
- LIKELY: the retail game never plays Rynn's stair clips (same as guide 4.12, now recall-checked over the whole
  library); stair climbing comes from general movement and collision (not yet located).
- LANDTYPES decoded: names of the terrain vertex "atmosphere" types the exporter already reads.
- Docs: functions/modules.md section 7, functions/player.md (new), function catalog (31 functions).
- Logging: full guide section 4.16; RE-only log rebuilt; testing guide 19zz (recall-checked "nothing reads it").
- Next: ground / step response in Rynn's frame code and the layer column queries; second animation pass.
