/**
 * Profile pictures of people whose messages go to Discord. Discord wants an address it can load them from, and this server may only be reachable at home.
 * So the picture becomes an emoji of the application itself: up to 2,000 of them, in no server's list, and Discord hands them out. Old ones are deleted.
 */
import { readFile } from 'node:fs/promises'
import type { DB } from './db.ts'
import type { Line } from './gateway.ts'
import { face } from './previews.ts'
import type { User } from '../shared/types.ts'

const MOST = 256 * 1024
export function faces(db: DB, line: Line, pathOf: (id: string) => string) {
  db.exec('CREATE TABLE IF NOT EXISTS discord_faces (file TEXT PRIMARY KEY, emoji TEXT NOT NULL)')
  const making = new Map<string, Promise<string | null>>(), failed = new Map<string, number>()
  async function make(file: string): Promise<string | null> {
    try {
      const type = (db.prepare('SELECT type FROM files WHERE id = ?').get(file) as any)?.type as string | undefined
      if (!type || !line.app) return null
      const small = await face(pathOf(file)), data = small ?? await readFile(pathOf(file))
      if (data.length > MOST) throw new Error('too large')
      const got = await line.ask('POST', `/applications/${line.app}/emojis`, { name: `vs_${file.slice(0, 24)}`, image: `data:${small ? 'image/png' : type};base64,${data.toString('base64')}` })
      if (!got?.id) throw new Error('no id')
      db.prepare('INSERT OR REPLACE INTO discord_faces VALUES (?, ?)').run(file, String(got.id))
      void sweep()
      return String(got.id)
    } catch { failed.set(file, Date.now()); return null }
  }
  /** Those nobody wears anymore. Messages on Discord keep a copy of their own. */
  async function sweep() {
    if (line.app) for (const { file, emoji } of db.prepare('SELECT * FROM discord_faces WHERE file NOT IN (SELECT avatar FROM users WHERE avatar IS NOT NULL)').all() as any[]) {
      const gone = await line.ask('DELETE', `/applications/${line.app}/emojis/${emoji}`).then(() => true, e => e?.code === 10014)
      if (gone) db.prepare('DELETE FROM discord_faces WHERE file = ?').run(file)
    }
  }
  /** An address Discord can show, or undefined. Then the message comes with VoidSync's own picture. */
  async function of(u: Pick<User, 'avatar'>): Promise<string | undefined> {
    const file = u.avatar?.match(/^\/api\/files\/([0-9a-f]{32})$/)?.[1]
    if (!file) return
    let id = (db.prepare('SELECT emoji FROM discord_faces WHERE file = ?').get(file) as any)?.emoji as string | null | undefined
    if (!id && Date.now() - (failed.get(file) ?? 0) > 3600_000) {
      if (!making.has(file)) making.set(file, make(file).finally(() => making.delete(file)))
      id = await making.get(file)
    }
    return id ? `https://cdn.discordapp.com/emojis/${id}.png?size=128` : undefined
  }
  return { of, sweep }
}
