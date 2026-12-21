# Scene checker

Plays a scene chain frame by frame in the running game and flags motion bugs: late or missing actors, frozen poses,
jitter, whole-body swing, root and body snaps, sunk or floating actors, objects moving while their carrier stands still,
end positions and duplicates. It reads the game only and writes nothing.

1. Serve a bundle with cheats: `python pipeline/drakan.py serve --bundle <bundle> --cheats`.
2. Copy `probe.js` into the bundle folder (it is served under `/export/`), e.g. as `zz_probe.js`; remove it afterwards.
3. In the game page console: `eval(await (await fetch('/export/zz_probe.js')).text())`, then
   `await __sceneCheck('<level>', '<first scene id>')`; full flags are in `window.__sceneCheckResult`.
4. Look at the flagged moments on screen (freeze the scene at that time, screenshot), then note real bugs in
   `pipeline/PLANS_AND_FIXES.md`.

Known limits: thresholds are rough; the ground ray starts at head height, so actors under low roofs can still read as
sunk; replaying a scene in the same session can leave kept actors and show a false duplicate.
