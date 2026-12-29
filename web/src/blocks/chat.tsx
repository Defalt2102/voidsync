import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { UsersRound, UserPlus } from 'lucide-react'
import { IconButton } from '../components/ui.tsx'
import { useNow } from '../lib/time.ts'
import { fits, fitsUser, MANY } from '../lib/crowd.ts'
import { useSession } from '../state/session.ts'
import { titleOf, useSocial } from '../state/social.ts'
import { ChatRow } from './chat/ChatRow.tsx'
import { Friends } from './chat/Friends.tsx'
import { Seek } from './chat/Seek.tsx'
import { NewGroup } from './chat/NewGroup.tsx'
import { Thread } from './chat/Thread.tsx'
import { useUI } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import './chat.css'

type Tab = 'chats' | 'friends' | 'group'
type Only = 'all' | 'unread' | 'groups'
export function View({ config, setConfig }: BlockProps) {
  const root = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(false)
  const [tab, setTab] = useState<Tab>('chats')
  const loaded = useSocial(s => s.loaded), conversations = useSocial(s => s.conversations), waiting = useSocial(s => s.incoming.length)
  const now = useNow()
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWide(e.contentRect.width >= 540))
    ro.observe(root.current!)
    return () => ro.disconnect()
  }, [])
  // A friend request was clicked elsewhere.
  const wanted = useUI(s => s.friends)
  useEffect(() => { if (wanted) { useUI.setState({ friends: false }); setTab('friends'); setConfig({ open: null }) } }, [wanted])
  const current = conversations.find(c => c.id === config.open)
  const [focus, setFocus] = useState(0)
  const open = (id: number | null) => { setConfig({ open: id }); setFocus(n => (id ? n + 1 : 0)); if (id) setTab('chats') }
  const sorted = [...conversations].sort((a, b) => (b.last?.createdAt ?? Infinity) - (a.last?.createdAt ?? Infinity))
  const me = useSession(s => s.me!.id), [q, setQ] = useState(''), [only, setOnly] = useState<Only>('all')
  // Many chats can be searched, also by who's in them, and narrowed down. An open one stays while it's read.
  const many = sorted.length > MANY, shown = !many ? sorted : sorted.filter(c => (q ? fits(q, titleOf(c, me)) || c.members.some(m => m.id !== me && fitsUser(q, m)) : only === 'all' || (only === 'groups' ? c.type === 'group' : c.unread > 0 || c.id === current?.id)))
  const stars = shown.filter(c => c.favorite)
  const groups: [string, typeof sorted][] = stars.length ? [['Favourites', stars], ['Other chats', shown.filter(c => !c.favorite)]] : [['', shown]]

  return (
    <div ref={root} className={`chat ${wide ? 'wide' : ''}`}>
      {(wide || !current) && (
        <div className="people">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'chats'} onClick={() => setTab('chats')}>Chats</button>
            <button role="tab" aria-selected={tab === 'friends'} onClick={() => setTab('friends')}>Friends{waiting > 0 && <b className="badge">{waiting}</b>}</button>
            <IconButton label="New group, or join one" onClick={() => setTab(tab === 'group' ? 'chats' : 'group')}><UsersRound size={17} /></IconButton>
          </div>
          {!loaded ? null : tab === 'friends' ? <Friends onOpen={open} /> : tab === 'group' ? <NewGroup onDone={open} /> : <>
            {/* Not inside the list: it would need a background, and blocks can be see-through. */}
            {many && <div className="narrow"><Seek value={q} onChange={setQ} label="Search chats" />
                {!q && <div className="kinds-of-chat" role="group" aria-label="Which chats">{([['all', 'All'], ['unread', 'Unread'], ['groups', 'Groups']] as [Only, string][]).map(([k, label]) => <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(k)}>{label}</button>)}</div>}</div>}
            <div className="scroll">
              {many && !shown.length && <p className="dim none">{q ? 'No chat found.' : only === 'unread' ? 'You’re all caught up.' : 'No groups yet.'}</p>}
              {!sorted.length && <div className="state"><p>No chats yet.</p><button className="btn primary" onClick={() => setTab('friends')}><UserPlus size={16} />Add a friend</button></div>}
              <AnimatePresence initial={false}>
                {groups.map(([name, list]) => list.length > 0 && [
                  name && <motion.h3 key={name} layout="position" className="chat-kind">{name}</motion.h3>,
                  ...list.map(c => <ChatRow key={c.id} c={c} on={c.id === current?.id} now={now} onOpen={() => open(c.id)} />)])}
              </AnimatePresence>
            </div>
          </>}
        </div>
      )}
      {current ? <Thread key={current.id} chat={current} focus={focus} onBack={wide ? undefined : () => open(null)} onLeft={() => open(null)} />
        : wide && <div className="state"><p>Pick a chat, or start one from your friends list.</p></div>}
    </div>
  )
}
export const Settings = () => <p className="dim">Add several chat blocks to keep more than one conversation open at a time.</p>
