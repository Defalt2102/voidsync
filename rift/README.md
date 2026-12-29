# VoidSync Rift

A prototype on the branch `shared`: Discord's web version and VoidSync in one window. Installs beside the other programs (`voidsync.rift`).

- `src/main.js`: the window, Discord's page, the button, opening and closing, pictures between the two.
- `src/discord.js`: the CSS that makes room in the server list, and finding that room from outside by its colour. **No script ever runs in Discord's page.** If the CSS stops fitting, the button stands in a strip beside Discord.
- `src/layout.js`: who gets which part. `src/carry.js`: a picture becomes a file and is dropped into Discord like one from the desktop; a picture of Discord's is loaded for VoidSync.
- `pages/rift.*`: the rift, a WebGL shader over a picture of Discord. `button`, `edge`, `drop`: small pages of the program.
- The window has no bar of its own: `pages/bar.*` are its buttons, `BAR_CSS` makes room for them in Discord's, and `MARK_CSS` shows for a moment whether that worked.
- Memory: VoidSync's page is only loaded while it's open and 90 s after (`rest` in `src/main.js`), in between `desktop/src/background.js` listens for messages. The program's own pages share one process. `REST=1 MEMORY=1 node --test test/rest.test.js` measures.
- Everything else comes from `desktop/`, copied by `scripts/prepare.js`. In `desktop/src/windows.js` this branch adds `on.link` and `adopt`.

`npm start` runs it, `npm test` uses it with `test/discord.html` in Discord's place (`SHOTS=folder` for pictures, `STOPS=1` to stop the rift on the way for them). `--discord=http://localhost:…` only takes this computer. The workflow `shared.yml` builds, installs and tests it on Windows; `[look]` in a commit message prints the pictures into the log.
