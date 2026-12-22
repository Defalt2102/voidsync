/**
 * Puts the browser extension's files into dist/companion. The browser packs them for download, see web/src/lib/pack.ts.
 * With `--firefox <folder>`, writes the version for Firefox there instead, ready to be signed.
 */
import { copyFileSync, cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { forFirefox } from '../shared/companion.ts'

const root = join(import.meta.dirname, '..'), from = join(root, 'extension'), manifest = JSON.parse(readFileSync(join(from, 'manifest.json'), 'utf8'))
const folder = process.argv[2] === '--firefox' && process.argv[3]
if (folder) {
  cpSync(from, folder, { recursive: true })
  writeFileSync(join(folder, 'manifest.json'), JSON.stringify(forFirefox(manifest), null, 2))
} else {
  const to = join(root, 'dist/companion'), signed = join(root, 'signed', `companion-${manifest.version}.xpi`)
  cpSync(from, to, { recursive: true })
  writeFileSync(join(to, 'index.json'), JSON.stringify(readdirSync(from).sort()))
  if (existsSync(signed)) copyFileSync(signed, join(to, 'firefox.xpi'))
}
