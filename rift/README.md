# VoidSync Rift

A prototype on the branch `shared`: Discord's web version and VoidSync in one window. Installs beside the other programs (`voidsync.rift`).

- `src/main.js`: the window, Discord's page, the button, opening and closing, pictures between the two.
- `src/discord.js`: the CSS that makes room in the server list, and finding that room from outside by its colour. **No script ever runs in Discord's page.** If the CSS stops fitting, the button stands in a strip beside Discord.
- `src/layout.js`: who gets which part. `src/carry.js`: a picture becomes a file and is dropped into Discord like one from the desktop; a picture of Discord's is loaded for VoidSync.
- `pages/effects.js`: the rift, the black hole, the supernova, the constellation, the sunrise and the meteor shower, WebGL shaders over a picture of Discord. `pages/rift.*` plays the chosen one (`effect` in the settings). Holding the button for three seconds opens `pages/choose.*` (`choose` in `src/main.js`), which draws its small pictures with the same shaders. A new one is an entry in `EFFECTS` there and in `src/main.js`. `REST=1 node --test test/choose.test.js` checks it.
- `button`, `edge`, `drop`: small pages of the program.
- The window has no bar of its own: `pages/bar.*` are its buttons, `BAR_CSS` makes room for them in Discord's, and `MARK_CSS` shows for a moment whether that worked.
- Memory: VoidSync's page is only loaded while it's open and 10 s after (`rest` in `src/main.js`), in between `desktop/src/background.js` listens for messages. The program's own pages share one process. `REST=1 MEMORY=1 node --test test/rest.test.js` measures.
- The window for a note has a session of its own (`win.on.note`): a page that shares its process with solid ones turns solid and white. `REST=1 node --test test/note.test.js` looks for it on Windows
- Music and watchrooms: `floatOut` and `floatIn` in `src/main.js` move their blocks into the desktop program's small windows (`openWidget`) and back. `desktop/src/page.js` says which blocks (`pop`, `tuned`), `src/tear.js` draws the edge once per size, `src/frame.js` has the look. `REST=1 node --test test/float.test.js` checks it
- Where Discord's column ends: `SIDE_CSS` puts three tiny spots there that `findEnd` reads; without them `findSide` looks for the faint edge.
- `turned` (a right click on the button, `press` in `src/main.js`, or the tray menu): VoidSync is a column on the right with 40 % of the width, and Discord gets narrower while it's open.
- Updates: `watchUpdates` in `src/main.js`, the rest is `desktop/src/update.js` with `of: 'rift'`. A new version in `package.json` is released as `rift-v<version>` with `NOTES.md` once the workflow's tests pass; the server (`server/desktop.ts`) hands it out. It's never put in place while Rift runs, because of calls. `test/passing-on.js` tries it on Windows.
- Linux: `src/linux.js` has what differs. It always uses X11, also inside Wayland, where a program can't know where the mouse is. The AppImage replaces itself (`rift-linux` in `desktop/src/update.js` and `server/desktop.ts`), the .deb doesn't. Without a sandbox it refuses to start. `HANDS=1` lets the tests use a real mouse there (`xdotool` and a window manager), `npm run dist:linux` builds both.
- Everything else comes from `desktop/`, copied by `scripts/prepare.js`. In `desktop/src/windows.js` this branch adds `on.link` and `adopt`.

`npm start` runs it, `npm test` uses it with `test/discord.html` in Discord's place (`SCALE=1.25` for a Windows scaling, `SHOTS=folder` for pictures, `STOPS=1` to stop the rift on the way for them). `--discord=http://localhost:…` only takes this computer. The workflow `shared.yml` builds, installs and tests it on Windows and Ubuntu; `[look]` in a commit message prints the pictures into the log.
