import { useState } from 'react'
import { Check, X } from 'lucide-react'
import type { Friend } from '../../../../shared/types.ts'
import { Avatar } from '../../components/ui.tsx'
import { fitsUser, inOrder, MANY } from '../../lib/crowd.ts'
import { Named } from '../../components/flair/Named.tsx'
import { Seek } from './Seek.tsx'

/** Friends to choose from. Those chosen are listed on top, so they stay in sight while searching. */
export function PickFriends({ friends, picked, onChange }: { friends: Friend[]; picked: number[]; onChange: (ids: number[]) => void }) {
  const [q, setQ] = useState(''), found = inOrder(friends.filter(f => fitsUser(q, f)), f => f.online)
  return (
    <div role="group" aria-label="Friends" className="pick-friends">
      <div className="head">{picked.length > 0 && <ul className="chips">{picked.map(id => friends.find(f => f.id === id)).map(f => f && <li key={f.id}>{f.displayName}<button type="button" aria-label={`Leave out ${f.displayName}`} onClick={() => onChange(picked.filter(x => x !== f.id))}><X size={13} /></button></li>)}</ul>}
      {friends.length > MANY && <Seek value={q} onChange={setQ} label="Search friends" />}</div>
      {found.map(f => {
        const on = picked.includes(f.id)
        return (
          <button type="button" key={f.id} className="person" role="checkbox" aria-checked={on} onClick={() => onChange(on ? picked.filter(x => x !== f.id) : [...picked, f.id])}>
            <Avatar user={f} online={f.online} /><span className="grow"><b><Named user={f} /></b><small>@{f.username}</small></span><i className="check">{on && <Check size={14} />}</i>
          </button>
        )
      })}
      {!found.length && <p className="dim none">No friend is called that.</p>}
    </div>
  )
}
