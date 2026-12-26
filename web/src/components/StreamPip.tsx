/** The stream someone watches, small, while no User Streams block is in sight. It can be dragged anywhere. */
import { useEffect, useRef, useState, type PointerEvent as Press } from 'react'
import { Maximize2, X } from 'lucide-react'
import { Loudness, Said, Screen } from '../blocks/stream/Screen.tsx'
import { go } from '../lib/go.ts'
import { called } from '../state/social.ts'
import { tuneOut, useTuned } from '../state/tuned.ts'
import { IconButton } from './ui.tsx'
import '../blocks/stream.css'

export default function StreamPip() {
  const all = useTuned(s => s.all), big = useTuned(s => s.big), box = useRef<HTMLElement>(null), [at, setAt] = useState<{ x: number; y: number } | null>(null), t = (big && all[big]) || Object.values(all).at(-1)
  const ended = t?.now === 'ended'
  useEffect(() => { if (!ended) return; const c = setTimeout(tuneOut, 6000, t!.live.peer); return () => clearTimeout(c) }, [ended, t?.live.peer])
  if (!t) return null
  const drag = (e: Press) => {
    if (e.button || (e.target as Element).closest('button, input')) return
    e.preventDefault()
    const r = box.current!.getBoundingClientRect(), dx = e.clientX - r.x, dy = e.clientY - r.y
    const move = (m: PointerEvent) => setAt({ x: Math.max(6, Math.min(innerWidth - r.width - 6, m.clientX - dx)), y: Math.max(6, Math.min(innerHeight - r.height - 6, m.clientY - dy)) })
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const back = () => go(`streams:${t.live.user.id}`)
  return (
    <section ref={box} className="live-pip" aria-label={`${called(t.live.user)}’s stream`} style={at ? { left: at.x, top: at.y, right: 'auto', bottom: 'auto' } : undefined} onPointerDown={drag} onDoubleClick={e => { if (!(e.target as Element).closest('button, input')) back() }}>
      {t.live.preview && t.now === 'connecting' && <img src={t.live.preview} alt="" draggable={false} />}
      <Screen stream={t.stream} /><Said t={t} />
      <header><b>{called(t.live.user)}</b><IconButton label="Back to the block" onClick={back}><Maximize2 size={15} /></IconButton><IconButton label="Stop watching" onClick={() => tuneOut(t.live.peer)}><X size={16} /></IconButton></header>
      {t.now === 'on' && <footer><Loudness t={t} /></footer>}
    </section>
  )
}
