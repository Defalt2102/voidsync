/** What linking Discord is good for. Opens from the Link button, and once by itself for accounts without it. */
import { useEffect, useRef, useState } from 'react'
import { CircleUserRound, Image, UsersRound, X } from 'lucide-react'
import { errorText } from '../lib/api.ts'
import { linkDiscord } from '../lib/discord.ts'
import { newer } from '../lib/notes.ts'
import { updateMe, useSession } from '../state/session.ts'
import { useUI } from '../state/ui.ts'
import { DiscordData } from './DiscordData.tsx'
import { IconButton, Toggle } from './ui.tsx'
import './discord-offer.css'

export function DiscordOffer() {
  const asked = useUI(s => s.discord), touring = useUI(s => s.welcome), me = useSession(s => s.me!), ready = useSession(s => s.features.discord)
  // The first steps and release notes go first.
  const first = !me.offered && !!me.seen && !newer(__VERSION__, me.seen)
  const open = ready && me.discord === null && (asked || (first && !touring))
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
        <li><UsersRound size={20} /><span><b>{finds ? 'Find your Discord friends' : 'Find your Discord friends, later'}</b><small>{finds ? 'VoidSync reads your friends list to suggest friends who are here too, and you to them. Nobody else.' : 'Friend suggestions aren’t turned on here yet. Discord asks you before VoidSync can read your friends list.'}</small></span></li>
      </ul>
      <Toggle label="Use my Discord picture here" hint="You can crop it before it’s saved." on={picture} onChange={setPicture} />
      <section><h3>What happens with your data</h3><DiscordData /></section>
      {error && <p className="error" role="alert">{error}</p>}
      <footer><button type="button" className="btn ghost" disabled={busy} onClick={close}>Not now</button><button type="button" className="btn primary" autoFocus disabled={busy} onClick={() => void link()}>{busy ? 'Opening Discord…' : 'Continue to Discord'}</button></footer>
    </dialog>
  )
}
