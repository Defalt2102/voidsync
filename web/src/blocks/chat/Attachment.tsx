import { useEffect, useState } from 'react'
import { FolderDown, Images, ListChecks, Maximize2 } from 'lucide-react'
import type { Art, Attachment as Shared } from '../../../../shared/types.ts'
import { SaveButton } from '../../components/SaveButton.tsx'
import { errorText } from '../../lib/api.ts'
import { joinList, needLists, openList, useLists } from '../../state/lists.ts'
import { showArtist } from '../../state/board.ts'
import { toast } from '../../state/ui.ts'
import { dragArt } from '../../lib/drag.ts'
import { artItems, offer, openOne } from '../../lib/menu.ts'
import { useRemoteImage } from '../../lib/remoteImage.ts'
import { savePicture } from '../../lib/save.ts'
import { show } from '../../lib/inside.ts'
import { FavoriteGif } from './GifPicker.tsx'

const widthOf = (a: { w: number; h: number }) => Math.max(90, Math.min(300, a.w, (320 * a.w) / a.h))
/** Shared media keeps its place while loading, so the chat never jumps. */
export function Attachment({ a }: { a: Shared }) {
  if (a.kind === 'list') return <Invite a={a} />
  return a.kind === 'art' && a.art ? <Post art={a.art} /> : <Media a={a} />
}

/** Artwork someone shared, with everything the block it came from knows about it. */
function Post({ art }: { art: Art }) {
  const { src, failed, onError } = useRemoteImage(art.thumb)
  const open = openOne(art)
  return (
    <div className="shared post" style={{ width: Math.max(200, widthOf(art)) }} draggable onDragStart={e => dragArt(e, art)} onContextMenu={e => offer(e, ...artItems(art, open))}>
      <button type="button" className="open" aria-label={`${art.title} by ${art.artist}. Show tags and details`} onClick={open}>
        <span className="pic" style={{ aspectRatio: Math.max(0.62, art.w / art.h) }}>{failed ? <small>The picture didn’t load</small> : <img src={src} alt="" draggable={false} referrerPolicy="no-referrer" onError={onError} />}</span>
        <span className="about"><b>{art.title}</b><small>{art.artist}{art.tags.length > 0 && `, ${art.tags.length} tags`}</small></span>
      </button>
      <SaveButton art={art} />
      {art.artistKey && <div className="more-by"><button type="button" className="btn" title={`More by ${art.artist}`} onClick={() => showArtist(art)}><Images size={15} />Check artist’s other works</button></div>}
    </div>
  )
}

/** A checklist someone shared. Opening it joins. */
function Invite({ a }: { a: Extract<Shared, { kind: 'list' }> }) {
  const list = useLists(s => s.lists[a.list]), loaded = useLists(s => s.loaded)
  const [busy, setBusy] = useState(false)
  useEffect(needLists, [])
  async function open() {
    if (list) return openList(a.list)
    setBusy(true)
    try { openList(await joinList(a.code)) } catch (e) { toast(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <div className="shared invite"><ListChecks size={22} />
      <span><b>{list?.name ?? a.title}</b><small>{list ? `${list.items.filter(i => i.done).length} of ${list.items.length} done` : 'Checklist'}</small></span>
      <button type="button" className="btn primary" disabled={busy || !loaded} onClick={() => void open()}>{list ? 'Open' : 'Join'}</button></div>
  )
}

function Media({ a }: { a: Exclude<Shared, { kind: 'list' }> }) {
  const { src, failed, onError } = useRemoteImage(a.src)
  const [gone, setGone] = useState(false)
  if (failed && a.kind === 'art') return <p><a href={a.link} target="_blank" rel="noreferrer">{a.title || 'Open the artwork'}</a></p>
  if (failed || gone) return <p className="dim">This {a.kind === 'video' ? 'video' : 'image'} isn’t available anymore.</p>
  const img = <img src={src} alt={a.title || 'Shared image'} draggable={false} referrerPolicy="no-referrer" onError={onError} />
  const view = () => show({ kind: 'image', src: a.src, title: a.title, url: a.kind === 'art' ? a.link : `${location.origin}${a.src}` })
  return (
    <div className="shared" style={{ width: widthOf(a), aspectRatio: `${a.w}/${a.h}` }}
      onContextMenu={e => { if (a.kind === 'image' || a.kind === 'video') offer(e, [a.kind === 'image' && { label: 'View picture', icon: Maximize2, run: view }, { label: a.kind === 'video' ? 'Download video' : 'Download picture', icon: FolderDown, run: () => void savePicture(a.src, `VoidSync ${a.kind}`).catch(() => {}) }]) }}>
      {a.kind === 'video' ? <video src={a.src} controls preload="metadata" playsInline onError={() => setGone(true)} />
        : a.kind === 'gif' ? <>{img}<FavoriteGif gif={a} /></>
        : <button type="button" aria-label={a.title || 'View picture'} title={a.title} onClick={view}>{img}</button>}
    </div>
  )
}
