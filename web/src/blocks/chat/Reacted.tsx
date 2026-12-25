/** Who reacted with an emoji, shown while pointing at it. Stays true while people add theirs. */
import type { User } from '../../../../shared/types.ts'
import { withEmotes } from '../../components/Emote.tsx'
import { Avatar } from '../../components/ui.tsx'
import { useSession } from '../../state/session.ts'
import { useSocial } from '../../state/social.ts'
import './reacted.css'

const MOST = 8
export function Reacted({ chat, id, emoji, people }: { chat: number; id: number; emoji: string; people: Map<number, User> }) {
  const users = useSocial(s => s.threads[chat]?.messages.find(m => m.id === id)?.reactions.find(r => r.emoji === emoji)?.users), me = useSession(s => s.me!)
  if (!users) return null
  // With one too many, that one takes no more room than saying so.
  const shown = users.length > MOST + 1 ? users.slice(0, MOST) : users
  return (
    <div className="reacted"><span className="emoji">{withEmotes(emoji)}</span>
      <ul>{shown.map(u => { const who = u === me.id ? me : people.get(u); return <li key={u}><Avatar user={who ?? { displayName: 'Former member', hue: 0, avatar: null }} size={20} /><span>{u === me.id ? 'You' : who?.displayName ?? 'Former member'}</span></li> })}
        {users.length > shown.length && <li className="rest">and {users.length - shown.length} more</li>}</ul>
    </div>
  )
}
