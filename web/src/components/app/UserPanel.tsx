/** You, bottom left. The radio plays right above. */
import { BellOff, BellRing, CircleUserRound, Settings } from 'lucide-react'
import type { Mode } from '../../../../shared/types.ts'
import { openMenu } from '../../lib/menu.ts'
import { updateMe, useSession } from '../../state/session.ts'
import { openProfile } from '../../state/ui.ts'
import { showProfile } from '../FullProfile.tsx'
import { Avatar, IconButton, modes } from '../ui.tsx'

export function UserPanel() {
  const me = useSession(s => s.me!), busy = me.mode === 'dnd'
  return (
    <div className="app-you">
      <button type="button" className="who" aria-haspopup="menu" aria-label={`${me.displayName}, ${modes[me.mode]}. Change your status`} onClick={e => openMenu(e.currentTarget, [{ label: 'Your full profile', icon: CircleUserRound, run: () => showProfile(me) }], (Object.keys(modes) as Mode[]).map(mode => ({ label: mode === me.mode ? `${modes[mode]} (now)` : modes[mode], run: () => updateMe({ mode }) })))}>
        <Avatar user={me} online size={34} /><span><b>{me.displayName}</b><small>{me.status || modes[me.mode]}</small></span></button>
      <IconButton className={busy ? 'off' : ''} label={busy ? 'Turn sounds and notifications back on' : 'Do not disturb'} aria-pressed={busy} onClick={() => void updateMe({ mode: busy ? 'on' : 'dnd' })}>{busy ? <BellOff size={18} /> : <BellRing size={18} />}</IconButton>
      <IconButton label="Settings" onClick={() => openProfile()}><Settings size={18} /></IconButton>
    </div>
  )
}
