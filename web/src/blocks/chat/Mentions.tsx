/** Names to choose from while typing "@" in a message. */
import type { User } from '../../../../shared/types.ts'
import { Avatar } from '../../components/ui.tsx'

/** The name being typed at the cursor, and where its @ is. */
export function typing(text: string, caret: number) {
  const m = text.slice(0, caret).match(/(?:^|[^\w@./-])@(\w{0,20})$/)
  return m ? { q: m[1].toLowerCase(), at: caret - m[1].length - 1 } : null
}
export const matching = (people: User[], q: string) => people
  .map(u => ({ u, rank: [u.username, u.displayName, ...u.displayName.split(/\s+/)].some(n => n.toLowerCase().startsWith(q)) ? 0 : `${u.username} ${u.displayName}`.toLowerCase().includes(q) ? 1 : 2 }))
  .filter(x => x.rank < 2).sort((a, b) => a.rank - b.rank || a.u.displayName.localeCompare(b.u.displayName)).slice(0, 6).map(x => x.u)

export function Mentions({ people, active, onPick, onPoint }: { people: User[]; active: number; onPick: (u: User) => void; onPoint: (i: number) => void }) {
  return (
    <ul className="mentions" role="listbox" id="mentions" aria-label="Who to ping">
      {people.map((u, i) => (
        <li key={u.id} id={`mention-${i}`} role="option" aria-selected={i === active} onPointerMove={() => onPoint(i)}
          // Keeps the cursor in the message box.
          onMouseDown={e => { e.preventDefault(); onPick(u) }}><Avatar user={u} size={26} /><b>{u.displayName}</b><span>@{u.username}</span></li>))}
    </ul>
  )
}
