/** Far left: your own things, private messages that wait, and your groups. */
import { MailOpen, Plus, Star, StarOff } from 'lucide-react'
import type { Conversation } from '../../../../shared/types.ts'
import { GroupFace } from '../../blocks/chat/GroupFace.tsx'
import { muteItem } from '../../blocks/chat/mute.ts'
import { upTo99 } from '../../lib/crowd.ts'
import { offer, type Item } from '../../lib/menu.ts'
import { open, useApp } from '../../state/app.ts'
import { useSession } from '../../state/session.ts'
import { loud, markRead, setFavorite, titleOf, useSocial } from '../../state/social.ts'
import { hinting } from '../Hint.tsx'
import { Avatar } from '../ui.tsx'
import { openGroup, openHome } from './places.ts'

export const Unread = ({ c }: { c: Conversation }) => (c.unread > 0 ? <b className={`badge ${loud(c) ? '' : 'quiet'}`} key={c.unread}>{c.pings ? '@' : ''}{upTo99(c.unread)}</b> : null)
export const chatItems = (c: Conversation): (Item | false)[] => [c.unread > 0 && { label: 'Mark as read', icon: MailOpen, run: () => markRead(c.id) }, { label: c.favorite ? 'Remove from favourites' : 'Add to favourites', icon: c.favorite ? StarOff : Star, run: () => setFavorite(c.id, !c.favorite) }, muteItem(c)]

export function Rail({ group }: { group: Conversation | null }) {
  const chats = useSocial(s => s.conversations), waiting = useSocial(s => s.incoming.length), me = useSession(s => s.me!.id), at = useApp(s => s.at)
  // They keep their places, so nobody clicks on the wrong one while messages come in.
  const groups = chats.filter(c => c.type === 'group').sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.id - b.id), news = chats.filter(c => c.type === 'dm' && c.unread > 0 && loud(c)).slice(0, 5)
  const tip = (text: string) => ({ ...hinting(() => <b>{text}</b>), 'aria-label': text })
  const face = (c: Conversation) => { const other = c.type === 'dm' && c.members.find(m => m.id !== me); return (
    <button key={c.id} type="button" className={c.unread > 0 ? 'new' : ''} aria-current={c.id === group?.id} {...tip(titleOf(c, me))} onClick={() => (other ? open({ kind: 'chat', id: c.id }) : openGroup(c.id))} onContextMenu={e => offer(e, chatItems(c))}>
      <span>{other ? <Avatar user={other} size={44} /> : <GroupFace chat={c} size={44} />}</span><Unread c={c} /></button>) }
  return (
    <nav className="app-rail" aria-label="Groups">
      <button type="button" className="home" aria-current={!group && at.kind !== 'new'} {...tip('Your blocks and messages')} onClick={openHome}><span><img src="/logo.svg" alt="" /></span>{waiting > 0 && <b className="badge">{upTo99(waiting)}</b>}</button>
      {news.map(face)}
      <i />
      {groups.map(face)}
      <button type="button" className="add" aria-current={at.kind === 'new'} {...tip('New group, or join one')} onClick={() => open({ kind: 'new' })}><span><Plus size={22} /></span></button>
    </nav>
  )
}
