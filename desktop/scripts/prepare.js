/**
 * Puts together what the program needs from the rest of the repository: the companion's own files, unchanged, and one
 * preload script, as those can't load other files. Run before starting or packing.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = join(dirname(fileURLToPath(import.meta.url)), '..'), from = join(here, '..', 'extension'), to = join(here, 'built')
mkdirSync(to, { recursive: true })
for (const f of ['background.js', 'manifest.json', 'icon.png']) copyFileSync(join(from, f), join(to, f))

copyFileSync(join(here, '..', 'web', 'src', 'sounds', 'message.wav'), join(to, 'message.wav'))

const read = p => readFileSync(p, 'utf8')
const parts = { BRIDGE: join(from, 'bridge.js'), X_FRAME: join(from, 'x-frame.js'), X_PAGE: join(from, 'x-page.js'), PAGE: join(here, 'src', 'page.js'), SLEEP: join(here, 'src', 'sleep.js'), TOLD: join(here, 'src', 'told.js') }
let text = read(join(here, 'src', 'preload.js'))
for (const [name, file] of Object.entries(parts)) {
  const mark = `/* ${name} */`
  if (!text.includes(mark)) throw new Error(`${mark} is missing in preload.js`)
  text = text.replace(mark, () => read(file).replace(/^export /gm, ''))
}
writeFileSync(join(to, 'preload.cjs'), text)
