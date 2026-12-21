import { useEffect, useMemo, useState, type RefObject } from 'react'
import type { Art } from '../../../shared/types.ts'
import { SaveButton } from '../components/SaveButton.tsx'
import { dragArt } from '../lib/drag.ts'
import { artItems, offer } from '../lib/menu.ts'
import { useRemoteImage, useWalled } from '../lib/remoteImage.ts'
import { openArt } from '../state/ui.ts'

const target = { s: 120, m: 190, l: 300 } as const
const GAP = 8

/** Masonry with absolute positions: only tiles near the viewport exist, and new work pushes old work aside smoothly. */
export function ArtWall({ items, size, scroller, onEnd }: { items: Art[]; size: keyof typeof target; scroller: RefObject<HTMLDivElement | null>; onEnd?: () => void }) {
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

  const near = layout.height > 0 && view.top + view.height * 2.2 > layout.height
  useEffect(() => { if (near) onEnd?.() }, [near, onEnd, items.length])

  return (
    <div className="wall" style={{ height: layout.height }}>
      {layout.tiles.map((t, i) => t.y + t.h > view.top - 500 && t.y < view.top + view.height + 700 && (
        <div className="tile" key={t.art.key} style={{ transform: `translate(${t.x}px,${t.y}px)`, width: t.w, height: t.h }}
          draggable onDragStart={e => dragArt(e, t.art)} onContextMenu={e => offer(e, ...artItems(t.art, () => openArt(items, i)))}>
          <button onClick={() => openArt(items, i)} aria-label={`${t.art.title} by ${t.art.artist}`}>
            <Thumb url={t.art.thumb} />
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
