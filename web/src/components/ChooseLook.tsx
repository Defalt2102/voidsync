/** The first question for new people: the canvas or Application mode. The pictures are real ones, taken by scripts/looks.ts. */
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Maximize2, X } from 'lucide-react'
import type { Layout } from '../../../shared/types.ts'
import { setView, useInApp } from '../state/app.ts'
import { IconButton } from './ui.tsx'
import './choose-look.css'

const LOOKS: { id: Layout; name: string; text: string; shots: [string, string][] }[] = [
  { id: 'canvas', name: 'Canvas', text: 'An endless space. Your blocks lie side by side, and you arrange them as you like.', shots: [['canvas', 'Several blocks at once'], ['canvas-chat', 'A chat beside a video']] },
  { id: 'app', name: 'Application mode', text: 'Like the chat apps you know. Groups, blocks and messages on the left, one of them open.', shots: [['app-group', 'A group with its chat'], ['app-block', 'A block that fills the window'], ['app-profile', 'A profile']] },
]
export function ChooseLook({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), now = useInApp() ? 'app' : 'canvas', [at, setAt] = useState<Record<string, number>>({ canvas: 0, app: 0 }), [big, setBig] = useState<string | null>(null)
  useEffect(() => { dialog.current!.showModal() }, [])
  return (
    <dialog ref={dialog} className="choose-look" aria-labelledby="choose-look" onCancel={e => { e.preventDefault(); if (big) setBig(null); else onClose() }}>
      <IconButton label="Close" className="shut" onClick={onClose}><X size={20} /></IconButton>
      <h2 id="choose-look">How should VoidSync look?</h2><p className="dim">Both have the same blocks, chats and friends. You can switch at any time with the icon at the bottom right.</p>
      <div className="both">{LOOKS.map(l => { const [shot, about] = l.shots[at[l.id]]; return (
        <article key={l.id} className={now === l.id ? 'now' : ''}>
          <button type="button" className="main" aria-label={`${about}. Look closer`} onClick={() => setBig(shot)}><img src={`/looks/${shot}.webp`} alt={about} /><i><Maximize2 size={16} /></i></button>
          <div className="more">{l.shots.map(([s, name], i) => <button key={s} type="button" aria-label={name} aria-pressed={i === at[l.id]} onClick={() => setAt({ ...at, [l.id]: i })}><img src={`/looks/${s}.webp`} alt="" /></button>)}<span>{about}</span></div>
          <h3>{l.name}</h3><p>{l.text}</p>
          <button type="button" className="btn primary" onClick={() => { if (now !== l.id) setView(l.id); onDone() }}>{l.id === 'canvas' ? 'Use the canvas' : 'Use Application mode'}<ArrowRight size={16} /></button>
        </article>) })}</div>
      {big && <button type="button" className="closer" aria-label="Back" autoFocus onClick={() => setBig(null)}><img src={`/looks/${big}.webp`} alt="" /></button>}
    </dialog>
  )
}
