/**
 * Keeps the program up to date. Its VoidSync server has the newest installer (server/desktop.ts), says so live, and is asked
 * at the start and every hour. An installer is loaded in the background and put in place when nobody is using VoidSync:
 * at the start, or while it's only next to the clock. Whoever doesn't want to wait can click.
 */
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { proven } from './proof.js'

const HOUR = 3600_000, TRIES = 2
const parts = v => String(v).split('.').map(Number)
export const newer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }
const good = p => p && /^\d+\.\d+\.\d+$/.test(p.version) && /^[0-9a-f]{64}$/.test(p.sha256) && Number.isSafeInteger(p.size) && typeof p.proof === 'string'

/**
 * `ask(path)` gets from the server, signed in. `keys()` are GitHub's public keys. `install(file)` ends the program and starts it
 * again as the new one. `of` is which program this is: `desktop`, `rift` for the one with Discord in it, or `rift-linux`. `tried` remembers how often a version was started. `ready(version)` is called once one lies there.
 */
export function updater({ of = 'desktop', version, dir, ask, keys, install, tried, ready = () => {}, changed = () => {}, wanted = () => true, later = ms => ms, again = 5000 }) {
  let state = { phase: 'none' }, job = null, timer = 0, stopped = false
  const card = join(dir, 'ready.json'), file = v => join(dir, of === 'rift-linux' ? `VoidSync-Rift-${v}.AppImage` : `VoidSync-${of === 'rift' ? 'Rift-' : ''}Setup-${v}.exe`)
  const set = s => { state = s; changed(s) }
  const often = v => (tried.get()?.version === v ? tried.get().n : 0)
  /** Whether nothing is left. */
  const clean = () => {
    let all = true
    for (const f of existsSync(dir) ? readdirSync(dir) : []) try { rmSync(join(dir, f), { force: true }) } catch { all = false }
    return all
  }
  /** The installer that just started this version is still ending, and Windows keeps a running program from being deleted. */
  const tidy = (tries = 24) => {
    if (stopped || !['none', 'stuck'].includes(state.phase) || clean() || !tries) return
    setTimeout(() => tidy(tries - 1), again).unref()
  }

  async function whole(p) {
    const hash = createHash('sha256')
    try { for await (const d of createReadStream(file(p.version))) hash.update(d) } catch { return false }
    return hash.digest('hex') === p.sha256
  }
  /** What the server has, if it's newer than this. */
  async function offer(ms = 15_000) {
    const r = await ask(`/${of}`, AbortSignal.timeout(ms))
    if (!r.ok) return null
    const p = await r.json()
    return good(p) && newer(p.version, version) ? p : null
  }
  async function load(p, onPart) {
    if (!proven(p, await keys(), of)) throw new Error('GitHub didn’t build this one')
    mkdirSync(dir, { recursive: true }); clean()
    const r = await ask(`/${of}/setup`, AbortSignal.timeout(HOUR))
    if (!r.ok || !r.body) throw new Error(`The server answered with ${r.status}`)
    const hash = createHash('sha256'), part = join(dir, 'new.part')
    let size = 0
    await pipeline(Readable.fromWeb(r.body), new Transform({ transform(d, _e, done) { size += d.length; hash.update(d); onPart?.(size / p.size); done(size > p.size ? new Error('Too large') : null, d) } }), createWriteStream(part))
    if (hash.digest('hex') !== p.sha256) throw new Error('It arrived damaged')
    renameSync(part, file(p.version)); writeFileSync(card, JSON.stringify(p))
  }
  /** Looks and loads. Only one at a time, others wait for the same. */
  const check = (onPart, known) => {
    if (stopped || !wanted() || state.phase === 'installing') return Promise.resolve(state)
    clearTimeout(timer)
    return (job ??= (async () => {
      let next = HOUR
      try {
        const p = known ?? await offer()
        if (p && often(p.version) >= TRIES) set({ phase: 'stuck', version: p.version })
        else if (p && !(state.phase === 'ready' && state.version === p.version)) {
          set({ phase: 'loading', version: p.version })
          await load(p, onPart)
          set({ phase: 'ready', version: p.version })
          ready(p.version)
        }
      } catch (e) {
        // The server is away, or others are loading. Not everyone comes back at the same moment.
        console.error('Update:', e.message)
        if (state.phase === 'loading') { set({ phase: 'none' }); next = later(45_000 + Math.random() * 90_000) }
      }
      if (!stopped) timer = setTimeout(() => void check(), next)
      return state
    })().finally(() => { job = null }))
  }
  return {
    get state() { return state },
    offer, check,
    /** One that was loaded before the program ended. Everything older is thrown away. */
    async left() {
      let p = null
      try { p = JSON.parse(readFileSync(card, 'utf8')) } catch { /* none */ }
      if (!good(p) || !newer(p.version, version) || often(p.version) >= TRIES || !existsSync(file(p.version)) || !await whole(p)) { tidy(); return false }
      set({ phase: 'ready', version: p.version })
      return true
    },
    async install() {
      if (state.phase !== 'ready') return false
      const v = state.version, p = JSON.parse(readFileSync(card, 'utf8'))
      if (!await whole(p)) { clean(); set({ phase: 'none' }); return false }
      tried.set({ version: v, n: often(v) + 1 })
      set({ phase: 'installing', version: v })
      install(file(v))
      return true
    },
    often,
    stop: () => { stopped = true; clearTimeout(timer) },
  }
}
