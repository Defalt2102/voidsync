/** One chat in the list, with its star. */
import { motion } from 'motion/react'
import { MailOpen, Star, StarOff, UsersRound } from 'lucide-react'
import type { Conversation } from '../../../../shared/types.ts'
import { Avatar, spring } from '../../components/ui.tsx'
import { offer } from '../../lib/menu.ts'
import { relative } from '../../lib/time.ts'
import { useSession } from '../../state/session.ts'
import { gist, markRead, setFavorite, titleOf, useSocial } from '../../state/social.ts'

export function ChatRow({ c, on, now, onOpen }: { c: Conversation; on: boolean; now: number; onOpen: () => void }) {
  const me = useSession(s => s.me!.id), other = c.members.find(m => m.id !== me)
  const here = useSocial(s => c.members.some(m => m.id !== me && s.online.includes(m.id)))
  const star = () => void setFavorite(c.id, !c.favorite), label = c.favorite ? 'Remove from favourites' : 'Add to favourites'
  return (
    <motion.div layout="position" transition={spring} className={`chat-row ${c.favorite ? 'starred' : ''}`}
      onContextMenu={e => offer(e, [{ label, icon: c.favorite ? StarOff : Star, run: star }, c.unread > 0 && { label: 'Mark as read', icon: MailOpen, run: () => markRead(c.id) }])}>
      <button className={`person ${on ? 'on' : ''}`} onClick={onOpen}>
        {c.type === 'group' ? <span className="avatar group"><UsersRound size={16} /><i className={here ? 'on' : ''} title={here ? 'Someone is here' : 'Nobody else is here'} /></span> : <Avatar user={other ?? { displayName: '?', hue: 0, avatar: null }} online={here} />}
        <span className="grow"><b>{titleOf(c, me)}</b><small>{c.last ? `${c.last.userId === me ? 'You: ' : ''}${gist(c.last)}` : 'Say hello'}</small></span>
        {c.unread > 0 ? <b className="badge" key={c.unread} title={c.pings ? 'Someone pinged you' : undefined}>{c.pings ? '@' : ''}{c.unread}</b> : c.last && <time>{relative(c.last.createdAt, now)}</time>}
      </button>
      <button className="star" aria-pressed={c.favorite} aria-label={`${label}: ${titleOf(c, me)}`} title={label} onClick={star}><Star size={15} /></button>
    </motion.div>
  )
}
