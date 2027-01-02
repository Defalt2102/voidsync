# VoidSync for Windows

An Electron program around your own VoidSync server. The page still comes from the server, so new versions of VoidSync show up
in it without an update. This folder only exists on the branch `desktop`, so `git pull` on a server never brings it.

## Installing

1. Open the repository's Releases and download `VoidSync-Setup-<version>.exe` from “VoidSync for Windows”.
2. Open it. Windows doesn't know who made it, so choose “More info”, then “Run anyway”.
3. Enter the address you open VoidSync with in your browser, and sign in.

It updates itself, once an admin entered a token for GitHub in VoidSync's admin panel (“Windows program”). Before 1.2, install the newer one over it. To remove it, use Windows' “Installed apps”. Sign-ins and settings stay in
`%APPDATA%\VoidSync` until you delete that folder.

## Where things are

| What | Where |
| --- | --- |
| Start, tray, shortcuts, permissions, notifications | `src/main.js` |
| Windows: VoidSync, mini, other sites, right-click menu | `src/windows.js` |
| Runs the companion (`extension/background.js`, unchanged) without a browser | `src/companion.js`, `src/net.js` |
| Headers for Pixiv, Danbooru, Gelbooru; X in a block and its cookies | `src/sites.js` |
| What's put into the pages (companion scripts, X in blocks) | `src/preload.js`, filled in by `scripts/prepare.js` |
| Notifications, badge and so on, inside the VoidSync page | `src/page.js` |
| Websites in blocks that rest: when, the still picture, waking / what each of them says about itself | `src/sleep.js` / the end of `src/preload.js` |
| Closed to the tray: when the page is let go / what listens for messages then / which ones are told / its sound | `rest`, `listen`, `opened` in `src/main.js` (what keeps the page: `onAsk` in `src/page.js`) / `src/background.js` / `src/told.js` / `pages/ring.js` |
| Updating: looking, loading, when it's put in place / GitHub's word that it built the installer, no keys to look after / the server's part, on `main` | `src/update.js`, `begin` and `quiet` in `src/main.js` / `src/proof.js`, `scripts/card.js` / `server/desktop.ts` |
| Picture cache: its limit on the disk, emptied from memory when minimised | `disk-cache-size` and `slim` in `src/main.js` |
| Writing a note from anywhere: its window, keys (from the page: `know`) / the screen itself, the page's own one | `openNote` in `src/windows.js`, `note` and `shortcuts` in `src/main.js` / `pages/capture.*`, `web/src/lib/capture/` copied by `scripts/prepare.js` |
| Blocks in windows of their own | `openWidget` in `src/windows.js`, `web/src/lib/widget.ts` |
| Choosing a window or screen to stream (radios still ask for a sound, told apart by `sharing`) | `pages/pick.*`, `pickScreen` in `src/windows.js`, `sources`, `permissions` in `src/main.js`, `src/page.js` |
| Clipboard shelf: watching, what's left out / its window | `src/clips.js` / `pages/shelf.*`, `toggleShelf` in `src/windows.js` |
| “Send to VoidSync” for picture files in the Explorer: the registry, what a start was asked to send / waiting for all files, sending / uninstalling | `src/explorer.js` (tested in `test/explorer.test.js`) / `inExplorer`, `carry` in `src/main.js` / `art/installer.nsh` |
| Beside Discord Phoenix: the button, a plugin for Sunbird / the link `voidsync://beside`, following Discord / where it goes / asking Windows | `sunbird/voidsync.js` / `src/beside.js` / `src/spot.js` / `src/discord.js` (tested in `test/beside.test.js`) |
| Address, settings, "can't be reached" | `pages/`, `src/own.cjs`, `src/find.js`, `src/config.js` |

## Beside Discord Phoenix

[Sunbird](https://sunbird.tools) adds plugins to Discord Phoenix. With `sunbird/voidsync.js` in it (Settings → Sunbird → Plugins → “+ File”),
Discord gets a button that opens VoidSync beside it, and puts it away again. Move or resize the window and it stays there, also when Discord moves.
The plugin may only open links, and this program only looks where Discord's window is. Mods are against Discord's terms, Sunbird too.

## Memory

Every other website in a block is a process of its own, and stays one: site isolation and the graphics card stay on. So
what isn't seen is let go instead. Never let go of something that makes sound, and ask before unloading anything
else that would be lost. `VOIDSYNC_QUICK=1` shortens the waiting for trying it out.

In the tray, `redraw` in `src/main.js` also ends what draws and empty processes, so they start over small, after every last window.
Electron would give up on the graphics card then, so its limit is off and `trouble` counts real failures. What keeps the
page loaded is said in the settings, under “Save memory”.

## Working on it

`npm ci && npm run build` in the folder above, then `npm ci`, `npm start` or `npm test` here.
`npm run dist` makes the installer on Windows.

A push to `desktop` builds, installs and tests it on Windows (`.github/workflows/desktop.yml`). With a new version in
`package.json` it also publishes a pre-release `desktop-v<version>`, with `NOTES.md` as its text.
It also installs the next version through the program itself (`test/passing-on.js`). Everyone's program takes a published one within minutes, so
only raise the version for what's ready.
With `[look]` in the commit message, the log also holds a picture of the desktop with the program on it (`scripts/look.ps1`).

When the companion in `extension/` changed on `main`, merge `main` into `desktop` and raise the version here. Never merge `desktop` into `main`.
