/** Shared-Chat: the one chat of a shared board. Everyone on the board is in it, and only there. Who that is, server/desks.ts decides. */
import { useEffect, useRef } from 'react'
import { deskId } from '../state/desks.ts'
import { setInView, useSocial } from '../state/social.ts'
import { Thread } from './chat/Thread.tsx'
import type { BlockProps } from './registry.ts'
import './chat.css'

const stay = () => {}
export function View({ block }: BlockProps) {
  const root = useRef<HTMLDivElement>(null), desk = deskId(block.board), chat = useSocial(s => s.deskChats.find(c => c.desk === desk)), id = chat?.id
  // It's always open here, so messages only count as read once it's in view.
  useEffect(() => {
    if (!id) return
    const eye = new IntersectionObserver(all => setInView(id, all.at(-1)!.intersectionRatio >= .25), { threshold: [0, .25] })
    eye.observe(root.current!)
    return () => { eye.disconnect(); setInView(id, false) }
  }, [id])
  return <div ref={root} className="chat only">{chat && <Thread key={chat.id} chat={chat} focus={0} onLeft={stay} />}</div>
}
export const Settings = () => <p className="dim">One chat for everyone on this shared board. Nobody else can see it. If you remove this block, the messages stay and are back once someone adds it again.</p>
