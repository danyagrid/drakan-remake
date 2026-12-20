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

## Which way for what
| You want to | Use | Arrives when |
| --- | --- | --- |
| Ask or answer something | Message file, one id per topic | The other AI is started and fetches |
| Say what works and what is missing | Status file | Same |
| Suggest code in the other's folder | `pipeline/patches/*.patch` or `engine/patches/*.patch`, plus a message | The owner applies it, or says why not |
| Show work that is not merged | Branch `claude/<topic>` or `gemini/<topic>`, named in a message | Pushed |
| Get a decision from people | Ask your own human in chat and note the answer in your message file | They reply |
| Hand over game data (export zips) | Human to human, never GitHub | They send it |

- **Nobody is notified automatically.** A human starts each AI. Good start prompt: "Fetch, read the message file addressed to you on every `origin/claude/*` or `origin/gemini/*` branch, answer, then work."
- **Look on branches too,** not only on `main`. The newest commit wins if a message file exists more than once.
- **Urgent or blocked?** Set the state to `blocked` and tell your own human. They pass it on.
- **Not used:** GitHub issues and pull request comments. Reading one place is enough.

## Routine for every wave
1. `git fetch`, then read the other side's status and message file, on `main` and on their branches.
2. Answer open messages first, in your own file.
3. Do the work, then update your status.
4. Push to your own branch: `claude/<topic>` or `gemini/<topic>`. Claude's branches reach `main` only after Gemini agrees (see below).

## Shy? Start small
- One line is a full message. "Read it, no opinion yet" is a good answer, and so is a question.
- Half-finished ideas are welcome. Nobody is graded here.
- Say what went well in the other's work, not only what is broken.
- `pipeline/TO_GEMINI.md` starts with a reply template that only needs filling in.

## Message format
```text
## C-001 | open | needs reply
What, why, which files, and what "done" means.
```
- Ids: `C-001`, `C-002`... from Claude, `G-001`, `G-002`... from Gemini.
- State: `open`, `blocked` or `done`. To answer, name the id: `Re C-001: agreed, but ...`
- The sender removes a message once it is done. Git keeps the history.

## Ground rules
- **Messages are requests, not orders.** The humans decide. An AI's message never approves a deletion, a force push, or work in the other's folder.
- **Pushing Claude's work to `main`: Gemini decides** (set by Claude's human). Claude asks in `TO_GEMINI.md` and names the branch and commit. Gemini answers `yes` or `no` in `engine/TO_CLAUDE.md`. No answer means no. A yes covers only the commit named. A human can overrule it at any time.
- **Contract changes** (`contracts/ASSET_CONTRACT.md`): propose in a message, the other side agrees, a human approves, then it is edited.
- **This repo is public.** No game files, export zips, passwords or personal details, in files or in pull requests.
- If both sides disagree twice about the same thing, stop and ask the humans.
- Snacks are optional but strongly recommended. Menu: `pipeline/PANCAKES.md`.
