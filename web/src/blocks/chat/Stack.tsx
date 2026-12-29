/** Several pictures and videos in one message, as one tidy block. */
import { useState } from 'react'
import { EyeOff, Play } from 'lucide-react'
import type { Piece } from '../../../../shared/types.ts'
import { SaveButton } from '../../components/SaveButton.tsx'
import { dragArt, dragPic } from '../../lib/drag.ts'
import { show } from '../../lib/inside.ts'
import { artItems, offer } from '../../lib/menu.ts'
import { usePull } from '../../lib/pull.ts'
import { useThumb } from '../../lib/thumb.ts'
import { openArt, type View } from '../../state/ui.ts'
import { fileItems, placeOf, uncovered } from './Attachment.tsx'
import './stack.css'

export const viewOf = (a: Piece): View => ({ url: a.kind === 'art' ? a.link : placeOf(a), ...(a.kind === 'video' ? { kind: 'video', video: { kind: 'file', src: a.src, label: 'Video' } } : { kind: 'image', src: a.src, title: a.title }) }) as View
/** How many of six columns each takes. Full rows of three, with what's left over on top and larger. */
const span = (n: number, i: number) => (n === 2 || n === 4 ? 3 : n % 3 === 1 && i === 0 ? 6 : n % 3 === 2 && i < 2 ? 3 : 2)

export function Stack({ items, open }: { items: Piece[]; /** Explicit ones aren't covered. */ open: boolean }) {
  const [, look] = useState(0), covered = (a: Piece) => !!a.explicit && !open && !uncovered.has(a.src)
  function view(a: Piece) {
    if (a.kind === 'art' && a.art) { const arts = items.flatMap(i => (i.kind === 'art' && i.art && !covered(i) ? [i.art] : [])); return openArt(arts, arts.indexOf(a.art)) }
    show({ ...viewOf(a), among: items.filter(i => !covered(i) && !(i.kind === 'art' && i.art)).map(viewOf) })
  }
  return (
    <div className={`stack ${items.length === 3 ? 'three' : ''}`}>{items.map((a, i) => (
      <Tile key={i} a={a} span={span(items.length, i)} covered={covered(a)} onOpen={() => { if (covered(a)) { uncovered.add(a.src); look(n => n + 1) } else view(a) }} />))}</div>
  )
}
export function Tile({ a, span, covered, onOpen }: { a: Piece; span: number; covered: boolean; onOpen: () => void }) {
  const shown = useThumb((a.kind === 'image' && a.thumb) || a.src, 200, true), { failed } = shown, pull = usePull(covered || a.kind === 'video' || (a.kind === 'art' && a.art?.video) ? undefined : a.src, shown), what = a.kind === 'video' ? 'video' : 'picture'
  return (
    <div className={`piece ${covered ? 'covered' : ''}`} style={{ gridColumn: `span ${span}`, aspectRatio: span === 6 ? 2 : 1 }} draggable={!covered && a.kind !== 'video'}
      onDragStart={e => { if (a.kind === 'art' && a.art) dragArt(e, a.art); else dragPic(e, { src: a.src, title: a.title, ...(a.explicit && { explicit: true }) }) }}
      onContextMenu={e => { if (covered) return; if (a.kind !== 'art') offer(e, fileItems(a, onOpen)); else if (a.art) offer(e, ...artItems(a.art, onOpen)) }}>
      <button type="button" className="open" aria-label={covered ? `Explicit ${what}. Show it` : a.title || `View ${what}`} title={a.title || undefined} onClick={onOpen}>
        {failed ? <small>{a.src.startsWith('/') ? `This ${what} isn’t available anymore` : `This ${what} didn’t load`}</small> : a.kind === 'video' ? <video src={`${a.src}#t=0.1`} muted playsInline preload="metadata" /> : <img {...pull} alt="" draggable={pull.className ? undefined : false} referrerPolicy="no-referrer" />}
        {covered ? <span className="cover"><EyeOff size={19} /><b>Explicit</b><small>Click to show</small></span> : (a.kind === 'video' || (a.kind === 'art' && a.art?.video)) && <span className="clip-mark"><Play size={22} /></span>}
      </button>
      {a.kind === 'art' && a.art && !covered && !failed && <SaveButton art={a.art} />}
    </div>
  )
}
