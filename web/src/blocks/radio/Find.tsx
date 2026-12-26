/** What a radio finds: songs by name, stations by name, and stations by genre. */
import { useEffect, useState, type ReactNode } from 'react'
import { Check, Play, Plus, RadioTower } from 'lucide-react'
import type { Room, Song } from '../../../../shared/types.ts'
import { IconButton } from '../../components/ui.tsx'
import { errorText } from '../../lib/api.ts'
import { offer } from '../../lib/menu.ts'
import { songUrl } from '../../lib/songpages.ts'
import { CantSearch, searchSongs, useSearch } from '../../lib/songs.ts'
import { findStations, GENRES, stationsFor, type Genre, type Station } from '../../lib/stations.ts'
import { go, nameOf, playStation, put, votes } from '../../state/radio.ts'
import { useRooms } from '../../state/rooms.ts'
import { toast, useUI } from '../../state/ui.ts'

export const length = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : Math.floor(s / 60)) + `:${String(Math.floor(s % 60)).padStart(2, '0')}`
export function Cover({ src, icon }: { src?: string | null; icon?: ReactNode }) {
  const [bad, setBad] = useState(false)
  return <span className="thumb">{src && !bad ? <img src={src} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={() => setBad(true)} /> : icon ?? <RadioTower size={16} />}</span>
}

function SongRow({ room, song }: { room: Room; song: Song }) {
  const [busy, setBusy] = useState(false), url = songUrl(song.id), there = room.queue.find(v => v.url === url)
  async function add(now = false) {
    if (busy) return
    setBusy(true)
    try {
      if (!there) await put(room.id, [{ url, title: song.title }])
      const r = useRooms.getState().rooms[room.id], v = r?.queue.find(q => q.url === url)
      if (now && v && r.state.video?.id !== v.id) go(r, v.id)
    } catch (e) { toast(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <li onContextMenu={e => offer(e, [{ label: 'Add to the playlist', icon: Plus, run: () => add() }, !votes(room) && { label: 'Play now for everyone', icon: Play, run: () => add(true) }])}>
      <button type="button" title={there ? 'It’s on the playlist' : 'Add to the playlist'} disabled={busy} onClick={() => void add()}><Cover src={`https://i.ytimg.com/vi/${song.id}/mqdefault.jpg`} /><span><b>{song.title}</b><small>{song.by}{song.s ? `, ${length(song.s)}` : ', live'}</small></span>{there ? <Check size={16} className="there" /> : <Plus size={16} />}</button>
      {!votes(room) && <IconButton label="Play now for everyone" onClick={() => void add(true)}><Play size={15} fill="currentColor" /></IconButton>}
    </li>
  )
}
export const StationRow = ({ room, s, on }: { room: number; s: Pick<Station, 'name' | 'url' | 'cover'> & Partial<Station>; on: boolean }) => (
  <li className={on ? 'on' : ''}><button type="button" title="Play for everyone" onClick={() => void playStation(room, s)}><Cover src={s.cover} /><span><b>{s.name}</b>{(s.about || s.country) && <small>{[s.country, s.about].filter(Boolean).join(', ')}</small>}</span><Play size={15} fill="currentColor" /></button></li>
)

/** What fits the words typed. */
export function Results({ room, q }: { room: Room; q: string }) {
  const can = useSearch(), [songs, setSongs] = useState<Song[] | null>(null), [stations, setStations] = useState<Station[]>([]), [error, setError] = useState<Error | null>(null)
  useEffect(() => {
    let over = false
    setError(null)
    // Once typing stops. Every search counts at YouTube.
    const t = setTimeout(() => {
      findStations(q).then(s => { if (!over) setStations(s) }, () => { if (!over) setStations([]) })
      if (can) searchSongs(q).then(s => { if (!over) setSongs(s) }, e => { if (!over) { setError(e); setSongs([]) } })
    }, 500)
    return () => { over = true; clearTimeout(t) }
  }, [q, can])
  const how = !can || error instanceof CantSearch, old = error instanceof CantSearch && error.old
  return (
    <div className="found">
      {how ? <p className="hint">{old ? 'Searching songs takes the newest companion here.' : 'Searching songs takes the VoidSync companion. Links and stations work without it.'} <button type="button" className="link" onClick={() => useUI.setState({ guide: true })}>{old ? 'Update it' : 'Set it up'}</button></p>
        : error ? <p className="hint">{errorText(error)}</p> : songs === null ? <p className="hint">Searching…</p> : !songs.length && <p className="hint">YouTube found no songs for this.</p>}
      {!!songs?.length && <ul className="songs">{songs.map(s => <SongRow key={s.id} room={room} song={s} />)}</ul>}
      {stations.length > 0 && <><h4>Stations</h4><ul className="songs">{stations.map(s => <StationRow key={s.id} room={room.id} s={s} on={room.state.video?.url === s.url} />)}</ul></>}
    </div>
  )
}

export const Genres = ({ now, busy, onPick }: { now?: string; busy?: string | null; onPick: (g: Genre) => void }) => <div className="genres">{GENRES.map(g => <button key={g.name} type="button" className="btn" aria-pressed={now === g.name} disabled={!!busy} onClick={() => onPick(g)}>{busy === g.name ? 'Tuning…' : g.name}</button>)}</div>
/** Stations that were on, and all of a genre. */
export function Stations({ room, onPick }: { room: Room; onPick: (g: Genre) => Promise<unknown> }) {
  const [genre, setGenre] = useState<Genre | null>(null), [list, setList] = useState<Station[] | null>(null), [error, setError] = useState(''), now = room.state.video?.url
  function pick(g: Genre) {
    setError(''); setGenre(g); setList(null)
    // One tap plays the first one. The others are there to change to.
    if (genre?.name !== g.name && !votes(room)) void onPick(g)
    stationsFor(g).then(setList, e => setError(errorText(e)))
  }
  return (
    <div className="found">
      <Genres now={genre?.name} onPick={pick} />
      {error ? <p className="hint">{error}</p> : genre ? list ? <ul className="songs">{list.map(s => <StationRow key={s.id} room={room.id} s={s} on={now === s.url} />)}</ul> : <p className="hint">Looking for stations…</p>
        : room.stations.length > 0 && <><h4>Last on</h4><ul className="songs">{room.stations.map(s => <StationRow key={s.id} room={room.id} s={{ id: s.entry, name: nameOf(s), url: s.url, cover: s.cover ?? null }} on={now === s.url} />)}</ul></>}
    </div>
  )
}
