/** What a group looks like in lists: its picture, or initials in a colour of its own, so many groups can be told apart. */
import type { Conversation } from '../../../../shared/types.ts'

const initials = (name: string) => { const words = name.trim().split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).map(w => [...w.replace(/^[^\p{L}\p{N}]+/u, '')][0]); return (words.length > 1 ? words[0] + words.at(-1)! : words[0] ?? [...name.trim()][0] ?? '?').toUpperCase() }
export const GroupFace = ({ chat, here, size = 34 }: { chat: Pick<Conversation, 'id' | 'name' | 'picture'>; here?: boolean; size?: number }) => (
  // The golden angle keeps colours of neighbouring groups far apart.
  <span className="avatar group group-face" style={{ '--h': Math.round(chat.id * 137.5) % 360, width: size, height: size, fontSize: size * .37 } as any} aria-hidden>{initials(chat.name ?? '')}{chat.picture && <img src={chat.picture} alt="" draggable={false} />}
    {here !== undefined && <i className={here ? 'on' : ''} title={here ? 'Someone is here' : 'Nobody else is here'} />}</span>
)
