/** "There's a new version, reload": the old number falls into the black hole, the new one comes out of it. Reloading pulls the rest in after it. */
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { RefreshCw } from 'lucide-react'
import { calm } from '../lib/calm.ts'
import { newer } from '../lib/notes.ts'
import { useOverlay } from '../lib/overlay.ts'
import { fall, ribbon } from '../lib/ribbon.ts'
import type { Well as Pull } from '../lib/well.ts'
import { useInLine } from '../state/queue.ts'
import { useRenew, type Renewal } from '../state/renew.ts'
import { IconButton } from './ui.tsx'
import { Well } from './Well.tsx'
import './renew.css'

/** How long everything takes to fall in, as in renew.css. */
const FALL = 1050
/** When the old number starts to fall, when the new one comes out, and how long each of them takes. */
const OLD = 500, NEW = 1450, IN = 1000, OUT = 1150
export function Renew() {
  const { now, later } = useRenew(), on = useInLine('renew', !!now && !later, !!now?.preview)
  return on ? <Popup key={now!.at} r={now!} /> : null
}
/** For whoever chose "Later". */
export function RenewButton() {
  const { now, later } = useRenew()
  return now && later ? <IconButton className="to-renew" label={`Reload for version ${now.version}`} onClick={() => useRenew.setState({ later: false })}><RefreshCw size={18} /></IconButton> : null
}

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
  const get = (which: string) => [...dialog.current!.querySelectorAll<HTMLElement>(which)], stop = useRef(() => {}), timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const pull = (lines: HTMLElement[], ms: number, out = false) => { stop.current(); stop.current = ribbon(get('canvas.rn-ribbon')[0] as HTMLCanvasElement, get('.rn-sky')[0], get('.well-hole')[0], lines, ms, out) }
  useEffect(() => {
    if (calm()) return
    const old = get('.was'), fresh = get('.now'), out = was ? NEW : OLD, hole = get('.well-hole')[0]
    for (const o of old) o.style.opacity = '1'
    for (const f of fresh) f.style.opacity = '0'
    timers.current = [
      setTimeout(() => well.current?.pull(1), 250),
      ...(was ? [setTimeout(() => { pull(old, IN); well.current?.pull(1.25) }, OLD)] : []),
      // It swallows, and gives back.
      setTimeout(() => { pull(fresh, OUT, true); well.current?.pull(1); well.current?.wave(); hole.animate({ scale: [1, 1.09, 1] }, { duration: 700, easing: 'cubic-bezier(.3, 0, .3, 1)' }) }, out),
    ]
    return () => { timers.current.forEach(clearTimeout); stop.current() }
  }, [])
  function go() {
    setGoing(true)
    if (!calm()) {
      // Whoever is quick doesn't wait for the numbers to change.
      timers.current.forEach(clearTimeout); for (const o of get('.was')) o.style.opacity = '0'
      const hole = get('.well-hole')[0].getBoundingClientRect()
      get('[data-fall]').reverse().forEach((p, i, all) => fall(p, hole, i / all.length * 200, 620))
      pull(get('h2 [data-line], .now'), 880); well.current?.swallow(FALL - 150)
    }
    setTimeout(() => { if (r.preview) useRenew.setState({ now: null }); else location.reload() }, calm() ? 0 : FALL)
  }
  return (
    <dialog ref={dialog} className={`renew ${going ? 'going' : ''}`} tabIndex={-1} data-first aria-labelledby="renew" onCancel={e => { e.preventDefault(); later() }}>
      <div className="rn-sky">
        <Well pull={well} /><canvas className="rn-ribbon" aria-hidden />
        <h2 id="renew" aria-label={`VoidSync ${r.version} is here`}>
          <span data-line>VoidSync</span>
          <b style={{ '--wide': Math.max(width(r.version), width(was ?? '')) } as CSSProperties}><span className="now">{r.version}</span>{was && <span className="was">{was}</span>}</b>
          <span data-line>is here</span>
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
