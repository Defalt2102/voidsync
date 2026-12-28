/** Pictures in blocks: no larger a copy than needed, and let go once they're far off the screen. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { camera, isStacked, onCamera } from '../state/board.ts'
import { fit, stepOf } from './fit.ts'
import { useRemoteImage } from './remoteImage.ts'

const useScale = create(() => ({ by: 1 }))
const measure = () => { const by = stepOf(devicePixelRatio * (isStacked() ? 1 : camera.s)); if (by !== useScale.getState().by) useScale.setState({ by }) }
onCamera(measure); addEventListener('resize', measure)

/** Whether a copy this wide still looks sharp there. */
export const useEnough = (width: number, copy: number) => useScale(s => width * s.by <= copy * 1.12)

/** Stands in for a picture that was let go. Its place stays as it is. */
export const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='
const WAIT = 20_000, NEAR = 900
const hears = new WeakMap<Element, (near: boolean) => void>(), asleep = new Set<Element>()
/** Also what's cut off by its block, but a short way of scrolling away. */
function near(el: Element) {
  const r = el.getBoundingClientRect(), box = el.closest('.block-body')?.getBoundingClientRect()
  const by = (b: { left: number; top: number; right: number; bottom: number }) => r.right > b.left - NEAR && r.left < b.right + NEAR && r.bottom > b.top - NEAR && r.top < b.bottom + NEAR
  return by({ left: 0, top: 0, right: innerWidth, bottom: innerHeight }) && (!box || by(box))
}
/** Older browsers can't tell what's near inside something that scrolls. There pictures stay. */
const eye = 'scrollMargin' in IntersectionObserver.prototype
  ? new IntersectionObserver(all => {
    for (const e of all) hears.get(e.target)?.(e.isIntersecting)
    // Where one comes back, those around it do too, so nobody scrolls into empty ones.
    const blocks = new Set(all.filter(e => e.isIntersecting).map(e => e.target.closest('.block-body')))
    if (blocks.size) for (const el of [...asleep]) if (blocks.has(el.closest('.block-body')) && near(el)) hears.get(el)?.(true)
  }, { rootMargin: `${NEAR}px`, scrollMargin: `${NEAR}px` } as IntersectionObserverInit) : null

/** `side` is the longer side it gets, in CSS pixels. Give the `ref` to the picture, which has to keep its size by itself. */
export function useThumb(url: string, side: number, /** By someone, in a chat. See remoteImage.ts. */ sent = false) {
  const by = useScale(s => s.by), [away, setAway] = useState(false), [bad, setBad] = useState<string | null>(null), most = useRef({ url, side: 0 })
  // Once there, the larger one stays until the picture goes.
  if (most.current.url !== url || away) most.current = { url, side: 0 }
  most.current.side = Math.max(most.current.side, side * by)
  const small = bad === url ? url : fit(url, most.current.side), { src, failed, onError } = useRemoteImage(small, sent), again = failed && small !== url
  useEffect(() => { if (again) setBad(url) }, [again, url])
  const timer = useRef(0), seen = useRef<Element | null>(null)
  const ref = useCallback((el: HTMLImageElement | null) => {
    if (!eye) return
    clearTimeout(timer.current)
    if (seen.current) { eye.unobserve(seen.current); hears.delete(seen.current); asleep.delete(seen.current) }
    if (!(seen.current = el)) return
    const look = () => { if (near(el!)) timer.current = window.setTimeout(look, WAIT); else { asleep.add(el!); setAway(true) } }
    hears.set(el, seen => { clearTimeout(timer.current); if (seen) { asleep.delete(el); setAway(false) } else if (!asleep.has(el)) timer.current = window.setTimeout(look, WAIT) })
    eye.observe(el)
  }, [])
  return { ref, src: away ? NOTHING : src, failed: failed && !again, onError: () => { if (!away) onError() } }
}
