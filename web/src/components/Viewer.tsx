/** The overlay for articles, posts, videos and shared pictures. */
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { AppWindow, ChevronLeft, ChevronRight, Copy, X } from 'lucide-react'
import { openWindow } from '../lib/inside.ts'
import { useOverlay } from '../lib/overlay.ts'
import { useRemoteImage } from '../lib/remoteImage.ts'
import { closer } from '../lib/closer.ts'
import { useWhole } from '../lib/whole.ts'
import { canCopyPictures, copyPicture } from '../lib/save.ts'
import { errorText } from '../lib/api.ts'
import { toast, useUI, type View } from '../state/ui.ts'
import { postIn } from '../lib/posts.ts'
import { IconButton } from './ui.tsx'
import { XPost } from './XPost.tsx'
import './viewer.css'

import { part } from '../lib/fresh.ts'
const Article = lazy(() => part(() => import('./Article.tsx')))
function Picture({ src, title, full }: { src: string; title: string; full?: string }) {
  const image = useRemoteImage(src, true), [ready, setReady] = useState(false), whole = useWhole(full ?? src, ready)
  return image.failed ? <p>This picture didn’t load.</p> : <img className="whole pull" src={whole ?? image.src} onClick={closer} alt={title} referrerPolicy="no-referrer" onLoad={() => setReady(true)} onError={whole ? undefined : image.onError} />
}
function Content({ view }: { view: View }) {
  if (view.kind === 'article') return <Suspense><Article key={view.url} view={view} /></Suspense>
  if (view.kind === 'image') return <Picture key={view.src} src={view.src} title={view.title} full={view.full} />
  if (view.kind === 'tweet') return <XPost key={view.id} post={postIn(view.url) ?? { id: view.id, handle: '', url: view.url }} className="tweet-frame" />
  return view.video.kind === 'file' ? <video key={view.video.src} className="whole" src={view.video.src} controls autoPlay />
    : <iframe className="video-frame" title={view.video.label} src={view.video.src} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
}

export function Viewer() {
  const view = useUI(s => s.viewer)
  const dialog = useRef<HTMLDialogElement>(null)
  const close = () => useUI.setState({ viewer: null })
  // Focus stays out of embedded pages, which would swallow the Escape key.
  useOverlay(dialog, !!view, close)
  const all = view?.among ?? [], at = all.findIndex(v => v.url === view?.url)
  const go = (by: number) => { const next = all[(at + by + all.length) % all.length]; if (next) useUI.setState({ viewer: { ...next, among: all } }) }
  const step = useRef(go)
  step.current = go
  useEffect(() => {
    if (all.length < 2) return
    // A video has its own use for these keys.
    const key = (e: KeyboardEvent) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by && !(e.target as Element).closest?.('video')) { e.preventDefault(); step.current(by) } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [all.length])
  const outside = view && !view.url.startsWith(location.origin) ? view.url : null
  return (
    <dialog ref={dialog} tabIndex={-1} className={`viewer ${view?.kind ?? ''}`} onClose={close} aria-label="Viewer" onClick={e => { if (e.target === e.currentTarget) close() }}>
      {view && <>
        <div className="sheet"><Content view={view} /></div>
        {all.length > 1 && <><IconButton className="step" label="Previous" onClick={() => go(-1)}><ChevronLeft size={24} /></IconButton><IconButton className="step next" label="Next" onClick={() => go(1)}><ChevronRight size={24} /></IconButton></>}
        <div className="tools">
          {all.length > 1 && <span className="count">{at + 1} of {all.length}</span>}
          {view.kind === 'image' && view.src.startsWith('/') && canCopyPictures() && <IconButton label="Copy picture" onClick={() => void copyPicture(view.src).then(() => toast('Picture copied.'), e => toast(errorText(e)))}><Copy size={18} /></IconButton>}
          {outside && <IconButton label="Open the original in a small window" onClick={() => openWindow(outside)}><AppWindow size={18} /></IconButton>}
          <IconButton label="Close" onClick={close}><X size={20} /></IconButton>
        </div>
      </>}
    </dialog>
  )
}
