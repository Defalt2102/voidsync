/** One picture, GIF or video in a plain border. Pictures dropped on the canvas become one. See state/frames.ts. */
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { ChevronDown, EyeOff, FolderDown, ImagePlus, Images, Maximize2, Play, RefreshCw, ScanSearch, Star } from 'lucide-react'
import type { Gallery, Pic } from '../../../shared/types.ts'
import { ArtVideo } from '../components/ArtVideo.tsx'
import { SaveButton } from '../components/SaveButton.tsx'
import { errorText } from '../lib/api.ts'
import { dragPic } from '../lib/drag.ts'
import { copyItem, folderItem, offer, openMenu, openOne, saveItem, windowItem, type Section } from '../lib/menu.ts'
import { maybePictures, sourcesIn, type Source } from '../lib/pictures.ts'
import { starOf } from '../lib/star.ts'
import { usePull } from '../lib/pull.ts'
import { useEnough, useThumb } from '../lib/thumb.ts'
import { canCopyPictures, copyPicture, picture, keepFile } from '../lib/save.ts'
import { deskId } from '../state/desks.ts'
import { fill, useFilling } from '../state/frames.ts'
import { useLibrary } from '../state/library.ts'
import { useInApp } from '../state/app.ts'
import { bindGallery, changePic, galleries, galleryOf } from '../state/galleries.ts'
import { useSession } from '../state/session.ts'
import { toast, useUI } from '../state/ui.ts'
import { Show } from './gallery.tsx'
import { useOver } from '../lib/over.ts'
import type { BlockProps } from './registry.ts'
import './frame.css'

const say = (p: Promise<unknown>, done?: string) => void p.then(() => done && toast(done), e => toast(errorText(e)))
/** The one of this block. */
const useFrame = (block: BlockProps['block']) => { const desk = deskId(block.board); return galleries.use(s => galleryOf(s.all, block.id, desk)) }
/** Lets people pick a file for this frame. */
function usePick(id: string) {
  const file = useRef<HTMLInputElement>(null)
  return { pick: () => file.current!.click(), input: <input ref={file} type="file" hidden accept="image/*,video/*,.mkv" onChange={e => { const f = e.target.files![0]; e.target.value = ''; if (f) void fill(id, { file: f }) }} /> }
}

/** The star. People's own videos have none. */
export function Head({ block }: BlockProps) {
  const pic = useFrame(block)?.pics.at(-1), art = pic && starOf(pic)
  return art ? <SaveButton art={art} /> : null
}

export function View({ block, config, setConfig }: BlockProps) {
  const loaded = galleries.use(s => s.loaded), it = useFrame(block), desk = deskId(block.board), from = Number(config.id) || null, coming = useFilling(s => s[block.id])
  const [asked, setAsked] = useState(''), place = `${block.id}/${desk}/${from}`, fetching = loaded && !it && !!from && asked !== place
  const { pick, input } = usePick(block.id)
  useEffect(galleries.need, [])
  // Copied, or just moved here: what's in it comes along.
  useEffect(() => { if (fetching) bindGallery(block.id, desk, from, true).catch(e => { if (e.status !== 404) toast(errorText(e)) }).finally(() => setAsked(place)) }, [fetching, place])
  useEffect(() => { if (it && it.id !== from && !coming) setConfig({ id: it.id }) }, [it?.id, from, !coming])
  const pic = it?.pics.at(-1)
  return (
    <div className="frame">
      {input}
      {coming ? <div className="going-up">{coming.preview && (coming.video ? <video src={coming.preview} muted playsInline /> : <img src={coming.preview} alt="" draggable={false} />)}<progress value={coming.part} aria-label="Uploading" /></div>
        : pic && it ? <Media key={pic.id} wide={block.w} it={it} pic={pic} onReplace={pick} />
        : loaded && !fetching && <Empty id={block.id} onPick={pick} />}
    </div>
  )
}
function Empty({ id, onPick }: { id: string; onPick: () => void }) {
  const { over, set: setOver, left } = useOver()
  const take = (found: Source[]) => { if (found.length) void fill(id, found[0]); else toast('There’s no picture in what you dropped.') }
  return (
    <button type="button" className={`first ${over ? 'over' : ''}`} onClick={onPick}
      onDragOver={(e: DragEvent) => { if (maybePictures(e.dataTransfer.types)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(e) } }} onDragLeave={left}
      onDrop={(e: DragEvent) => { setOver(false); if (maybePictures(e.dataTransfer.types)) { e.preventDefault(); take(sourcesIn(e.dataTransfer)) } }}>
      <ImagePlus size={24} /><b>Drop a picture or video</b><small>Or click to choose</small></button>
  )
}

function Media({ it, pic: p, wide, onReplace }: { wide: number; it: Gallery; pic: Pic; onReplace: () => void }) {
  // On the canvas, dragging moves the frame itself.
  const app = useInApp()
  const me = useSession(s => s.me)!, [bare, setBare] = useState(false), [open, setOpen] = useState<string | null>(null), [playing, setPlaying] = useState(false), [gone, setGone] = useState(false)
  const small = useEnough(wide, 720), shown = useThumb((small && p.thumb) || p.src, wide), { failed } = shown, hidden = !!p.explicit && !me.explicit && p.by !== me.id && !bare, pull = usePull(!app || hidden || p.video || p.art?.video ? undefined : p.src, shown)
  const star = hidden ? null : starOf(p), kept = useLibrary(s => !!star && s.saved.has(star.key))
  const menu = (): Section[] => [
    [!p.video && !hidden && { label: 'View picture', icon: Maximize2, run: () => setOpen(p.id) }, p.art && { label: 'Show the artwork', icon: Images, run: openOne(p.art) }],
    star ? [saveItem(star), folderItem([star])] : [],
    [{ label: p.video ? 'Download video' : 'Download picture', icon: FolderDown, run: () => say(keepFile(p)) }, !p.video && canCopyPictures() && { label: 'Copy picture', icon: Images, run: () => say(copyPicture(p.src), 'Picture copied.') }, !p.video && { label: 'Find its source', icon: ScanSearch, run: () => useUI.setState({ source: picture(p.src) }) }, !!p.link && copyItem('Copy link', p.link), !!p.link && windowItem(p.link)],
    [{ label: 'Replace', icon: RefreshCw, run: onReplace }, { label: p.explicit ? 'Not explicit' : 'Mark as explicit', icon: EyeOff, run: () => { setBare(false); changePic(it.id, p.id, { explicit: !p.explicit }) } }],
  ]
  return (
    <div className={`media ${hidden ? 'covered' : ''}`} draggable={app && !p.video && !hidden} onDragStart={e => { if (app) dragPic(e, p) }} data-explicit={p.explicit || undefined} onContextMenu={e => offer(e, ...menu())} onDoubleClick={e => { if (!p.video && !hidden && !playing && !(e.target as Element).closest('button')) setOpen(p.id) }}>
      {failed || gone ? <p className="dim">{p.video ? 'This browser can’t play this video. Right-click to download it.' : 'This picture isn’t there anymore.'}</p>
        : playing && p.art?.video && !hidden ? <ArtVideo art={p.art} />
        : p.video ? <video src={p.src} controls={!hidden} loop playsInline preload="metadata" aria-label={p.title} onLoadedMetadata={e => { if (!e.currentTarget.videoWidth) setGone(true) }} onError={() => setGone(true)} />
        : <img {...pull} alt={p.title} draggable={pull.className ? undefined : false} decoding="async" referrerPolicy="no-referrer" onError={() => (p.src.startsWith('/') && pull.onError === shown.onError ? setGone(true) : pull.onError())} />}
      {p.art?.video && !playing && !hidden && <button type="button" className="play" aria-label="Play the video" onClick={() => setPlaying(true)}><Play size={24} fill="currentColor" /></button>}
      {star && !playing && !failed && !gone && <button type="button" className={`keep ${kept ? 'on' : ''}`} aria-haspopup="menu" onClick={e => openMenu(e.currentTarget, [saveItem(star)], [folderItem([star])])}><Star size={14} fill={kept ? 'currentColor' : 'none'} />{kept ? 'In your collection' : 'Add to collection'}<ChevronDown size={13} /></button>}
      {hidden && <button type="button" className="cover" onClick={() => setBare(true)}><EyeOff size={18} />Explicit. Show it</button>}
      {!p.video && <Show it={{ ...it, pics: [p] }} id={open} hidden={() => hidden} menu={menu} onGo={setOpen} />}
    </div>
  )
}

export function Settings({ block }: BlockProps) {
  const it = useFrame(block), pic = it?.pics.at(-1), { pick, input } = usePick(block.id)
  return <div className="field"><span className="label">What’s in it</span>{input}
    <button type="button" className="btn" onClick={() => { pick() }}><ImagePlus size={16} />{pic ? 'Replace' : 'Choose a file'}</button>
    <small>{deskId(block.board) ? 'Everyone on this shared board sees it.' : 'Only you see it.'} Drag it anywhere to move it, pull an edge to resize it.</small></div>
}
