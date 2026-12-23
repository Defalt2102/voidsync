/** A tour through one big release, instead of its notes. Shown once to those who update, and from the notes again. */
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Plus, X } from 'lucide-react'
import { calm } from '../lib/calm.ts'
import { addBlock, offered } from '../state/board.ts'
import { scenes } from './showcase/scenes.tsx'
import { IconButton } from './ui.tsx'
import './showcase.css'

/** How long a scene stays, in ms. */
const STAY = 7500
export default function Showcase({ onClose, onNotes }: { onClose: () => void; onNotes: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), [at, setAt] = useState(-1), [auto, setAuto] = useState(!calm()), [still, setStill] = useState(false), [added, setAdded] = useState<string[]>([])
  const s = scenes[at], last = at === scenes.length - 1, go = (n: number) => { setAuto(false); setAt(Math.max(-1, Math.min(scenes.length - 1, n))) }
  useEffect(() => { dialog.current!.showModal(); dialog.current!.querySelector<HTMLElement>('.hello .primary')?.focus() }, [])
  useEffect(() => { if (!auto || still || last || at < 0) return; const t = setTimeout(() => setAt(at + 1), STAY); return () => clearTimeout(t) }, [auto, still, at])
  // On the window: the button that was pressed last may be gone, and the focus with it.
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') go(at + 1); if (e.key === 'ArrowLeft') go(at - 1) }; addEventListener('keydown', key); return () => removeEventListener('keydown', key) }, [at])
  const nav = (rework: boolean) => scenes.map((x, i) => (!!x.rework === rework ? <button key={x.id} type="button" aria-current={i === at ? 'step' : undefined} className={i < at ? 'past' : ''} onClick={() => go(i)}><span>{x.name}</span>{i === at && auto && !last && <i className={still ? 'still' : ''} />}</button> : null))
  return (
    <dialog ref={dialog} className="showcase" aria-labelledby="showcase-title" onCancel={e => { e.preventDefault(); onClose() }}>
      <IconButton label="Close" className="shut" onClick={onClose}><X size={20} /></IconButton>
      {!s ? <div className="hello">
        <div className="orbit" aria-hidden>{scenes.map((x, i) => <span key={x.id} style={{ '--i': i, '--n': scenes.length } as object}><b>{x.name}</b></span>)}<i className="core" /></div>
        <h2 id="showcase-title">Eight new blocks</h2><p>And notes, the collection and the guessing game, rebuilt. Have a look around, it takes about a minute.</p>
        <div className="row"><button className="btn" onClick={onClose}>Skip</button><button className="btn primary" onClick={() => setAt(0)}>Show me<ArrowRight size={16} /></button></div>
      </div> : <div className="tour">
        <nav aria-label="What’s new"><h3>New blocks</h3>{nav(false)}<h3>Reworked</h3>{nav(true)}</nav>
        <div className="sc-page" key={s.id} onPointerEnter={e => { if (e.pointerType === 'mouse') setStill(true) }} onPointerLeave={() => setStill(false)}>
          <div className={`sc-show ${s.rework ? 'rework' : ''} is-${s.id}`} aria-hidden><div className="demo">{s.play}</div></div>
          <div className="sc-say"><small>{s.rework ? 'Reworked' : 'New block'}: {s.name}</small><h2 id="showcase-title">{s.title}</h2><p>{s.text}</p><ul>{s.points.map(p => <li key={p}>{p}</li>)}</ul></div>
        </div>
        <footer>
          {offered().includes(s.type) && <button className="btn" disabled={added.includes(s.id)} onClick={() => { setAuto(false); if (addBlock(s.type)) setAdded([...added, s.id]) }}>{added.includes(s.id) ? <><Check size={16} />On your board</> : <><Plus size={16} />Add to board</>}</button>}
          <span className="count">{at + 1} of {scenes.length}</span>
          <IconButton label="Back" onClick={() => go(at - 1)}><ArrowLeft size={18} /></IconButton>
          {last ? <><button className="btn" onClick={onNotes}>All release notes</button><button className="btn primary" onClick={onClose}>Done</button></> : <button className="btn primary" onClick={() => go(at + 1)}>Next<ArrowRight size={16} /></button>}
        </footer>
      </div>}
    </dialog>
  )
}
