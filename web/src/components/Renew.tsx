/** "There's a new version, reload": the old number falls into the void, the new one comes out. Reloading pulls the rest in after it. */
import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { calm } from '../lib/calm.ts'
import { newer } from '../lib/notes.ts'
import { useOverlay } from '../lib/overlay.ts'
import { useRenew, type Renewal } from '../state/renew.ts'
import { IconButton } from './ui.tsx'
import './renew.css'

/** How long everything takes to fall in, as in renew.css. */
const FALL = 850
const free = () => !document.hidden && !document.fullscreenElement
/** Nobody should miss it in another tab, or be torn out of a film. */
export function Renew() {
  const { now, later } = useRenew(), [ready, setReady] = useState(free)
  useEffect(() => {
    if (!now || ready) return
    const look = () => { if (free()) setReady(true) }
    look()
    document.addEventListener('visibilitychange', look); document.addEventListener('fullscreenchange', look)
    return () => { document.removeEventListener('visibilitychange', look); document.removeEventListener('fullscreenchange', look) }
  }, [now, ready])
  useEffect(() => { if (!now) return; setReady(free()) }, [now])
  return now && !later && ready ? <Popup key={now.at} r={now} /> : null
}
/** For whoever chose "Later". */
export function RenewButton() {
  const { now, later } = useRenew()
  return now && later ? <IconButton className="to-renew" label={`Reload for version ${now.version}`} onClick={() => useRenew.setState({ later: false })}><RefreshCw size={18} /></IconButton> : null
}

const digits = (v: string) => [...v].map((c, i, all) => <span key={i} style={{ '--i': i, '--x': i - (all.length - 1) / 2 } as object}>{c}</span>)
function Popup({ r }: { r: Renewal }) {
  const dialog = useRef<HTMLDialogElement>(null), [going, setGoing] = useState(false)
  const later = () => { if (!going) useRenew.setState(r.preview ? { now: null, later: false } : { later: true }) }
  // The focus is on the window itself: someone in the middle of a message shouldn't reload with their next key.
  useOverlay(dialog, true, later)
  const topics = r.news.filter(n => newer(n.version, __VERSION__) || (r.preview && n.version === r.version)).flatMap(n => n.topics), shown = topics.slice(0, 5)
  function go() {
    setGoing(true)
    setTimeout(() => { if (r.preview) useRenew.setState({ now: null }); else location.reload() }, calm() ? 0 : FALL)
  }
  return (
    <dialog ref={dialog} className={`renew ${going ? 'going' : ''}`} tabIndex={-1} data-first aria-labelledby="renew" onCancel={e => { e.preventDefault(); later() }}>
      <div className="rn-sky" aria-hidden>
        <i className="rn-dust" />
        <div className="rn-pull">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ '--i': i } as object} />)}</div>
        <div className="rn-hole"><i className="glow" /><i className="rn-disc" /><i className="ring" /></div>
        <i className="rn-wave" /><i className="rn-wave two" />
        {Array.from({ length: 16 }, (_, i) => <i key={i} className="rn-spark" style={{ '--i': i, '--far': `${110 + (i * 53) % 90}px` } as object} />)}
        {r.version !== __VERSION__ && <b className="was">{digits(__VERSION__)}</b>}
        <b className="now">{digits(r.version)}</b>
      </div>
      <div className="rn-say">
        <h2 id="renew">A new VoidSync is here</h2>
        <p>Reload to move on to version {r.version}. It takes a moment, and your boards and the message you’re typing stay.</p>
        {shown.length > 0 && <ul>{shown.map((t, i) => <li key={t} style={{ '--i': i } as object}>{t}</li>)}{topics.length > shown.length && <li style={{ '--i': shown.length } as object}>and more</li>}</ul>}
        <div className="row"><button type="button" className="btn" onClick={later}>Later</button><button type="button" className="btn primary" disabled={going} onClick={go}><RefreshCw size={16} />Reload now</button></div>
      </div>
    </dialog>
  )
}
