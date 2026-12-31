/** "There's a new version, reload": the old number falls into the black hole, the new one comes out of it. Reloading pulls the rest in after it. */
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { RefreshCw } from 'lucide-react'
import { calm } from '../lib/calm.ts'
import { newer } from '../lib/notes.ts'
import { useOverlay } from '../lib/overlay.ts'
import type { Well as Pull } from '../lib/well.ts'
import { useInLine } from '../state/queue.ts'
import { useRenew, type Renewal } from '../state/renew.ts'
import { IconButton } from './ui.tsx'
import { Well } from './Well.tsx'
import './renew.css'

/** How long everything takes to fall in, as in renew.css. */
const FALL = 950
/** When the old number starts to fall, and when the new one comes out. */
const OLD = 550, NEW = 1250
export function Renew() {
  const { now, later } = useRenew(), on = useInLine('renew', !!now && !later, !!now?.preview)
  return on ? <Popup key={now!.at} r={now!} /> : null
}
/** For whoever chose "Later". */
export function RenewButton() {
  const { now, later } = useRenew()
  return now && later ? <IconButton className="to-renew" label={`Reload for version ${now.version}`} onClick={() => useRenew.setState({ later: false })}><RefreshCw size={18} /></IconButton> : null
}

/** From where it stands into the hole, in a curve and stretched on the way. `back`: out of it. */
function fall(el: Element, hole: DOMRect, delay: number, back = false) {
  const b = el.getBoundingClientRect(), x = hole.left + hole.width / 2 - b.left - b.width / 2, y = hole.top + hole.height / 2 - b.top - b.height / 2, far = Math.hypot(x, y) || 1, side = Math.min(70, far * .3), turn = Math.atan2(y, x) * 180 / Math.PI
  const place = { translate: '0 0', rotate: '0deg', scale: '1 1', opacity: 1 }
  const way = { translate: `${x * .5 + y / far * side}px ${y * .5 - x / far * side}px`, rotate: `${turn * .5}deg`, scale: '.9 .55', opacity: 1, offset: back ? .4 : .6 }
  const inside = { translate: `${x}px ${y}px`, rotate: `${turn}deg`, scale: '.25 .02', opacity: .6 }
  return back ? el.animate([{ ...inside, opacity: 0 }, way, place], { duration: 700, delay, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' })
    : el.animate([place, way, inside, { ...inside, opacity: 0, offset: 1 }], { duration: 560, delay, easing: 'cubic-bezier(.6, 0, .9, .6)', fill: 'both' })
}
const digits = (v: string) => [...v].map((c, i) => <i key={i}>{c}</i>)
/** About how wide it is, in its own text size, so long ones fit too. */
const width = (v: string) => [...v].reduce((n, c) => n + (c === '.' ? .34 : c === '1' ? .62 : .9), 0)
function Popup({ r }: { r: Renewal }) {
  const dialog = useRef<HTMLDialogElement>(null), well = useRef<Pull>(null), [going, setGoing] = useState(false)
  const later = () => { if (!going) useRenew.setState(r.preview ? { now: null, later: false } : { later: true }) }
  // The focus is on the window itself: someone in the middle of a message shouldn't reload with their next key.
  useOverlay(dialog, true, later)
  // In a preview this page has the new version already, so it shows what the last edition brought, and comes from the one before.
  const news = r.preview ? r.news.slice(0, 1) : r.news.filter(n => newer(n.version, __VERSION__)), topics = news.flatMap(n => n.topics), shown = topics.slice(0, 5)
  const was = r.version !== __VERSION__ ? __VERSION__ : r.preview ? r.news.find(n => n.version !== r.version)?.version : undefined
  const parts = (which: string) => [...dialog.current!.querySelectorAll(which)], hole = () => dialog.current!.querySelector('.well-hole')!.getBoundingClientRect()
  useEffect(() => {
    if (calm()) return
    const at = hole(), out = was ? NEW : OLD
    parts('.was i').forEach((d, i, all) => fall(d, at, OLD + (all.length - 1 - i) * 60))
    parts('.now i').forEach((d, i) => fall(d, at, out + i * 55, true))
    const timers = [setTimeout(() => well.current?.pull(1), 250), setTimeout(() => well.current?.wave(), out)]
    return () => timers.forEach(clearTimeout)
  }, [])
  function go() {
    setGoing(true)
    if (!calm()) { const at = hole(); parts('[data-fall], .now i').reverse().forEach((p, i, all) => fall(p, at, i / all.length * 260)); well.current?.swallow(FALL - 150) }
    setTimeout(() => { if (r.preview) useRenew.setState({ now: null }); else location.reload() }, calm() ? 0 : FALL)
  }
  return (
    <dialog ref={dialog} className={`renew ${going ? 'going' : ''}`} tabIndex={-1} data-first aria-labelledby="renew" onCancel={e => { e.preventDefault(); later() }}>
      <div className="rn-sky">
        <Well pull={well} />
        <h2 id="renew" aria-label={`VoidSync ${r.version} is here`}>
          <span data-fall>VoidSync</span>
          <b style={{ '--wide': Math.max(width(r.version), width(was ?? '')) } as CSSProperties}><span className="now">{digits(r.version)}</span>{was && <span className="was">{digits(was)}</span>}</b>
          <span data-fall>is here</span>
        </h2>
        {shown.length ? <ul>{shown.map((t, i) => <li key={t} style={{ '--i': i } as CSSProperties} data-fall>{t}</li>)}{topics.length > shown.length && <li style={{ '--i': shown.length } as CSSProperties} data-fall>and more</li>}</ul> : <p data-fall>Small fixes and tweaks this time.</p>}
      </div>
      <div className="rn-foot">
        <p data-fall>Reloading takes a moment. Your boards and the message you’re typing stay.</p>
        <button type="button" className="btn" data-fall onClick={later}>Later</button>
        <button type="button" className="btn primary" data-fall disabled={going} onClick={go} onPointerEnter={() => well.current?.pull(1.3)} onPointerLeave={() => well.current?.pull(1)}><RefreshCw size={16} />Reload now</button>
      </div>
    </dialog>
  )
}
