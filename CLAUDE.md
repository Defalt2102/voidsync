# VoidSync: where things are

Read only the files for the part you're changing. UI text is English, plain and sentence case.

| To change | Read |
| --- | --- |
| One block | `web/src/blocks/<type>.tsx` (exports `View`, `Settings`) and its `.css`. Chat's parts are in `blocks/chat/`. |
| Block names, sizes, defaults | `web/src/blocks/meta.ts` |
| One source | `server/sources/<name>.ts` |
| Feed parameters, poll intervals | `server/sources/index.ts` |
| Dragging, resizing, spawn and void animations | `web/src/components/BlockFrame.tsx` |
| Camera, tidy, board sync | `web/src/state/board.ts` |
| Block menu, dragging out of it | `web/src/components/VoidDock.tsx` |
| Dotted background, ripples | `web/src/lib/dots.ts` |
| Sign-in screen and its sky | `web/src/components/AuthScreen.tsx`, `web/src/lib/starfield.ts` |
| Scroll wheel zoom | `web/src/lib/wheelZoom.ts` |
| Pan, pinch, empty state | `web/src/components/Canvas.tsx` |
| Colours, buttons, inputs | `web/src/styles/base.css` |
| Friends, chats (server / client) | `server/social.ts` / `web/src/state/social.ts` |
| Message box, uploads, GIF picker | `web/src/blocks/chat/Composer.tsx`, `GifPicker.tsx`, `web/src/lib/upload.ts`, `klipy.ts` |
| Stored files, avatars / favourite GIFs | `server/files.ts` / `server/gifs.ts` |
| Discord linking | `server/discord.ts`, `web/src/components/Accounts.tsx` |
| What others see of a user | `server/users.ts` |
| Accounts, cookies | `server/auth.ts`, `web/src/state/session.ts` |

**New block:** add the type to `shared/types.ts` and `server/board.ts`, an entry in `blocks/meta.ts` and `blocks/registry.ts`, and one file in `blocks/`.
**New source:** add the kind to `FeedKind`, a module in `server/sources/`, and an entry in `sources/index.ts`. Live updates then work by themselves.

## Rules

- Everything is live. A write goes over HTTP, then `hub.send` tells the user's other tabs (`ServerEvent` in `shared/types.ts`). Never add a refresh button.
- `server/watcher.ts` polls each distinct feed once for all viewers and pushes changes. Blocks use `useFeed`, which subscribes.
- The camera and drags write to the DOM directly, not through React state.
- The server runs TypeScript without a build step: no enums, no parameter properties, `.ts` in imports, `import type` for types.
- KLIPY is called from the browser only, never through the server or a cache. Its terms require it.
- The server never fetches an address supplied by a user, except images on `i.pximg.net` and `cdn.donmai.us` (`server/sources/image.ts`).

Check with `npm run typecheck`, `npm test`, `npm run build`. `npm run demo` runs without outside sources.

## Releasing

The version in `package.json` decides. Run `npm version patch|minor|major --no-git-tag-version`, add a `## <version>` section at the top of `CHANGELOG.md`, and push to `main`. `.github/workflows/release.yml` runs the checks, then tags and publishes. A push without a new version only runs the checks.
