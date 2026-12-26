/** A tour in a few pages with small moving pictures: the big releases (Showcase.tsx) and the first steps (Welcome.tsx). Looks: showcase.css. */
import { knob } from '../lib/knobs.ts'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { calm } from '../lib/calm.ts'
import { IconButton } from './ui.tsx'
import './showcase.css'

/** `kind` is said above the title. `warm` pages are tinted differently. */
export interface Page { id: string; name: string; kind: string; warm?: boolean; title: string; text: string; points: string[]; play: ReactNode }
/** How long a page stays, in ms. */
export function Tour<P extends Page>({ title, intro, groups, action, end, onClose }: {
  title: string; intro: string; groups: { name: string; pages: P[] }[]
  /** Something to do about the page that's shown. `hold` stops it from moving on by itself. */
  action?: (page: P, hold: () => void) => ReactNode
  /** Beside "Done" on the last page. */ end?: ReactNode; onClose: () => void
}) {
  const pages = groups.flatMap(g => g.pages), dialog = useRef<HTMLDialogElement>(null), [at, setAt] = useState(-1), [auto, setAuto] = useState(!calm()), [still, setStill] = useState(false)
  const s = pages[at], last = at === pages.length - 1, go = (n: number) => { setAuto(false); setAt(Math.max(-1, Math.min(pages.length - 1, n))) }
  useEffect(() => { dialog.current!.showModal(); dialog.current!.querySelector<HTMLElement>('.hello .primary')?.focus() }, [])
  useEffect(() => { if (!auto || still || last || at < 0) return; const t = setTimeout(() => setAt(at + 1), knob('tour-page')); return () => clearTimeout(t) }, [auto, still, at])
  // On the window: the button that was pressed last may be gone, and the focus with it.
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') go(at + 1); if (e.key === 'ArrowLeft') go(at - 1) }; addEventListener('keydown', key); return () => removeEventListener('keydown', key) }, [at])
  return (
    <dialog ref={dialog} className="showcase" aria-labelledby="showcase-title" onCancel={e => { e.preventDefault(); onClose() }}>
      <IconButton label="Close" className="shut" onClick={onClose}><X size={20} /></IconButton>
      {!s ? <div className="hello">
        <div className="orbit" aria-hidden>{pages.map((x, i) => <span key={x.id} style={{ '--i': i, '--n': pages.length } as object}><b>{x.name}</b></span>)}<i className="core" /></div>
        <h2 id="showcase-title">{title}</h2><p>{intro}</p>
        <div className="row"><button className="btn" onClick={onClose}>Skip</button><button className="btn primary" onClick={() => setAt(0)}>Show me<ArrowRight size={16} /></button></div>
      </div> : <div className="tour">
        <nav aria-label={title}>{groups.map(g => [<h3 key={g.name}>{g.name}</h3>, ...g.pages.map(x => { const i = pages.indexOf(x); return (
          <button key={x.id} type="button" aria-current={i === at ? 'step' : undefined} className={i < at ? 'past' : ''} onClick={() => go(i)}><span>{x.name}</span>{i === at && auto && !last && <i className={still ? 'still' : ''} />}</button>) })])}</nav>
        <div className="sc-page" key={s.id} onPointerEnter={e => { if (e.pointerType === 'mouse') setStill(true) }} onPointerLeave={() => setStill(false)}>
          <div className={`sc-show ${s.warm ? 'rework' : ''} is-${s.id}`} aria-hidden><div className="demo">{s.play}</div></div>
          <div className="sc-say"><small>{s.kind}</small><h2 id="showcase-title">{s.title}</h2><p>{s.text}</p><ul>{s.points.map(p => <li key={p}>{p}</li>)}</ul></div>
        </div>
        <footer>
          {action?.(s, () => setAuto(false))}
          <span className="count">{at + 1} of {pages.length}</span>
          <IconButton label="Back" onClick={() => go(at - 1)}><ArrowLeft size={18} /></IconButton>
          {last ? <>{end}<button className="btn primary" onClick={onClose}>Done</button></> : <button className="btn primary" onClick={() => go(at + 1)}>Next<ArrowRight size={16} /></button>}
        </footer>
      </div>}
    </dialog>
  )
}
