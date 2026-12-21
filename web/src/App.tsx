import { useEffect, useRef } from 'react'
import { MotionConfig } from 'motion/react'
import { AuthScreen } from './components/AuthScreen.tsx'
import { Canvas } from './components/Canvas.tsx'
import { Lightbox } from './components/Lightbox.tsx'
import { SidePanel } from './components/SidePanel.tsx'
import { Toasts } from './components/Toasts.tsx'
import { TopBar } from './components/TopBar.tsx'
import { VoidDock } from './components/VoidDock.tsx'
import { errorText } from './lib/api.ts'
import { startStarfield } from './lib/starfield.ts'
import { loadBoard } from './state/board.ts'
import { loadLibrary } from './state/library.ts'
import { boot, useSession } from './state/session.ts'
import { loadSocial, useUnread } from './state/social.ts'
import { toast } from './state/ui.ts'

function Sky() {
  const sky = useRef<HTMLCanvasElement>(null), nebula = useRef<HTMLCanvasElement>(null)
  useEffect(() => startStarfield(sky.current!, nebula.current!), [])
  return <div className="sky" aria-hidden><canvas className="nebula" ref={nebula} /><canvas className="stars" ref={sky} /></div>
}

export function App() {
  const { ready, error } = useSession()
  const id = useSession(s => s.me?.id)
  const unread = useUnread()
  useEffect(() => { document.title = unread ? `(${unread}) VoidSync` : 'VoidSync' }, [unread])
  useEffect(() => {
    if (!id) return
    // Blocks can show up before the library and chats have arrived.
    for (const load of [loadBoard, loadLibrary, loadSocial]) load().catch(e => toast(errorText(e)))
  }, [id])

  return (
    <MotionConfig reducedMotion="user">
      <Sky />
      {id ? <><Canvas /><TopBar /><VoidDock /><SidePanel /><Lightbox /></> : ready ? <AuthScreen /> : error && (
        <main className="offline"><p>{error}</p><button className="btn primary" onClick={() => void boot()}>Try again</button></main>
      )}
      <Toasts />
    </MotionConfig>
  )
}
