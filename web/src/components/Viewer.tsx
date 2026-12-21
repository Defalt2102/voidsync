/** The overlay for articles, posts, videos and shared pictures. */
import { lazy, Suspense, useEffect, useRef } from 'react'
import { AppWindow, X } from 'lucide-react'
import { openWindow } from '../lib/inside.ts'
import { useRemoteImage } from '../lib/remoteImage.ts'
import { useSession } from '../state/session.ts'
import { useUI, type View } from '../state/ui.ts'
import { IconButton } from './ui.tsx'
import './viewer.css'

const Article = lazy(() => import('./Article.tsx'))
function Picture({ src, title }: { src: string; title: string }) {
  const image = useRemoteImage(src)
  return image.failed ? <p>This picture didn’t load.</p> : <img className="whole" src={image.src} alt={title} referrerPolicy="no-referrer" onError={image.onError} />
}
function Content({ view }: { view: View }) {
  const theme = useSession(s => s.theme)
  if (view.kind === 'article') return <Suspense><Article key={view.url} view={view} /></Suspense>
  if (view.kind === 'image') return <Picture src={view.src} title={view.title} />
  if (view.kind === 'tweet') return <iframe className="tweet-frame" title="Post on X" src={`https://platform.twitter.com/embed/Tweet.html?id=${view.id}&theme=${theme}&dnt=true`} />
  return view.video.kind === 'file' ? <video className="whole" src={view.video.src} controls autoPlay />
    : <iframe className="video-frame" title={view.video.label} src={view.video.src} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
}

export function Viewer() {
  const view = useUI(s => s.viewer)
  const dialog = useRef<HTMLDialogElement>(null)
  const close = () => useUI.setState({ viewer: null })
  useEffect(() => {
    const d = dialog.current!
    // Focus stays out of embedded pages, which would swallow the Escape key.
    if (view && !d.open) { d.showModal(); d.focus() }
    if (!view && d.open) d.close()
  }, [view])
  const outside = view && !view.url.startsWith(location.origin) ? view.url : null
  return (
    <dialog ref={dialog} tabIndex={-1} className={`viewer ${view?.kind ?? ''}`} onClose={close} aria-label="Viewer" onClick={e => { if (e.target === e.currentTarget) close() }}>
      {view && <>
        <div className="sheet"><Content view={view} /></div>
        <div className="tools">
          {outside && <IconButton label="Open the original in a small window" onClick={() => openWindow(outside)}><AppWindow size={18} /></IconButton>}
          <IconButton label="Close" onClick={close}><X size={20} /></IconButton>
        </div>
      </>}
    </dialog>
  )
}
