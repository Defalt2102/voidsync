/** Turns whatever was dropped or pasted into pictures that can be kept: files, artworks, pictures from chats and from other websites. */
import type { Art, Pic } from '../../../shared/types.ts'
import { ART, artsIn, NOTE, PIC } from './drag.ts'
import { canDraw } from './honest.ts'
import { original } from './remoteImage.ts'
import { picture } from './save.ts'
import { filesIn, prepare, type Ready } from './upload.ts'

export type Source = { file: File; explicit?: boolean } | { urls: string[]; title: string; explicit?: boolean; art?: Art; link?: string }
/** What a drag has to carry to be welcome. What it is only shows once it's dropped. */
export const maybePictures = (types: readonly string[]) => ['Files', ART, PIC, NOTE, 'text/uri-list', 'text/html'].some(t => types.includes(t))

const web = (u: string | null | undefined) => (u && (/^data:image\//.test(u) || /^https:\/\/\S+$/.test(u) || u.startsWith(`${location.origin}/api/`)) ? u : undefined)
const looksLikeOne = /\.(jpe?g|png|gif|webp|avif|bmp|svg)(:\w+)?([?#]|$)/i
export function sourcesIn(data: DataTransfer): Source[] {
  const arts = artsIn(data), pic = data.getData(PIC)
  if (arts.length) return arts.map(a => ({ urls: [a.full, a.thumb], title: a.artist ? `${a.title} by ${a.artist}` : a.title, art: a, link: a.url, explicit: a.explicit }))
  if (pic) { const p = JSON.parse(pic) as Pic; return [{ urls: [p.src], title: p.title, link: p.link, explicit: p.explicit, art: p.art }] }
  const files = filesIn(data)
  if (files.length) return files.map(file => ({ file }))
  // From another website: the picture itself, what it links to, or just an address.
  const imgs = [...new DOMParser().parseFromString(data.getData('text/html'), 'text/html').images]
  const links = `${data.getData('text/uri-list')}\n${data.getData('text/plain')}`.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(web).filter(u => !!u) as string[]
  if (imgs.length > 1) return imgs.slice(0, 50).flatMap(i => { const u = web(i.getAttribute('src')); return u ? [{ urls: [u], title: i.alt.slice(0, 300) }] : [] })
  const img = web(imgs[0]?.getAttribute('src')), best = links.filter(l => looksLikeOne.test(l)), page = links.find(l => l.startsWith('https:') && !best.includes(l) && l !== img)
  const urls = [...new Set([...best, ...(img ? [img] : []), ...links])]
  return urls.length ? [{ urls, title: (imgs[0]?.alt ?? '').slice(0, 300), link: img ? page : undefined }] : []
}

const load = (src: string, cors: boolean) => new Promise<HTMLImageElement>((ok, no) => {
  const i = new Image()
  if (cors) i.crossOrigin = 'anonymous'
  i.referrerPolicy = 'no-referrer'
  const timer = setTimeout(() => { i.src = ''; no(new Error('slow')) }, 20_000)
  i.onload = () => { clearTimeout(timer); if (i.naturalWidth) ok(i); else no(new Error('empty')) }
  i.onerror = () => { clearTimeout(timer); no(new Error('refused')) }
  i.src = src
})
function unpack(url: string): Blob {
  const [, type, coded, body] = url.match(/^data:([^;,]+)[^,]*?(;base64)?,(.*)$/s) ?? []
  const text = coded ? atob(body.replace(/\s/g, '')) : unescape(body)
  return new Blob([Uint8Array.from(text, c => c.charCodeAt(0))], { type })
}
const KNOWN = /^https:\/\/(cdn\.donmai\.us|img\d\.gelbooru\.com|i\.pximg\.net|i\.pinimg\.com)\//
/** KLIPY's terms don't allow copies. */
const NO_COPY = /^https:\/\/([\w-]+\.)*klipy\.(com|co)\//

/** A copy to upload, or, where a website doesn't hand one out, the address with its size. */
export async function fetchSource(s: Source): Promise<Ready | { src: string; w: number; h: number }> {
  if ('file' in s) return prepare(s.file)
  const asFile = (b: Blob) => prepare(new File([b], s.title || 'This picture', { type: b.type }))
  for (const url of s.urls) {
    try {
      if (url.startsWith('data:')) return await asFile(unpack(url))
      const from = original(url)
      if (from.startsWith('/') || url.startsWith(`${location.origin}/`) || KNOWN.test(from)) return await asFile(await picture(url))
    } catch { /* the next way */ }
  }
  for (const url of s.urls.filter(u => u.startsWith('https:'))) {
    // Drawing one would stop it from moving.
    if (canDraw() && !NO_COPY.test(url) && !/\.gif([?#]|$)/i.test(url)) try {
      const i = await load(url, true), c = document.createElement('canvas')
      c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d')!.drawImage(i, 0, 0)
      const b = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/webp', 0.93))
      if (b) return await asFile(b)
    } catch { /* that site keeps it to itself */ }
    try { const i = await load(url, false); return { src: url, w: i.naturalWidth, h: i.naturalHeight } } catch { /* not a picture */ }
  }
  throw new Error(s.art ? 'This artwork’s picture couldn’t be loaded.' : 'There’s no picture in what you dropped, or its website doesn’t let others show it. Save it first, then drop the file.')
}
