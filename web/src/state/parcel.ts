/** Something sent to VoidSync from elsewhere: by the companion's right-click menu, or by Android's "Share". components/SendTo.tsx asks where it goes. */
import { create } from 'zustand'
import type { Art } from '../../../shared/types.ts'
import { takeSent, useCompanion } from '../lib/companion.ts'
import { loadFeed } from '../lib/feeds.ts'
import { taken } from '../lib/go.ts'
import { address } from '../lib/useFeed.ts'
import { toast } from './ui.ts'

export interface Parcel { files: File[]; link?: string; title: string; /** If it's a post on Danbooru or Gelbooru, found a moment later. */ art?: Art }
export const useParcel = create<{ now: Parcel | null }>(() => ({ now: null }))

/** The artwork behind a post's address. */
async function artAt(url?: string): Promise<Art | undefined> {
  const u = url ? new URL(url) : null
  const id = u?.hostname === 'danbooru.donmai.us' ? u.pathname.match(/^\/posts\/(\d+)/)?.[1] : u?.hostname === 'gelbooru.com' && u.searchParams.get('s') === 'view' ? u.searchParams.get('id')?.match(/^\d+$/)?.[0] : undefined
  if (!id) return
  const page = await loadFeed<Art>(u!.hostname === 'gelbooru.com' ? `gelbooru?post=${id}` : address('danbooru', { q: [`id:${id}`], sensitive: true, explicit: true })).catch(() => null)
  return page?.items.find(a => a.key.endsWith(`:${id}`))
}
const web = (s: unknown) => { try { const u = new URL(String(s)); return /^https?:$/.test(u.protocol) ? u.href.slice(0, 1500) : undefined } catch { return undefined } }
function open(p: Parcel) {
  if (!p.files.length && !p.link) return toast('There was nothing in it that VoidSync can take.')
  useParcel.setState({ now: p })
  void artAt(p.link).then(art => { if (art && useParcel.getState().now === p) useParcel.setState({ now: { ...p, art } }) })
}

/** From the companion, since version 1.11. */
export async function fromCompanion() {
  const [a, b] = (useCompanion.getState().version ?? '0.0').split('.').map(Number)
  if (a < 1 || (a === 1 && b < 11)) return
  const s = await takeSent().catch(() => null)
  if (!s) return
  // Several only from the Windows program.
  const pics = s.pictures ?? (s.picture ? [s.picture] : []), title = String(s.title ?? '').slice(0, 300)
  const name = (web(s.src)?.match(/([^/?#]+)\.\w{2,5}(?:[?#]|$)/)?.[1] ?? title.slice(0, 60)) || 'Picture'
  open({ files: pics.map(pic => new File([Uint8Array.from(atob(pic.base64), c => c.charCodeAt(0))], pic.name ?? decodeURIComponent(name.replace(/%(?![\da-f]{2})/gi, '%25')), { type: pic.type })), link: web(s.link), title })
}
/** From another app, by way of public/sw.js. */
export async function fromShare() {
  if (taken('share') === null) return
  const box = await caches.open('voidsync-shared'), about = await box.match('/shared/about').then(r => r?.json(), () => null)
  if (!about) return toast('What you shared didn’t arrive. Try it again.')
  const files = await Promise.all(Array.from({ length: about.files }, async (_, i) => { const r = await box.match(`/shared/${i}`); return r ? new File([await r.blob()], decodeURIComponent(r.headers.get('X-Name') ?? 'Picture'), { type: r.headers.get('Content-Type') ?? '' }) : [] }))
  await caches.delete('voidsync-shared')
  // Most apps put the address into the text.
  const link = web(about.url) ?? web(about.text.match(/https?:\/\/\S+/)?.[0]), said = about.title || about.text.replace(/https?:\/\/\S+/g, '').trim()
  open({ files: files.flat(), link, title: said.slice(0, 300) })
}
