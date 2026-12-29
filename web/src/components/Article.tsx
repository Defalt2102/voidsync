import { useEffect, useState } from 'react'
import { errorText } from '../lib/api.ts'
import { clean, readArticle, type Article as Read } from '../lib/article.ts'
import { useCompanion } from '../lib/companion.ts'
import { openWindow } from '../lib/inside.ts'
import { useUI, type View } from '../state/ui.ts'

export default function Article({ view }: { view: Extract<View, { kind: 'article' }> }) {
  const [got, set] = useState<{ article?: Read; error?: string }>(() => (view.html ? { article: { title: view.title ?? '', byline: '', site: view.source ?? '', html: clean(view.html, view.url) } } : {}))
  const connected = useCompanion(s => !!s.version)
  useEffect(() => {
    if (view.html) return
    if (!connected) return set({ error: 'Reading articles here takes the VoidSync companion. You can set it up under Useful Settings, in your settings.' })
    let here = true
    set({})
    readArticle(view.url).then(article => { if (here) set({ article }) }, e => {
      if (!here) return
      // Shortly after the click, browsers still allow a window. Later it takes the button.
      if (navigator.userActivation?.isActive) { useUI.setState({ viewer: null }); openWindow(view.url) } else set({ error: errorText(e) })
    })
    return () => { here = false }
  }, [view, connected])
  const a = got.article
  return (
    <article className="scroll reader">
      <small className="dim">{a?.site || view.source}{a?.byline && `, ${a.byline}`}</small>
      <h1>{view.title || a?.title}</h1>
      {a ? <div className="prose" dangerouslySetInnerHTML={{ __html: a.html }}
        // A broken picture is taken out.
        onErrorCapture={e => { if ((e.target as Element).tagName === 'IMG') (e.target as Element).remove() }} />
        : got.error ? <div className="no-article"><p>{got.error}</p><button className="btn primary" onClick={() => openWindow(view.url)}>Open in a small window</button></div>
        : <div className="lines" aria-label="Loading">{Array.from({ length: 9 }, (_, i) => <i key={i} />)}</div>}
    </article>
  )
}
