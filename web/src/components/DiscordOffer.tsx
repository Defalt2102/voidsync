/** What linking Discord is good for. Opens from the Link button, and once by itself for accounts without it. */
import { useEffect, useRef, useState } from 'react'
import { CircleUserRound, Image, UsersRound, X } from 'lucide-react'
import { errorText } from '../lib/api.ts'
import { linkDiscord } from '../lib/discord.ts'
import { newer } from '../lib/notes.ts'
import { updateMe, useSession } from '../state/session.ts'
import { useUI } from '../state/ui.ts'
import { IconButton, Toggle } from './ui.tsx'
import './discord-offer.css'

export function DiscordOffer() {
  const asked = useUI(s => s.discord), me = useSession(s => s.me!), ready = useSession(s => s.features.discord)
  // Release notes go first.
  const first = !me.offered && !!me.seen && !newer(__VERSION__, me.seen)
  const open = ready && me.discord === null && (asked || first)
  const dialog = useRef<HTMLDialogElement>(null)
  const [picture, setPicture] = useState(!me.avatar), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { const d = dialog.current!; if (open && !d.open) { setPicture(!me.avatar); setError(''); d.showModal() } else if (!open) d.close() }, [open])
  // Coming back from Discord with the browser's back button brings the page as it was left.
  useEffect(() => { const back = () => setBusy(false); addEventListener('pageshow', back); return () => removeEventListener('pageshow', back) }, [])
  const finds = useSession(s => s.features.discordFriends)
  const told = async () => { if (!me.offered) await updateMe({ offered: true }) }
  function close() { useUI.setState({ discord: false }); void told() }
  async function link() {
    setBusy(true); setError('')
    try { useUI.setState({ discord: true }); await told(); await linkDiscord(picture) } catch (e) { setError(errorText(e)); setBusy(false) }
  }
  return (
    <dialog ref={dialog} className="discord-offer" aria-labelledby="discord-offer" onKeyDown={e => e.stopPropagation()} onCancel={e => { e.preventDefault(); if (!busy) close() }}>
      <header><h2 id="discord-offer">Link your Discord account</h2><IconButton label="Close" onClick={close}><X size={20} /></IconButton></header>
      <ul>
        <li><Image size={20} /><span><b>Your banner comes along</b><small>It’s shown on your profile and in chats, and follows when you change it on Discord.</small></span></li>
        <li><CircleUserRound size={20} /><span><b>Your picture too, if you like</b><small>Take it over with one click, now or later in your profile.</small></span></li>
        {finds && <li><UsersRound size={20} /><span><b>Find people you know</b><small>Friends from Discord who are here too are suggested to you, and you to them. Nobody else.</small></span></li>}
      </ul>
      <Toggle label="Use my Discord picture here" hint="You can crop it before it’s saved." on={picture} onChange={setPicture} />
      <p className="dim">VoidSync only sees your Discord name, picture and banner{finds ? ', and your friends list. Of that, it only keeps who is here too' : ''}. It can’t see your messages{finds ? ' or servers' : ', servers or friends'}, and you can unlink any time.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <footer><button type="button" className="btn ghost" disabled={busy} onClick={close}>Not now</button><button type="button" className="btn primary" autoFocus disabled={busy} onClick={() => void link()}>{busy ? 'Opening Discord…' : 'Continue to Discord'}</button></footer>
    </dialog>
  )
}
