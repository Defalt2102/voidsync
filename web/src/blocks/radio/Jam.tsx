/**
 * A Spotify Jam shared in a radio. Spotify lets nobody show or join a Jam outside its app, so this is a card with the way
 * in. If its host linked Spotify, their browser says what's playing, and everyone sees it as it happens.
 */
import { useEffect, useState } from 'react'
import { ExternalLink, Pause, UsersRound } from 'lucide-react'
import type { Jam, JamSong, Room } from '../../../../shared/types.ts'
import { api } from '../../lib/api.ts'
import { openWindow } from '../../lib/inside.ts'
import { playingNow, SpotifyError } from '../../lib/spotify.ts'
import { serverNow } from '../../lib/clock.ts'
import { jamLink } from '../../lib/tracks.ts'
import { roomCall } from '../../state/rooms.ts'
import { useSession } from '../../state/session.ts'
import { called } from '../../state/social.ts'
import { useLinked } from '../../state/spotify.ts'
import { openProfile } from '../../state/ui.ts'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const at = (n: NonNullable<Jam['now']>) => Math.min(n.duration, n.pos + (n.playing ? Math.max(0, serverNow() - n.at) / 1000 : 0))

/** Tells the others what's playing. One tab is enough. Only changes are sent. */
function useReport(room: number, on: boolean) {
  useEffect(() => {
    if (!on) return
    const stop = new AbortController()
    let timer = 0, wake = () => {}
    const pause = (ms: number) => new Promise<void>(done => { wake = done; timer = window.setTimeout(done, ms) })
    navigator.locks.request(`voidsync-jam-${room}`, { signal: stop.signal }, async () => {
      let said: { song: JamSong | null; t: number } | undefined
      while (!stop.signal.aborted) {
        let wait = 20_000
        try {
          const song = await playingNow(), t = Date.now(), old = said?.song
          if (stop.signal.aborted) return
          if (song?.playing) wait = Math.min(10_000, Math.max(1500, (song.duration - song.pos) * 1000 + 800))
          const expected = old ? old.pos + (old.playing ? (t - said!.t) / 1000 : 0) : 0
          // Said again now and then, so the others know it's still true.
          if (!said || old?.url !== song?.url || old?.playing !== song?.playing || (song && Math.abs(expected - song.pos) > 3) || t - said.t > 60_000) { await api('PUT', `/rooms/${room}/jam/now`, { now: song }); said = { song, t } }
        } catch (e) { if (e instanceof SpotifyError) wait = e.status === 403 ? 600_000 : Math.max(30_000, e.wait * 1000) }
        await pause(wait)
      }
    }).catch(() => {})
    return () => { stop.abort(); clearTimeout(timer); wake() }
  }, [room, on])
}

export function JamCard({ room, jam }: { room: Room; jam: Jam }) {
  const me = useSession(s => s.me!.id), possible = useSession(s => !!s.features.spotify), linked = useLinked(), mine = jam.by === me
  const host = room.members.find(m => m.id === jam.by), [, tick] = useState(0)
  useReport(room.id, mine && linked)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t) }, [])
  // Nothing heard for a while: their browser is closed.
  const now = jam.now && serverNow() - jam.now.at < 150_000 ? jam.now : null, pos = now ? at(now) : 0
  return (
    <section className="jam" aria-label="Spotify Jam">
      <div className={`art ${now?.cover ? '' : 'none'}`}>{now?.cover ? <img src={now.cover} alt="" draggable={false} /> : <UsersRound size={44} />}</div>
      <div className="song">
        <span className="tag">{mine ? 'Your Spotify Jam' : `${host ? called(host) : 'Someone'}’s Spotify Jam`}</span>
        {now ? <><b title={now.title}>{now.title}</b><small>{now.artist}</small>
          <div className="time"><i style={{ '--at': now.duration ? pos / now.duration : 0 } as any} /><span>{now.playing ? clock(pos) : <Pause size={12} fill="currentColor" aria-label="Paused" />}</span><span>{clock(now.duration)}</span></div></>
          : <><b>Listen together in Spotify</b><small>{!mine ? 'The music plays in your Spotify app.' : linked ? 'Play something in Spotify, and everyone here sees it.' : possible ? <>Link Spotify, and everyone here sees what’s playing. <button type="button" className="link" onClick={() => openProfile('connections')}>Open Connections</button></> : 'The others can join with the button below.'}</small></>}
        <div className="row"><button type="button" className="btn primary" onClick={() => openWindow(jam.url)}>{mine ? 'Open the Jam' : 'Join the Jam'}<ExternalLink size={14} /></button>
          <button type="button" className="btn ghost" onClick={() => void roomCall('DELETE', `${room.id}/jam`)}>Back to the radio</button></div>
        {now && <a href={now.url} target="_blank" rel="noreferrer">Song on Spotify</a>}
      </div>
    </section>
  )
}
/** In the block's settings, as only people with Spotify can use it. */
export function JamStart({ room }: { room: Room }) {
  const [url, setUrl] = useState(''), [error, setError] = useState('')
  async function share() {
    const to = jamLink(url, true)
    if (!to) return setError('That isn’t the link of a Spotify Jam.')
    if (await roomCall('PUT', `${room.id}/jam`, { url: to })) setUrl('')
  }
  return (
    <form className="field" onSubmit={e => { e.preventDefault(); void share() }}><label className="label" htmlFor="jam-link">Spotify Jam</label>
      <div className="row"><input id="jam-link" className="grow" value={url} maxLength={500} placeholder="Link of your Jam" autoComplete="off" onChange={e => { setUrl(e.target.value); setError('') }} /><button className="btn" disabled={!url.trim()}>Share</button></div>
      {error ? <p className="error" role="alert">{error}</p> : <small>In Spotify, start a Jam, choose to invite others and copy the link. Everyone in this radio can then join with one click.</small>}</form>
  )
}
