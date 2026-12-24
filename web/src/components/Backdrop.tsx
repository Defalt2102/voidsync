/** The backgrounds that are more than dots or stars. Painted once and then only moved, which costs next to nothing. Stars and lines on top are drawn by lib/dots.ts. */
import { useSession } from '../state/session.ts'
import { usePhone } from './Phone.tsx'

const PAINTED = ['nebula', 'aurora', 'retro', 'paper']
export function Backdrop() {
  const back = useSession(s => s.look.back)
  return usePhone() || !PAINTED.includes(back) ? null : <div className={`backdrop is-${back}`} aria-hidden key={back}><i /><i /><i /></div>
}
