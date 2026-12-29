/**
 * Pictures that can be dragged out of the browser: into Discord, another program or a folder.
 * No page can put a file on a drag. Browsers only do it themselves, for an `<img>` that's taken hold of (`pull` in base.css lets them),
 * and what they hand over is what that `<img>` shows at that moment. So once a picture is pointed at, it shows the whole one instead of its small copy.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { waysTo } from './remoteImage.ts'
import { ART, PIC } from './drag.ts'

/** What's dragged is a picture of VoidSync's own. Browsers add a file and an address to it, which aren't meant for a player, for example. */
export const ours = (types: readonly string[]) => types.includes(ART) || types.includes(PIC)

const REST = 70, KEEP = 4000
interface Shown { ref: (el: HTMLImageElement | null) => void; src: string | undefined; onError: () => void }
/** For the `<img>` that `useThumb` shows something in. `url` is the whole picture, or undefined for videos and what's covered. */
export function usePull(url: string | undefined, { ref: own, src: small, onError }: Shown) {
  const [got, setGot] = useState<{ url: string; src: string } | null>(null), [el, setEl] = useState<HTMLImageElement | null>(null), latest = useRef(small)
  latest.current = small
  useEffect(() => {
    if (!el || !url) return
    let timer = 0, turn = 0, there = false
    async function load() {
      const mine = ++turn
      there = true
      for (const way of waysTo(url!)) {
        const src = await way().then(async s => { if (s !== latest.current) { const i = new Image(); i.referrerPolicy = 'no-referrer'; i.src = s; await i.decode() } return s }).catch(() => null)
        if (mine !== turn) return
        if (src) return setGot({ url: url!, src })
      }
    }
    const enter = (e: PointerEvent) => { clearTimeout(timer); if (e.pointerType !== 'touch' && !there) timer = window.setTimeout(load, REST) }
    // Held before that short wait was over.
    const down = (e: PointerEvent) => { if (e.pointerType !== 'touch' && !there) { clearTimeout(timer); void load() } }
    // Whole pictures are large, so they don't stay for long.
    const leave = () => { clearTimeout(timer); timer = window.setTimeout(() => { turn++; there = false; setGot(null) }, KEEP) }
    el.addEventListener('pointerenter', enter); el.addEventListener('pointerdown', down); el.addEventListener('pointerleave', leave)
    return () => { clearTimeout(timer); turn++; el.removeEventListener('pointerenter', enter); el.removeEventListener('pointerdown', down); el.removeEventListener('pointerleave', leave) }
  }, [url, el])
  const ref = useCallback((e: HTMLImageElement | null) => { own(e); setEl(e) }, [own]), whole = got && got.url === url ? got.src : undefined
  return { ref, src: whole ?? small, onError: whole ? () => setGot(null) : onError, className: url ? 'pull' : undefined }
}
