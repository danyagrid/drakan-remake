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
- CONFIRMED: terrain height = one shared query (0x100021d0 / 0x10002680, 92 callers); its memory layout matches
  the exporter's .lvl terrain reading. Rynn's ground (0x1005b310) is read at her origin height; feet > 110 wu above
  ground = air state. LIKELY: terrain step-up limit = her feet-to-origin height. Model stairs: engine side, open.
- Docs: functions/modules.md section 7, functions/player.md, functions/world.md (new), catalog (35 functions).
- Logging: guide sections 4.16 and 4.17; RE-only log rebuilt; testing guide 19zz (recall-checked "nothing reads it").
- Next: model (polygon) collision response; where 0x1005b310 writes her height back; second animation pass.
