/** For admins: links a group with a channel on Discord. Both then show the same messages, see server/bridge.ts. */
import { useEffect, useState } from 'react'
import type { Conversation } from '../../../../shared/types.ts'
import { api, errorText } from '../../lib/api.ts'
import { loadDiscord, useDiscord } from '../../state/admin.ts'
import { toast } from '../../state/ui.ts'

export function LinkDiscord({ chat, onDone }: { chat: Conversation; onDone: () => void }) {
  const v = useDiscord(s => s.view), [server, setServer] = useState(''), [channel, setChannel] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  useEffect(() => { loadDiscord().catch(e => setError(errorText(e))) }, [])
  if (!v) return <p className={error ? 'error' : 'dim'}>{error || 'Loading…'}</p>
  if (!v.connected) return <p className="dim">{v.on ? 'The Discord bot isn’t connected right now. VoidSync keeps trying.' : 'This needs a Discord bot first. The readme says how to set one up, under “GIFs and Discord”.'}</p>
  const at = v.servers.find(s => s.id === server) ?? (v.servers.length === 1 ? v.servers[0] : undefined), to = at?.channels.find(c => c.id === channel)
  async function link() {
    setBusy(true); setError('')
    try { await api('PUT', `/conversations/${chat.id}/discord`, { channel }); toast(`Linked with #${to?.name}.`); onDone() } catch (e) { setError(errorText(e)); setBusy(false) }
  }
  return (
    <form className="field link-discord" onSubmit={e => { e.preventDefault(); void link() }}>
      {v.servers.length > 0 && <div className="row">
        {v.servers.length > 1 && <select aria-label="Discord server" value={server} onChange={e => { setServer(e.target.value); setChannel('') }}><option value="">Pick a server</option>{v.servers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        <select aria-label="Channel" value={channel} disabled={!at} onChange={e => { setChannel(e.target.value); setError('') }}><option value="">Pick a channel{v.servers.length === 1 ? ` on ${at!.name}` : ''}</option>{at?.channels.map(c => <option key={c.id} value={c.id} disabled={c.taken}>#{c.name}{c.taken ? ' (linked)' : ''}</option>)}</select></div>}
      <small>From then on, all {chat.members.length} members here see what’s written in the channel, and everyone in the channel sees what’s written here, both with names and profile pictures. Both places say so. Older messages stay where they are.</small>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row"><button className="btn primary" disabled={busy || !to}>{busy ? 'Linking…' : 'Link'}</button>
        {v.invite && <a className="btn" href={v.invite} target="_blank" rel="noreferrer">{v.servers.length ? 'Invite the bot again' : 'Invite the bot to your server'}</a>}<button type="button" className="btn ghost" onClick={onDone}>Cancel</button></div>
    </form>
  )
}
