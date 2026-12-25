/** Plays what's on in the radio, at the same spot as for everyone. Mounted anew for every song. */
import { useEffect, useRef, useState } from 'react'
import { RadioTower } from 'lucide-react'
import type { Cast, Room, RoomVideo } from '../../../shared/types.ts'
import { api } from '../lib/api.ts'
import { hearCast, useCast, type Hearing } from '../lib/cast.ts'
import { filePlayer, framePlayer, frameSrc, siteOf, type Player } from '../lib/players.ts'
import { songUrl, videoIn } from '../lib/songpages.ts'
import { bestFor, canSearch } from '../lib/songs.ts'
import { goVia, soundOf, viaServer } from '../lib/stations.ts'
import { useSession } from '../state/session.ts'
import { linkedPlayer, nameOfSong, type Heard } from '../lib/spotify.ts'
import { follow } from '../lib/together.ts'
import { parseTrack, type Track } from '../lib/tracks.ts'
import { listen, nameOf, songOf, useRadio } from '../state/radio.ts'
import { control, roomCall, spot, useRooms } from '../state/rooms.ts'
import { useLinked, useSpotify } from '../state/spotify.ts'
import { toast } from '../state/ui.ts'

const set = (p: Partial<ReturnType<typeof useRadio.getState>>) => useRadio.setState(p)
/** So long a station may take to start before the other way is tried. A blocked connection often says nothing at all. */
const PATIENCE = 9000
/** Versions of a song that didn't work here. */
const dead = new Map<string, string[]>()
/** Looks a song up that came as a name only. Whoever is first settles it for everyone. */
const looking = new Set<string>()
export async function lookUp(room: number, v: RoomVideo) {
  if (!v.find || looking.has(v.id)) return
  looking.add(v.id)
  try { const it = await bestFor(v.find.q, v.find.s); await api('POST', `/rooms/${room}/videos/${v.id}/found`, { url: v.url, to: it && songUrl(it.id) }) } finally { looking.delete(v.id) }
}

/** What's on, as something that plays. `film`: it has to be seen. */
export function Playing({ room, onFilm }: { room: Room; onFilm: (on: boolean) => void }) {
  const video = room.state.video!, listed = songOf(room)!, linked = useLinked(), trouble = useSpotify(s => s.trouble), [gaveUp, setGaveUp] = useState(!canSearch())
  const wait = !!listed.find && !gaveUp, track = parseTrack(video.url), own = typeof track === 'object' && !!track.spotify && !track.alone && linked && !trouble
  const film = !wait && typeof track === 'object' && track.kind === 'frame' && !own
  useEffect(() => { onFilm(film) }, [film])
  useEffect(() => {
    if (!wait) return
    set({ note: 'Looking for this song…' })
    lookUp(room.id, listed).then(() => {}, () => setGaveUp(true))
    // Somebody else may be on it, or YouTube very slow.
    const t = setTimeout(() => setGaveUp(true), 15_000)
    return () => { clearTimeout(t); set({ note: null }) }
  }, [wait, listed.id])
  if (wait) return null
  if (typeof track === 'string') return null
  return <Sound key={`${video.id}|${video.url}|${own}`} room={room} video={video} listed={listed} track={track} own={own} />
}

function Sound({ room, video, listed, track, own }: { room: Room; video: RoomVideo; listed: RoomVideo; track: Track; own: boolean }) {
  const el = useRef<HTMLAudioElement & HTMLIFrameElement>(null), [endless, setEndless] = useState(!!video.station), [heard, setHeard] = useState<Heard | null>(null)
  const site = track.kind === 'frame' && !track.alone ? siteOf(track) : null, playing = room.state.playing, id = room.id, volume = useRadio(s => s.volume)
  const state = () => useRooms.getState().rooms[id]?.state, told = useRef(false), good = useRef(false), again = useRef(0)
  // A station that can't be reached from here goes through the server, or the other way round. `ways` counts how many were tried.
  const canVia = !!video.station && useSession(s => s.features.stations), [via, setVia] = useState(() => !!video.station && viaServer(video.url)), ways = useRef(1), slow = useRef(0)
  const [direct] = useState(() => (track.kind === 'file' || track.alone ? track.src : frameSrc(track, playing, spot(state()!))))
  /** This browser can't play it. Once nobody here can, the server takes another version or goes on. */
  async function failed() {
    if (told.current) return
    told.current = true
    const q = songOf(useRooms.getState().rooms[id])?.title ?? track.label, was = videoIn(video.url)
    if (was) dead.set(video.id, [...(dead.get(video.id) ?? []), was])
    let other: { url: string; title?: string } | null = null
    if (!video.station && listed.title && (listed.tries ?? 0) < 2 && canSearch()) {
      set({ note: 'Blocked here. Looking for another version…' })
      const it = await bestFor(listed.title, undefined, dead.get(video.id)).catch(() => null)
      if (it) other = { url: songUrl(it.id), title: it.title }
    }
    if (state()?.video?.id !== video.id || state()?.video?.url !== video.url) return
    set({ note: 'This can’t be played here. It goes on once everyone else is done with it.' })
    if (video.station) toast(`“${q}” isn’t on air right now.`)
    await api('POST', `/rooms/${id}/broken`, { video: video.id, url: video.url, other }).catch(() => {})
  }
  useEffect(() => {
    if (track.alone || endless) return
    let kept = state()!, titled = !!listed.title, loud = -1, rung = false, short = false, full = false
    const name = (title: string) => { titled = true; void api('PATCH', `/rooms/${id}/videos/${video.id}`, { title: title.slice(0, 200) }).catch(() => {}) }
    const p: Player = own ? linkedPlayer(track.spotify!.kind, track.spotify!.id, { heard: h => { setHeard(h); if (!titled) name(h.title) }, lost: () => set({ blocked: true }), failed: trouble => useSpotify.setState({ trouble }) }) : track.kind === 'file' ? filePlayer(el.current!) : framePlayer(el.current!, site!)
    p.onFail = () => void failed()
    const f = follow(p, {
      want: () => {
        const s = state(), r = p.read(), v = useRadio.getState().volume
        if (s?.video?.id === video.id) kept = s
        if (r && loud !== v) { loud = v; p.volume(v) }
        if (r?.title && !titled) name(r.title)
        // Spotify gives those without Premium the first half minute. Whoever hears it all decides when the song is over.
        if (r && r.duration && track.spotify) {
          const now = !own && r.duration < 31
          if (now !== short) { short = now; set({ preview: now }) }
          if (!now && !full) { full = true; void api('POST', `/rooms/${id}/full`, { video: video.id }).catch(() => {}) }
        }
        return { rev: kept.rev, playing: kept.playing, rate: kept.rate, pos: spot(kept) }
      },
      did: d => void control(id, d), blocked: on => set({ blocked: on }),
      ended: () => { if (short) return; if (!rung) { rung = true; setTimeout(() => { rung = false }, 3000) } void roomCall('POST', `${id}/next`, { from: video.id, ended: true, rev: kept.rev }) },
    })
    listen.now = f.start
    if (track.spotify && !titled && !own) void nameOfSong(track.spotify.kind, track.spotify.id).then(t => { if (t && !titled) name(t) })
    // The preview is over. The song only is if nobody hears the rest, which may change.
    const over = setInterval(() => { if (short && kept.playing && p.read()?.ended) void api('POST', `/rooms/${id}/next`, { from: video.id, ended: true, preview: true, rev: kept.rev }).catch(() => {}) }, 3000)
    return () => { clearInterval(over); f.stop() }
  }, [endless])
  // A station has no beginning or end, so it only runs or doesn't. After a pause it goes on with what's on air now.
  const run = (fresh = false) => {
    const a = el.current
    if (!a) return
    if (fresh) a.load()
    clearTimeout(slow.current)
    if (canVia && !good.current) slow.current = window.setTimeout(() => { if (state()?.playing) broke() }, PATIENCE)
    a.play().then(() => { clearTimeout(slow.current); if (canVia && !good.current) goVia(video.url, via); good.current = true; again.current = 0; set({ blocked: false, note: null }) }, e => { if (e?.name === 'NotAllowedError') { clearTimeout(slow.current); set({ blocked: true }) } })
  }
  useEffect(() => {
    if (!endless) return
    listen.now = () => run()
    if (playing) run(good.current); else { clearTimeout(slow.current); el.current!.pause() }
  }, [endless, playing, via])
  useEffect(() => { if (endless) el.current!.volume = volume }, [endless, volume])
  useEffect(() => () => { clearTimeout(slow.current); set({ blocked: false, preview: false, note: null }) }, [])
  const broke = () => {
    clearTimeout(slow.current)
    // A station that ran a moment ago is only cut off.
    if (endless && good.current && again.current < 5) { set({ note: 'Connecting to the station again…' }); setTimeout(() => { if (state()?.video?.id === video.id && state()?.playing) run(true) }, 1500 * 2 ** again.current++); return }
    if (canVia && ways.current++ < 2) {
      good.current = false; again.current = 0
      set({ note: via ? 'Connecting to the station…' : 'Can’t reach this station from here. Trying through the VoidSync server…' })
      return setVia(!via)
    }
    void failed()
  }
  if (own) return heard?.cover ? <a className="linked" href={video.url} target="_blank" rel="noreferrer" title="Open on Spotify"><img src={heard.cover} alt="" draggable={false} /></a> : null
  if (track.kind === 'file') return <audio ref={el} src={via ? soundOf(id, video.id) : direct} preload={endless ? 'none' : 'auto'} onError={broke} onLoadedMetadata={e => { if (e.currentTarget.duration === Infinity) setEndless(true) }} />
  return <iframe ref={el} src={direct} title={nameOf(listed)} allow="autoplay; encrypted-media; clipboard-write; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
}

/** The sound of someone's browser tab. */
export function Shared({ room, cast }: { room: number; cast: Cast }) {
  const el = useRef<HTMLAudioElement>(null), volume = useRadio(s => s.volume), mine = useCast(s => s.mine?.peer === cast.peer), [now, setNow] = useState<Hearing>('connecting'), [n, retry] = useState(0)
  useEffect(() => {
    if (mine) return
    const play = () => { el.current?.play().then(() => set({ blocked: false }), e => { if (e?.name === 'NotAllowedError') set({ blocked: true }) }) }
    listen.now = play
    return hearCast(room, cast, s => { if (el.current) { el.current.srcObject = s; play() } }, setNow)
  }, [mine, cast.peer, n])
  useEffect(() => { if (el.current) el.current.volume = volume }, [volume])
  useEffect(() => { set({ note: mine ? null : now === 'connecting' ? 'Connecting…' : null }); return () => set({ note: null, blocked: false }) }, [now, mine])
  return <><audio ref={el} />{now === 'failed' && !mine && <p className="failed">Your network or theirs doesn’t let the two browsers connect. <button type="button" className="link" onClick={() => retry(n + 1)}>Try again</button></p>}</>
}
export const Disc = ({ on, cover }: { on: boolean; cover?: string | null }) => { const [bad, setBad] = useState(false); return <span className={`disc ${on ? 'spin' : ''}`}>{cover && !bad ? <img src={cover} alt="" draggable={false} referrerPolicy="no-referrer" onError={() => setBad(true)} /> : <RadioTower size="38%" />}</span> }
