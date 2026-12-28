/** Leaves a compressed copy (.br and .gz) beside every file of the build that gets smaller by it. The server sends those, see server/packed.ts. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'
import type { Plugin } from 'vite'

const br = promisify(brotliCompress), gz = promisify(gzip)
export function squeeze(): Plugin {
  let out = ''
  return {
    name: 'squeeze', apply: 'build',
    configResolved(c) { out = join(c.root, c.build.outDir) },
    async closeBundle() {
      const files = readdirSync(join(out, 'assets')).filter(f => /\.(js|css|svg|wav)$/.test(f)).map(f => join(out, 'assets', f))
      await Promise.all(files.map(async f => {
        const data = readFileSync(f)
        if (data.length < 1000) return
        const [b, g] = await Promise.all([br(data, { params: { [constants.BROTLI_PARAM_SIZE_HINT]: data.length } }), gz(data, { level: 9 })])
        if (b.length < data.length * 0.95) writeFileSync(`${f}.br`, b)
        if (g.length < data.length * 0.95) writeFileSync(`${f}.gz`, g)
      }))
    },
  }
}
