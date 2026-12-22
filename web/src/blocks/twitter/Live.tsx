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

/** Without `watch`, this is your home timeline. */
export function Live({ watch }: { watch: string[] | null }) {
  const theme = useX(s => s.theme), starts = useCompanion(s => s.starts)
  const [picked, pick] = useState('')
  const frame = useRef<HTMLIFrameElement>(null)
  const one = watch?.includes(picked) ? picked : ''
  const src = !watch ? `${X}/home` : one ? pageOf(one) : watch.length === 1 ? pageOf(watch[0]) : searchUrl(watch)
  useEffect(() => {
    const open = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.origin !== X || typeof e.data?.url !== 'string') return
      if (e.data.voidsync === 'open') openInside(e.data.url)
      if (e.data.voidsync === 'drag') carryPost(frame.current!, e.data)
    }
    addEventListener('message', open)
    return () => { removeEventListener('message', open); stopCarrying() }
  }, [])
  return (
    <div className="embeds">
      {watch && watch.length > 1 && <div className="tabs" role="tablist">
        <button role="tab" aria-selected={!one} onClick={() => pick('')}>All</button>
        {watch.map(w => <button key={w} role="tab" aria-selected={w === one} onClick={() => pick(w)}>{w.startsWith('#') ? w : `@${w}`}</button>)}
      </div>}
      {/* The sandbox keeps X from taking over the whole tab. */}
      <iframe key={src + theme + starts} ref={frame} name="voidsync-x" title="X" src={src} loading="lazy" allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write; web-share"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox" />
    </div>
  )
}
