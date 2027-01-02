/** What you missed, in the panel on the right: pings, friend requests, invitations, reminders. */
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AtSign, BellRing, CakeSlice, Clapperboard, Hourglass, Mail, Radio, UserRoundCheck, UserRoundPlus, UsersRound, X, type LucideIcon, ScreenShare, Target } from 'lucide-react'
import type { Notice } from '../../../shared/types.ts'
import { api, errorText } from '../lib/api.ts'
import { go } from '../lib/go.ts'
import { relative } from '../lib/time.ts'
import { focusWith } from '../state/focus.ts'
import { clearNotice, says, seeAll, useNotices } from '../state/notices.ts'
import { canPush, pushOn, usePush } from '../state/push.ts'
import { toast } from '../state/ui.ts'
import { Avatar, IconButton, spring } from './ui.tsx'
import './bell.css'

const icons: Record<Exclude<Notice['kind'], 'remind'>, LucideIcon> = { ping: AtSign, request: UserRoundPlus, friend: UserRoundCheck, group: UsersRound, invite: Mail, live: ScreenShare, focus: Target }
const iconOf = (n: Notice) => (n.kind !== 'remind' ? icons[n.kind] : n.go.startsWith('watch:') ? Radio : n.go === 'block:watchlist' ? Clapperboard : n.go === 'block:birthdays' ? CakeSlice : Hourglass)

function Answer({ n }: { n: Notice }) {
  const [busy, setBusy] = useState(false)
  const say = (yes: boolean) => { setBusy(true); (yes ? api('POST', `/friends/${n.user!.id}/accept`) : api('DELETE', `/friends/${n.user!.id}`)).catch(e => { toast(errorText(e)); setBusy(false) }) }
  return <div className="row"><button type="button" className="btn primary" disabled={busy} onClick={() => say(true)}>Accept</button><button type="button" className="btn" disabled={busy} onClick={() => say(false)}>Decline</button></div>
}
/** Whoever asked may have stopped, then it's gone by itself. */
const Along = ({ n }: { n: Notice }) => <div className="row"><button type="button" className="btn primary" onClick={() => void focusWith(n.user!.id).then(on => { if (on) go('focus') })}>Focus along</button></div>
function PushOffer() {
  const on = usePush(s => s.on), [gone, setGone] = useState(false)
  if (on || gone || !canPush() || Notification.permission === 'denied') return null
  return <div className="bell-offer"><BellRing size={18} /><span>Get these on this device too, even while VoidSync is closed.</span><button type="button" className="btn primary" onClick={() => void pushOn().then(wrong => { if (wrong) toast(wrong); setGone(true) })}>Turn on</button></div>
}

export function Bell() {
  const { list, loaded } = useNotices(), [fresh] = useState(() => new Set(list.filter(n => !n.seen).map(n => n.key)))
  // What comes in while this is open counts as seen, too.
  useEffect(() => { for (const n of list) if (!n.seen) fresh.add(n.key); if (!document.hidden) seeAll() }, [list])
  return <>
    <PushOffer />
    {loaded && !list.length && <div className="bell-empty"><BellRing size={34} /><b>Nothing missed</b><p>Pings, friend requests, invitations and reminders wait for you here.</p></div>}
    <ul className="bell"><AnimatePresence initial={false}>{list.map(n => { const Icon = iconOf(n); return (
      <motion.li key={n.key} layout initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60 }} transition={spring} className={fresh.has(n.key) ? 'fresh' : ''}>
        <button type="button" className="what" onClick={() => go(n.go)}>
          <span className="face">{n.user ? <Avatar user={n.user} size={38} /> : <i className="thing"><Icon size={19} /></i>}{n.user && <i className="kind"><Icon size={12} /></i>}</span>
          <span><b>{says(n)}</b>{n.text && <span className="said">{n.text}</span>}<time dateTime={new Date(n.at).toISOString()}>{relative(n.at)}</time></span></button>
        <IconButton label="Remove" onClick={() => clearNotice(n.key)}><X size={15} /></IconButton>
        {n.kind === 'focus' && n.user && <Along n={n} />}
        {n.kind === 'request' && <Answer n={n} />}
      </motion.li>) })}</AnimatePresence></ul>
    {list.length > 1 && <button type="button" className="btn ghost bell-clear" onClick={() => clearNotice(null)}>Clear all</button>}
  </>
}
