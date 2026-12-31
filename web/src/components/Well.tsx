/** A black hole in the dots of the canvas, behind what stands in the same box: components/Renew.tsx pulls the old version into it, WhatsNew.tsx comes out of it. */
import { useEffect, useRef, type RefObject } from 'react'
import { startWell, type Well as Pull } from '../lib/well.ts'
import { Void } from './Void.tsx'
import './well.css'

export function Well({ pull, out = false }: { /** To move the dots from outside. */ pull?: RefObject<Pull | null>; out?: boolean }) {
  const dots = useRef<HTMLCanvasElement>(null), hole = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const w = startWell(dots.current!, hole.current!, out)
    if (pull) pull.current = w
    return () => { w.stop(); if (pull) pull.current = null }
  }, [])
  return <><canvas ref={dots} className="well-dots" aria-hidden /><div ref={hole} className="well-hole"><Void /></div></>
}
