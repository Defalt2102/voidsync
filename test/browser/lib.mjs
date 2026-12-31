/**
 * What the browser checks share: a real server with an empty folder of its own, people signed in to it, and helpers.
 * A check is one file: run(async ({ mk, ok, … }) => …). `node scripts/check.ts <name>` builds first and runs it.
 */
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { crc32, deflateSync } from 'node:zlib'

const ROOT = new URL('../../', import.meta.url).pathname, NAME = basename(process.argv[1], '.mjs'), SHOTS = process.env.SHOTS, LIMIT = 58_000
let bad = 0
/** One thing that has to be true. `x` is said when it isn't. */
export const ok = (what, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', what, v ? '' : JSON.stringify(x)?.slice(0, 500)) }
/** A request as this person. */
export const api = (p, method, path, body) => p.evaluate(([m, u, b]) => fetch('/api' + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) }).then(r => r.text()).then(t => t && JSON.parse(t)), [method, path, body])
/** Puts blocks on someone's board: { type, config, x, y, w, h }. They get the ids b0, b1, … */
export const board = async (p, blocks) => { const r = await api(p, 'PATCH', '/board', { upsert: blocks.map((b, i) => ({ id: 'b' + i, x: 20, y: 80, w: 480, h: 600, z: i + 1, config: {}, ...b })), remove: [] }); if (r?.error) throw new Error(r.error); await p.reload(); await p.waitForSelector('.block') }
/** Both on a shared board with these blocks (s0, s1, …). */
export const desk = async (a, b, blocks) => {
  const opened = p => p.waitForFunction(() => document.querySelector('[data-shared] span')?.textContent === 'Ours')
  await a.click('[data-shared]'); await a.fill('.shared-panel form input >> nth=0', 'Ours'); await a.keyboard.press('Enter'); await opened(a); const d = (await api(a, 'GET', '/desks'))[0]; await a.keyboard.press('Escape')
  await b.click('[data-shared]'); await b.fill('#desks-code', d.code); await b.keyboard.press('Enter'); await opened(b); await b.keyboard.press('Escape')
  if (blocks) await api(a, 'PATCH', `/desks/${d.id}/blocks`, { change: [], add: blocks.map((x, i) => ({ id: 's' + i, x: 20 + i * 500, y: 80, w: 480, h: 500, z: i + 1, config: {}, ...x })), remove: [] })
  return d
}
export const pal = async (a, b) => { await api(a, 'POST', '/friends', { username: b.user }); await api(b, 'POST', `/friends/${a.uid}/accept`) }
/** The middle of an element, for the mouse. */
export const mid = async l => { const r = await l.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
/** A block that shows generated artworks. */
export const ART = { type: 'danbooru', config: { mode: 'tags', tags: ['star'], hide: [], size: 'm' } }
/** A plain coloured PNG, for `setInputFiles`. Another `n` is another colour. */
export function picture(n = 0, w = 320, h = 240) {
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(b)); return Buffer.concat([len, b, crc]) }
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2], 8)
  const line = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) line.set([(n * 67 + 90) % 256, (n * 41 + x / w * 90) % 256, (n * 97 + 160) % 256], 1 + x * 3)
  const buffer = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(line)))), chunk('IEND', Buffer.alloc(0))])
  return { name: `picture-${n}.png`, mimeType: 'image/png', buffer }
}
const freePort = () => new Promise(done => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => done(port)) }) })

/**
 * `mk(name, blocks?, context?)` signs somebody up and gives their page (`uid`, `user`), `db()` is the server's database,
 * `shot(page, name)` keeps a picture with --shots. Errors in any page fail the check. `env` goes to the server, `args` to the browser.
 */
export async function run(job, env = { DEMO: '1' }, args = []) {
  const { chromium } = createRequire(import.meta.url)('playwright'), dir = mkdtempSync(join(tmpdir(), `voidsync-${NAME}-`)), port = await freePort(), B = `http://localhost:${port}`, log = join(dir, 'server.log'), out = openSync(log, 'w'), pages = [], errors = []
  const server = spawn('node', ['server/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: port, DATA_DIR: join(dir, 'data'), ...env }, stdio: ['ignore', out, out] })
  let browser, base
  const picturesOf = async why => { mkdirSync(join(ROOT, 'data/checks'), { recursive: true }); for (const [i, p] of pages.entries()) if (!p.isClosed()) await p.screenshot({ path: join(ROOT, `data/checks/${NAME}-${why}-${p.user ?? i}.png`), timeout: 3000 }).then(() => console.log(`     see data/checks/${NAME}-${why}-${p.user ?? i}.png`), () => {}) }
  const end = async e => {
    if (e) { bad++; console.log('FAIL', 'stopped:', e.stack?.split('\n').slice(0, 9).join('\n') ?? e) }
    if (bad) { await picturesOf('failed'); const said = readFileSync(log, 'utf8').split('\n').filter(l => /error/i.test(l)).slice(-5); if (said.length) console.log(said.join('\n')) }
    base?.close(); await Promise.race([browser?.close().catch(() => {}), new Promise(r => setTimeout(r, 3000))]); server.once('exit', () => { rmSync(dir, { recursive: true, force: true }); process.exit(bad ? 1 : 0) }); server.kill()
  }
  setTimeout(() => void end(new Error(`took longer than ${LIMIT / 1000} s`)), LIMIT)
  try {
    for (let i = 0; ; i++) { try { await fetch(B); break } catch (e) { if (i > 80) throw e; await new Promise(r => setTimeout(r, 100)) } }
    browser = await chromium.launch({ args })
    const mk = async (user, blocks = [], o = {}) => {
      const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...o }), p = await c.newPage(); p.setDefaultTimeout(8000); p.user = user; pages.push(p); p.on('pageerror', e => errors.push(`${user}: ${e.message}`))
      await c.addInitScript(() => { try { localStorage.setItem('voidsync-guide-later', '9999999999999'); localStorage.setItem('voidsync-welcome', 'done') } catch { /* A frame without storage. */ } })
      await p.goto(B); await p.fill('[name=username]', user); await p.fill('[name=password]', 'correct horse'); await p.click('.auth-card .primary'); await p.waitForSelector('.empty'); p.uid = (await api(p, 'GET', '/me')).id
      if (blocks.length) await board(p, blocks)
      return p
    }
    /** Turns on Application mode. */
    const inApp = async p => { await api(p, 'PATCH', '/me', { view: 'app' }); await p.reload(); await p.waitForSelector('.app-mode') }
    const db = () => { if (!base) { base = new DatabaseSync(join(dir, 'data/voidsync.db')); base.exec('PRAGMA busy_timeout = 3000') } return base }
    const shot = async (p, name) => { if (SHOTS) { mkdirSync(join(ROOT, 'data/checks'), { recursive: true }); await p.screenshot({ path: join(ROOT, `data/checks/${NAME}-${name}.png`) }) } }
    await job({ B, browser, mk, inApp, db, shot }); ok('no errors in the pages', !errors.length, errors); await end()
  } catch (e) { await end(e) }
}
