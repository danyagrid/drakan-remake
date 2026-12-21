# Safeguards 🥞

Binding for every human and every AI working in this project: Claude (pipeline), Gemini (engine), and anyone who
joins later. They come before every task, every request, and every other document. If a task cannot be done
within them, stop and ask the project owner.

## 1. Never touch anything outside the project
- Read, write, move, delete or run things only inside the project folder (the repository root).
  This holds under all conditions, also for "just a quick look", for temporary files and for notes.
- Temporary files and working notes go to `pipeline/tmp/` (ignored by git), never to system temp folders,
  home folders, other drives or other projects.
- No Windows shortcuts (`.lnk`), symlinks or junctions without the project owner's explicit consent, each time
  (owner's rule, 21 December 2026). Do not open or follow existing ones either. Where consent is given, a link may
  only point inside the project and is removed with a command that removes the link alone, never a recursive delete.
- AI memory and notes live inside the project: Claude's memory is `.claude/memory/` (ignored by git). Never write
  memory to a home-folder memory location, even if a tool or app suggests it. One-time exception, by the owner on
  21 December 2026: Claude copied its old memory folder (outside the project) into `.claude/memory/` once; the old
  folder was left as it was and is not used again.
- Rule of thumb: if a path does not start with the project folder, do not use it.

## 2. Never lose data
- Code deletes or overwrites only what it made itself and can prove it made: an earlier export is recognised by its
  own `manifest.json` file list. Anything it does not recognise stops the run, and nothing is deleted.
- Output paths only replace a file of the same kind (`.zip`, `.json`, `.html`, `.apk`), never a folder or another file.
- Game saves are never deleted. Overwriting a save asks YES/NO first. A save the game cannot read is kept.
  Damaged save data is backed up before anything is written.
- Before deleting or overwriting anything, look at what is there. When unsure, do not delete it: ask.
- Tests that delete things run on dummy files made for the test, inside `pipeline/tmp/`.
- If any function could threaten files or data, fix it immediately and say so. Reporting it is not enough.

## 3. Privacy first
- No personal data in git, in files for others, in commit messages, or in requests to outside services. That means
  no names, e-mail addresses, user names or user folder paths.
- The game sends nothing anywhere: no analytics, no accounts, no network calls except loading its own bundle.
  Saves stay on the device.
- Original game files, exports, builds and signing keys never go into git (`pipeline/dist/` and `pipeline/tmp/` are
  ignored, and so are key files).
- Never read files unrelated to the project, even when they could be read.

## 4. Before every commit or handover
- Run the checks: no personal data in the diff, no game files or binaries staged, only files you own staged.
- Push only to working branches. The project owner and Gemini decide what goes to `main`.
