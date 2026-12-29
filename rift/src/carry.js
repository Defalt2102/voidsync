/** Pictures on their way between VoidSync and Discord, which know nothing of each other. */
import electron from 'electron'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ENDS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm' }
/** Discord takes 10 MB from people without Nitro. */
export const MOST = 10 * 1024 * 1024 - 20_000
const typeOf = r => (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
const named = t => String(t ?? '').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim() || 'picture'

/** Which addresses a dropped artwork can come from, the best one first. They're VoidSync's own or start with https. */
export function addresses(raw, home) {
  let a
  try { a = JSON.parse(raw) } catch { return [] }
  return [a?.full, a?.src, a?.thumb].filter(u => typeof u === 'string').map(u => (u.startsWith('/api/') ? home + u : u)).filter(u => u.startsWith('https://') || u.startsWith(`${home}/api/`))
}
/** Loads one and writes it down as a file, as only files can be dropped. `get` is `fetch` with what the sites of artworks want. */
export async function toFile(raw, { home, get, dir }) {
  const title = named((() => { try { return JSON.parse(raw).title } catch { return '' } })())
  for (const url of addresses(raw, home)) {
    let bytes, type
    try {
      const r = await get(url, { credentials: url.startsWith(`${home}/`) ? 'include' : 'omit', signal: AbortSignal.timeout(30_000) })
      type = typeOf(r)
      if (!r.ok || !ENDS[type]) continue
      bytes = Buffer.from(await r.arrayBuffer())
    } catch { continue }
    if (bytes.length > MOST && /jpeg|png/.test(type)) {
      const p = electron.nativeImage.createFromBuffer(bytes)
      if (!p.isEmpty()) for (let k = 1, q = 92; bytes.length > MOST && k > .3; q > 84 ? (q -= 5) : (k *= .8)) { const { width } = p.getSize(); bytes = (k < 1 ? p.resize({ width: Math.round(width * k), quality: 'best' }) : p).toJPEG(q); type = 'image/jpeg' }
    }
    // Each in a folder of its own: Discord may read the ones before only when they're sent.
    mkdirSync(dir, { recursive: true })
    const file = join(mkdtempSync(join(dir, 'a-')), `${title}.${ENDS[type]}`)
    writeFileSync(file, bytes)
    return file
  }
  return null
}
/** Lets go of a file over a page, as Windows would. That's all the debugger is used for, and it's gone right after. */
export async function dropOn(contents, file, x, y) {
  const d = contents.debugger, data = { items: [], files: [file], dragOperationsMask: 1 }
  d.attach('1.3')
  try {
    for (const type of ['dragEnter', 'dragOver', 'dragOver', 'drop']) { await d.sendCommand('Input.dispatchDragEvent', { type, x, y, data }); await new Promise(r => setTimeout(r, 60)) }
  } finally { d.detach() }
}
/** The picture behind an address out of Discord. It's public to whoever has the address, so it's fetched without any sign-in. */
export async function fromDiscord(urls, get) {
  for (const raw of urls.slice(0, 3)) try {
    const u = new URL(raw)
    if (!/^(cdn|media)\.discordapp\.(com|net)$/.test(u.hostname) || u.protocol !== 'https:') continue
    // Without these it's the whole picture instead of a small one.
    for (const k of ['width', 'height', 'format', 'quality']) u.searchParams.delete(k)
    const r = await get(u.href, { credentials: 'omit', signal: AbortSignal.timeout(30_000) }), type = typeOf(r)
    if (r.ok && ENDS[type]) return { type, name: named(decodeURIComponent(u.pathname.split('/').at(-1))), bytes: new Uint8Array(await r.arrayBuffer()) }
  } catch { /* the next one */ }
  return null
}
