# VoidSync

A live dashboard: Node server without a build step in `server/`, React in `web/src/`, `shared/` for both, `sources/` for feeds. UI text is English, plain and sentence case.

**Replies to the owner:** what changed and what to know, five lines at most. Always say what failed, what's left out and what they have to decide, even if that takes more.

## Finding things

`docs/map/` says for every feature which files it lives in. Don't read it whole: `grep -ih "radio" docs/map/*.md` gives the rows that matter. Read only the files for the part you're changing.

| Area | Map |
| --- | --- |
| Application mode | `app-mode.md` |
| Canvas, boards, groups, arrows | `canvas.md` |
| Chats, pings, stickers | `chat.md` |
| Accounts, profiles, friends, admins, Discord | `people.md` |
| Sources, feeds, posts, the viewer | `sources.md` |
| Pictures, files, the collection, galleries | `pictures.md` |
| Watchrooms, radio, user streams | `together.md` |
| Every other block | `blocks.md` |
| Companion, app, notifications, updates, tours, guests | `platform.md` |
| Themes, colours, light mode, the dev suite | `looks.md` |
| The Windows program (Electron), on the branch `desktop` only: never merge it into `main` | `desktop/README.md` says where things are, `.github/workflows/desktop.yml` builds it |

How to add a block, a source or something an arrow does stands at the top of `blocks.md`, `sources.md` and `canvas.md`. Something new gets a row there, one line.

## Commands

- `npm run check`: types, build, all tests and the browser checks at once. Only says more about what failed.
- `npm run check -- media groups`: just those browser checks (`--list` names them, `--shots` keeps pictures).
- `npm run release -- patch|minor|major|none "Commit message"`: checks, version, commit, push to `main`, waits for the workflow. Read `docs/releasing.md` first, also for how patch notes are written: small things go as a line under `## Next` in `CHANGELOG.md`.
- `npm run demo`: runs without outside sources.

A new part of the interface gets a check in `test/browser/`. `media.mjs` is a good one to start from, `lib.mjs` has the helpers.

## Rules

**How it behaves**
- Everything is live. A write goes over HTTP, then `hub.send` tells the other tabs (`ServerEvent` in `shared/types.ts`). Never a refresh button.
- Everything happens inside VoidSync: in a block or the viewer, else in a small window with `openWindow`. Never a new tab (`lib/inside.ts` catches `target="_blank"`).
- About 50 people use it at once. A change to one person or chat must not make everyone load lists again: send what changed, or `{ t: 'social', only: 'chats' }`. Long lists need a search (`MANY`).
- Avoid changes that need a new companion version or a new `.env` setting: each is work for every user or the owner. If there's no way around it, say why in the release notes, and keep older companions and `.env` files working.

**Where things run**
- Feeds load from the user's own browser and IP. The server does accounts, boards, chat and friends, and loads feeds only for `DEMO`, `SERVER_FEEDS=1`, or through `/api/relay` for people Danbooru or Pixiv is blocked for (`reach` in `lib/relay.ts` tries directly first) and for pictures in chats where there's no companion (`sent` in `lib/remoteImage.ts`). The relay never gets a key, cookie or sign-in.
- **The server never fetches an address supplied by a user.** The few exceptions are fixed: read `docs/outside.md` before adding any request to it.
- Bot tokens and those for GitHub stay in the database and never reach a browser.
- The companion reads fixed addresses only, and never hands cookies to a page or holds a password: read the top of `docs/map/platform.md` before changing it.
- KLIPY is called from the browser only, never through the server or a cache. Its terms require it.
- Danbooru answers 403 to pictures inside other sites. Only the companion can help, so `useWalled` (`remoteImage.ts`) explains instead of showing holes.

**Code**
- The server runs TypeScript directly: no enums, no parameter properties, `.ts` in imports, `import type` for types.
- `sources/` runs in browsers too: no Node modules, no `process.env`. Keys come from `sources/keys.ts`.
- `sources/watcher.ts` polls each feed once and pushes changes. Blocks use `useFeed`.
- All CSS ends up in one file: start selectors with the part's own outermost class. Sizes and corners in plain `px`, the build makes them follow what people chose.
- The camera and drags write to the DOM directly, not through React state.
- A group is a block of type `group`, drawn by `Mat.tsx`; blocks on it carry its id in `group`. Focus only changes where blocks are shown (`focus.rects`) and is never saved.
