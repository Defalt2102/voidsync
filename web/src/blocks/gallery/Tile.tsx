/** One picture of a gallery, in either layout. */
import { useState, type MouseEvent, type SyntheticEvent } from 'react'
import { EyeOff, Link2, Play } from 'lucide-react'
import type { Gallery, Pic } from '../../../../shared/types.ts'
import { SaveButton } from '../../components/SaveButton.tsx'
import { starOf } from '../../lib/star.ts'
import { useThumb } from '../../lib/thumb.ts'
import { called } from '../../state/social.ts'

/** `full` is for when it's shown larger than its small copy. */
export function Tile({ pic: p, it, hidden, full, side = 300, onOpen }: { pic: Pic; it: Gallery; hidden: boolean; full?: boolean; /** The longer side it's shown at. */ side?: number; onOpen: (e: MouseEvent) => void }) {
  const { ref, src, failed, onError } = useThumb((!full && p.thumb) || p.src, full ? 9999 : side), [gone, setGone] = useState(false), by = it.members.length > 1 ? it.members.find(m => m.id === p.by) : undefined
  return (
    <button type="button" className="see" data-explicit={p.explicit || undefined} style={full && p.thumb ? { backgroundImage: `url("${p.thumb}")` } : undefined} aria-label={hidden ? 'Explicit picture. Show it' : p.title || 'View picture'} title={hidden ? undefined : [p.title, by && `Added by ${called(by)}`].filter(Boolean).join('\n') || undefined} onClick={onOpen}>
      {failed || gone ? <span className="dim">This picture isn’t there anymore</span> : <img ref={ref} src={src} alt="" loading="lazy" decoding="async" draggable={false} referrerPolicy="no-referrer" onError={() => (p.src.startsWith('/') ? setGone(true) : onError())} />}
      {hidden && <span className="cover"><EyeOff size={18} />Explicit</span>}
      {p.art?.video && !hidden && <span className="clip-mark"><Play size={13} /></span>}
      {/^https:/.test(p.src) && <span className="linked" title="Its website doesn’t hand out copies, so this one is only there as long as it is on that site."><Link2 size={13} /></span>}
    </button>
  )
}
/** The star in its corner. Pressing it neither moves nor opens the picture. */
export function PicStar({ pic, hidden }: { pic: Pic; hidden: boolean }) {
  const art = hidden ? null : starOf(pic), keep = (e: SyntheticEvent) => e.stopPropagation()
  return art && <span className="pic-star" onPointerDown={keep} onDoubleClick={keep} onKeyDown={keep}><SaveButton art={art} /></span>
}
