/** After an update of the server, pages that were open all along are still the old ones. An admin asks the people behind them to reload. */
import { readFileSync } from 'node:fs'
import { Router } from 'express'
import type { DB } from './db.ts'
import { HttpError } from './http.ts'
import type { Hub } from './hub.ts'
import type { Pages, ReleaseInfo } from '../shared/types.ts'

export function release(db: DB, hub: Hub, /** Written by the build, see scripts/stamp.ts. */ file: string) {
  const r = Router()
  /** Read each time, as the files may be renewed while the server keeps running. Null while developing. */
  const now = (): ReleaseInfo | null => { try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null } }
  const asked = (build: string): number => { try { const a = JSON.parse((db.prepare("SELECT value FROM settings WHERE key = 'renew'").get() as any).value); return a.build === build ? a.at : 0 } catch { return 0 } }
  const event = (n: ReleaseInfo, at: number) => ({ t: 'renew', version: n.version, news: n.news, at }) as const
  function pages(): Pages | null {
    const n = now()
    return n && { version: n.version, news: n.news, asked: asked(n.build), ...hub.pagesBesides(n.build) }
  }
  // Someone who was away when it was said.
  hub.onPage = (tell, build) => { const n = now(), at = n && n.build !== build ? asked(n.build) : 0; if (n && at) tell(event(n, at)) }
  let timer: ReturnType<typeof setTimeout> | undefined
  // After an update everybody comes back at once, which is worth one message.
  hub.onCount = () => {
    timer ??= setTimeout(() => {
      timer = undefined
      const admins = (db.prepare('SELECT id FROM users WHERE admin = 1').all() as any[]).map(a => a.id).filter(id => hub.online(id))
      if (admins.length) hub.send(admins, { t: 'pages', pages: pages() })
    }, 700)
    timer.unref()
  }
  // Only admins get to addresses under /admin, see admin.ts.
  r.get('/admin/pages', (_req, res) => { res.json(pages()) })
  r.post('/admin/renew', (_req, res) => {
    const n = now(), at = Date.now()
    if (!n) throw new HttpError(409, 'This VoidSync wasn’t built, so there’s no version to move on to.')
    db.prepare("INSERT OR REPLACE INTO settings VALUES ('renew', ?)").run(JSON.stringify({ build: n.build, at }))
    hub.toOldPages(n.build, event(n, at))
    hub.onCount()
    res.status(204).end()
  })
  return { router: r, version: () => now()?.version ?? null, info: now, stop: () => clearTimeout(timer) }
}
