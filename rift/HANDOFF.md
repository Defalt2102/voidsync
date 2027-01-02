# Handoff, December 31, 2026

For whoever continues VoidSync Rift. Delete this file once it's taken over. How Rift works is in `README.md` beside it, what changed for people in `NOTES.md`.

## Where things stand

| What | Where | State |
| --- | --- | --- |
| Rift 0.10.0 | `shared` | Saves work, see “Saving work” in `README.md`. Needs VoidSync 1.99.5 for the calm black hole. Not measured with the real Discord or a graphics card yet: that's what “Copy a resource report” in the tray menu is for |
| Rift 0.8.0 | `shared` | Released as `rift-v0.8.0`. New: the sound bar while you stream on Discord, and Join from a `/watch` card opens in Rift |
| VoidSync 1.96.3 | `main`, `d2baa78` | Released. It brings the fix for the X sign-in. `/watch` came with 1.96.0 |

## The X sign-in

The owner's words: "x block isnt taking my login on the rift app", "i am logging in with the native x login, but after i login in the companion popup my login does not get saved".

- **Cause:** not Rift. X does save the sign-in. Since 1.93.13 (`942db8c`), `web/src/state/x.ts` loads with the first block that needs it, after the companion said hello. It only listened for changes, so it never asked, and the block kept saying "Showing X here takes the VoidSync companion". Browsers with the companion have it too.
- **Fix:** one `void check()` at the end of `web/src/state/x.ts`, with the check `test/browser/x-sign-in.mjs`, a line in `CHANGELOG.md` and one in `docs/map/sources.md`. Rift, the companion and the server need no update.
- **Tested:** the browser check fails without the fix and passes with it, on 1.96.2. In Rift on Linux, `test/x.test.js` signs in at a stand-in for x.com: X shows in the block, also with VoidSync closed during the sign-in, and again after a restart.
- **Not tested:** a real X account, and Rift on Windows. Passkeys can't work in Rift, as they're turned off for Discord's sign-in.
- **On `shared`:** the same line in this branch's older copy of `x.ts`, the test, and a line for it in the Linux part of `shared.yml`. Pushed with `[skip ci]`, so that line runs for the first time with the next push.
- **Released** with 1.96.3 on the owner's word. A server on 1.96.2 or older still has the bug.

## Open for the owner

1. Try X in Rift with their own account, on 1.96.3.
2. Try `/watch` and its Join button once on real Discord. Not known to have been done: whether the command shows up and whether Join leads to the right address wasn't tested here. The server takes the address from the redirect addresses of the Discord application, else `PUBLIC_URL`.
3. Rift with a real webcam, microphone and graphics card is untested too. The sound was measured on a real Windows with a virtual cable only.

## What the owner decided

- "Push only to "shared", nothing to main", said about Rift. Releases on `main` were approved one by one: User Streams, `/watch`, then the X fix.
- "Neither can reach the other, and Discord's page gets no access to the program." On Discord's page: "only add a little CSS", "Never read messages or the token, click anything or call Discord's API", and it must still work if the CSS stops fitting.
- Outside links open in the browser. A Discord call keeps running while VoidSync is open.
- Discord's own streaming button stays Discord's: the window for choosing looks like Discord there, and like VoidSync in VoidSync.
- VoidSync unloads 10 seconds after closing, shared boards too: "nothing of voidsync should be loaded and using resources". Music and watchrooms go on in small windows. The note closes at once, and its process goes 3 seconds later.
- About 1.4 GB of memory with Discord: "Leave it".
- For Genesis, "no need for tests, i will test". Screenshots were allowed again later.
- Promised with the ideas below: what happens in Discord's channels goes through the bot, adult art stays out of channels, nothing heavy in the background, no other Discord Activity, nothing that acts as a person on Discord.

## How to work on it

- `/home/user/voidsync` was on `shared`, with a worktree of `main` beside it (`git worktree add ../voidsync-web main`). The server in `shared` is old (1.93.15). `SERVER=../voidsync-web` runs Rift's tests against the other folder, which needs `npm ci` and `npm run build`.
- **Tests:** `cd rift && npm run prepare-app`, then `REST=1 SHOTS=folder xvfb-run -a -s "-screen 0 1400x900x24" node --test --test-name-pattern="…" test/<file>.test.js`. `test/x.test.js` and `test/float.test.js` show how to stand in for a site with https.
- **Releasing Rift:** a new version in `package.json` and in both places of `package-lock.json`, new points at the top of `NOTES.md`, push to `shared`. `shared.yml` tests on Windows and Linux for about 40 minutes, then publishes `rift-v<version>`. In the commit message, `[look]` puts pictures into the logs, `[rift]` those of the rift, `[sound]` adds the job with the virtual cable, `[only sound]` runs nothing else and releases nothing.
- **Releasing VoidSync:** `npm run release` needs `NODE_PATH=$(npm root -g)` for Playwright here. An edition needs at least three tags of up to 20 characters.
- **Traps:** a see-through page turns solid white on Windows if it shares its process with a solid one, so give it a partition of its own. In tests, a click that closes its own page hangs unless it's in a `setTimeout`. `--use-fake-ui-for-media-stream` skips the question what to share.
- State under `web/src/state/` that loads late has to look once by itself, not only `subscribe`. The others were checked on 1.96.2: only `x.ts` had this.
- Other branches: `phoenix` was abandoned by the owner. `test-genesis` was for trying Genesis, which has been in `shared` since.

## The 40 ideas

The owner chose 1 and 23, both are released. The numbers are the ones they know. Nothing else is approved.

- **Streaming and calls:** ~~1 sound bar while live~~, 2 webcam in the corner of the screen, 3 a key keeps the last 30 seconds, 4 friends see you stream on Discord, 5 the radio gets quieter while Discord makes sound, 6 soundboard block, 7 invite people in your voice channel to a watchroom
- **Dragging and pictures:** 8 drop a picture on the button and folders, chats and boards fan out, 9 drawer with stickers, GIFs and saved art beside Discord, 10 a link for files too big for Discord, 11 links dropped on the button go to radio, watchroom or watchlist, 12 snip and draw, 13 who drew this, 14 board as a picture, 15 shrink clips to Discord's limit
- **Look and feel:** 16 a tint of your theme on Discord, 17 a Discord theme for VoidSync, 18 notes tear in through the rift, 19 saved layouts, 20 rest the mouse on the button to peek at unread chats, 21 one quiet switch for both, 22 pings and short chats over games
- **In Discord channels:** ~~23 /watch~~, 24 stream card, 25 radio card, 26 movie night planner, 27 shared events, 28 new episode posts, 29 free games and daily resets, 30 birthday wishes, 31 one poll in both places, 32 /remind, 33 /note, 34 /suggest
- **Playing and sharing:** 35 daily character, 36 doodle prompt, 37 channel as a gallery, 38 week in review
- **Getting people in:** 39 one-click entry, 40 roles open doors

My picks were 1, 23 and 9.

## The owner's rules for all projects

They asked for this in the `CLAUDE.md` for all projects. It was only in the old session's container, in `~/.claude/CLAUDE.md`, so a new one may not have it:

> # Compact Instructions
>
> When compacting, maximize information density while
> preserving everything necessary to continue execution.
>
> ALWAYS PRESERVE:
> - Original objective and acceptance criteria
> - Explicit user instructions and constraints
> - Architectural decisions and their rationale
> - Modified file paths and relevant function names
> - Current implementation state
> - Unresolved errors and blockers
> - Failed approaches and why they failed
> - Test results and outstanding verification
> - Pending tasks in priority order
> - Exact next action
>
> DISCARD:
> - Conversational filler
> - Redundant explanations
> - Superseded implementation details
> - Raw terminal output and verbose logs
> - Code recoverable from files on disk
> - Repeated file contents
> - Irrelevant exploration
>
> COMPRESSION RULES:
> - Prefer structured bullets over prose.
> - Reference files instead of reproducing code.
> - Merge duplicate information.
> - Preserve exact technical identifiers.
> - Retain only actionable historical information.
> - Never sacrifice correctness for compression.
