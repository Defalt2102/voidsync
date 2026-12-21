/**
 * GIF search. KLIPY's terms ask for calls straight from the browser, addresses
 * used exactly as given, and results kept in their order.
 */
import type { Gif } from '../../../shared/types.ts'
import { useSession } from '../state/session.ts'

const base = () => `https://api.klipy.com/api/v1/${encodeURIComponent(useSession.getState().features.klipyKey!)}/gifs`

/** A random number per browser. It says nothing about who you are here. */
function visitor() {
  try {
    const known = localStorage.getItem('voidsync-klipy')
    if (known) return known
    const id = crypto.getRandomValues(new Uint32Array(3)).join('')
    localStorage.setItem('voidsync-klipy', id)
    return id
  } catch { return 'anonymous' }
}

function read(item: any): Gif | null {
  if (item?.type && item.type !== 'gif') return null
  const pick = (...sizes: string[]) => sizes.map(s => item?.file?.[s]?.webp ?? item?.file?.[s]?.gif).find(m => m?.url)
  const full = pick('md', 'hd', 'sm', 'xs'), small = pick('sm', 'xs', 'md', 'hd')
  if (!item?.slug || !full || !small) return null
  return { id: String(item.slug), title: String(item.title || 'GIF').slice(0, 300), src: full.url, thumb: small.url, w: Math.round(full.width) || 1, h: Math.round(full.height) || 1 }
}

export async function findGifs(q: string, page: number, signal: AbortSignal): Promise<{ items: Gif[]; more: boolean }> {
  const { klipyKey, demo } = useSession.getState().features
  if (!klipyKey && demo) {
    const items = Array.from({ length: 18 }, (_, i): Gif => {
      const n = (page * 100 + i) * 7919 + q.length * 31, w = 320, h = [180, 240, 320][n % 3], src = `/api/demo/art/${n}-${w}x${h}.svg`
      return { id: `demo-${n}`, title: `Sample ${n}`, src, thumb: src, w, h }
    })
    return { items, more: page < 4 }
  }
  const params = new URLSearchParams({ page: String(page), per_page: '24', customer_id: visitor(), ...(q ? { q } : {}) })
  let res: Response
  try { res = await fetch(`${base()}/${q ? 'search' : 'trending'}?${params}`, { signal }) } catch (e) { if (signal.aborted) throw e; throw new Error('Can’t reach KLIPY right now.') }
  if (!res.ok) throw new Error(res.status === 429 ? 'KLIPY is busy. Try again in a moment.' : res.status === 401 || res.status === 403 ? 'KLIPY doesn’t accept this server’s key.' : 'KLIPY isn’t responding properly. Try again.')
  const body = await res.json()
  return { items: (body?.data?.data ?? []).map(read).filter((g: Gif | null): g is Gif => !!g), more: !!body?.data?.has_next }
}
/** Tells KLIPY which GIF was sent, so its results improve. Nothing depends on it. */
export function gifSent(g: Gif, q: string) {
  if (!useSession.getState().features.klipyKey) return
  void fetch(`${base()}/share/${encodeURIComponent(g.id)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer_id: visitor(), ...(q ? { q } : {}) }) }).catch(() => {})
}
