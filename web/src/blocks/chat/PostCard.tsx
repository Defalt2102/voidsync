/** A post on X inside a chat. */
import { useEffect, useRef } from 'react'
import { AppWindow, UserRound } from 'lucide-react'
import { chooseOwn, useOwn, XPost as Shown } from '../../components/XPost.tsx'
import { openWindow } from '../../lib/inside.ts'
import type { XPost } from '../../lib/posts.ts'
import { useX } from '../../state/x.ts'
import { XLogo } from '../XLogo.tsx'

export function PostCard({ post }: { post: XPost }) {
  const root = useRef<HTMLDivElement>(null), own = useOwn(post.id), signedIn = useX(s => s.state === 'in')
  // The list of messages stays at its end when this grows.
  useEffect(() => {
    const el = root.current!, ro = new ResizeObserver(() => el.dispatchEvent(new Event('grew', { bubbles: true })))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const label = own ? 'Show X’s short version' : 'Show it with your X account'
  return (
    <div ref={root} className={`x-post ${own ? 'own' : ''}`}>
      <div className="x-post-head"><XLogo size={13} /><span>{post.handle ? `Post by @${post.handle}` : 'Post on X'}</span>
        {signedIn && <button type="button" aria-pressed={own} aria-label={label} title={label} onClick={() => chooseOwn(post.id, !own)}><UserRound size={15} /></button>}
        <button type="button" aria-label="Open the original in a small window" title="Open the original in a small window" onClick={() => openWindow(post.url)}><AppWindow size={15} /></button></div>
      <Shown post={post} />
    </div>
  )
}
