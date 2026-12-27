/**
 * Pictures from Danbooru, Gelbooru and Pixiv as they were posted. Feeds only name the site's reduced copy, which is what blocks show.
 * Opened large or downloaded, the original comes instead, once it's there. Its address follows from the copy's, all but the ending.
 */
import { useEffect, useState } from 'react'
import { originals } from './fit.ts'
import { original, waysTo } from './remoteImage.ts'

/** Which ending was right, by the address of the copy. */
const known = new Map<string, string>()
/** Where the original may be, the likeliest first. None if this is it already. */
export const wholes = (url: string) => { const u = original(url), k = known.get(u); return k ? [k] : originals(u) }
export const found = (url: string, whole: string) => void known.set(original(url), whole)

async function open(src: string) {
  const i = new Image()
  i.referrerPolicy = 'no-referrer'; i.src = src
  await i.decode()
  return i
}
/** The original, loaded and ready to show, or undefined for as long as there's none. Waits for `ready`, so the copy is there first. */
export function useWhole(url: string | undefined, ready: boolean): string | undefined {
  const [got, setGot] = useState<{ url: string; img: HTMLImageElement } | null>(null)
  useEffect(() => {
    if (!url || !ready) return
    let here = true
    void (async () => {
      for (const u of wholes(url)) for (const way of waysTo(u)) {
        if (!here) return
        const img = await way().then(open).catch(() => null)
        if (img) { found(url, u); if (here) setGot({ url, img }); return }
      }
    })()
    return () => { here = false }
  }, [url, ready])
  return got && got.url === url ? got.img.src : undefined
}
