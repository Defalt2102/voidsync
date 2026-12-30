/**
 * New versions of the programs, for everyone who uses them: VoidSync for Windows, and Rift for Windows and Linux, which has Discord in it too. They're published in this project's repository, which is
 * private, so the server gets them with a token an admin entered, keeps the newest one, and tells the programs about it.
 * The program itself makes sure that GitHub built it, see desktop/src/update.js on the branch `desktop`.
 */
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse } from './http.ts'
import type { Hub } from './hub.ts'
import type { DesktopView, Program } from '../shared/types.ts'

const REPO = 'defalt2102/voidsync', EVERY = 2 * 60_000, MOST = 400 * 1048576
/** An installer is about 100 MB. More at once would leave no room on the line for VoidSync itself. */
const AT_ONCE = 3
/** `of` is the address, `tag` what its releases are called, `card` their description, and `asset` the file itself. */
const KINDS = [
  { of: 'desktop', tag: 'desktop', card: 'update.json', file: 'VoidSync-Setup', end: 'exe', asset: /^VoidSync-Setup-\d.*\.exe$/ },
  { of: 'rift', tag: 'rift', card: 'update.json', file: 'VoidSync-Rift-Setup', end: 'exe', asset: /^VoidSync-Rift-Setup-\d.*\.exe$/ },
  { of: 'rift-linux', tag: 'rift', card: 'update-linux.json', file: 'VoidSync-Rift', end: 'AppImage', asset: /^VoidSync-Rift\.AppImage$/ },
] as const
const about = z.object({ version: z.string().regex(/^\d+\.\d+\.\d+$/), sha256: z.string().regex(/^[0-9a-f]{64}$/), size: z.number().int().positive().max(MOST), proof: z.string().max(8000) })
const rank = (v: string) => v.split('.').reduce((n, x) => n * 10_000 + Number(x), 0)

export function desktop(db: DB, hub: Hub, /** Where installers are kept. */ dir: (of: string) => string, changed: () => void, api = 'https://api.github.com') {
  const saved = (key: string): string | null => (db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as any)?.value ?? null
  let token = saved('github'), trouble: string | null = null, etag = '', busy: Promise<void> | null = null, timer: NodeJS.Timeout | undefined, sending = 0
  const programs = KINDS.map(({ of, tag, card: describes, file, end, asset: exe }) => {
    const at = dir(of), name = (v: string) => `${file}-${v}.${end}`, card = join(at, 'program.json')
    let now: Program | null = null
    try { const p = about.parse(JSON.parse(readFileSync(card, 'utf8'))); if (existsSync(join(at, name(p.version)))) now = p } catch { /* none yet */ }
    return { of, at, name, card, now, about: describes, kind: tag, end: `.${end}`, tag: new RegExp(`^${tag}-v\\d+\\.\\d+\\.\\d+$`), exe }
  })

  const ask = (path: string, key: string, more: Record<string, string> = {}, ms = 15_000) => fetch(`${api}/repos/${REPO}/${path}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json', 'User-Agent': 'VoidSync', ...more }, signal: AbortSignal.timeout(ms) })
  const asset = (id: number, key: string, ms?: number) => ask(`releases/assets/${id}`, key, { Accept: 'application/octet-stream' }, ms)
  const why = (status: number) => (status === 401 ? 'GitHub doesn’t accept the token. It may have run out.' : status === 403 || status === 404 ? 'The token isn’t allowed to read the repository.' : `GitHub answered with an error (${status}).`)

  /** Gets it if it's newer. False if it's still on its way up: then it's looked at again next time. */
  async function fetchNewest(it: typeof programs[number], releases: any[], key: string) {
    const all = releases.filter(r => it.tag.test(r.tag_name)).map(r => ({ version: r.tag_name.slice(it.kind.length + 2) as string, assets: r.assets as any[] })).sort((a, b) => rank(b.version) - rank(a.version))
    // Those from before it could update itself come without a card.
    const newest = all.find(r => r.assets.some(a => a.name === it.about)), id = (is: (name: string) => boolean) => newest?.assets.find(a => is(a.name) && a.state === 'uploaded')?.id
    if (!newest || (it.now && rank(newest.version) <= rank(it.now.version))) return true
    const [one, exe] = [id(n => n === it.about), id(n => it.exe.test(n))]
    if (!one || !exe) return false
    const c = await asset(one, key), p = about.parse(await c.json())
    if (p.version !== newest.version) throw new Error('The newest release doesn’t match its description.')
    const file = await asset(exe, key, 20 * 60_000)
    if (!file.ok || !file.body) throw new Error(why(file.status))
    mkdirSync(it.at, { recursive: true })
    const part = join(it.at, 'new.part'), hash = createHash('sha256')
    let size = 0
    await pipeline(Readable.fromWeb(file.body as any), new Transform({ transform(d, _e, done) { size += d.length; hash.update(d); done(size > p.size ? new Error('The installer is larger than it says.') : null, d) } }), createWriteStream(part))
    if (hash.digest('hex') !== p.sha256) throw new Error('The installer arrived damaged.')
    if (token !== key) return false
    renameSync(part, join(it.at, it.name(p.version))); writeFileSync(it.card, JSON.stringify(p))
    it.now = p
    // Someone may still be loading the one before. On Windows it can't be deleted then, and goes next time.
    for (const f of readdirSync(it.at)) if (f.endsWith(it.end) && f !== it.name(p.version)) try { rmSync(join(it.at, f)) } catch { /* next time */ }
    // Every program looks for its own then.
    hub.all({ t: 'desktop', version: p.version })
    changed()
    return true
  }

  async function look() {
    const key = token!, res = await ask('releases?per_page=100', key, etag ? { 'If-None-Match': etag } : {})
    if (res.status === 304) return
    if (!res.ok) throw new Error(why(res.status))
    const releases = (await res.json() as any[]).filter(r => !r.draft)
    let whole = true
    for (const p of programs) whole = await fetchNewest(p, releases, key) && whole
    if (whole) etag = res.headers.get('etag') ?? ''
  }
  const say = (t: string | null) => { if (t !== trouble) { trouble = t; changed() } }
  const check = () => (busy ??= !token ? Promise.resolve() : look().then(() => say(null), e => say(e instanceof TypeError || e?.name === 'TimeoutError' ? 'GitHub can’t be reached right now.' : e instanceof z.ZodError || e instanceof SyntaxError ? 'The newest release isn’t described as expected.' : e.message))).finally(() => { busy = null })
  const run = () => { clearInterval(timer); if (token) { void check(); timer = setInterval(() => void check(), EVERY); timer.unref() } }
  run()

  const r = Router()
  for (const it of programs) {
    r.get(`/${it.of}`, (_req, res) => { res.json(token ? it.now : null) })
    r.get(`/${it.of}/setup`, (_req, res) => {
      if (!token || !it.now) throw new HttpError(404, 'There’s no program here.')
      if (sending >= AT_ONCE) throw new HttpError(503, 'Others are loading it right now. Try again in a minute.')
      sending++
      res.once('close', () => { sending-- })
      res.set('Cache-Control', 'private, no-cache')
      res.download(join(it.at, it.name(it.now.version)))
    })
  }
  r.put('/admin/desktop', async (req, res) => {
    const { key } = parse(z.object({ key: z.string().trim().regex(/^(github_pat_|ghp_)\w{30,250}$/, 'That doesn’t look like a token from GitHub. It begins with github_pat_.').nullable() }), req.body)
    if (key) {
      const t = await ask('releases?per_page=1', key).catch(() => { throw new HttpError(502, 'GitHub can’t be reached right now. Try again in a moment.') })
      if (!t.ok) throw new HttpError(400, `${why(t.status)} It needs “Contents: Read-only” for ${REPO}.`)
    }
    token = key; trouble = null; etag = ''
    if (key === null) db.prepare("DELETE FROM settings WHERE key = 'github'").run()
    else db.prepare("INSERT OR REPLACE INTO settings VALUES ('github', ?)").run(key)
    run(); changed()
    res.status(204).end()
  })
  return { router: r, check, /** The newest ones, by what they're called. */ newest: () => ({ desktop: programs[0].now?.version ?? null, rift: programs[1].now?.version ?? null }), view: (): DesktopView => ({ on: !!token, version: programs[0].now?.version ?? null, trouble }), stop: () => clearInterval(timer) }
}
