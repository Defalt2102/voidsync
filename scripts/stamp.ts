/** Gives every build a mark of its own. The page carries it, and `dist/release.json` tells the server and old pages what the newest is. */
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import type { ReleaseInfo } from '../shared/types.ts'
import { parseNotes, tagsOf } from '../web/src/lib/notes.ts'

export function stamp(version: string, companion: string): Plugin {
  const build = Date.now().toString(36)
  return {
    name: 'stamp',
    config: (_c, { command }) => ({ define: { __BUILD__: JSON.stringify(command === 'build' ? build : 'dev') } }),
    generateBundle() {
      const news = parseNotes(readFileSync('CHANGELOG.md', 'utf8')).slice(0, 12).map(r => ({ version: r.version, topics: tagsOf(r) }))
      this.emitFile({ type: 'asset', fileName: 'release.json', source: JSON.stringify({ version, build, companion, news } satisfies ReleaseInfo) })
    },
  }
}
