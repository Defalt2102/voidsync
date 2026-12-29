/**
 * Radio: stations and a playlist friends share, at the same spot for everyone listening. A watchroom underneath
 * (state/rooms.ts). It plays in the small player (components/RadioPlayer.tsx), this block shows and steers it.
 * On a shared board it's the board's own radio, which everyone there is in.
 */
import { useEffect, useRef, useState } from 'react'
import { AudioLines, CircleAlert, FolderUp, GripVertical, Heart, ListStart, Pause, Play, Plus, Power, RadioTower, Shuffle, SkipBack, SkipForward, Trash2, X } from 'lucide-react'
import type { Room, RoomVideo } from '../../../shared/types.ts'
import { HEAD, sniffSound } from '../../../shared/media.ts'
import { Head, Manage, Share, Start, type Kit } from '../components/Joint.tsx'
import { CheerBar, Cheers } from '../components/RadioPlayer.tsx'
import { Disc } from '../components/RadioSound.tsx'
import { Avatar, IconButton, Segmented, Toggle } from '../components/ui.tsx'
import { api, errorText } from '../lib/api.ts'
import { canCast, startCast, stopCast, useCast } from '../lib/cast.ts'
import { copyItem, offer, shareItem, windowItem } from '../lib/menu.ts'
import { PREFER, prefersSpotify } from '../lib/songs.ts'
import type { Genre } from '../lib/stations.ts'
import { parseTrack } from '../lib/tracks.ts'
import { upload } from '../lib/upload.ts'
import { deskId, desks } from '../state/desks.ts'
import { addLink, go, like, listen, myRadio, nameOf, needed, playGenre, setVolume, skip, songOf, toggle, tune, useRadio, votes } from '../state/radio.ts'
import { createRoom, joinRoom, needRooms, roomCall, useRooms } from '../state/rooms.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import { useLinked, useSpotify } from '../state/spotify.ts'
import { openProfile, toast } from '../state/ui.ts'
import { Genres, Results, Stations } from './radio/Find.tsx'
import { JamCard, JamStart } from './radio/Jam.tsx'
import { useReorder } from '../lib/reorder.ts'
import { ours } from '../lib/pull.ts'
import { useOver } from '../lib/over.ts'
import type { BlockProps } from './registry.ts'
import './radio.css'
import './radio/jam.css'

const kit: Kit<Room> = { noun: 'radio', path: 'rooms', example: 'Late night mix…', icon: RadioTower, detail: r => (r.here.length ? `${r.here.length} listening` : ''), create: name => createRoom(name, true), join: joinRoom, outgoing: room => ({ room }) }
const useRadios = () => { const all = useRooms(s => s.rooms); return Object.fromEntries(Object.entries(all).filter(([, r]) => r.radio && !r.desk)) }
/** The board's own one, unless someone chose another. */
const useStation = ({ block, config }: Pick<BlockProps, 'block' | 'config'>) => { const desk = deskId(block.board); return { desk, room: useRooms(s => (config.room ? s.rooms[config.room] : desk ? Object.values(s.rooms).find(r => r.desk === desk) : undefined)) } }

export function View({ block, config, setConfig }: BlockProps) {
  const all = useRadios(), loaded = useRooms(s => s.loaded), { desk, room } = useStation({ block, config }), [busy, setBusy] = useState<string | null>(null), own = !!desk && !config.room
  useEffect(needRooms, [])
  useEffect(() => { if (loaded && own && !room) void api('POST', `/desks/${desk}/radio`).catch(() => {}) }, [loaded, own, !room])
  if (!loaded || (own && !room)) return null
  if (room) return <Station key={room.id} room={room} />
  async function begin(g: Genre) {
    setBusy(g.name)
    try { const id = await myRadio(); setConfig({ room: id }); await playGenre(id, g) } catch (e) { toast(errorText(e)) } finally { setBusy(null) }
  }
  return (
    <div className="scroll pad radio-start">
      <div className="field"><span className="label">Pick something, and it plays</span><Genres busy={busy} onPick={g => void begin(g)} /><small>You can add songs and invite friends afterwards.</small></div>
      <Start kit={kit} mine={all} gone={!!config.room} onPick={room => setConfig({ room })} />
    </div>
  )
}

export function Settings({ block, config, setConfig }: BlockProps) {
  const { desk, room } = useStation({ block, config }), me = useSession(s => s.me!.id), linked = useLinked(), possible = useSession(s => !!s.features.spotify), [own, setOwn] = useState(prefersSpotify), [other, setOther] = useState(false), all = useRadios()
  const mine = !!room && (room.ownerId === me || room.ownerId === null), rule = (p: Partial<Room['rules']>) => void roomCall('PUT', `${room!.id}/rules`, p)
  return (
    <>
      {room && <>
        <div className="field"><span className="label">Skipping songs</span>{mine ? <Segmented label="Skipping songs" value={room.rules.skip} onChange={skip => rule({ skip })} options={[['anyone', 'Anyone can'], ['vote', 'By vote']]} /> : <span>{room.rules.skip === 'vote' ? 'By vote' : 'Anyone can'}</span>}
          <small>{room.rules.skip === 'vote' ? `More than half of those listening have to agree. ${mine ? 'You' : 'The radio’s owner'} and whoever added a song can always skip it.` : 'One click skips for everyone.'}</small></div>
        <div className="field"><span className="label">When the playlist ends</span>{mine ? <Segmented label="When the playlist ends" value={room.rules.then} onChange={then => rule({ then })} options={[['again', 'Start over'], ['favourites', 'Favourites'], ['station', 'A station']]} /> : <span>{{ again: 'It starts over', favourites: 'Favourites play', station: 'A station plays' }[room.rules.then]}</span>}
          <small>{{ again: 'The first song plays again.', favourites: 'Songs people liked or often heard to the end come up more.', station: 'The station that was on last goes on.' }[room.rules.then]}</small></div>
      </>}
      {room && !room.jam && <JamStart room={room} />}
      <div className="field"><span className="label">Spotify</span>
        {linked ? <Toggle label="Play Spotify links from Spotify" hint="For songs you add. People without Spotify Premium only hear previews of them. Turned off, they play from YouTube for everyone." on={own} onChange={on => { setOwn(on); try { localStorage.setItem(PREFER, on ? '1' : '0') } catch { /* private mode */ } }} />
          : <small>Links from Spotify play from YouTube, for everyone and without an account.{possible && <> With Premium you can link Spotify to play them from there. <button type="button" className="link" onClick={() => openProfile('connections')}>Open Connections</button></>}</small>}</div>
      {desk && !config.room && !other ? <div className="field"><span className="label">This board’s radio</span><small>Everyone on this shared board is in it, without a code.</small><div className="row"><button type="button" className="btn" onClick={() => setOther(true)}>Show another radio here</button></div></div>
        : <>{desk && config.room && <button type="button" className="btn" onClick={() => setConfig({ room: null })}>Back to this board’s radio</button>}<Manage kit={kit} mine={all} id={config.room} onPick={room => { setOther(false); setConfig({ room }) }} />
          {!all[config.room] && <Start kit={kit} mine={all} onPick={room => { setOther(false); setConfig({ room }) }} />}</>}
    </>
  )
}

const isLink = (s: string) => /^https?:\/\//i.test(s) || /^[\w-]+(\.[\w-]+)+(\/|$)/.test(s)
const AUDIO = /\.(mp3|m4a|aac|flac|wav|ogg|oga|opus|webm|weba|mp4)$/i
function Station({ room }: { room: Room }) {
  const { state, queue } = room, me = useSession(s => s.me!.id), song = songOf(room), here = room.members.filter(m => room.here.includes(m.id)), jam = room.jam
  const [share, setShare] = useState(false), [text, setText] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [sending, setSending] = useState<string | null>(null), { over, set: setOver, left } = useOver()
  // Until someone picks a tab: the playlist, as soon as there's a song on it.
  const [chosen, setTab] = useState<'list' | 'stations'>(), tab = chosen ?? (queue.length ? 'list' : 'stations'), pick = useRef<HTMLInputElement>(null)
  const tuned = useRadio(s => s.tuned === room.id), { volume, blocked, preview, note } = useRadio(), casting = useCast(s => s.mine), cast = room.cast, limit = useSession(s => s.features.maxUpload)
  const linked = useLinked(), trouble = useSpotify(s => s.trouble), possible = useSession(s => !!s.features.spotify), board = desks.use(s => (room.desk ? s.all[room.desk]?.name : undefined))
  const track = song ? parseTrack(state.video!.url) : null, i = queue.findIndex(v => v.id === song?.id), vote = votes(room), voted = room.votes.includes(me), words = text.trim(), searching = words.length > 1 && !isLink(words)
  const order = (ids: string[]) => void roomCall('PUT', `${room.id}/order`, { ids }), by = (id?: number) => room.members.find(m => m.id === id), host = cast && by(cast.by)
  async function add() {
    if (!words || busy || searching) return
    setBusy(true); setError('')
    try { await addLink(room.id, words); setText(''); setTab('list') } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  async function bring(files: File[]) {
    const songs = files.filter(f => f.type.startsWith('audio/') || AUDIO.test(f.name))
    if (!songs.length) return setError('That isn’t a sound file. MP3, M4A, FLAC, WAV and OGG work.')
    setError(''); setTab('list')
    for (const [n, f] of songs.entries()) {
      const name = f.name.replace(/\.\w+$/, '').replace(/_+/g, ' ').trim() || 'Untitled', say = (part: number) => setSending(`${songs.length > 1 ? `${n + 1} of ${songs.length}: ` : ''}“${name}”, ${Math.round(part * 100)} %`)
      say(0)
      try {
        if (f.size > limit) throw new Error(`“${name}” is too big. Files can have up to ${Math.floor(limit / 1048576)} MB.`)
        if (!sniffSound(new Uint8Array(await f.slice(0, HEAD).arrayBuffer()))) throw new Error(`“${name}” isn’t a sound file VoidSync knows. MP3, M4A, FLAC, WAV and OGG work.`)
        const { id } = await upload<{ id: string }>('POST', `/rooms/${room.id}/sound-files`, new Blob([f], { type: 'application/octet-stream' }), say)
        await api('POST', `/rooms/${room.id}/sounds`, { file: id, title: name.slice(0, 200) })
      } catch (e) { toast(errorText(e)) }
    }
    setSending(null)
  }
  async function live() {
    if (casting) return stopCast()
    try { if (await startCast(room.id)) tune(room.id) } catch (e) { toast(errorText(e)) }
  }
  function shuffle() {
    const rest = queue.filter(v => v.id !== song?.id).map(v => v.id)
    for (let n = rest.length - 1; n > 0; n--) { const j = Math.floor(Math.random() * (n + 1)); [rest[n], rest[j]] = [rest[j], rest[n]] }
    order([...(i >= 0 ? [song!.id] : []), ...rest])
  }
  const sort = useReorder(queue.map(v => v.id), order)
  const row = (v: RoomVideo, n: number) => {
    const on = v.id === song?.id, who = by(v.by), loved = !!v.likes?.includes(me)
    return (
      <li key={v.id} className={`${on ? 'on' : ''} ${v.broken ? 'broken' : ''}`} {...sort.row(v.id)} onContextMenu={e => offer(e, [{ label: 'Play now for everyone', icon: Play, run: () => go(room, v.id) }, !on && i >= 0 && { label: 'Play next', icon: ListStart, run: () => { const rest = queue.filter(x => x !== v).map(x => x.id); rest.splice(rest.indexOf(song!.id) + 1, 0, v.id); order(rest) } }, ...sort.items(v.id)],
        [!v.url.startsWith('/') && copyItem('Copy link', v.url), !v.url.startsWith('/') && windowItem(v.url), { label: 'Remove from the playlist', icon: Trash2, danger: true, run: () => roomCall('DELETE', `${room.id}/videos/${v.id}`) }])}>
        <button type="button" title={v.broken ? 'It couldn’t be played, so it’s passed over. Click to try again' : 'Play now for everyone'} onClick={() => go(room, v.id)}>
          <i>{on && state.playing ? <em className="bars" aria-label="Playing"><i /><i /><i /></em> : v.broken ? <CircleAlert size={14} /> : n + 1}</i><span><b>{nameOf(v)}</b></span>{who && room.members.length > 1 && <span className="by" title={`Added by ${called(who)}`}><Avatar user={who} size={20} /></span>}</button>
        {queue.length > 1 && <span className="row-grip" aria-hidden title="Drag to change the order"><GripVertical size={14} /></span>}
        <IconButton className={loved ? 'on heart' : 'heart'} aria-pressed={loved} label={v.likes?.length ? `Liked by ${v.likes.map(id => by(id)).flatMap(m => (m ? [called(m)] : [])).join(', ')}` : 'Like this song'} onClick={() => like(room, v)}><Heart size={14} fill={v.likes?.length ? 'currentColor' : 'none'} />{!!v.likes?.length && <small>{v.likes.length}</small>}</IconButton>
        <IconButton label="Remove from the playlist" onClick={() => void roomCall('DELETE', `${room.id}/videos/${v.id}`)}><X size={14} /></IconButton></li>
    )
  }
  const about = tuned && note ? note : cast ? 'Shared live from a browser tab.'
    : typeof track === 'string' ? track : track?.alone ? 'Spotify plays this by itself for each person. Add single songs to hear them together.'
    : tuned && preview ? <>You hear a preview. {possible ? <>Link Spotify Premium for whole songs. <button type="button" className="link" onClick={() => openProfile('connections')}>Open Connections</button></> : 'Sign in to Spotify in this browser, and whole songs may play.'}</>
    : track?.spotify && linked && trouble ? trouble : song ? [song.station ? 'Radio station' : track?.site, !song.station && by(song.by) && room.members.length > 1 && `added by ${song.by === me ? 'you' : called(by(song.by)!)}`, state.auto && 'picked from the favourites'].filter(Boolean).join(', ')
    : 'Pick a station, or search for a song.'
  const art = song?.cover ?? (typeof track === 'object' ? track?.cover : undefined)
  return (
    <div className={`joint radio ${over ? 'over' : ''}`} onContextMenu={e => offer(e, room.desk ? [] : [shareItem({ attachment: { room: room.id } }), copyItem('Copy code', room.code)])}
      onDragOver={e => { if (e.dataTransfer.types.includes('Files') && !ours(e.dataTransfer.types)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; setOver(e) } }} onDragLeave={left}
      onDrop={e => { setOver(false); if (e.dataTransfer.files.length && !ours(e.dataTransfer.types)) { e.preventDefault(); e.stopPropagation(); void bring([...e.dataTransfer.files]) } }}>
      {room.desk ? <header><b className="name">{board ?? room.name}</b>{here.length > 0 && <span className="faces" title={`Listening: ${here.map(called).join(', ')}`}>{here.slice(0, 4).map(m => <Avatar key={m.id} user={m} size={24} />)}{here.length > 4 && <small>+{here.length - 4}</small>}</span>}</header>
        : <Head kit={kit} it={room} share={share} onShare={setShare} faces={jam ? undefined : { users: here, title: `Listening: ${here.map(called).join(', ')}` }} />}
      {share && !room.desk && <Share kit={kit} it={room} listening={jam ? undefined : room.here} />}
      {jam ? <JamCard room={room} jam={jam} /> : <>
        <div className="now">
          <Cheers room={room.id} />
          <div className="cover">{art && !cast && !song?.station ? <img src={art} alt="" draggable={false} /> : <Disc key={art ?? ''} on={(!!song && state.playing) || !!cast} cover={cast ? null : art} />}
            {(!tuned || blocked) && (song || queue.length > 0 || cast) && <button type="button" className="tune-in" onClick={() => { if (tuned) { useRadio.setState({ blocked: false }); return listen.now() } tune(room.id); if (!song && !cast) toggle(room) }}><span><Power size={22} /></span>{tuned ? 'Listen' : 'Tune in'}</button>}</div>
          <div className="song"><b title={cast ? '' : song ? nameOf(song) : ''}>{cast ? `${cast.by === me ? 'Your' : `${host ? called(host) : 'Someone'}’s`} shared sound` : song ? nameOf(song) : 'Nothing is on'}</b><small>{about}</small>
            {cast ? cast.by === me && <button type="button" className="btn" onClick={stopCast}>Stop sharing</button> : <div className="row">
              <IconButton label="Previous song" disabled={queue.length < 2 || i < 0} onClick={() => go(room, queue[(i - 1 + queue.length) % queue.length].id)}><SkipBack size={17} fill="currentColor" /></IconButton>
              <IconButton className="main" label={state.playing ? 'Pause for everyone' : 'Play for everyone'} disabled={(!song && !queue.length) || (typeof track === 'object' && track?.alone)} onClick={() => toggle(room)}>{state.playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</IconButton>
              <IconButton className={voted ? 'on' : ''} label={vote ? (voted ? 'Take back your vote' : 'Vote to skip') : 'Next song'} disabled={song?.station ? !queue.length : queue.length < 2 || (vote && !tuned)} onClick={() => skip(room)}><SkipForward size={17} fill="currentColor" />{room.votes.length > 0 && <em title="Votes to skip">{room.votes.length}/{needed(room)}</em>}</IconButton>
              {song && !song.station && <IconButton className={song.likes?.includes(me) ? 'on' : ''} aria-pressed={!!song.likes?.includes(me)} label="Like this song" onClick={() => like(room, song)}><Heart size={16} fill={song.likes?.includes(me) ? 'currentColor' : 'none'} /></IconButton>}
              {tuned && <IconButton label="Stop listening" onClick={() => tune(null)}><Power size={16} /></IconButton>}</div>}
            {tuned && <input type="range" className="volume" title="Volume, only for you" min={0} max={1} step={0.02} value={volume} aria-label="Volume, only for you" onChange={e => setVolume(+e.target.value)} />}
          </div>
        </div>
        {tuned && here.length > 1 && <CheerBar room={room} />}
        <form onSubmit={e => { e.preventDefault(); void add() }}>
          <input value={text} maxLength={1000} onChange={e => { setText(e.target.value); setError('') }} onKeyDown={e => { if (e.key === 'Escape' && text) { e.stopPropagation(); setText('') } }} placeholder="Search a song, or paste a link" aria-label="Search a song, or paste a link" autoComplete="off" spellCheck={false} />
          {text && (searching ? <IconButton label="Clear" onClick={() => setText('')}><X size={16} /></IconButton> : <IconButton label="Add to the playlist" disabled={busy} onClick={() => void add()}><Plus size={18} /></IconButton>)}
          <IconButton label="Add your own files" disabled={!!sending} onClick={() => pick.current!.click()}><FolderUp size={16} /></IconButton>
          {canCast() && (!cast || cast.by === me) && <IconButton className={casting ? 'on' : ''} label={casting ? 'Stop sharing the sound' : 'Share the sound of a browser tab. Your browser connects straight to everyone listening, so they can see its internet address'} onClick={() => void live()}><AudioLines size={16} /></IconButton>}
          <input ref={pick} type="file" hidden multiple accept="audio/*,.mp3,.m4a,.flac,.ogg,.opus,.wav" onChange={e => { const f = [...e.target.files ?? []]; e.target.value = ''; if (f.length) void bring(f) }} />
        </form>
        {(busy || sending) && <p className="hint" role="status">{sending ? `Adding ${sending}` : 'Reading the link…'}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {searching ? <Results room={room} q={words} /> : <>
          <div className="kinds" role="tablist"><button type="button" role="tab" aria-selected={tab === 'list'} onClick={() => setTab('list')}>Playlist{queue.length > 0 && <small>{queue.length}</small>}</button><button type="button" role="tab" aria-selected={tab === 'stations'} onClick={() => setTab('stations')}>Stations</button>
            {tab === 'list' && queue.length > 2 && <IconButton label="Shuffle the playlist" onClick={shuffle}><Shuffle size={15} /></IconButton>}</div>
          {tab === 'stations' ? <Stations room={room} onPick={g => playGenre(room.id, g)} /> : queue.length ? <ol className="songs" aria-label="Playlist">{queue.map(row)}</ol> : <p className="hint empty">The playlist is empty. Search a song above, paste a link, or drop your own files here.</p>}
        </>}
      </>}
    </div>
  )
}
