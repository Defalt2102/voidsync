/** One picture of a gallery, in either layout. */
import { useState, type MouseEvent } from 'react'
import { EyeOff, Link2, Play } from 'lucide-react'
import type { Gallery, Pic } from '../../../../shared/types.ts'
import { useRemoteImage } from '../../lib/remoteImage.ts'
import { called } from '../../state/social.ts'

/** `full` is for when it's shown larger than its small copy. */
export function Tile({ pic: p, it, hidden, full, onOpen }: { pic: Pic; it: Gallery; hidden: boolean; full?: boolean; onOpen: (e: MouseEvent) => void }) {
  const { src, failed, onError } = useRemoteImage((!full && p.thumb) || p.src), [gone, setGone] = useState(false), by = it.members.length > 1 ? it.members.find(m => m.id === p.by) : undefined
  return (
    <button type="button" className="see" data-explicit={p.explicit || undefined} style={full && p.thumb ? { backgroundImage: `url("${p.thumb}")` } : undefined} aria-label={hidden ? 'Explicit picture. Show it' : p.title || 'View picture'} title={hidden ? undefined : [p.title, by && `Added by ${called(by)}`].filter(Boolean).join('\n') || undefined} onClick={onOpen}>
      {failed || gone ? <span className="dim">This picture isn’t there anymore</span> : <img src={src} alt="" loading="lazy" decoding="async" draggable={false} referrerPolicy="no-referrer" onError={() => (p.src.startsWith('/') ? setGone(true) : onError())} />}
      {hidden && <span className="cover"><EyeOff size={18} />Explicit</span>}
      {p.art?.video && !hidden && <span className="clip-mark"><Play size={13} /></span>}
      {/^https:/.test(p.src) && <span className="linked" title="Its website doesn’t hand out copies, so this one is only there as long as it is on that site."><Link2 size={13} /></span>}
    </button>
  )
}
