/** Names to choose from while typing "@" in a message, and emotes after ":". */
import type { User } from '../../../../shared/types.ts'
import { Emote } from '../../components/Emote.tsx'
import type { Coded } from '../../state/emotes.ts'
import { Avatar } from '../../components/ui.tsx'

export type Choice = { user: User } | { emote: Coded }
/** What's being typed at the cursor, and where its @ or : is. */
export function typing(text: string, caret: number) {
  const m = text.slice(0, caret).match(/(?:^|[^\w@./-])@(\w{0,20})$/)
  if (m) return { q: m[1].toLowerCase(), at: caret - m[1].length - 1, emote: false }
  const e = text.slice(0, caret).match(/(?:^|[^\w:/]):(\w{2,32})$/)
  return e ? { q: e[1].toLowerCase(), at: caret - e[1].length - 1, emote: true } : null
}
export const matching = (people: User[], q: string) => people
  .map(u => ({ u, rank: [u.username, u.displayName, ...u.displayName.split(/\s+/)].some(n => n.toLowerCase().startsWith(q)) ? 0 : `${u.username} ${u.displayName}`.toLowerCase().includes(q) ? 1 : 2 }))
  .filter(x => x.rank < 2).sort((a, b) => a.rank - b.rank || a.u.displayName.localeCompare(b.u.displayName)).slice(0, 6).map(x => x.u)

export function Mentions({ list, active, onPick, onPoint }: { list: Choice[]; active: number; onPick: (c: Choice) => void; onPoint: (i: number) => void }) {
  return (
    <ul className="mentions" role="listbox" id="mentions" aria-label="Suggestions">
      {list.map((c, i) => (
        <li key={'user' in c ? c.user.id : c.emote.token} id={`mention-${i}`} role="option" aria-selected={i === active} onPointerMove={() => onPoint(i)}
          // Keeps the cursor in the message box.
          onMouseDown={e => { e.preventDefault(); onPick(c) }}>{'user' in c ? <><Avatar user={c.user} size={26} /><b>{c.user.displayName}</b><span>@{c.user.username}</span></> : <><Emote e={c.emote} /><b>:{c.emote.code}:</b></>}</li>))}
    </ul>
  )
}
