import { useEffect, useRef, useState, type Ref } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react'
import type { Art } from '../../../shared/types.ts'
import { artItems, offer } from '../lib/menu.ts'
import { imageUrl, useRemoteImage } from '../lib/remoteImage.ts'
import { toggleFollow, useFollowing } from '../state/library.ts'
import { useUI } from '../state/ui.ts'
import { SaveButton } from './SaveButton.tsx'
import { IconButton, spring } from './ui.tsx'

function FollowTag({ tag }: { tag: string }) {
  const on = useFollowing('danbooru', tag)
  const label = tag.replace(/_/g, ' ')
  return <button className={`tag ${on ? 'on' : ''}`} aria-pressed={on} title={on ? `Unfollow ${label}` : `Follow ${label}`} onClick={() => void toggleFollow({ source: 'danbooru', value: tag, label })}>{label}</button>
}
function Details({ art }: { art: Art }) {
  const on = useFollowing(art.source, art.artistKey)
  return (
    <div className="details">
      <h2>{art.title}</h2>
      <div className="row"><span>by {art.artist}</span>
        {art.artistKey && <button className={`btn ${on ? '' : 'primary'}`} aria-pressed={on} onClick={() => void toggleFollow({ source: art.source, value: art.artistKey, label: art.artist })}>{on ? 'Following' : 'Follow artist'}</button>}</div>
      <div className="row"><SaveButton art={art} labelled /><a className="btn" href={art.url} target="_blank" rel="noreferrer"><ExternalLink size={16} />Open on {art.source === 'pixiv' ? 'Pixiv' : 'Danbooru'}</a></div>
      {art.tags.length > 0 && <>
        <p className="dim">{art.source === 'danbooru' ? 'Tags. Click one to follow it.' : 'Tags'}</p>
        <div className="tags">{art.tags.map(t => (art.source === 'danbooru' ? <FollowTag key={t} tag={t} /> : <span key={t} className="tag">{t}</span>))}</div>
      </>}
    </div>
  )
}

const slide = {
  enter: (d: number) => ({ opacity: 0, x: d * 120, scale: 0.92 }), in: { opacity: 1, x: 0, scale: 1 },
  leave: (d: number) => ({ opacity: 0, x: d * -120, scale: 0.92 }),
}
function Picture({ art, dir, ref }: { art: Art; dir: number; ref?: Ref<HTMLImageElement> }) {
  const { src, onError } = useRemoteImage(art.full)
  return <motion.img ref={ref} src={src} onError={onError} alt={art.title} referrerPolicy="no-referrer" style={{ aspectRatio: `${art.w}/${art.h}`, backgroundImage: `url("${imageUrl(art.thumb)}")` }}
    custom={dir} variants={slide} initial="enter" animate="in" exit="leave" transition={spring} />
}

export function Lightbox() {
  const box = useUI(s => s.lightbox)
  const dialog = useRef<HTMLDialogElement>(null)
  const [dir, setDir] = useState(0)
  const open = !!box
  const close = () => useUI.setState({ lightbox: null })
  const go = (d: number) => {
    if (!box || !box.items[box.index + d]) return
    setDir(d)
    useUI.setState({ lightbox: { ...box, index: box.index + d } })
  }
  useEffect(() => {
    const d = dialog.current!
    if (open && !d.open) { setDir(0); d.showModal() }
    if (!open && d.open) d.close()
  }, [open])
  const next = box?.items[box.index + 1]
  useEffect(() => { if (next) new Image().src = imageUrl(next.full) }, [next])
  const art = box?.items[box.index]
  return (
    <dialog ref={dialog} className="lightbox" onClose={close} aria-label={art?.title}
      onContextMenu={e => { if (art) offer(e, ...artItems(art)) }}
      onKeyDown={e => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1) }}
      onClick={e => { if (e.target === e.currentTarget || (e.target as Element).classList.contains('stage')) close() }}>
      {art && box && <>
        <div className="stage">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <Picture key={art.key} art={art} dir={dir} />
          </AnimatePresence>
          {box.index > 0 && <IconButton className="nav prev" label="Previous" onClick={() => go(-1)}><ChevronLeft /></IconButton>}
          {next && <IconButton className="nav next" label="Next" onClick={() => go(1)}><ChevronRight /></IconButton>}
        </div>
        <Details key={art.key} art={art} />
        <IconButton className="close" label="Close" onClick={close}><X size={20} /></IconButton>
      </>}
    </dialog>
  )
}
