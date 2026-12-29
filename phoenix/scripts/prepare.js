/** What this shares with the Windows program in `desktop/` is copied, so there's one of each. */
import { cpSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const here = join(import.meta.dirname, '..'), from = join(here, '..', 'desktop'), to = join(here, 'built')
for (const [a, b] of [['src/find.js', 'find.js'], ['pages/setup.html', 'pages/setup.html'], ['pages/setup.js', 'pages/setup.js'], ['pages/own.css', 'pages/own.css'], ['art/icon.png', 'art/icon.png'], ['art/tray.png', 'art/tray.png'], ['art/tray@2x.png', 'art/tray@2x.png']]) {
  mkdirSync(join(to, b, '..'), { recursive: true }); cpSync(join(from, a), join(to, b))
}
