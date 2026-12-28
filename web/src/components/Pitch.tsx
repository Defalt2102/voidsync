/** "Try Application mode": the canvas is torn into pieces, falls into the void, and the other look comes out, with real pictures of both. */
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Hash, LayoutDashboard, PictureInPicture2, UserRound } from 'lucide-react'
import { useOverlay } from '../lib/overlay.ts'
import { usePhone } from './Phone.tsx'
import { setView, useInApp } from '../state/app.ts'
import { putAway, useMalNews, usePitch } from '../state/pitch.ts'
import { useRenew } from '../state/renew.ts'
import './pitch.css'

const free = () => !document.hidden && !document.fullscreenElement && !document.querySelector('dialog[open]')
const MalNews = lazy(() => import('./MalNews.tsx'))
/** It waits until nobody is in the middle of a film or another window. */
function useTurn(wanted: boolean, at: number, now: boolean) {
  const [ready, setReady] = useState(false)
  useEffect(() => { if (!wanted) return setReady(false); if (free() || now) return setReady(true); const t = setInterval(() => { if (free()) setReady(true) }, 1500); return () => clearInterval(t) }, [wanted, at])
  return wanted && ready
}
export function Pitch() {
  const { at, preview } = usePitch(), app = useInApp(), phone = usePhone(), mal = useMalNews(), renew = useRenew(s => !!s.now && !s.later), wanted = !!at && !phone && !renew && (!app || preview)
  const first = useTurn(wanted, at, preview), second = useTurn(!!mal.at && !wanted && (!renew || mal.busy), mal.at, mal.preview)
  return first ? <Popup key={at} /> : second ? <Suspense><MalNews key={mal.at} /></Suspense> : null
}
/** The window of these popups: something to see, and what it's about. Its heading has `name` as its id. */
export function PitchWindow({ name, close, show, children }: { name: string; close: () => void; show: ReactNode; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useOverlay(dialog, true, close)
  return (
    <dialog ref={dialog} className={`pitch is-${name}`} tabIndex={-1} data-first aria-labelledby={name} onCancel={e => { e.preventDefault(); close() }}>
      <div className="pt-show" aria-hidden>{show}</div>
      <div className="pt-say">{children}</div>
    </dialog>
  )
}

const COLS = 6, ROWS = 4
/** Pieces of the picture of the canvas, each on its own way into the middle. */
const PIECES = Array.from({ length: COLS * ROWS }, (_, i) => { const x = i % COLS, y = Math.floor(i / COLS), dx = (COLS - 1) / 2 - x, dy = (ROWS - 1) / 2 - y; return { x, y, dx, dy, far: Math.hypot(dx, dy), turn: ((i * 47) % 9 - 4) * 40 } })
const GOOD = [[Hash, 'Groups as places', 'Chat, who’s online and blocks everyone shares'], [LayoutDashboard, 'Your blocks, one click away', 'In a sidebar, and the one you open fills the window'], [PictureInPicture2, 'Videos go on', 'In the corner, while you look at something else'], [UserRound, 'Full profiles', 'Beside every private chat']] as const
function Popup() {
  const app = useInApp()
  return (
    <PitchWindow name="pitch" close={putAway} show={<>
        <img className="pt-new" src="/looks/app-group.webp" alt="" />
        <div className="pt-old">{PIECES.map((p, i) => <i key={i} style={{ '--x': p.x, '--y': p.y, '--dx': p.dx, '--dy': p.dy, '--far': p.far, '--turn': `${p.turn}deg` } as object} />)}</div>
        <span className="pt-hole"><span className="void"><i className="void-glow" /><i className="void-disk" /><i className="void-halo" /><i className="void-core" /><i className="void-disk front" /></span></span></>}>
        <small>New look</small><h2 id="pitch">Meet Application mode</h2>
        <p>All of VoidSync, laid out like the chat apps you know. Your blocks, chats and friends are already in there.</p>
        <ul>{GOOD.map(([Icon, name, text]) => <li key={name}><Icon size={19} /><span><b>{name}</b>{text}</span></li>)}</ul>
        <div className="row"><button type="button" className="btn" onClick={putAway}>Not now</button><button type="button" className="btn primary" onClick={() => { putAway(); if (!app) void setView('app') }}>Try it<ArrowRight size={16} /></button></div>
        <p className="dim">The icon at the bottom right brings you back to the canvas, at any time.</p>
    </PitchWindow>
  )
}
