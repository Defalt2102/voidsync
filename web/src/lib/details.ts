/** Gelbooru's lists leave out the artist and the full picture's address. This looks them up for one picture, once. */
import { create } from 'zustand'
import type { Art } from '../../../shared/types.ts'
import { loadFeed } from './feeds.ts'
import { address } from './useFeed.ts'

const useFound = create<Record<string, Partial<Art>>>(() => ({}))
const asking = new Map<string, Promise<unknown>>()
const lacks = (a: Art) => a.source === 'gelbooru' && !a.createdAt
const found = (a: Art): Art => (lacks(a) && useFound.getState()[a.key] ? { ...a, ...useFound.getState()[a.key] } : a)

export function look(a: Art): Promise<unknown> {
  const id = lacks(a) && !useFound.getState()[a.key] && a.key.match(/^gelbooru:(\d+)$/)?.[1]
  if (!id) return Promise.resolve()
  const job = asking.get(a.key) ?? loadFeed<Art>(`gelbooru?post=${id}`).then(p => useFound.setState({ [a.key]: p.items[0] }), () => {}).finally(() => asking.delete(a.key))
  asking.set(a.key, job)
  return job
}
/** The artwork with everything known about it. Doesn't wait long. */
export async function complete(a: Art): Promise<Art> {
  await Promise.race([look(a), new Promise(r => setTimeout(r, 3000))])
  return found(a)
}
/**
 * Whether it's questionable, explicit or R-18, asking its site if that isn't known, as with artworks saved long ago.
 * Undefined if it can't be found out.
 */
export async function isExplicit(a: Art): Promise<boolean | undefined> {
  const id = a.key.match(/:(\d+)$/)?.[1]
  if (a.explicit !== undefined || !id || a.source === 'pixiv') return a.explicit
  const from = a.source === 'gelbooru' ? `gelbooru?post=${id}` : address('danbooru', { q: [`id:${id}`], sensitive: true, explicit: true })
  return loadFeed<Art>(from).then(p => p.items.find(x => x.key === a.key)?.explicit, () => undefined)
}
/** What a Danbooru picture has in its file name, asking Danbooru if it was saved before that was kept. Doesn't wait long. */
export async function slugged(a: Art): Promise<string | undefined> {
  const id = a.source === 'danbooru' && !a.slug && a.key.match(/^danbooru:(\d+)$/)?.[1]
  if (!id) return a.slug
  return Promise.race([loadFeed<Art>(address('danbooru', { q: [`id:${id}`], sensitive: true, explicit: true })).then(p => p.items.find(x => x.key === a.key)?.slug, () => undefined), new Promise<undefined>(r => setTimeout(r, 3000))])
}
export const useDetailed = (items: Art[]) => { useFound(); return items.map(found) }
