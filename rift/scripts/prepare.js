/** Takes over the parts of the Windows program in `desktop/` as they are, so there's one of each. */
import { execFileSync } from 'node:child_process'
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const here = join(import.meta.dirname, '..'), from = join(here, '..', 'desktop'), to = join(here, 'built', 'desktop')
execFileSync(process.execPath, [join(from, 'scripts', 'prepare.js')], { stdio: 'inherit' })
rmSync(join(here, 'built'), { recursive: true, force: true })
for (const part of ['src', 'pages', 'art', 'built']) cpSync(join(from, part), join(to, part), { recursive: true })
// VoidSync's page gets what it has there, and a little for carrying pictures.
writeFileSync(join(to, 'built', 'rift.cjs'), `${readFileSync(join(to, 'built', 'preload.cjs'), 'utf8')}\n${readFileSync(join(here, 'src', 'tear.js'), 'utf8')}\n${readFileSync(join(here, 'src', 'preload.js'), 'utf8')}`)
