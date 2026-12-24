/** Turning on what happens when someone writes to you or pings you: in the profile, and as an offer in chats. */
import { useState } from 'react'
import { BellRing, X } from 'lucide-react'
import { access, allow, chime, usePings } from '../state/pings.ts'
import { canPush, pushOff, pushOn, usePush } from '../state/push.ts'
import { worker } from '../lib/worker.ts'
import { toast } from '../state/ui.ts'
import { IconButton, Toggle } from './ui.tsx'

const phone = /Android|iPhone|iPad|Mobile/.test(navigator.userAgent)
export function PingSettings() {
  const { sound, popup } = usePings(), [can, setCan] = useState(access), push = usePush(p => p.on), [wrong, setWrong] = useState('')
  const on = popup && can === 'granted'
  async function popups(want: boolean) {
    if (!want) return usePings.setState({ popup: false })
    usePings.setState({ popup: true })
    setCan(await allow())
  }
  return (
    <section className="accounts">
      <h3>Messages and pings</h3>
      <p className="dim">You hear every message in private chats. In group chats, only pings: when someone writes @ and your username, or the group’s owner writes @everyone. While you’re in VoidSync, it stays silent.</p>
      <Toggle label="Play a sound" on={sound} onChange={sound => { usePings.setState({ sound }); if (sound) chime() }} />
      <Toggle label="Tell me on this device while VoidSync is closed" on={push} onChange={want => { setWrong(''); void (want ? pushOn().then(e => { setWrong(e ?? ''); setCan(access()) }) : pushOff()) }}
        hint={wrong || (can === 'insecure' ? 'Browsers only allow this when VoidSync is opened with https.' : !canPush() ? (/iPhone|iPad/.test(navigator.userAgent) ? 'On iPhones, add VoidSync to the Home Screen first, then turn it on there.' : 'This browser can’t do that.') : 'Private messages, pings, friend requests and your reminders. Nothing arrives while you’re in VoidSync somewhere, on “Do not disturb”, or from chats you muted.')} />
      {push && <p className="dim">These travel through the service of your browser’s maker, such as Google, Mozilla, Microsoft or Apple. They’re encrypted, so only this browser can read them.</p>}
      {!phone && <Toggle label="Show a notification for pings while it’s open in another tab" on={on} onChange={want => void popups(want)}
        hint={can === 'insecure' ? 'Browsers only allow this when VoidSync is opened with https.' : can === 'denied' ? 'Your browser blocks these for VoidSync. Allow notifications in the site settings, next to the address.' : undefined} />}
      <button className="btn" onClick={() => {
        const heard = sound && chime()
        if (push) return void worker().then(w => w?.showNotification('This is a ping', { body: 'It looks like this when a friend needs you.', icon: '/icons/192.png', badge: '/icons/badge.png', tag: 'try' }))
        if (on) try { new Notification('This is a ping', { body: 'It looks like this when a friend needs you.', icon: '/icons/192.png', silent: heard || !sound }) } catch { /* phones */ }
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
    <div className="ping-offer"><BellRing size={16} /><span>Get told when friends write to you{canPush() ? ', even while VoidSync is closed' : ' in another tab'}.</span>
      <button className="btn primary" onClick={() => void allow().then(async a => { if (a !== 'granted') return; chime(); if (canPush()) { const wrong = await pushOn(); if (wrong) toast(wrong) } })}>Turn on</button>
      <IconButton label="Not now" onClick={() => usePings.setState({ asked: true })}><X size={15} /></IconButton></div>
  )
}
