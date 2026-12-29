import { heard, knob, turns } from '../lib/knobs.ts'
import { useEffect, useMemo, useRef, useState, type RefObject, useSyncExternalStore } from 'react'
import { Check, EyeOff, Play } from 'lucide-react'
import type { Art } from '../../../shared/types.ts'
import { SaveButton } from '../components/SaveButton.tsx'
import { dragArt } from '../lib/drag.ts'
import { artItems, offer, type Section } from '../lib/menu.ts'
import { useWalled } from '../lib/remoteImage.ts'
import { usePull } from '../lib/pull.ts'
import { NOTHING, useThumb } from '../lib/thumb.ts'
import { openArt } from '../state/ui.ts'

const target = { s: 'wall-small', m: 'wall-medium', l: 'wall-large' } as const

/** Masonry with absolute positions: only tiles near the viewport exist, and new work pushes old work aside smoothly. */
/** Choosing several of them. `keys` is null while nobody does. */
export interface Picking { keys: Set<string> | null; toggle: (art: Art, range: boolean) => void; /** What goes along when this one is dragged. */ along: (art: Art) => Art[]; /** The menu for all that's chosen, if this one is among them. */ menu: (art: Art) => Section[] | null }
export function ArtWall({ items, size, scroller, onEnd, veil, more, onLook, pick }: { pick?: Picking; /** Someone is pointing at this one. */ onLook?: (art: Art) => unknown; /** Blurs these until they're clicked. */ veil?: (art: Art) => boolean; /** What else the menu of one offers. */ more?: (art: Art) => Section; items: Art[]; size: keyof typeof target; scroller: RefObject<HTMLDivElement | null>; onEnd?: () => void }) {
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

  const turned = useSyncExternalStore(heard, turns)
  const layout = useMemo(() => {
    const GAP = knob('wall-gap'), inner = view.width - GAP * 2
    if (inner <= 0) return { tiles: [], height: 0 }
    const n = Math.max(1, Math.round(inner / knob(target[size])))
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
  }, [items, size, view.width, turned])

  const [bare, uncover] = useState<Set<string>>(new Set()), hidden = (a: Art) => !!veil?.(a) && !bare.has(a.key)
  const open = (i: number) => { const seen = items.filter(a => !hidden(a)); openArt(seen, seen.indexOf(items[i])) }
  const near = layout.height > 0 && view.top + view.height * 2.2 > layout.height
  useEffect(() => { if (near) onEnd?.() }, [near, onEnd, items.length])

  const pointing = useRef(0)
  const look = (art: Art) => { clearTimeout(pointing.current); if (onLook) pointing.current = window.setTimeout(() => onLook(art), 120) }
  return (
    <div className="wall" style={{ height: layout.height }}>
      {layout.tiles.map((t, i) => t.y + t.h > view.top - 500 && t.y < view.top + view.height + 700 && (
        <div className={`tile ${hidden(t.art) ? 'veil' : ''} ${pick?.keys?.has(t.art.key) ? 'picked' : ''}`} key={t.art.key} data-explicit={t.art.explicit || undefined} style={{ transform: `translate(${t.x}px,${t.y}px)`, width: t.w, height: t.h }}
          onPointerEnter={() => look(t.art)} onPointerLeave={() => clearTimeout(pointing.current)} draggable onDragStart={e => dragArt(e, t.art, pick?.along(t.art))} onContextMenu={e => offer(e, ...(pick?.menu(t.art) ?? [...(more ? [more(t.art)] : []), ...artItems(t.art, hidden(t.art) ? undefined : () => open(i))]))}>
          <button aria-pressed={pick?.keys ? pick.keys.has(t.art.key) : undefined} onClick={e => (pick && (pick.keys || e.ctrlKey || e.metaKey || e.shiftKey) ? pick.toggle(t.art, e.shiftKey) : hidden(t.art) ? uncover(new Set(bare).add(t.art.key)) : open(i))} aria-label={hidden(t.art) ? 'Explicit picture. Show it' : t.art.artist ? `${t.art.title} by ${t.art.artist}` : t.art.title}>
            <Thumb whole={hidden(t.art) || t.art.video ? undefined : t.art.full} url={t.art.thumb} side={Math.max(t.w, t.h)} />{t.art.video && !hidden(t.art) && <span className="clip-mark" title="Video"><Play size={13} /></span>}{hidden(t.art) && <span className="cover"><EyeOff size={18} />Explicit</span>}
            <span className="caption"><b>{t.art.title}</b><small>{t.art.artist}</small></span>
          </button>
          {pick?.keys ? <span className="tick" aria-hidden><Check size={16} strokeWidth={3} /></span> : <SaveButton art={t.art} />}
        </div>
      ))}
    </div>
  )
}
function Thumb({ url, whole, side }: { url: string; whole?: string; side: number }) {
  const shown = useThumb(url, side), { failed } = shown, { className, ...pull } = usePull(whole, shown), walled = useWalled(s => url.startsWith('https:') && s[new URL(url).hostname])
  if (failed) return <span className="broken">{walled ? 'Needs the companion' : 'Image didn’t load'}</span>
  // Its class is changed as it loads, so whether it can be pulled is told otherwise.
  return <img {...pull} data-pull={className} alt="" decoding="async" referrerPolicy="no-referrer" onLoad={e => e.currentTarget.classList.toggle('in', pull.src !== NOTHING)} />
}
export const sizes: ['s' | 'm' | 'l', string][] = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]
