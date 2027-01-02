/** Goes through the unsorted artworks full screen, one at a time: a folder files it, a swipe or an arrow key moves on. */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Folder as Closed, FolderPlus, ShieldCheck, X } from 'lucide-react'
import type { Art, Folder } from '../../../../shared/types.ts'
import { ArtVideo } from '../../components/ArtVideo.tsx'
import { IconButton } from '../../components/ui.tsx'
import { errorText } from '../../lib/api.ts'
import { useOverlay } from '../../lib/overlay.ts'
import { useRemoteImage } from '../../lib/remoteImage.ts'
import { freeName, newFolder, putInFolder, rated, useLibrary } from '../../state/library.ts'

function Still({ art, hidden }: { art: Art; hidden?: boolean }) {
  const image = useRemoteImage(art.full, true)
  if (image.failed) return hidden ? null : <p>This picture didn’t load.</p>
  return <img src={image.src} alt={hidden ? '' : art.title} hidden={hidden} draggable={false} referrerPolicy="no-referrer" onError={image.onError} />
}

export function Sort({ keys, onClose }: { keys: string[]; onClose: () => void }) {
  const { saves, folders, places } = useLibrary(), dialog = useRef<HTMLDialogElement>(null), stage = useRef<HTMLDivElement>(null)
  useOverlay(dialog, true, onClose)
  const byKey = new Map(saves.map(a => [a.key, a])), queue = keys.flatMap(k => byKey.get(k) ?? [])
  const [at, setAt] = useState(0), [said, setSaid] = useState(''), i = Math.min(at, queue.length), art = queue[i], next = queue[i + 1]
  const go = (by: number) => { setSaid(''); setAt(Math.max(0, Math.min(queue.length, i + by))) }
  /** The same folder again takes it back out. */
  const file = async (folder: Folder) => {
    if (!art) return
    if (places[art.key] === folder.id) return void putInFolder(art, null, false)
    // Asked here, as a message at the bottom of the screen would lie under this.
    if (folder.sfw && (await rated([art]).catch(() => [art]))[0].explicit !== false) return setSaid(`“${folder.name}” only takes SFW artworks.`)
    void putInFolder(art, folder.id, false)
    go(1)
  }
  const add = () => void newFolder(freeName()).then(f => file(f), e => setSaid(errorText(e)))
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') e.stopPropagation()
    if ((e.target as Element).closest('video')) return
    if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1)
    else if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && folders[+e.key - 1]) void file(folders[+e.key - 1])
    else return
    e.preventDefault()
  }
  // Swiping, on touch screens. The picture follows the finger, without drawing React anew.
  const from = useRef<{ x: number; y: number; id: number } | null>(null)
  const slide = (x: number) => { const el = stage.current; if (el) { el.style.translate = x ? `${x}px 0` : ''; el.style.rotate = x ? `${x / 60}deg` : ''; el.classList.toggle('held', !!x) } }
  const swipe = {
    onPointerDown: (e: PointerEvent) => { if (e.pointerType !== 'mouse' && e.isPrimary && !(e.target as Element).closest('video')) { from.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; e.currentTarget.setPointerCapture(e.pointerId) } },
    onPointerMove: (e: PointerEvent) => { const f = from.current; if (f?.id === e.pointerId) slide(e.clientX - f.x) },
    onPointerUp: (e: PointerEvent) => { const f = from.current; if (f?.id !== e.pointerId) return; from.current = null; const x = e.clientX - f.x; slide(0); if (Math.abs(x) > 60 && Math.abs(x) > Math.abs(e.clientY - f.y) * 1.5) go(x < 0 ? 1 : -1) },
    onPointerCancel: () => { from.current = null; slide(0) },
  }
  useEffect(() => { if (!art) dialog.current?.focus() }, [!art])
  const done = queue.filter(a => places[a.key]).length
  return createPortal(
    <dialog ref={dialog} tabIndex={-1} className="sorter" aria-label="Sort one at a time" onClose={onClose} onKeyDown={key} onContextMenu={e => e.stopPropagation()}>
      <header><IconButton label="Close" onClick={onClose}><X size={20} /></IconButton><span role="status">{art ? `${i + 1} of ${queue.length}` : `${done} of ${queue.length} sorted`}</span></header>
      {art ? <>
        <div className="stage" {...swipe}><div className="card" ref={stage} key={art.key}>{art.video ? <ArtVideo art={art} /> : <Still art={art} />}</div></div>
        <p className="by">{said ? <span className="no">{said}</span> : <>{art.artist || art.title}<small className="by-mouse">Arrow keys move on, number keys file</small></>}</p>
        <div className="foot">
          <IconButton label="Back" disabled={!i} onClick={() => go(-1)}><ChevronLeft size={22} /></IconButton>
          <div className="into" role="group" aria-label="Put in a folder">
            {folders.map((f, n) => <button key={f.id} type="button" className="btn" aria-pressed={places[art.key] === f.id} onClick={() => void file(f)}>{f.sfw ? <ShieldCheck size={16} aria-label="SFW only" /> : <Closed size={16} />}<span>{f.name}</span>{n < 9 && <kbd className="by-mouse">{n + 1}</kbd>}</button>)}
            <button type="button" className="btn ghost" onClick={add}><FolderPlus size={16} /><span>New folder</span></button>
          </div>
          <IconButton label="Skip" onClick={() => go(1)}><ChevronRight size={22} /></IconButton>
        </div>
        {next && !next.video && <Still key={next.key} art={next} hidden />}
      </> : <div className="end"><p>That was all of them.</p><div>{queue.length > 0 && <button type="button" className="btn" onClick={() => go(-1)}>Back</button>}<button type="button" className="btn primary" onClick={onClose}>Done</button></div></div>}
    </dialog>, document.body)
}
