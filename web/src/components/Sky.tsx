import { useEffect, useRef } from 'react'
import { startStarfield } from '../lib/starfield.ts'

/** Stars and nebula behind the sign-in screen. */
export function Sky() {
  const sky = useRef<HTMLCanvasElement>(null), nebula = useRef<HTMLCanvasElement>(null)
  useEffect(() => startStarfield(sky.current!, nebula.current!), [])
  return <div className="sky" aria-hidden><canvas ref={nebula} /><canvas ref={sky} /></div>
}
