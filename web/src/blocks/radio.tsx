/**
 * Radio: a playlist friends share, at the same spot for everyone listening. A watchroom underneath (state/rooms.ts), with a
 * playlist that stays and only sound where the site allows it. YouTube has to be seen to be played, so it shows as a small cover.
 */
import { useEffect, useRef, useState } from 'react'
import { ListStart, Pause, Play, Plus, Power, RadioTower, Shuffle, SkipBack, SkipForward, Trash2, UsersRound, Volume2, X } from 'lucide-react'
import type { Room, RoomVideo } from '../../../shared/types.ts'
import { Head, Manage, Share, Start, type Kit } from '../components/Joint.tsx'
import { IconButton } from '../components/ui.tsx'
import { api, errorText } from '../lib/api.ts'
import { copyItem, offer, shareItem, windowItem } from '../lib/menu.ts'
import { filePlayer, framePlayer, frameSrc, siteOf, type Player } from '../lib/players.ts'
import { follow } from '../lib/together.ts'
import { linkedPlayer, nameOfSong, songsOf, type Heard } from '../lib/spotify.ts'
import { jamLink, parseTrack, type Track } from '../lib/tracks.ts'
import { control, createRoom, enterRoom, joinRoom, needRooms, roomCall, spot, useRooms } from '../state/rooms.ts'
import { called } from '../state/social.ts'
import { useLinked, useSpotify } from '../state/spotify.ts'
import { useSession } from '../state/session.ts'
import { toast, useUI } from '../state/ui.ts'
import { JamCard } from './radio/Jam.tsx'
import type { BlockProps } from './registry.ts'
import './radio.css'
import './radio/jam.css'

const kit: Kit<Room> = { noun: 'radio', path: 'rooms', example: 'Late night mix…', icon: RadioTower, detail: r => (r.here.length ? `${r.here.length} listening` : ''), create: name => createRoom(name, true), join: joinRoom, outgoing: room => ({ room }) }
const useRadios = () => { const all = useRooms(s => s.rooms); return Object.fromEntries(Object.entries(all).filter(([, r]) => r.radio)) }
export function View({ config, setConfig }: BlockProps) {
  const room = useRooms(s => s.rooms[config.room]), all = useRadios(), loaded = useRooms(s => s.loaded)
  useEffect(needRooms, [])
  if (!loaded) return null
  if (room) return <Station key={room.id} room={room} />
  return <div className="scroll pad"><Start kit={kit} mine={all} gone={!!config.room} onPick={room => setConfig({ room })} /></div>
}
export function Settings({ config, setConfig }: BlockProps) {
  return <><p className="dim">Pin the radio to the screen with the pin at the top, and it plays on whichever board you’re on.</p><Manage kit={kit} mine={useRadios()} id={config.room} onPick={room => setConfig({ room })} /></>
}

const LOUD = 'voidsync-radio-volume'
const nameOf = (v: RoomVideo) => { const t = parseTrack(v.url); return v.title ?? (typeof t === 'string' ? v.url : t.label) }
function Station({ room }: { room: Room }) {
  const { state, queue } = room, now = state.video, here = room.members.filter(m => room.here.includes(m.id))
  const [share, setShare] = useState(false), [tuned, setTuned] = useState(false), [text, setText] = useState(''), [error, setError] = useState('')
  const [volume, setVolume] = useState(() => { const v = Number(localStorage.getItem(LOUD) ?? 0.7); return v >= 0 && v <= 1 ? v : 0.7 })
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [preview, setPreview] = useState(false)
  const linked = useLinked(), trouble = useSpotify(s => s.trouble), possible = useSession(s => !!s.features.spotify), jam = room.jam
  // Counts as listening once tuned in.
  useEffect(() => (tuned && !jam ? enterRoom(room.id) : undefined), [tuned, !jam, room.id])
  const track = now ? parseTrack(now.url) : null, i = queue.findIndex(v => v.id === now?.id)
  const go = (to?: string) => void roomCall('POST', `${room.id}/next`, { from: now?.id ?? null, to })
  const toggle = () => { if (!now) return go(queue[0]?.id); void control(room.id, { playing: !state.playing, pos: spot(state), rate: 1 }) }
  const order = (ids: string[]) => void roomCall('PUT', `${room.id}/order`, { ids })
  async function add() {
    const raw = text.trim()
    if (!raw || busy) return
    const to = jamLink(raw, asking)
    if (to) { setText(''); setError(''); setAsking(false); if (!await roomCall('PUT', `${room.id}/jam`, { url: to })) setText(raw); return }
    if (asking) return setError('That isn’t the link of a Spotify Jam.')
    const t = parseTrack(raw)
    if (typeof t === 'string') return setError(t)
    setText(''); setError('')
    const name = t.spotify, url = /^https?:/i.test(raw) ? raw : `https://${raw}`
    if (linked && (name?.kind === 'album' || name?.kind === 'playlist')) {
      setBusy(true)
      // With a linked account the songs of an album or playlist come one by one, so everyone hears the same.
      const songs = await songsOf(name.kind, name.id).catch(() => [])
      setBusy(false)
      if (songs.length) { if (await roomCall('POST', `${room.id}/songs`, { songs })) toast(`${songs.length} song${songs.length > 1 ? 's' : ''} added.`); else setText(raw); return }
      toast('Spotify doesn’t give out the songs of this one, so it plays in Spotify’s own player.')
    }
    try {
      const { id } = await api<{ id: string }>('POST', `/rooms/${room.id}/videos`, { url, later: true })
      // Added first, so the order stays when several are pasted quickly.
      const title = name && await nameOfSong(name.kind, name.id)
      if (title) await api('PATCH', `/rooms/${room.id}/videos/${id}`, { title }).catch(() => {})
    } catch (e) { toast(errorText(e)); setText(raw) }
  }
  function shuffle() {
    const rest = queue.filter(v => v.id !== now?.id).map(v => v.id)
    for (let n = rest.length - 1; n > 0; n--) { const j = Math.floor(Math.random() * (n + 1)); [rest[n], rest[j]] = [rest[j], rest[n]] }
    order([...(i >= 0 ? [now!.id] : []), ...rest])
  }
  return (
    <div className="joint radio" onContextMenu={e => offer(e, [shareItem({ attachment: { room: room.id } }), copyItem('Copy code', room.code)])}>
      <Head kit={kit} it={room} share={share} onShare={setShare} faces={jam ? undefined : { users: here, title: `Listening: ${here.map(called).join(', ')}` }} />
      {share && <Share kit={kit} it={room} listening={jam ? undefined : room.here} />}
      {jam ? <JamCard room={room} jam={jam} /> : <>
      <div className={`now ${typeof track !== 'object' || !track?.spotify ? '' : track.alone ? 'alone' : linked && !trouble ? '' : 'wide'}`}>
        {now && tuned && track && typeof track !== 'string' ? <Sound key={`${now.id}${track.spotify && linked && !trouble}`} room={room} video={now} track={track} volume={volume} onPreview={setPreview} />
          : <button type="button" className="tune" disabled={!now && !queue.length} onClick={() => { setTuned(true); if (!now && queue.length) go(queue[0].id) }}>
            <span><Power size={26} /></span>{now || queue.length ? 'Tune in' : 'Add a song below'}</button>}
        <div className="song"><b title={now ? nameOf(queue[i] ?? now) : ''}>{now ? nameOf(queue[i] ?? now) : 'Nothing is on'}</b>
          <small>{typeof track === 'string' ? track : track?.alone ? `Spotify plays this by itself for each person. ${possible ? 'Add it with your Spotify account linked, and the songs play together.' : 'Add single songs to hear them together.'}`
            : track?.spotify && tuned && !linked && preview ? <>You hear a preview. {possible ? <>Link Spotify Premium for whole songs. <button type="button" className="link" onClick={() => useUI.setState({ panel: 'profile' })}>Open your profile</button></> : 'Sign in to Spotify in this browser, and whole songs may play.'}</>
            : track?.spotify && linked && trouble ? trouble : now ? `${track?.site}${here.length ? `, ${here.length} listening` : ''}` : 'The playlist is shared by everyone here.'}</small>
          <div className="row">
            <IconButton label="Previous song" disabled={queue.length < 2} onClick={() => go(queue[(i - 1 + queue.length) % queue.length].id)}><SkipBack size={17} fill="currentColor" /></IconButton>
            <IconButton className="main" label={state.playing ? 'Pause for everyone' : 'Play for everyone'} disabled={!queue.length || (typeof track === 'object' && track?.alone)} onClick={toggle}>{state.playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</IconButton>
            <IconButton label="Next song" disabled={queue.length < 2} onClick={() => go()}><SkipForward size={17} fill="currentColor" /></IconButton>
            {tuned && <IconButton label="Stop listening" onClick={() => setTuned(false)}><Power size={16} /></IconButton>}
          </div>
          <label className="row volume" title="Only for you"><Volume2 size={15} /><input type="range" min={0} max={1} step={0.02} value={volume} aria-label="Volume, only for you" onChange={e => { setVolume(+e.target.value); try { localStorage.setItem(LOUD, e.target.value) } catch { /* private mode */ } }} /></label>
        </div>
      </div>
      <ol className="songs" aria-label="Playlist">{queue.map((v, n) => (
        <li key={v.id} className={v.id === now?.id ? 'on' : ''} onContextMenu={e => offer(e, [{ label: 'Play now for everyone', icon: Play, run: () => go(v.id) }, v.id !== now?.id && i >= 0 && { label: 'Play next', icon: ListStart, run: () => { const rest = queue.filter(x => x !== v).map(x => x.id); rest.splice(rest.indexOf(now!.id) + 1, 0, v.id); order(rest) } }], [copyItem('Copy link', v.url), windowItem(v.url), { label: 'Remove from the playlist', icon: Trash2, danger: true, run: () => roomCall('DELETE', `${room.id}/videos/${v.id}`) }])}>
          <button type="button" title="Play now for everyone" onClick={() => go(v.id)}><i>{v.id === now?.id && state.playing ? <em className="bars" aria-label="Playing"><i /><i /><i /></em> : n + 1}</i><span>{nameOf(v)}</span></button>
          <IconButton label="Remove from the playlist" onClick={() => void roomCall('DELETE', `${room.id}/videos/${v.id}`)}><X size={14} /></IconButton></li>))}</ol>
      </>}
      {asking && !jam && <p className="steps">In Spotify, start a Jam, choose to invite others and copy the link. Paste it here, and everyone in this radio can join with one click.</p>}
      {!jam && <form onSubmit={e => { e.preventDefault(); void add() }}>
        <input value={text} maxLength={1000} onChange={e => { setText(e.target.value); setError('') }} placeholder={asking ? 'Link of your Spotify Jam' : 'YouTube, SoundCloud, Spotify or audio link'} aria-label={asking ? 'Link of a Spotify Jam' : 'Link of a song'} autoComplete="off" />
        <IconButton label={asking ? 'Share the Jam' : 'Add to the playlist'} disabled={busy} onClick={() => void add()}><Plus size={18} /></IconButton>
        <IconButton className={asking ? 'on' : ''} label={asking ? 'Back to adding songs' : 'Share a Spotify Jam'} aria-pressed={asking} onClick={() => { setAsking(!asking); setError('') }}><UsersRound size={16} /></IconButton>
        <IconButton label="Shuffle the playlist" disabled={queue.length < 3} onClick={shuffle}><Shuffle size={16} /></IconButton>
      </form>}
      {error && !jam && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

function Sound({ room, video, track, volume, onPreview }: { room: Room; video: RoomVideo; track: Track; volume: number; onPreview: (on: boolean) => void }) {
  const el = useRef<HTMLAudioElement & HTMLIFrameElement>(null), player = useRef<Player | null>(null), start = useRef(() => {}), loud = useRef(volume)
  const [blocked, setBlocked] = useState(false), [failed, setFailed] = useState(false), [station, setStation] = useState(false)
  // Decided once: the block mounts this anew when the link comes or goes.
  const [mine] = useState(() => !!track.spotify && !track.alone && !!useSpotify.getState().link && !useSpotify.getState().trouble), [heard, setHeard] = useState<Heard | null>(null)
  const site = track.kind === 'frame' && !track.alone ? siteOf(track) : null, playing = room.state.playing, id = room.id
  loud.current = volume
  const state = () => useRooms.getState().rooms[id]?.state
  const [src] = useState(() => (track.kind === 'file' || track.alone ? track.src : frameSrc(track, playing, spot(state()!))))
  useEffect(() => {
    if (track.alone) return
    let kept = state()!, titled = !!video.title, set = -1, rung = false, short = false, full = false
    const name = (title: string) => { titled = true; void api('PATCH', `/rooms/${id}/videos/${video.id}`, { title: title.slice(0, 200) }).catch(() => {}) }
    const p = (player.current = mine ? linkedPlayer(track.spotify!.kind, track.spotify!.id, { heard: h => { setHeard(h); if (!titled) name(h.title) }, lost: () => setBlocked(true), failed: trouble => useSpotify.setState({ trouble }) }) : track.kind === 'file' ? filePlayer(el.current!) : framePlayer(el.current!, site!))
    const f = follow(p, {
      want: () => {
        const s = state(), r = p.read()
        if (s?.video?.id === video.id) kept = s
        if (r && set !== loud.current) { set = loud.current; p.volume(set) }
        if (r?.title && !titled) name(r.title)
        // Spotify gives those without Premium the first half minute. Whoever hears it all decides when the song is over.
        if (r && r.duration && track.spotify) {
          const now = !mine && r.duration < 31
          if (now !== short) { short = now; onPreview(now) }
          if (!now && !full) { full = true; void api('POST', `/rooms/${id}/full`, { video: video.id }).catch(() => {}) }
        }
        return { rev: kept.rev, playing: kept.playing, rate: kept.rate, pos: spot(kept) }
      },
      did: d => void control(id, d), blocked: setBlocked,
      ended: () => { if (short) return; if (!rung) { rung = true; setTimeout(() => { rung = false }, 3000) } void roomCall('POST', `${id}/next`, { from: video.id, ended: true, rev: kept.rev }) },
    })
    start.current = f.start
    if (track.spotify && !titled && !mine) void nameOfSong(track.spotify.kind, track.spotify.id).then(t => { if (t && !titled) name(t) })
    // The preview is over. The song only is if nobody hears the rest, which may change.
    const over = setInterval(() => { if (short && kept.playing && p.read()?.ended) void api('POST', `/rooms/${id}/next`, { from: video.id, ended: true, preview: true, rev: kept.rev }).catch(() => {}) }, 3000)
    return () => { clearInterval(over); onPreview(false); f.stop(); player.current = null }
  }, [])
  // A station has no beginning or end, so it only runs or doesn't.
  useEffect(() => { if (!station) return; el.current!.volume = volume; if (playing) el.current!.play().then(() => setBlocked(false), () => setBlocked(true)); else el.current!.pause() }, [station, playing, volume])
  useEffect(() => { if (failed && playing && room.queue.length > 1) { const t = setTimeout(() => void roomCall('POST', `${id}/next`, { from: video.id, rev: state()?.rev }), 4000); return () => clearTimeout(t) } }, [failed])
  return (
    <div className={`cover ${track.kind === 'file' ? 'disc' : mine ? 'linked' : ''}`}>
      {mine ? heard?.cover ? <a href={video.url} target="_blank" rel="noreferrer" title="Open on Spotify"><img src={heard.cover} alt="" draggable={false} /></a> : <span className="wait"><RadioTower size={34} /></span> : track.kind === 'file' ? <><audio ref={el} src={src} preload="auto" onError={() => setFailed(true)} onLoadedMetadata={e => setStation(e.currentTarget.duration === Infinity)} /><span className={playing && !failed ? 'spin' : ''}><RadioTower size={34} /></span></>
        : <iframe ref={el} src={src} title={video.title ?? track.label} allow="autoplay; encrypted-media; clipboard-write; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />}
      {blocked && <button type="button" className="tune over" onClick={() => { setBlocked(false); if (station) void el.current!.play().catch(() => {}); else start.current() }}><span><Play size={24} fill="currentColor" /></span>Listen</button>}
      {failed && <p className="failed">This song didn’t load.</p>}
    </div>
  )
}
