/** The real X inside a block, with your own sign-in. The companion makes X's page available here. */
import { useEffect, useRef, useState } from 'react'
import { openInside } from '../../lib/inside.ts'
import { carryPost, stopCarrying } from '../../lib/carry.ts'
import { useCompanion } from '../../lib/companion.ts'
import { useX } from '../../state/x.ts'

const X = 'https://x.com'
/** One search shows everyone together, newest first. X allows 512 characters. */
export function searchUrl(watch: string[]) {
  let q = ''
  for (const w of watch) {
    const next = `${q}${q && ' OR '}${w.startsWith('#') ? w : `from:${w}`}`
    if (next.length > 480) break
    q = next
  }
  return `${X}/search?${new URLSearchParams({ q: `(${q}) -filter:replies`, src: 'typed_query', f: 'live' })}`
}
const pageOf = (w: string) => (w.startsWith('#') ? searchUrl([w]) : `${X}/${w}`)

/** A page of X's, with your sign-in. Only once `useX` says you're in. */
export function XFrame({ src, title, className }: { src: string; title: string; className?: string }) {
  const theme = useX(s => s.theme), starts = useCompanion(s => s.starts), frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    const open = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== X || typeof e.data?.url !== 'string') return
      if (e.data.voidsync === 'open') openInside(e.data.url)
      if (e.data.voidsync === 'drag') carryPost(frame.current!, e.data)
    }
    addEventListener('message', open)
    return () => { removeEventListener('message', open); stopCarrying() }
  }, [])
  // The sandbox keeps X from taking over the whole tab.
  return <iframe key={src + theme + starts} ref={frame} name="voidsync-x" title={title} className={className} src={src} loading="lazy" allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write; web-share"
    sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox" />
}

/** Without `watch`, this is your home timeline. */
export function Live({ watch }: { watch: string[] | null }) {
  const [picked, pick] = useState('')
  const one = watch?.includes(picked) ? picked : ''
  const src = !watch ? `${X}/home` : one ? pageOf(one) : watch.length === 1 ? pageOf(watch[0]) : searchUrl(watch)
  return (
    <div className="embeds">
      {watch && watch.length > 1 && <div className="tabs" role="tablist">
        <button role="tab" aria-selected={!one} onClick={() => pick('')}>All</button>
        {watch.map(w => <button key={w} role="tab" aria-selected={w === one} onClick={() => pick(w)}>{w.startsWith('#') ? w : `@${w}`}</button>)}
      </div>}
      <XFrame key={src} src={src} title="X" />
    </div>
  )
}
