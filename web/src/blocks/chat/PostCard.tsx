/** A post on X inside a chat. X draws it, in its own frame, and says how tall it is. */
import { useEffect, useRef, useState } from 'react'
import { AppWindow } from 'lucide-react'
import type { XPost } from '../../lib/posts.ts'
import { openWindow } from '../../lib/inside.ts'
import { useSession } from '../../state/session.ts'
import { XLogo } from '../XLogo.tsx'

const FROM = 'https://platform.twitter.com'
/** So a chat that's opened again doesn't jump. */
const heights = new Map<string, number>()

export function PostCard({ post }: { post: XPost }) {
  const theme = useSession(s => s.theme), frame = useRef<HTMLIFrameElement>(null), root = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(heights.get(post.id) ?? 0)
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.origin !== FROM || e.source !== frame.current?.contentWindow) return
      let d = e.data
      try { if (typeof d === 'string') d = JSON.parse(d) } catch { return }
      const said = d?.['twttr.embed'], h = Math.ceil(Number(said?.params?.[0]?.height))
      if (said?.method !== 'twttr.private.resize' || !(h > 0)) return
      heights.set(post.id, Math.min(h, 2000))
      setHeight(Math.min(h, 2000))
    }
    addEventListener('message', hear)
    return () => removeEventListener('message', hear)
  }, [post.id])
  // The list of messages stays at its end when this grows.
  useEffect(() => { if (height) root.current!.dispatchEvent(new Event('grew', { bubbles: true })) }, [height])
  return (
    <div ref={root} className="x-post">
      <div className="x-post-head"><XLogo size={13} /><span>{post.handle ? `Post by @${post.handle}` : 'Post on X'}</span>
        <button type="button" aria-label="Open the original in a small window" title="Open the original in a small window" onClick={() => openWindow(post.url)}><AppWindow size={15} /></button></div>
      <iframe ref={frame} key={theme} title={post.handle ? `Post by @${post.handle}` : 'Post on X'} loading="lazy" style={{ height: height || 220 }} className={height ? '' : 'waiting'} allow="fullscreen; encrypted-media; picture-in-picture" allowFullScreen
        src={`${FROM}/embed/Tweet.html?id=${post.id}&theme=${theme}&dnt=true&hideThread=true`} />
    </div>
  )
}
