/** One chat in the list, with its star. */
import { motion } from 'motion/react'
import { BellOff, MailOpen, Star, StarOff } from 'lucide-react'
import { onDiscord, type Conversation } from '../../../../shared/types.ts'
import { Avatar, spring } from '../../components/ui.tsx'
import { upTo99 } from '../../lib/crowd.ts'
import { offer } from '../../lib/menu.ts'
import { relative } from '../../lib/time.ts'
import { useSession } from '../../state/session.ts'
import { gist, loud, markRead, setFavorite, titleOf, useSocial } from '../../state/social.ts'
import { editItem } from './EditGroup.tsx'
import { GroupFace } from './GroupFace.tsx'
import { Named } from '../../components/flair/Named.tsx'
import { muteItem } from './mute.ts'

export function ChatRow({ c, on, now, onOpen }: { c: Conversation; on: boolean; now: number; onOpen: () => void }) {
  const me = useSession(s => s.me!.id), other = c.members.find(m => m.id !== me)
  const here = useSocial(s => c.members.some(m => m.id !== me && s.online.includes(m.id)))
  // In a group it says who wrote.
  const by = c.last && (c.last.outside ? onDiscord(c.last.outside) : c.last.userId === me ? 'You' : c.type === 'group' && c.members.find(m => m.id === c.last!.userId)?.displayName)
  const star = () => void setFavorite(c.id, !c.favorite), label = c.favorite ? 'Remove from favourites' : 'Add to favourites'
  return (
    <motion.div layout="position" transition={spring} className={`chat-row ${c.favorite ? 'starred' : ''}`}
      onContextMenu={e => offer(e, [{ label, icon: c.favorite ? StarOff : Star, run: star }, c.unread > 0 && { label: 'Mark as read', icon: MailOpen, run: () => markRead(c.id) }, muteItem(c), editItem(c)])}>
      <button className={`person ${on ? 'on' : ''}`} onClick={onOpen}>
        {c.type === 'group' ? <GroupFace chat={c} here={here} /> : <Avatar user={other ?? { displayName: '?', hue: 0, avatar: null }} online={here} />}
        <span className="grow"><b>{other ? <Named user={other} name={titleOf(c, me)} /> : titleOf(c, me)}</b><small>{c.last ? `${by ? `${by}: ` : ''}${gist(c.last)}` : 'Say hello'}</small></span>
        {c.muted !== 'no' && <BellOff size={14} aria-label={c.muted === 'all' ? 'Muted' : 'Only pings'} />}
        {c.unread > 0 ? <b className={`badge ${loud(c) ? '' : 'quiet'}`} key={c.unread} title={c.pings ? 'Someone pinged you' : undefined}>{c.pings ? '@' : ''}{upTo99(c.unread)}</b> : c.last && <time>{relative(c.last.createdAt, now)}</time>}
      </button>
      <button className="star" aria-pressed={c.favorite} aria-label={`${label}: ${titleOf(c, me)}`} title={label} onClick={star}><Star size={15} /></button>
    </motion.div>
  )
}
