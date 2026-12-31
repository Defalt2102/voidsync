/** Saving and copying things to the person's own computer. */
import type { Art, Pic } from '../../../shared/types.ts'
import { called, ending } from '../../../shared/media.ts'
import { clip } from './clips.ts'
import { canDraw } from './honest.ts'
import { onServer } from './feeds.ts'
import { slugged } from './details.ts'
import { onlyRelayed, reach, relaysPicture, relayUrl } from './relay.ts'
import { useCompanion } from './companion.ts'
import { imageUrl, original } from './remoteImage.ts'
import { found, wholes } from './whole.ts'

export function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
export async function copyText(text: string) {
  // The clipboard is off limits on plain http, where the old way still works.
  if (navigator.clipboard) return navigator.clipboard.writeText(text)
  const t = document.createElement('textarea')
  t.value = text; t.style.cssText = 'position:fixed;opacity:0'
  ;(document.querySelector('dialog[open]') ?? document.body).append(t)
  t.select()
  const ok = document.execCommand('copy')
  t.remove()
  if (!ok) throw new Error('Your browser didn’t allow copying.')
}
/** What each one was called when it was uploaded. The server says so along with it. */
const names = new WeakMap<Blob, string>()
function nameIn(res: Response) { try { return called(decodeURIComponent(res.headers.get('content-disposition')?.match(/filename\*=UTF-8''(\S+)/)?.[1] ?? '')) } catch { return '' } }
export async function picture(url: string): Promise<Blob> {
  const u = original(url), failed = new Error('This picture couldn’t be loaded.')
  const res = await (/^https:/.test(u) && useCompanion.getState().version && !onlyRelayed(u) ? reach(u) : fetch(u.startsWith('https:') && relaysPicture(u) && !onServer() ? relayUrl(u) : imageUrl(u))).catch(() => { throw failed })
  if (!res.ok) throw failed
  const b = await res.blob(), name = nameIn(res)
  if (name) names.set(b, name)
  return b
}
/** What a website calls a file, by its address. */
export const last = (url: string) => { try { return called(decodeURIComponent(new URL(url).pathname.split('/').at(-1)!)) } catch { return '' } }
/** From Danbooru, Gelbooru or Pixiv, called the way it is when it's saved there. */
export async function saveArt(art: Art, url: string, title = '') {
  if (art.source === 'own') return savePicture(url, title)
  const slug = await slugged(art), as = (u: string) => { const named = last(u); return named && (slug ? `__${slug}__${named}` : named) }
  // As it was posted, if that can be had.
  if (!art.video) for (const u of wholes(art.full)) {
    const b = await picture(u).catch(() => null)
    if (b && /^image\//.test(b.type)) { found(art.full, u); return save(b, `${as(u) || 'Picture'}.${ending(b.type)}`) }
  }
  return savePicture(url, title, as(art.video ?? art.full))
}
/** Called `exact` if that's given, else what it was called when someone uploaded it, else what its website calls it, else after its title. */
export async function savePicture(url: string, title = '', exact = '') {
  const b = await (/\.(mp4|webm)$/.test(original(url)) ? clip(url) : picture(url)), type = ending(b.type)
  const named = exact || names.get(b) || (/^https:/.test(original(url)) && last(original(url))) || called(title).replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Picture'
  save(b, `${named}.${type}`)
}
/** One out of a gallery, frame or note. */
export const keepFile = (p: Pick<Pic, 'src' | 'title' | 'art'>) => (p.art ? saveArt(p.art, p.src, p.title) : savePicture(p.src, p.title))
const inText = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(new Error('This picture couldn’t be copied.')); r.readAsDataURL(b) })
/** Clipboards only take PNG. Where none can be made, the picture goes along inside of a bit of HTML, as it is. Chats and blocks here take that, and so do many programs. */
export const canCopyPictures = () => !!navigator.clipboard && 'ClipboardItem' in window
export async function copyPicture(url: string) {
  if (!canDraw()) return navigator.clipboard.write([new ClipboardItem({ 'text/html': picture(url).then(async b => new Blob([`<img src="${await inText(b)}">`], { type: 'text/html' })) })])
  const png = picture(url).then(async b => {
    if (b.type === 'image/png') return b
    const src = URL.createObjectURL(b), img = new Image()
    img.src = src
    try { await img.decode() } finally { URL.revokeObjectURL(src) }
    const c = document.createElement('canvas')
    c.width = img.naturalWidth; c.height = img.naturalHeight
    c.getContext('2d')!.drawImage(img, 0, 0)
    return new Promise<Blob>((ok, no) => c.toBlob(p => (p ? ok(p) : no(new Error('This picture couldn’t be copied.'))), 'image/png'))
  })
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
}
