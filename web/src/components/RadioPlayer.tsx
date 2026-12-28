/**
 * The small player: what plays in the radio you're tuned in to, on every board. YouTube has to be seen to be played (its
 * rules ask for 200 by 200 at least), so its songs come with their picture. It can be dragged anywhere.
 */
import { useEffect, useRef, useState, type PointerEvent as Press } from 'react'
import { Heart, Pause, Play, Power, SkipForward, Volume2, VolumeX } from 'lucide-react'
import type { Room } from '../../../shared/types.ts'
import { useCast } from '../lib/cast.ts'
import { useMark } from '../lib/mark.ts'
import { copyItem, offer } from '../lib/menu.ts'
import { canSearch } from '../lib/songs.ts'
import { cheer, like, listen, nameOf, needed, setVolume, skip, songOf, toggle, tune, useCheers, useRadio, votes } from '../state/radio.ts'
import { enterRoom, needRooms, openRoom, useRooms } from '../state/rooms.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import { toast } from '../state/ui.ts'
import { CHEERS } from '../../../shared/radio.ts'
import { usePhone } from './Phone.tsx'
import { Disc, lookUp, Playing, Shared } from './RadioSound.tsx'
import { IconButton } from './ui.tsx'
import './radio-player.css'

export default function RadioPlayer() {
  const id = useRadio(s => s.tuned), room = useRooms(s => (id ? s.rooms[id] : undefined)), loaded = useRooms(s => s.loaded)
  useEffect(needRooms, [])
  // It was deleted, or this person was taken off.
  useEffect(() => { if (id && loaded && !room) tune(null) }, [id, loaded, !room])
  return room && !room.jam ? <Card key={room.id} room={room} /> : null
}

const PLACE = 'voidsync-radio-place'
interface Place { x: number; y: number }
/** From the bottom right corner, so it stays there when the window changes its size. */
const placed = (): Place | null => { try { const p = JSON.parse(localStorage.getItem(PLACE) ?? 'null'); return Number.isFinite(p?.x) && Number.isFinite(p?.y) ? p : null } catch { return null } }

export function Cheers({ room }: { room: number }) {
  const all = useCheers(s => s.all)
  return <div className="cheers" aria-hidden>{all.filter(c => c.room === room).map(c => <span key={c.n} style={{ left: `${c.x}%` }}>{c.emoji}</span>)}</div>
}
/** Tells when songs were passed over, and looks up the next ones, so nobody waits when they come on. */
function useAhead(room: Room) {
  const bad = room.queue.filter(v => v.broken), known = useRef(new Set(bad.map(v => v.id))), at = room.queue.findIndex(v => v.id === room.state.video?.id)
  useEffect(() => { for (const v of bad) if (!known.current.has(v.id)) toast(`“${nameOf(v)}” can’t be played here, so it was skipped.`); known.current = new Set(bad.map(v => v.id)) }, [bad.length])
  const next = room.queue.slice(at + 1, at + 3).filter(v => v.find).map(v => v.id).join()
  useEffect(() => {
    if (!next || !canSearch()) return
    // Several people here could do it. Usually one is enough.
    const t = setTimeout(() => { void (async () => { for (const id of next.split(',')) { const v = useRooms.getState().rooms[room.id]?.queue.find(q => q.id === id); if (v?.find) await lookUp(room.id, v).catch(() => {}) } })() }, 2000 + Math.random() * 6000)
    return () => clearTimeout(t)
  }, [next])
}

function Card({ room }: { room: Room }) {
  const me = useSession(s => s.me!.id), { volume, blocked, preview, note } = useRadio(), mine = useCast(s => s.mine), song = songOf(room), cast = room.cast
  const [film, setFilm] = useState(false), [place, setPlace] = useState(placed), [loud, setLoud] = useState(volume || 0.7), box = useRef<HTMLElement>(null), moved = useRef(false)
  useEffect(() => enterRoom(room.id), [room.id])
  useAhead(room)
  const seen = film && !cast && !!song, vote = votes(room), voted = room.votes.includes(me), host = cast && room.members.find(m => m.id === cast.by)
  const [, resized] = useState(0)
  useEffect(() => { const on = () => resized(n => n + 1); addEventListener('resize', on); return () => removeEventListener('resize', on) }, [])

  useMark('tuner', seen ? 'film' : 'on')
  // On a phone it has its place above the bottom bar, and the blocks end there.
  const phone = usePhone()
  function drag(e: Press<HTMLElement>) {
    if (phone || e.button || (e.target as Element).closest('.icon-btn, input, .link')) return
    const r = box.current!.getBoundingClientRect(), dx = e.clientX - r.x, dy = e.clientY - r.y, x0 = e.clientX, y0 = e.clientY, el = e.currentTarget
    moved.current = false
    let last: Place | null = null
    const move = (m: PointerEvent) => {
      if (!moved.current && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return
      if (!moved.current) { moved.current = true; el.setPointerCapture(e.pointerId); box.current!.classList.add('dragging') }
      const x = Math.max(4, Math.min(innerWidth - r.width - 4, m.clientX - dx)), y = Math.max(4, Math.min(innerHeight - r.height - 4, m.clientY - dy))
      last = { x: Math.round(innerWidth - x - r.width), y: Math.round(innerHeight - y - r.height) }
      Object.assign(box.current!.style, { right: `${last.x}px`, bottom: `${last.y}px` })
    }
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
      box.current?.classList.remove('dragging')
      if (last) { setPlace(last); try { localStorage.setItem(PLACE, JSON.stringify(last)) } catch { /* private mode */ } }
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  // Where it was left, unless the window is smaller now or a picture came along.
  const h = seen ? 330 : 130, at = !phone && place && { right: Math.max(4, Math.min(innerWidth - 256, place.x)), bottom: Math.max(4, Math.min(innerHeight - h, place.y)) }
  const about = note ?? (cast ? `Live from ${cast.by === me ? 'your' : `${host ? called(host) : 'someone'}’s`} browser tab` : preview ? 'You hear a preview from Spotify' : `${room.name}${room.here.length > 1 ? `, ${room.here.length} listening` : ''}`)
  return (
    <aside ref={box} className={`tuner ${seen ? 'film' : ''}`} style={at || undefined} aria-label="Radio" onContextMenu={e => offer(e, [{ label: 'Go to the radio', run: () => openRoom(room.id) }, song && !song.url.startsWith('/') && copyItem('Copy link', song.url), { label: 'Stop listening', icon: Power, run: () => tune(null) }])}>
      <Cheers room={room.id} />
      <div className={seen ? 'tv' : 'silent'}>
        {cast ? <Shared key={cast.peer} room={room.id} cast={cast} /> : song && <Playing key={song.id} room={room} onFilm={setFilm} />}
      </div>
      <div className="line" onPointerDown={drag}>
        {!seen && <Disc key={song?.cover ?? ''} on={!!cast || (room.state.playing && !blocked)} cover={cast ? null : song?.cover} />}
        <button type="button" className="what" title="Go to the radio" onClick={() => { if (!moved.current) openRoom(room.id) }}><b>{cast ? 'Shared sound' : song ? nameOf(song) : 'Nothing is on'}</b><small>{about}</small></button>
      </div>
      <div className="keys" onPointerDown={drag}>
        {blocked ? <button type="button" className="btn primary hear" onClick={() => { useRadio.setState({ blocked: false }); listen.now() }}><Play size={15} fill="currentColor" />Listen</button> : <>
          {!cast && <IconButton label={room.state.playing ? 'Pause for everyone' : 'Play for everyone'} disabled={!song && !room.queue.length} onClick={() => toggle(room)}>{room.state.playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}</IconButton>}
          {!cast && <IconButton className={voted ? 'on' : ''} label={vote ? (voted ? 'Take back your vote' : 'Vote to skip') : 'Next song'} disabled={!room.queue.length} onClick={() => skip(room)}><SkipForward size={17} fill="currentColor" />{vote && room.votes.length > 0 && <em>{room.votes.length}/{needed(room)}</em>}</IconButton>}
          {!cast && song && !song.station && <IconButton className={song.likes?.includes(me) ? 'on' : ''} aria-pressed={!!song.likes?.includes(me)} label="Like this song" onClick={() => like(room, song)}><Heart size={16} fill={song.likes?.includes(me) ? 'currentColor' : 'none'} /></IconButton>}</>}
        <IconButton label={volume ? 'Mute, only for you' : 'Sound on'} onClick={() => { if (volume) setLoud(volume); setVolume(volume ? 0 : loud) }}>{volume ? <Volume2 size={17} /> : <VolumeX size={17} />}</IconButton>
        <input type="range" min={0} max={1} step={0.02} value={volume} aria-label="Volume, only for you" onChange={e => setVolume(+e.target.value)} />
        <IconButton label={mine ? 'Stop sharing and listening' : 'Stop listening'} onClick={() => tune(null)}><Power size={16} /></IconButton>
      </div>
    </aside>
  )
}
export const CheerBar = ({ room }: { room: Room }) => <div className="cheer-bar" role="group" aria-label="Send an emoji to everyone listening">{CHEERS.map(e => <button key={e} type="button" aria-label={`Send ${e}`} onClick={() => cheer(room, e)}>{e}</button>)}</div>
