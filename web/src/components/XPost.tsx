/**
 * One post on X. X's own embed shows it, except what X keeps from guests, such as age-restricted posts.
 * Those come as X's real page instead, with the sign-in and settings of whoever is looking.
 */
import { useEffect, useRef, useState } from 'react'
import { EyeOff } from 'lucide-react'
import { create } from 'zustand'
import type { XPost as Post } from '../lib/posts.ts'
import { openWindow } from '../lib/inside.ts'
import { XFrame } from '../blocks/twitter/Live.tsx'
import { useSession } from '../state/session.ts'
import { useUI } from '../state/ui.ts'
import { signInToX, useX } from '../state/x.ts'
import './xpost.css'

const FROM = 'https://platform.twitter.com'
/** So a chat that's opened again doesn't jump, and doesn't ask X's embed twice. */
const heights = new Map<string, number>()
/** `held`: X's embed doesn't show it. `own`: shown with the sign-in, or not, because someone chose so. */
const useKnown = create<{ held: Record<string, true>; own: Record<string, boolean> }>(() => ({ held: {}, own: {} }))
export const chooseOwn = (id: string, on: boolean) => useKnown.setState(s => ({ own: { ...s.own, [id]: on } }))
/** Whether it's X's real page that shows this post. */
export function useOwn(id: string) {
  const held = useKnown(s => !!s.held[id]), chosen = useKnown(s => s.own[id]), x = useX(s => s.state), adult = useSession(s => !!s.me?.explicit)
  return x === 'in' && (chosen ?? (held && adult))
}

export function XPost({ post, className = '' }: { post: Post; className?: string }) {
  const held = useKnown(s => !!s.held[post.id]), own = useOwn(post.id), name = post.handle ? `Post by @${post.handle}` : 'Post on X'
  if (own) return <XFrame className={`x-own ${className}`} title={name} src={post.url} />
  return held ? <Held post={post} /> : <Embed post={post} name={name} className={className} />
}

function Held({ post }: { post: Post }) {
  const x = useX(s => s.state)
  const [say, label, act] = x === 'in' || x === 'checking' ? ['It’s likely for adults only.', 'Show it', () => chooseOwn(post.id, true)] as const
    : x === 'out' ? ['Sign in to X to see it here.', 'Sign in to X', signInToX] as const
      : ['With the VoidSync companion and your X sign-in, you see it here.', x === 'old' ? 'Update the companion' : 'Set it up', () => useUI.setState({ guide: true, viewer: null })] as const
  return (
    <div className="x-held">
      <EyeOff size={20} /><b>X doesn’t show this post to guests</b><small>{say}</small>
      <div><button type="button" className="btn primary" disabled={x === 'checking'} onClick={act}>{label}</button>
        {x !== 'in' && <button type="button" className="btn" onClick={() => openWindow(post.url)}>Open on X</button>}</div>
    </div>
  )
}

function Embed({ post: { id }, name, className }: { post: Post; name: string; className: string }) {
  const theme = useSession(s => s.theme), frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(heights.get(id) ?? 0)
  useEffect(() => {
    let drawn = false, wait = 0
    const hold = () => { heights.delete(id); useKnown.setState(s => ({ held: { ...s.held, [id]: true } })) }
    const hear = (e: MessageEvent) => {
      if (e.origin !== FROM || e.source !== frame.current?.contentWindow) return
      let d = e.data
      try { if (typeof d === 'string') d = JSON.parse(d) } catch { return }
      const said = d?.['twttr.embed'], what = String(said?.method).replace('twttr.private.', '')
      if (what === 'no_results') return hold()
      if (what === 'results') drawn = false
      if (what === 'rendered') { drawn = true; clearTimeout(wait) }
      const h = Math.min(Math.ceil(Number(said?.params?.[0]?.height)), 2000)
      if (what !== 'resize' || !(h > 0)) return
      heights.set(id, h)
      setHeight(h)
      // For a post it won't show, X draws a short line, and never says that the post is there.
      clearTimeout(wait)
      if (!drawn && h < 200) wait = window.setTimeout(() => { if (!drawn) hold() }, 500)
    }
    addEventListener('message', hear)
    return () => { removeEventListener('message', hear); clearTimeout(wait) }
  }, [id, theme])
  return <iframe ref={frame} key={theme} title={name} loading="lazy" style={{ height: height || 220 }} className={`x-embed ${className}`} allow="fullscreen; encrypted-media; picture-in-picture" allowFullScreen
    src={`${FROM}/embed/Tweet.html?id=${id}&theme=${theme}&dnt=true&hideThread=true`} />
}
