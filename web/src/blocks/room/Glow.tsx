/** Light around the picture, in its colours. Files are watched as they play, other sites only have a still picture. */
import { useEffect, useRef, type RefObject } from 'react'
import { calm } from '../../lib/calm.ts'
import type { Show } from './links.ts'
import { usePrefs } from './prefs.ts'
import type { Remote } from './Playing.tsx'

export function Glow({ show, remote }: { show: Show | null; remote: RefObject<Remote | null> }) {
  const { light, glow } = usePrefs(), canvas = useRef<HTMLCanvasElement>(null), moving = show?.kind === 'file' && !show.audio
  useEffect(() => {
    const c = canvas.current
    if (!light || !moving || !c) return
    const g = c.getContext('2d')!
    let near = true, last = -1
    const io = new IntersectionObserver(([e]) => { near = e.isIntersecting })
    io.observe(c)
    // It's a blur in the end, so a few tiny pictures a second do.
    const t = setInterval(() => {
      const v = remote.current?.el as HTMLVideoElement | undefined
      if (!near || document.hidden || !v?.videoWidth || v.readyState < 2 || v.currentTime === last) return
      last = v.currentTime
      g.globalAlpha = 0.35
      g.drawImage(v, 0, 0, c.width, c.height)
    }, calm() ? 2000 : 125)
    return () => { clearInterval(t); io.disconnect() }
  }, [light, moving])
  if (!light) return null
  return (
    <div className="halo" aria-hidden style={{ opacity: glow / 100 }}>
      {moving ? <canvas ref={canvas} width={48} height={27} /> : show?.cover ? <img key={show.cover} src={show.cover} alt="" draggable={false} /> : <i />}
    </div>
  )
}
