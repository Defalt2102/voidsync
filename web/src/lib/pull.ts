/**
 * Pictures that can be dragged out of the browser: into Discord, another program or a folder.
 * No page can put a file on a drag. Browsers only do it themselves, for an `<img>` that's taken hold of (`pull` in base.css lets them),
 * and what they hand over is what that `<img>` shows at that moment. So once the mouse rests on a picture or presses it, it shows the whole one instead of its small copy.
 */
import { useCallback, useRef, useState } from 'react'
import { waysTo } from './remoteImage.ts'
import { ART, PIC } from './drag.ts'

/** What's dragged is a picture of VoidSync's own. Browsers add a file and an address to it, which aren't meant for a player, for example. */
export const ours = (types: readonly string[]) => types.includes(ART) || types.includes(PIC)

/** How long the mouse lies still on one before it's loaded. Pressing it doesn't wait. */
const REST = 300, KEEP = 4000
/**
 * Whole pictures are ten times as large as what blocks show, and everything else waits while they load. So there's only ever one on its way,
 * never for a mouse that's just passing or a page that's scrolled under it, and leaving gives it up.
 */
let stop = () => {}
async function fetchWhole(url: string, now: string | undefined, soon: boolean, done: (src: string) => void) {
  stop()
  let here = true, img: HTMLImageElement | null = null
  const mine = stop = () => { here = false; if (img) img.src = ''; if (stop === mine) stop = () => {} }
  for (const way of waysTo(url)) {
    const src = await way().then(async s => {
      if (s === now || !here) return s
      img = new Image(); img.referrerPolicy = 'no-referrer'; img.fetchPriority = soon ? 'high' : 'low'; img.src = s
      await img.decode()
      return s
    }).catch(() => null)
    if (!here) return
    if (src) { img = null; stop = () => {}; return done(src) }
  }
}
interface Shown { ref: (el: HTMLImageElement | null) => void; src: string | undefined; onError: () => void }
/** For the `<img>` that `useThumb` shows something in. `url` is the whole picture, or undefined for videos and what's covered. */
export function usePull(url: string | undefined, { ref: own, src: small, onError }: Shown) {
  const [got, setGot] = useState<{ url: string; src: string } | null>(null), whole = got && got.url === url ? got.src : undefined
  const latest = useRef({ url, small, whole }), off = useRef(() => {})
  latest.current = { url, small, whole }
  const ref = useCallback((el: HTMLImageElement | null) => {
    own(el); off.current()
    if (!el) return
    let timer = 0, on = false
    const quiet = new AbortController(), o = { signal: quiet.signal }
    const load = (soon: boolean) => {
      const { url, small, whole } = latest.current
      clearTimeout(timer)
      if (!url || whole) return
      on = true; void fetchWhole(url, small, soon, src => { on = false; setGot({ url, src }) })
    }
    // Scrolling tells of an enter, but not of moves.
    el.addEventListener('pointermove', e => { clearTimeout(timer); if (e.pointerType !== 'touch' && !on && !e.buttons) timer = window.setTimeout(load, REST, false) }, o)
    el.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch' && !e.button) load(true) }, o)
    el.addEventListener('pointerleave', () => {
      clearTimeout(timer)
      if (on) { on = false; stop() }
      if (latest.current.whole) timer = window.setTimeout(setGot, KEEP, null)
    }, o)
    off.current = () => { quiet.abort(); clearTimeout(timer); if (on) stop(); off.current = () => {} }
  }, [own])
  return { ref, src: whole ?? small, onError: whole ? () => setGot(null) : onError, className: url ? 'pull' : undefined }
}
