/** Pictures: yours alone on your own boards, everyone's on a shared one. Anything that is one can be dropped, pasted or picked. */
import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ArrowRight, BringToFront, ChevronLeft, ChevronRight, ExternalLink, EyeOff, FolderDown, ImagePlus, Images, LayoutGrid, Maximize, Maximize2, Move, Play, RotateCcw, SendToBack, Trash2, X } from 'lucide-react'
import type { Gallery, Pic } from '../../../shared/types.ts'
import { IconButton, Segmented, spring } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { dragPic } from '../lib/drag.ts'
import { copyItem, offer, openOne, windowItem, type Section } from '../lib/menu.ts'
import { useOverlay } from '../lib/overlay.ts'
import { maybePictures, sourcesIn, type Source } from '../lib/pictures.ts'
import { useRemoteImage } from '../lib/remoteImage.ts'
import { canCopyPictures, copyPicture, savePicture } from '../lib/save.ts'
import { deskId } from '../state/desks.ts'
import { everything } from '../state/board.ts'
import { addPictures, bindGallery, changePic, galleries, galleryOf, movePic, placePics, removePic, useComing } from '../state/galleries.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import { toast } from '../state/ui.ts'
import { missing } from '../lib/pinboard.ts'
import { Free, type Tools } from './gallery/Free.tsx'
import { Tile } from './gallery/Tile.tsx'
import type { BlockProps } from './registry.ts'
import './gallery.css'

const HEIGHTS = { s: 88, m: 140, l: 220 }
const none: never[] = []
const say = (p: Promise<unknown>, done?: string) => void p.then(() => done && toast(done), e => toast(errorText(e)))

/** The one being moved within a gallery. Browsers don't tell while it's still in the air. */
let held: { gallery: number; id: string } | null = null

/** Takes pictures dropped anywhere on the block, and pasted while pointing at it. */
function useIntake(take: (s: Source[], at?: { x: number; y: number }) => void, own?: number) {
  const [over, setOver] = useState(false), el = useRef<HTMLDivElement>(null), latest = useRef(take)
  latest.current = take
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (!e.clipboardData || !el.current?.matches(':hover, :focus-within') || (e.target as Element).closest?.('input, textarea, [contenteditable=true]')) return
      const found = sourcesIn(e.clipboardData)
      if (found.length) { e.preventDefault(); latest.current(found) }
    }
    addEventListener('paste', paste)
    return () => removeEventListener('paste', paste)
  }, [])
  return { over, on: {
    ref: el,
    onDragOver: (e: DragEvent) => { if ((!held || held.gallery !== own) && maybePictures(e.dataTransfer.types)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true) } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) },
    onDrop: (e: DragEvent) => { setOver(false); if ((held && held.gallery === own) || !maybePictures(e.dataTransfer.types)) return; e.preventDefault(); take(sourcesIn(e.dataTransfer), { x: e.clientX, y: e.clientY }) },
  } }
}
function Pick({ onFiles, children, label, className }: { onFiles: (f: Source[]) => void; children: React.ReactNode; label?: string; className: string }) {
  const file = useRef<HTMLInputElement>(null)
  return <><button type="button" className={className} aria-label={label} title={label} onClick={() => file.current!.click()}>{children}</button>
    <input ref={file} type="file" hidden multiple accept="image/*" onChange={e => { const files = [...e.target.files!]; e.target.value = ''; if (files.length) onFiles(files.map(file => ({ file }))) }} /></>
}

export function View({ block, config, setConfig }: BlockProps) {
  const all = galleries.use(s => s.all), loaded = galleries.use(s => s.loaded), desk = deskId(block.board), it = galleryOf(all, block.id, desk), from = Number(config.id) || null
  const [asked, setAsked] = useState(''), place = `${block.id}/${desk}/${from}`, fetching = loaded && !it && !!from && asked !== place
  useEffect(galleries.need, [])
  // Copied, or just moved here: its pictures come along.
  useEffect(() => { if (fetching) bindGallery(block.id, desk, from).catch(e => { if (e.status !== 404) toast(errorText(e)) }).finally(() => setAsked(place)) }, [fetching, place])
  // So a copy of this block knows where its pictures are.
  useEffect(() => { if (it && it.id !== from) setConfig({ id: it.id }) }, [it?.id, from])
  if (!loaded || fetching) return null
  const start = (use: number | null, found?: Source[]) => void bindGallery(block.id, desk, use).then(id => found && addPictures(id, found)).catch(e => toast(errorText(e)))
  if (it) return <Wall key={it.id} it={it} size={config.size} free={config.layout === 'free'} onLayout={layout => setConfig({ layout })} />
  const blocks = everything()
  return <Empty desk={desk} past={Object.values(all).filter(g => g.desk === desk && g.name !== 'Frame' && g.pics.length && !blocks[g.block ?? ''])} onStart={start} />
}
export function Settings({ block, config, setConfig }: BlockProps) {
  return <>
    {config.layout === 'free' ? <div className="field"><span className="label">Free layout</span><small>Drag pictures anywhere, pull their corners, turn them with the handle below. Double-click one to view it. Once you’ve clicked into the gallery, the scroll wheel zooms in it.</small></div>
      : <div className="field"><span className="label">Picture size</span><Segmented label="Picture size" value={config.size ?? 'm'} onChange={size => setConfig({ size })} options={[['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]} /></div>}
    <div className="field"><span className="label">Who sees it</span><small>{deskId(block.board) ? 'Everyone on this shared board sees these pictures, and can add, arrange and remove them.' : 'Only you. Move the block to a shared board, and everyone there gets its pictures too.'}</small></div>
  </>
}

/** Before there are any. The first picture makes it. */
function Empty({ desk, past, onStart }: { desk: number | null; past: Gallery[]; onStart: (use: number | null, found?: Source[]) => void }) {
  const begin = (found: Source[]) => (found.length ? onStart(null, found) : toast('There’s no picture in what you dropped.'))
  const { over, on } = useIntake(begin)
  return (
    <div className={`gallery ${over ? 'over' : ''}`} {...on}><div className="scroll pad">
      <Pick className="first" onFiles={begin}><ImagePlus size={30} /><b>Drop pictures here</b><small>From your computer, a block, a chat or another website. Or click to choose.</small><small>{desk ? 'Everyone on this board will see them.' : 'Only you will see them.'}</small></Pick>
      {past.length > 0 && <div className="field"><span className="label">From galleries you removed</span>
        {past.map(g => <button key={g.id} type="button" className="btn past" onClick={() => onStart(g.id)}>{g.pics.slice(0, 4).map(p => <img key={p.id} src={p.thumb ?? p.src} alt="" referrerPolicy="no-referrer" className={p.explicit ? 'veil' : ''} />)}<span>Bring back {g.pics.length} {g.pics.length === 1 ? 'picture' : 'pictures'}</span></button>)}
        <small>They’re kept for 30 days after the block was removed.</small></div>}
    </div></div>
  )
}

function Wall({ it, size, free, onLayout }: { it: Gallery; size?: string; free: boolean; onLayout: (l: 'rows' | 'free') => void }) {
  const me = useSession(s => s.me)!, waiting = useComing(s => s[it.id] ?? none)
  const [open, setOpen] = useState<string | null>(null), [mark, setMark] = useState<{ id: string; after: boolean } | null>(null), [bare, setBare] = useState<ReadonlySet<string>>(new Set())
  /** What the mark says: before which one something lands. */
  const spot = () => { if (!mark) return undefined; const i = it.pics.findIndex(p => p.id === mark.id); return i < 0 ? undefined : it.pics[i + +mark.after]?.id }
  const tools = useRef<Tools | null>(null), box = useRef<HTMLDivElement>(null)
  const add = (found: Source[], before?: string, at?: { x: number; y: number }) => void addPictures(it.id, found, before, free ? tools.current?.spot(at?.x, at?.y) : undefined)
  const { over, on } = useIntake((found, at) => add(found, free ? undefined : spot(), at), it.id)
  /** Freely, they start out where they are now. */
  function change(layout: 'rows' | 'free') { if (layout === 'free') placePics(it.id, missing(it.pics, box.current!.offsetWidth - 16, HEIGHTS[size as 's'] ?? HEIGHTS.m), false); onLayout(layout) }
  const hidden = (p: Pic) => !!p.explicit && !me.explicit && p.by !== me.id && !bare.has(p.id)
  const items = [...it.pics.map(p => ({ pos: p.pos, id: p.id, pic: p as Pic | null, c: null as (typeof waiting)[number] | null })), ...waiting.filter(c => !it.pics.some(p => p.id === c.id)).map(c => ({ pos: c.pos, id: c.id, pic: null, c }))].sort((a, b) => a.pos - b.pos)
  function overTile(e: DragEvent, id: string) {
    if (held ? held.gallery !== it.id : !maybePictures(e.dataTransfer.types)) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect(), after = e.clientX > r.x + r.width / 2
    if (mark?.id !== id || mark.after !== after) setMark({ id, after })
  }
  const menu = (p: Pic): Section[] => {
    const i = it.pics.indexOf(p), at = it.pics, a = p.at, zs = at.map(x => x.at?.z ?? 0)
    return [
      [{ label: 'View picture', icon: Maximize2, run: () => setOpen(p.id) }, p.art && { label: p.art.video ? 'Play the video' : 'Show the artwork', icon: p.art.video ? Play : Images, run: openOne(p.art) }],
      [{ label: 'Download picture', icon: FolderDown, run: () => say(savePicture(p.src, p.title || 'Picture')) }, canCopyPictures() && { label: 'Copy picture', icon: Images, run: () => say(copyPicture(p.src), 'Picture copied.') }, !!p.link && copyItem('Copy link', p.link), !!p.link && windowItem(p.link)],
      free && a ? [{ label: 'Bring to front', icon: BringToFront, run: () => placePics(it.id, { [p.id]: { ...a, z: Math.max(...zs) + 1 } }) }, { label: 'Send to back', icon: SendToBack, run: () => placePics(it.id, { [p.id]: { ...a, z: Math.min(...zs) - 1 } }) }, a.r !== 0 && { label: 'Straighten', icon: RotateCcw, run: () => placePics(it.id, { [p.id]: { ...a, r: 0 } }) }] : [],
      [!free && i > 0 && { label: 'Move earlier', icon: ArrowLeft, run: () => movePic(it.id, p.id, at[i - 1].id) }, !free && i < at.length - 1 && { label: 'Move later', icon: ArrowRight, run: () => movePic(it.id, p.id, at[i + 2]?.id) },
        { label: p.explicit ? 'Not explicit' : 'Mark as explicit', icon: EyeOff, run: () => changePic(it.id, p.id, { explicit: !p.explicit }) }, { label: 'Remove picture', icon: Trash2, danger: true, run: () => removePic(it.id, p) }],
    ]
  }
  return (
    <div className={`gallery joint ${over ? 'over' : ''}`} {...on} onDragEnd={() => { held = null; setMark(null) }}
      onDragLeave={e => { on.onDragLeave(e); if (!e.currentTarget.contains(e.relatedTarget as Node)) setMark(null) }}
      onDrop={e => { if (held?.gallery === it.id) { e.preventDefault(); const s = spot(); if (mark && mark.id !== held.id) movePic(it.id, held.id, s === held.id ? it.pics[it.pics.findIndex(p => p.id === s) + 1]?.id : s) } else on.onDrop(e); held = null; setMark(null) }}>
      <header><span className="count">{it.pics.length} {it.pics.length === 1 ? 'picture' : 'pictures'}</span>{it.pics.length > 0 && <>{free && <IconButton label="Fit everything" onClick={() => tools.current?.fit()}><Maximize size={16} /></IconButton>}
        <span className="layouts" role="group" aria-label="Layout"><IconButton label="In rows" aria-pressed={!free} onClick={() => free && change('rows')}><LayoutGrid size={15} /></IconButton><IconButton label="Free: move and resize pictures" aria-pressed={free} onClick={() => !free && change('free')}><Move size={15} /></IconButton></span></>}
        <Pick className="icon-btn" label="Add pictures" onFiles={f => add(f)}><ImagePlus size={17} /></Pick></header>
      {free && items.length > 0 ? <Free it={it} waiting={waiting} tools={tools} hidden={hidden} menu={menu} onOpen={setOpen} onReveal={id => setBare(new Set([...bare, id]))} /> : <div className="scroll" ref={box}>
        {!items.length && <div className="pad"><Pick className="first" onFiles={f => add(f)}><ImagePlus size={30} /><b>Drop pictures here</b><small>From your computer, a block, a chat or another website. Or click to choose.</small></Pick></div>}
        <ul className="pics" style={{ '--tall': `${HEIGHTS[size as 's'] ?? HEIGHTS.m}px` } as CSSProperties}><AnimatePresence initial={false}>
          {items.map(({ id, pic: p, c }) => {
            const ratio = Math.min(3.2, Math.max(0.45, p ? p.w / p.h : c!.w / c!.h))
            return (
              <motion.li key={id} layout="position" style={{ '--ratio': ratio } as any} className={`${mark?.id === id && held?.id !== id ? (mark.after ? 'after' : 'before') : ''} ${p && hidden(p) ? 'covered' : ''}`} transition={spring}
                initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.16 } }} onDragOver={(e: any) => overTile(e, id)}>
                {p ? <div draggable={!hidden(p)} onDragStart={e => { held = { gallery: it.id, id }; dragPic(e, p); e.dataTransfer.effectAllowed = 'all' }} onContextMenu={e => offer(e, ...menu(p))}>
                  <Tile pic={p} it={it} hidden={hidden(p)} onOpen={() => (hidden(p) ? setBare(new Set([...bare, p.id])) : setOpen(p.id))} />
                  <IconButton className="take" label="Remove picture" onClick={() => removePic(it.id, p)}><X size={15} /></IconButton></div>
                  : <div className="coming">{c!.preview && <img src={c!.preview} alt="" />}<progress value={c!.part} aria-label="Adding a picture" /></div>}
              </motion.li>)
          })}
        </AnimatePresence></ul>
      </div>}
      {over && <div className="drop-here">Drop to add</div>}
      <Show it={it} id={open} hidden={hidden} menu={menu} onGo={setOpen} />
    </div>
  )
}
/** One picture over everything. Follows along when others add, move or remove some. */
export function Show({ it, id, hidden, menu, onGo }: { it: Gallery; id: string | null; hidden: (p: Pic) => boolean; menu: (p: Pic) => Section[]; onGo: (id: string | null) => void }) {
  const dialog = useRef<HTMLDialogElement>(null), list = it.pics.filter(p => !hidden(p)), i = list.findIndex(p => p.id === id), p = list[i], last = useRef(0)
  useEffect(() => { if (i >= 0) last.current = i; else if (id) onGo(list[Math.min(last.current, list.length - 1)]?.id ?? null) })
  const close = () => onGo(null), go = (d: number) => { if (list[i + d]) onGo(list[i + d].id) }
  useOverlay(dialog, !!p, close)
  const by = p && it.members.find(m => m.id === p.by)
  useEffect(() => { const next = list[i + 1]; if (next?.src.startsWith('/')) new Image().src = next.src }, [id])
  return (
    <dialog ref={dialog} tabIndex={-1} className="lightbox gallery-show" onClose={close} aria-label={p?.title || 'Picture'} onContextMenu={e => { e.stopPropagation(); if (p) offer(e, ...menu(p)) }}
      onDragOver={e => e.stopPropagation()} onKeyDown={e => { e.stopPropagation(); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); if (e.key === 'Delete' && p) removePic(it.id, p) }}
      onClick={e => { if ((e.target as Element).matches('dialog, .stage')) close() }}>
      {p && <><div className="stage"><Big key={p.id} pic={p} />
        {i > 0 && <IconButton className="nav prev" label="Previous" onClick={() => go(-1)}><ChevronLeft /></IconButton>}
        {i < list.length - 1 && <IconButton className="nav next" label="Next" onClick={() => go(1)}><ChevronRight /></IconButton>}</div>
        <footer><span className="grow"><b>{p.title || 'Picture'}</b><small>{[list.length > 1 && `${i + 1} of ${list.length}`, by && it.members.length > 1 && `${list.length > 1 ? 'added' : 'Added'} by ${called(by)}`].filter(Boolean).join(', ')}</small></span>
          {p.art ? <button type="button" className="btn" onClick={() => { const { art } = p; close(); setTimeout(openOne(art!)) }}>{p.art.video ? <Play size={16} /> : <Images size={16} />}{p.art.video ? 'Play the video' : 'Show the artwork'}</button>
            : p.link && <a className="btn" href={p.link} target="_blank" rel="noreferrer"><ExternalLink size={16} />Where it’s from</a>}
          <button type="button" className="btn" onClick={() => say(savePicture(p.src, p.title || 'Picture'))}><FolderDown size={16} />Download</button>
          <IconButton label="Remove picture" onClick={() => removePic(it.id, p)}><Trash2 size={17} /></IconButton></footer>
        <IconButton className="close" label="Close" onClick={close}><X size={20} /></IconButton></>}
    </dialog>
  )
}
function Big({ pic }: { pic: Pic }) {
  const { src, onError } = useRemoteImage(pic.src)
  return <motion.img src={src} onError={onError} alt={pic.title} referrerPolicy="no-referrer" style={{ aspectRatio: `${pic.w}/${pic.h}`, backgroundImage: pic.thumb && `url("${pic.thumb}")` }} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={spring} />
}
