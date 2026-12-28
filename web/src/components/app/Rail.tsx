/** Far left: your own things, private messages that wait, and your groups. */
import { Heart, MailOpen, Moon, Plus, Search, Shield, Star, StarOff, Sun } from 'lucide-react'
import type { Conversation } from '../../../../shared/types.ts'
import { editItem } from '../../blocks/chat/EditGroup.tsx'
import { GroupFace } from '../../blocks/chat/GroupFace.tsx'
import { muteItem } from '../../blocks/chat/mute.ts'
import { upTo99 } from '../../lib/crowd.ts'
import { offer, type Item } from '../../lib/menu.ts'
import { open, useApp } from '../../state/app.ts'
import { toggleTheme, useSession } from '../../state/session.ts'
import { loud, markRead, setFavorite, titleOf, useSocial } from '../../state/social.ts'
import { hinting } from '../Hint.tsx'
import { useUI } from '../../state/ui.ts'
import { RenewButton } from '../Renew.tsx'
import { Avatar, IconButton } from '../ui.tsx'
import { openGroup, openHome } from './places.ts'

export const Unread = ({ c }: { c: Conversation }) => (c.unread > 0 ? <b className={`badge ${loud(c) ? '' : 'quiet'}`} key={c.unread}>{c.pings ? '@' : ''}{upTo99(c.unread)}</b> : null)
export const chatItems = (c: Conversation): (Item | false)[] => [c.unread > 0 && { label: 'Mark as read', icon: MailOpen, run: () => markRead(c.id) }, { label: c.favorite ? 'Remove from favourites' : 'Add to favourites', icon: c.favorite ? StarOff : Star, run: () => setFavorite(c.id, !c.favorite) }, muteItem(c), editItem(c)]

/** What's for all of VoidSync, below the groups. */
function Tools() {
  const admin = useSession(s => s.me!.admin), dark = useSession(s => s.theme === 'dark'), panel = useUI(s => s.panel), toggle = (p: 'follows' | 'admin') => useUI.setState({ panel: panel === p ? null : p, section: null })
  return <div className="tools">
    <RenewButton />
    <IconButton label="Quick search (Ctrl+K)" onClick={() => useUI.setState({ search: true })}><Search size={18} /></IconButton>
    <IconButton label="Following" aria-pressed={panel === 'follows'} onClick={() => toggle('follows')}><Heart size={18} /></IconButton>
    <IconButton label={dark ? 'Use light theme' : 'Use dark theme'} onClick={e => toggleTheme(e.currentTarget.getBoundingClientRect())}>{dark ? <Sun size={18} /> : <Moon size={18} />}</IconButton>
    {admin && <IconButton label="Admin" aria-pressed={panel === 'admin'} onClick={() => toggle('admin')}><Shield size={18} /></IconButton>}
  </div>
}

export function Rail({ group }: { group: Conversation | null }) {
  const chats = useSocial(s => s.conversations), waiting = useSocial(s => s.incoming.length), me = useSession(s => s.me!.id), at = useApp(s => s.at)
  // They keep their places, so nobody clicks on the wrong one while messages come in.
  const groups = chats.filter(c => c.type === 'group').sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.id - b.id), news = chats.filter(c => c.type === 'dm' && c.unread > 0 && loud(c)).slice(0, 5)
  const tip = (text: string) => ({ ...hinting(() => <b>{text}</b>), 'aria-label': text })
  const face = (c: Conversation) => { const other = c.type === 'dm' && c.members.find(m => m.id !== me); return (
    <button key={c.id} type="button" data-spring className={c.unread > 0 ? 'new' : ''} aria-current={c.id === group?.id} {...tip(titleOf(c, me))} onClick={() => (other ? open({ kind: 'chat', id: c.id }) : openGroup(c.id))} onContextMenu={e => offer(e, chatItems(c))}>
      <span>{other ? <Avatar user={other} size={44} /> : <GroupFace chat={c} size={44} />}</span><Unread c={c} /></button>) }
  return (
    <nav className="app-rail" aria-label="Groups">
      <div className="places">
      <button type="button" data-spring className="home" aria-current={!group && at.kind !== 'new'} {...tip('Your blocks and messages')} onClick={openHome}><span><img src="/logo.svg" alt="" /></span>{waiting > 0 && <b className="badge">{upTo99(waiting)}</b>}</button>
      {news.map(face)}
      <i />
      {groups.map(face)}
      <button type="button" className="add" aria-current={at.kind === 'new'} {...tip('New group, or join one')} onClick={() => open({ kind: 'new' })}><span><Plus size={22} /></span></button>
      </div>
      <Tools />
    </nav>
  )
}
