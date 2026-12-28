/**
 * Small copies of uploaded pictures, for chats and wherever else one is shown small. Made when someone first needs one, and kept beside the original.
 * What moves isn't touched. Without `sharp`, which is an optional package, pictures are served as they are.
 */
import { rename, rm, stat } from 'node:fs/promises'

/** The longer side. web/src/lib/fit.ts picks one. */
export const SIDES = [240, 640, 1280]
/** Smaller files aren't worth it, except for tiny ones: hundreds of those can be in view, and each takes the memory of its size. */
const ENOUGH = 80 * 1024, TINY = 12 * 1024
const sharp = import('sharp').then(m => { m.default.concurrency(1); m.default.cache(false); return m.default }, () => { console.log('Pictures are shown at full size: the package “sharp” is missing. Run npm install.'); return null })

const making = new Map<string, Promise<string>>(), queue: (() => void)[] = []
let busy = 0
/** Two at a time, so that opening a chat full of pictures leaves the server responsive. */
async function turn<T>(job: () => Promise<T>): Promise<T> {
  if (busy >= 2) await new Promise<void>(r => queue.push(r)); else busy++
  try { return await job() } finally { const next = queue.shift(); if (next) next(); else busy-- }
}
/** The file to serve: the copy, or the original where that's as good. */
export function preview(path: string, type: string, side: number): Promise<string> {
  const to = `${path}.${side}`, running = making.get(to)
  if (running) return running
  const job = (async () => {
    const make = await sharp
    if (!make || !/^image\/(png|jpeg|webp|avif)$/.test(type)) return path
    if (await stat(to).then(() => true, () => false)) return to
    if (await stat(path).then(s => s.size < (side < 640 ? TINY : ENOUGH), () => true)) return path
    return turn(async () => {
      try {
        // From a larger copy, if there's one: that's much less to read.
        const from = side < 640 && await stat(`${path}.640`).then(() => true, () => false) ? `${path}.640` : path
        const img = make(from, { failOn: 'none' })
        if (((await img.metadata()).pages ?? 1) > 1) return path
        await img.rotate().resize(side, side, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toFile(`${to}.part`)
        await rename(`${to}.part`, to)
        return to
      } catch { await rm(`${to}.part`, { force: true }).catch(() => {}); return path }
    })
  })().finally(() => making.delete(to))
  making.set(to, job)
  return job
}
/** A tiny square one as PNG, for Discord. Null without `sharp` or if it can't be read. */
export async function face(path: string): Promise<Buffer | null> {
  const make = await sharp
  return make && turn(() => make(path, { failOn: 'none' }).rotate().resize(128, 128, { fit: 'cover' }).png().toBuffer().catch(() => null))
}
export const dropPreviews = async (path: string) => { for (const s of SIDES) await rm(`${path}.${s}`, { force: true }) }
