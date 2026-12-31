import { useEffect, useRef, useState, type Ref } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, ExternalLink, Images, X } from 'lucide-react'
import type { Art, SiteArt, TagSite } from '../../../shared/types.ts'
import { artItems, followItem, offer } from '../lib/menu.ts'
import { look, useDetailed } from '../lib/details.ts'
import { useOverlay } from '../lib/overlay.ts'
import { imageUrl, useRemoteImage } from '../lib/remoteImage.ts'
import { closer } from '../lib/closer.ts'
import { useWhole } from '../lib/whole.ts'
import { showArtist, showTag } from '../state/board.ts'
import { toggleFollow, useFollowing } from '../state/library.ts'
import { useUI } from '../state/ui.ts'
import { ArtVideo } from './ArtVideo.tsx'
import { fromSite, hasTags } from '../lib/star.ts'
import { SaveButton } from './SaveButton.tsx'
import { IconButton, spring } from './ui.tsx'

const SITES = { pixiv: 'Pixiv', danbooru: 'Danbooru', gelbooru: 'Gelbooru', pinterest: 'Pinterest' }
/** Searches for it in the block of the site it's from. Followed ones are marked, and following is in the right-click menu. */
function Tag({ tag, source }: { tag: string; source: TagSite }) {
  const on = useFollowing(source, tag) && source !== 'pixiv', label = source === 'pixiv' ? tag : tag.replace(/_/g, ' ')
  return <button className={`tag ${on ? 'on' : ''}`} title={`Search ${SITES[source]} for ${label}${on ? '. You follow it' : ''}`} onClick={() => { useUI.setState({ lightbox: null }); showTag(source, tag) }}
    onContextMenu={e => { if (source !== 'pixiv') offer(e, [followItem(source, tag, label)]) }}>{label}</button>
}
/** Someone's own picture, which has no artist or tags to go by. */
const Own = ({ art }: { art: Art }) => (
  <div className="details"><h2>{art.title}</h2>
    <div className="row"><SaveButton art={art} labelled />{art.url && <a className="btn" href={art.url} target="_blank" rel="noreferrer"><ExternalLink size={16} />Where it’s from</a>}</div></div>
)
const Details = ({ art }: { art: Art }) => (fromSite(art) ? <Known art={art} /> : <Own art={art} />)
function Known({ art }: { art: SiteArt }) {
  const on = useFollowing(hasTags(art) ? art.source : 'danbooru', art.artistKey)
  return (
    <div className="details">
      <h2>{art.title}</h2>
      <div className="row">{art.artist && <span>by {art.artist}</span>}
        {hasTags(art) && art.artistKey && <button className={`btn ${on ? '' : 'primary'}`} aria-pressed={on} onClick={() => void toggleFollow({ source: art.source, value: art.artistKey, label: art.artist })}>{on ? 'Following' : 'Follow artist'}</button>}</div>
      <div className="row"><SaveButton art={art} labelled /><a className="btn" href={art.url} target="_blank" rel="noreferrer"><ExternalLink size={16} />Open on {SITES[art.source]}</a>
        {art.artistKey && <button className="btn works" title={`More by ${art.artist}`} onClick={() => { useUI.setState({ lightbox: null }); showArtist(art) }}><Images size={16} />Check artist’s other works</button>}</div>
      {art.tags.length > 0 && <>
        <p className="dim">Tags. Click one to search for it.</p>
        <div className="tags">{hasTags(art) && art.tags.map(t => <Tag key={t} tag={t} source={art.source} />)}</div>
      </>}
    </div>
  )
}

const slide = {
  enter: (d: number) => ({ opacity: 0, x: d * 120, scale: 0.92 }), in: { opacity: 1, x: 0, scale: 1 },
  leave: (d: number) => ({ opacity: 0, x: d * -120, scale: 0.92 }),
}
function Film({ art, dir, ref }: { art: Art; dir: number; ref?: Ref<HTMLDivElement> }) {
  return <motion.div ref={ref} className="film" custom={dir} variants={slide} initial="enter" animate="in" exit="leave" transition={spring}><ArtVideo art={art} /></motion.div>
}
function Picture({ art, dir, ref }: { art: Art; dir: number; ref?: Ref<HTMLImageElement> }) {
  const { src, onError } = useRemoteImage(art.full, true), [ready, setReady] = useState(false), whole = useWhole(art.full, ready)
  return <motion.img className="pull" ref={ref} src={whole ?? src} onClick={closer} onLoad={() => setReady(true)} onError={whole ? undefined : onError} alt={art.title} referrerPolicy="no-referrer" style={{ aspectRatio: `${art.w}/${art.h}`, backgroundImage: `url("${imageUrl(art.thumb, true)}")` }}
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
  useEffect(() => { if (open) setDir(0) }, [open])
  useOverlay(dialog, open, close)
  const next = box?.items[box.index + 1]
  useEffect(() => { if (next) new Image().src = imageUrl(next.full, true) }, [next])
  const listed = box?.items[box.index], [art] = useDetailed(listed ? [listed] : [])
  useEffect(() => { if (listed) void look(listed) }, [listed])
  return (
    <dialog ref={dialog} tabIndex={-1} className="lightbox" onClose={close} aria-label={art?.title}
      onContextMenu={e => { if (art) offer(e, ...artItems(art)) }}
      onKeyDown={e => { if ((e.target as Element).matches('video')) return; if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1) }}
      onClick={e => { if (e.target === e.currentTarget || (e.target as Element).matches('.stage, .film, .art-video')) close() }}>
      {art && box && <>
        <div className="stage">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            {art.video ? <Film key={art.key} art={art} dir={dir} /> : <Picture key={art.key} art={art} dir={dir} />}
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
