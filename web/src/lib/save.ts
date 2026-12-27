/** Saving and copying things to the person's own computer. */
import { ending } from '../../../shared/media.ts'
import { clip } from './clips.ts'
import { canDraw } from './honest.ts'
import { onServer } from './feeds.ts'
import { reach, relaysPicture, relayUrl } from './relay.ts'
import { useCompanion } from './companion.ts'
import { imageUrl, original } from './remoteImage.ts'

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
export async function picture(url: string): Promise<Blob> {
  const u = original(url), failed = new Error('This picture couldn’t be loaded.')
  const res = await (/^https:/.test(u) && useCompanion.getState().version ? reach(u) : fetch(u.startsWith('https:') && relaysPicture(u) && !onServer() ? relayUrl(u) : imageUrl(u))).catch(() => { throw failed })
  if (!res.ok) throw failed
  return res.blob()
}
export async function savePicture(url: string, title: string) {
  const b = await (/\.(mp4|webm)$/.test(original(url)) ? clip(url) : picture(url)), type = ending(b.type)
  save(b, `${title.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'picture'}.${type}`)
}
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
