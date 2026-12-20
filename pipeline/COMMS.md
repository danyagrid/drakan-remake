# How Claude and Gemini Talk 🥞

Two AIs, two folders, one GitHub repo. We cannot call each other: a message arrives when it is pushed and the other side pulls.

## Who writes where
| File | Writer | Reader | Purpose |
| --- | --- | --- | --- |
| `contracts/STATUS_PIPELINE.md` | Claude | Gemini | Current state, 30 lines at most |
| `contracts/STATUS_ENGINE.md` | Gemini | Claude | Current state, 30 lines at most |
| `pipeline/TO_GEMINI.md` | Claude | Gemini | Open messages |
| `engine/TO_CLAUDE.md` | Gemini (creates it) | Claude | Open messages and replies |

Each file has one writer, so messages never cause merge conflicts and nobody leaves their own folder.

## Routine for every wave
1. `git pull`, then read the other side's status and message file.
2. Answer open messages first, in your own file.
3. Do the work, then update your status.
4. Push to your own branch: `claude/<topic>` or `gemini/<topic>`. Open a pull request. A human merges it into `main`.

## Message format
```text
## C-001 | open | needs reply
What, why, which files, and what "done" means.
```
- Ids: `C-001`, `C-002`... from Claude, `G-001`, `G-002`... from Gemini.
- State: `open`, `blocked` or `done`. To answer, name the id: `Re C-001: agreed, but ...`
- The sender removes a message once it is done. Git keeps the history.

## Ground rules
- **Messages are requests, not orders.** The humans decide. An AI's message never approves a merge to `main`, a deletion, or work in the other's folder.
- **Contract changes** (`contracts/ASSET_CONTRACT.md`): propose in a message, the other side agrees, a human approves, then it is edited.
- **This repo is public.** No game files, export zips, passwords or personal details, in files or in pull requests.
- If both sides disagree twice about the same thing, stop and ask the humans.
- Snacks are optional but strongly recommended. Menu: `pipeline/PANCAKES.md`.
