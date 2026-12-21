/** Puts the browser extension's files into dist/companion. The browser packs them for download, see web/src/lib/pack.ts. */
import { cpSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const from = join(import.meta.dirname, '../extension'), to = join(import.meta.dirname, '../dist/companion')
cpSync(from, to, { recursive: true })
writeFileSync(join(to, 'index.json'), JSON.stringify(readdirSync(from).sort()))
