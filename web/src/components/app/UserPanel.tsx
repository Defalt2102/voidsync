/** You, bottom left. The radio plays right above. */
import { Bell, BellOff, CircleUserRound, Settings } from 'lucide-react'
import { lineOf } from '../../state/focus.ts'
import type { Mode } from '../../../../shared/types.ts'
import { openMenu } from '../../lib/menu.ts'
import { updateMe, useSession } from '../../state/session.ts'
import { upTo99 } from '../../lib/crowd.ts'
import { useUnseen } from '../../state/notices.ts'
import { openProfile, useUI } from '../../state/ui.ts'
import { showProfile } from '../FullProfile.tsx'
import { Named } from '../flair/Named.tsx'
import { Avatar, IconButton, modes } from '../ui.tsx'

export function UserPanel() {
  const me = useSession(s => s.me!), busy = me.mode === 'dnd' || !!me.focus, missed = useUnseen()
  return (
    <div className="app-you">
      <button type="button" className="who" aria-haspopup="menu" aria-label={`${me.displayName}, ${modes[me.mode]}. Change your status`} onClick={e => openMenu(e.currentTarget, [{ label: 'Your full profile', icon: CircleUserRound, run: () => showProfile(me) }], (Object.keys(modes) as Mode[]).map(mode => ({ label: mode === me.mode ? `${modes[mode]} (now)` : modes[mode], run: () => updateMe({ mode }) })))}>
        <Avatar user={me} online size={34} /><span><b><Named user={me} /></b><small>{lineOf(me) || modes[me.mode]}</small></span></button>
      <IconButton className={`to-bell ${busy ? 'off' : ''}`} label={`What you missed${missed ? `, ${missed} new` : ''}${busy ? ` (${me.focus ? 'you’re focusing' : 'do not disturb is on'})` : ''}`} onClick={() => useUI.setState(s => ({ panel: s.panel === 'bell' ? null : 'bell', section: null }))}>{busy ? <BellOff size={18} /> : <Bell size={18} />}{missed > 0 && <b className="badge" key={missed}>{upTo99(missed)}</b>}</IconButton>
      <IconButton label="Settings" onClick={() => openProfile()}><Settings size={18} /></IconButton>
    </div>
  )
}
