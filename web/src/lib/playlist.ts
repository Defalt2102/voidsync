/**
 * What's in a YouTube playlist. YouTube's own player tells, so this browser asks one nobody sees: no key, and nothing for the server to do.
 * It gives out the first 200 videos.
 */
const HOME = 'https://www.youtube-nocookie.com', ID = /^[\w-]{11}$/
export const LONGEST = 200
export interface Listed { url: string; title?: string }

/** Which playlist a link leads to, and the video in it that it points at. A channel's is its uploads. */
export function listIn(url: string): { list: string; video: string | null } | null {
  let u: URL
  try { u = new URL(url) } catch { return null }
  const host = u.hostname.replace(/^(www|m)\./, ''), path = u.pathname.split('/').filter(Boolean)
  if (!['youtube.com', 'youtu.be', 'music.youtube.com', 'youtube-nocookie.com'].includes(host)) return null
  const list = u.searchParams.get('list') ?? (path[0] === 'channel' && /^UC[\w-]{22}$/.test(path[1] ?? '') ? `UU${path[1].slice(2)}` : '')
  const video = (host === 'youtu.be' ? path[0] : u.searchParams.get('v') ?? (['shorts', 'live', 'embed'].includes(path[0]) ? path[1] : null)) ?? null
  return /^[\w-]{2,100}$/.test(list) ? { list, video: video && ID.test(video) ? video : null } : null
}
/** Everything in it, beginning with the video the link points at. What came before that goes last. */
export function from(ids: string[], video: string | null) {
  const i = video ? ids.indexOf(video) : 0
  return i < 0 ? [video!, ...ids] : [...ids.slice(i), ...ids.slice(0, i)]
}

/** Empty if YouTube doesn't tell: it's private, or a mix made for one person. */
function idsOf(list: string, wait = 12_000) {
  return new Promise<string[]>(done => {
    const f = document.createElement('iframe')
    f.src = `${HOME}/embed/videoseries?${new URLSearchParams({ list, enablejsapi: '1', origin: location.origin })}`
    f.referrerPolicy = 'strict-origin-when-cross-origin'; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true')
    f.style.cssText = 'position:fixed;left:-9999px;top:0;width:320px;height:200px;border:0;visibility:hidden'
    const finish = (ids: string[]) => { clearInterval(asking); clearTimeout(late); removeEventListener('message', hear); f.remove(); done(ids) }
    function hear(e: MessageEvent) {
      if (e.source !== f.contentWindow || e.origin !== HOME) return
      let d: any
      try { d = JSON.parse(e.data) } catch { return }
      const ids = d?.info?.playlist
      if (Array.isArray(ids) && ids.length) finish([...new Set(ids.filter(id => typeof id === 'string' && ID.test(id)))])
      else if (d?.event === 'onError') finish([])
    }
    addEventListener('message', hear)
    // It starts talking once it has heard this.
    const asking = setInterval(() => f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), HOME), 200)
    const late = setTimeout(() => finish([]), wait)
    document.body.append(f)
  })
}
/** Their titles, several at once. Videos that are gone, private or can't be shown on other sites are left out. */
async function named(ids: string[], wait = 6000): Promise<Listed[]> {
  const titles = new Map<string, string>(), gone = new Set<string>(), signal = AbortSignal.timeout(wait), left = [...ids]
  await Promise.all(Array.from({ length: 12 }, async () => {
    for (let id = left.shift(); id && !signal.aborted; id = left.shift()) {
      try {
        const r = await fetch(`${HOME}/oembed?format=json&url=${encodeURIComponent(`https://youtu.be/${id}`)}`, { signal, credentials: 'omit' })
        if (r.ok) { const { title } = await r.json(); if (typeof title === 'string' && title.trim()) titles.set(id, title.trim().slice(0, 200)) } else if ([401, 403, 404].includes(r.status)) gone.add(id)
      } catch { /* it goes without a title */ }
    }
  }))
  // All of them refused says more about the asking than about the videos.
  const keep = titles.size ? ids.filter(id => !gone.has(id)) : ids
  return keep.map(id => ({ url: `https://www.youtube.com/watch?v=${id}`, ...(titles.has(id) && { title: titles.get(id) }) }))
}
export async function videosOf({ list, video }: { list: string; video: string | null }): Promise<{ videos: Listed[]; more: boolean }> {
  const ids = await idsOf(list)
  return ids.length ? { videos: await named(from(ids, video)), more: ids.length >= LONGEST } : { videos: [], more: false }
}
