import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { EyeOff, Play } from 'lucide-react'
import type { Art } from '../../../shared/types.ts'
import { SaveButton } from '../components/SaveButton.tsx'
import { dragArt } from '../lib/drag.ts'
import { artItems, offer, type Item } from '../lib/menu.ts'
import { useRemoteImage, useWalled } from '../lib/remoteImage.ts'
import { openArt } from '../state/ui.ts'

const target = { s: 120, m: 190, l: 300 } as const
const GAP = 8

/** Masonry with absolute positions: only tiles near the viewport exist, and new work pushes old work aside smoothly. */
export function ArtWall({ items, size, scroller, onEnd, veil, more, onLook }: { /** Someone is pointing at this one. */ onLook?: (art: Art) => unknown; /** Blurs these until they're clicked. */ veil?: (art: Art) => boolean; /** What else the menu of one offers. */ more?: (art: Art) => Item; items: Art[]; size: keyof typeof target; scroller: RefObject<HTMLDivElement | null>; onEnd?: () => void }) {
  const [view, setView] = useState({ width: 0, height: 0, top: 0 })
  useEffect(() => {
    const el = scroller.current!
    const measure = () => {
      const next = { width: el.clientWidth, height: el.clientHeight, top: Math.floor(el.scrollTop / 160) * 160 }
      setView(v => (v.width === next.width && v.height === next.height && v.top === next.top ? v : next))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    el.addEventListener('scroll', measure, { passive: true })
    return () => { ro.disconnect(); el.removeEventListener('scroll', measure) }
  }, [scroller])

  const layout = useMemo(() => {
    const inner = view.width - GAP * 2
    if (inner <= 0) return { tiles: [], height: 0 }
    const n = Math.max(1, Math.round(inner / target[size]))
    const w = (inner - GAP * (n - 1)) / n
    const cols = new Array<number>(n).fill(GAP)
    const tiles = items.map(art => {
      const c = cols.indexOf(Math.min(...cols))
      const h = w * Math.min(1.9, Math.max(0.5, art.h / art.w))
      const t = { art, x: GAP + c * (w + GAP), y: cols[c], w, h }
      cols[c] += h + GAP
      return t
    })
    return { tiles, height: Math.max(...cols) }
  }, [items, size, view.width])

  const [bare, uncover] = useState<Set<string>>(new Set()), hidden = (a: Art) => !!veil?.(a) && !bare.has(a.key)
  const open = (i: number) => { const seen = items.filter(a => !hidden(a)); openArt(seen, seen.indexOf(items[i])) }
  const near = layout.height > 0 && view.top + view.height * 2.2 > layout.height
  useEffect(() => { if (near) onEnd?.() }, [near, onEnd, items.length])

  const pointing = useRef(0)
  const look = (art: Art) => { clearTimeout(pointing.current); if (onLook) pointing.current = window.setTimeout(() => onLook(art), 120) }
  return (
    <div className="wall" style={{ height: layout.height }}>
      {layout.tiles.map((t, i) => t.y + t.h > view.top - 500 && t.y < view.top + view.height + 700 && (
        <div className={`tile ${hidden(t.art) ? 'veil' : ''}`} key={t.art.key} style={{ transform: `translate(${t.x}px,${t.y}px)`, width: t.w, height: t.h }}
          onPointerEnter={() => look(t.art)} onPointerLeave={() => clearTimeout(pointing.current)} draggable onDragStart={e => dragArt(e, t.art)} onContextMenu={e => offer(e, ...(more ? [[more(t.art)]] : []), ...artItems(t.art, hidden(t.art) ? undefined : () => open(i)))}>
          <button onClick={() => (hidden(t.art) ? uncover(new Set(bare).add(t.art.key)) : open(i))} aria-label={hidden(t.art) ? 'Explicit picture. Show it' : t.art.artist ? `${t.art.title} by ${t.art.artist}` : t.art.title}>
            <Thumb url={t.art.thumb} />{t.art.video && !hidden(t.art) && <span className="clip-mark" title="Video"><Play size={13} /></span>}{hidden(t.art) && <span className="cover"><EyeOff size={18} />Explicit</span>}
            <span className="caption"><b>{t.art.title}</b><small>{t.art.artist}</small></span>
          </button>
          <SaveButton art={t.art} />
        </div>
      ))}
    </div>
  )
}
function Thumb({ url }: { url: string }) {
  const { src, failed, onError } = useRemoteImage(url), walled = useWalled(s => url.startsWith('https:') && s[new URL(url).hostname])
  if (failed) return <span className="broken">{walled ? 'Needs the companion' : 'Image didn’t load'}</span>
  return <img src={src} alt="" decoding="async" referrerPolicy="no-referrer" onError={onError} onLoad={e => e.currentTarget.classList.add('in')} />
}
export const sizes: ['s' | 'm' | 'l', string][] = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]
