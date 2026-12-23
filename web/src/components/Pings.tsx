/** Turning on what happens when someone writes to you or pings you: in the profile, and as an offer in chats. */
import { useState } from 'react'
import { BellRing, X } from 'lucide-react'
import { access, allow, chime, usePings } from '../state/pings.ts'
import { toast } from '../state/ui.ts'
import { IconButton, Toggle } from './ui.tsx'

export function PingSettings() {
  const { sound, popup } = usePings(), [can, setCan] = useState(access)
  const on = popup && can === 'granted'
  async function popups(want: boolean) {
    if (!want) return usePings.setState({ popup: false })
    usePings.setState({ popup: true })
    setCan(await allow())
  }
  return (
    <section className="accounts">
      <h3>Messages and pings</h3>
      <p className="dim">You hear every message in private chats. In group chats, only pings: when someone writes @ and your username, or the group’s owner writes @everyone. VoidSync has to be open in a tab. While you’re in that tab, it stays silent.</p>
      <Toggle label="Play a sound" on={sound} onChange={sound => { usePings.setState({ sound }); if (sound) chime() }} />
      <Toggle label="Show a notification on this computer for pings" on={on} onChange={want => void popups(want)}
        hint={can === 'insecure' ? 'Browsers only allow this when VoidSync is opened with https.' : can === 'denied' ? 'Your browser blocks these for VoidSync. Allow notifications in the site settings, next to the address.' : undefined} />
      <button className="btn" onClick={() => {
        const heard = sound && chime()
        if (on) try { new Notification('This is a ping', { body: 'It looks like this when a friend needs you.', icon: '/logo.svg', silent: heard || !sound }) } catch { /* phones */ }
        if (!on && !heard) toast('Both are off, so a ping stays silent.')
      }}><BellRing size={16} />Try it</button>
    </section>
  )
}

/** Browsers only ask after a click, so there's something to click. Shown until answered. */
export function PingOffer() {
  const asked = usePings(s => s.asked), [can] = useState(access)
  if (asked || can !== 'default') return null
  return (
    <div className="ping-offer"><BellRing size={16} /><span>Get notified when a friend pings you, even in another tab.</span>
      <button className="btn primary" onClick={() => void allow().then(a => { if (a === 'granted') chime() })}>Turn on</button>
      <IconButton label="Not now" onClick={() => usePings.setState({ asked: true })}><X size={15} /></IconButton></div>
  )
}
