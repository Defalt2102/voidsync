/** The backgrounds that are more than dots or stars. Painted once and then only moved, which costs next to nothing. Stars and lines on top are drawn by lib/dots.ts. */
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { BackPic } from '../../../shared/look.ts'
import { useSeen } from '../lib/flair.ts'
import { usePool } from '../lib/pool.tsx'
import { useRemoteImage } from '../lib/remoteImage.ts'
import { useSession, worn } from '../state/session.ts'
import { part } from '../lib/fresh.ts'
import { usePhone } from './Phone.tsx'

const Scenery = lazy(() => part(() => import('./Scenery.tsx')))

const PAINTED = ['nebula', 'aurora', 'retro', 'paper']
export function Backdrop() {
  const { back, pic } = worn(useSession()), phone = usePhone()
  if (phone) return null
  if (back === 'picture') return pic && (pic.file || pic.folder) ? <div className="backdrop is-picture" aria-hidden style={{ '--blur': `${pic.blur}px`, '--dark': pic.dim / 100 } as object}>{pic.file ? <Fading list={[`/api/files/${pic.file}`]} /> : <Turns pic={pic} />}</div> : null
  if (back === 'galaxy' || back === 'moonrise' || back === 'jellyfish' || back === 'blossom') return <Suspense><Scenery name={back} key={back} /></Suspense>
  return PAINTED.includes(back) ? <Painted back={back} key={back} /> : null
}
function Painted({ back }: { back: string }) {
  const ref = useRef<HTMLDivElement>(null), { calm } = worn(useSession())
  useSeen(ref, calm)
  return <div ref={ref} className={`backdrop slow is-${back}`} aria-hidden><i /><i /><i /></div>
}

/** One after the other. Which one it is depends on the time only, so every window shows the same. */
function Turns({ pic }: { pic: BackPic }) {
  const pool = usePool(pic.folder!)?.filter(a => !a.video), every = pic.every * 60_000, [slot, setSlot] = useState(() => Math.floor(Date.now() / every))
  useEffect(() => {
    let timer = 0
    const next = () => { setSlot(Math.floor(Date.now() / every)); timer = window.setTimeout(next, every - (Date.now() % every) + 50) }
    next()
    return () => clearTimeout(timer)
  }, [every])
  if (!pool?.length) return null
  // Spread over the whole folder, without the same one twice in a row.
  const n = pool.length, art = pool[(slot * (n > 4 ? stepFor(n) : 1)) % n]
  return <Fading key={String(pic.folder)} list={[art.full, art.thumb]} />
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
/** A stride that visits all of them before one comes back. */
function stepFor(n: number) { let s = Math.floor(n * 0.62) || 1; while (gcd(s, n) !== 1) s++; return s }

/** The first address that works. The one before stays until the new one is there. */
function Fading({ list }: { list: string[] }) {
  const now = list.join(' '), [shown, setShown] = useState<string[]>([now])
  useEffect(() => setShown(s => (s.at(-1) === now ? s : [...s.slice(-1), now])), [now])
  return shown.map(k => <One key={k} list={k.split(' ')} onIn={() => setShown(s => s.slice(s.indexOf(k)))} />)
}
function One({ list, onIn }: { list: string[]; onIn: () => void }) {
  const [at, setAt] = useState(0), { src, failed, onError } = useRemoteImage(list[at]), [on, setOn] = useState(false)
  useEffect(() => { if (failed && at < list.length - 1) setAt(at + 1) }, [failed])
  return src ? <img src={src} alt="" draggable={false} referrerPolicy="no-referrer" className={on ? 'on' : ''} onLoad={() => setOn(true)} onTransitionEnd={onIn} onError={onError} /> : null
}
