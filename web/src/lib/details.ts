/** Gelbooru's lists leave out the artist and the full picture's address. This looks them up for one picture, once. */
import { create } from 'zustand'
import type { Art } from '../../../shared/types.ts'
import { loadFeed } from './feeds.ts'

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
export const useDetailed = (items: Art[]) => { useFound(); return items.map(found) }
