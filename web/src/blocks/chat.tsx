import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { UsersRound, UserPlus } from 'lucide-react'
import { spring, Avatar, IconButton } from '../components/ui.tsx'
import { relative, useNow } from '../lib/time.ts'
import { useSession } from '../state/session.ts'
import { gist, titleOf, useSocial } from '../state/social.ts'
import { Friends } from './chat/Friends.tsx'
import { NewGroup } from './chat/NewGroup.tsx'
import { Thread } from './chat/Thread.tsx'
import type { BlockProps } from './registry.ts'
import './chat.css'

type Tab = 'chats' | 'friends' | 'group'
export function View({ config, setConfig }: BlockProps) {
  const root = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(false)
  const [tab, setTab] = useState<Tab>('chats')
  const loaded = useSocial(s => s.loaded), conversations = useSocial(s => s.conversations), waiting = useSocial(s => s.incoming.length)
  const me = useSession(s => s.me)!
  const now = useNow()
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWide(e.contentRect.width >= 540))
    ro.observe(root.current!)
    return () => ro.disconnect()
  }, [])
  const current = conversations.find(c => c.id === config.open)
  const [focus, setFocus] = useState(0)
  const open = (id: number | null) => { setConfig({ open: id }); setFocus(n => (id ? n + 1 : 0)); if (id) setTab('chats') }
  const sorted = [...conversations].sort((a, b) => (b.last?.createdAt ?? Infinity) - (a.last?.createdAt ?? Infinity))

  return (
    <div ref={root} className={`chat ${wide ? 'wide' : ''}`}>
      {(wide || !current) && (
        <div className="people">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'chats'} onClick={() => setTab('chats')}>Chats</button>
            <button role="tab" aria-selected={tab === 'friends'} onClick={() => setTab('friends')}>Friends{waiting > 0 && <b className="badge">{waiting}</b>}</button>
            <IconButton label="New group" onClick={() => setTab(tab === 'group' ? 'chats' : 'group')}><UsersRound size={17} /></IconButton>
          </div>
          {!loaded ? null : tab === 'friends' ? <Friends onOpen={open} /> : tab === 'group' ? <NewGroup onDone={open} /> : (
            <div className="scroll">
              {!sorted.length && <div className="state"><p>No chats yet.</p><button className="btn primary" onClick={() => setTab('friends')}><UserPlus size={16} />Add a friend</button></div>}
              <AnimatePresence initial={false}>
                {sorted.map(c => {
                  const other = c.members.find(m => m.id !== me.id)
                  return (
                    <motion.button key={c.id} layout="position" transition={spring} className={`person ${c.id === current?.id ? 'on' : ''}`} onClick={() => open(c.id)}>
                      {c.type === 'group' ? <span className="avatar group"><UsersRound size={16} /></span> : <Avatar user={other ?? { displayName: '?', hue: 0, avatar: null }} />}
                      <span className="grow"><b>{titleOf(c, me.id)}</b><small>{c.last ? `${c.last.userId === me.id ? 'You: ' : ''}${gist(c.last)}` : 'Say hello'}</small></span>
                      {c.unread > 0 ? <b className="badge" key={c.unread}>{c.unread}</b> : c.last && <time>{relative(c.last.createdAt, now)}</time>}
                    </motion.button>
                  )
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      )}
      {current ? <Thread key={current.id} chat={current} focus={focus} onBack={wide ? undefined : () => open(null)} onLeft={() => open(null)} />
        : wide && <div className="state"><p>Pick a chat, or start one from your friends list.</p></div>}
    </div>
  )
}
export const Settings = () => <p className="dim">Add several chat blocks to keep more than one conversation open at a time.</p>
