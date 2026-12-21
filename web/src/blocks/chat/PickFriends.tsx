import { Check } from 'lucide-react'
import type { Friend } from '../../../../shared/types.ts'
import { Avatar } from '../../components/ui.tsx'

export const PickFriends = ({ friends, picked, onChange }: { friends: Friend[]; picked: number[]; onChange: (ids: number[]) => void }) => (
  <div role="group" aria-label="Friends">
    {friends.map(f => {
      const on = picked.includes(f.id)
      return (
        <button type="button" key={f.id} className="person" role="checkbox" aria-checked={on} onClick={() => onChange(on ? picked.filter(x => x !== f.id) : [...picked, f.id])}>
          <Avatar user={f} online={f.online} /><span className="grow"><b>{f.displayName}</b><small>@{f.username}</small></span><i className="check">{on && <Check size={14} />}</i>
        </button>
      )
    })}
  </div>
)
