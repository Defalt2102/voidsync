/** Watchroom: one video for everyone in it, in step. Steering the players is in lib/together.ts and lib/players.ts. */
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { Focus, ListPlus, Minimize2, Play, SkipForward, Square, TvMinimalPlay, X } from 'lucide-react'
import type { Room, RoomState, RoomVideo } from '../../../shared/types.ts'
import { Head, Manage, Share, Start, type Kit } from '../components/Joint.tsx'
import { IconButton } from '../components/ui.tsx'
import { copyItem, offer, shareItem } from '../lib/menu.ts'
import { filePlayer, framePlayer, frameSrc, siteOf } from '../lib/players.ts'
import { follow } from '../lib/together.ts'
import { parseVideo, type Playable } from '../lib/video.ts'
import { useBoard } from '../state/board.ts'
import { focusOn, leaveFocus } from '../state/groups.ts'
import { control, createRoom, enterRoom, joinRoom, needRooms, roomCall, spot, useRooms } from '../state/rooms.ts'
import { titled, useWatched } from '../state/activity.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import type { BlockProps } from './registry.ts'
import './room.css'

const kit: Kit<Room> = {
  noun: 'watchroom', path: 'rooms', example: 'Movie night, clips…', icon: TvMinimalPlay, detail: r => (r.here.length ? `${r.here.length} watching` : ''),
  create: name => createRoom(name), join: joinRoom, outgoing: room => ({ room }),
}
const useWatchrooms = () => { const all = useRooms(s => s.rooms); return Object.fromEntries(Object.entries(all).filter(([, r]) => !r.radio)) }
export function View({ block, config, setConfig }: BlockProps) {
  const room = useRooms(s => s.rooms[config.room]), all = useWatchrooms(), loaded = useRooms(s => s.loaded)
  useEffect(needRooms, [])
  if (!loaded) return null
  if (room) return <Inside key={room.id} room={room} blockId={block.id} />
  return <div className="scroll pad"><Start kit={kit} mine={all} gone={!!config.room} onPick={room => setConfig({ room })} /></div>
}
export function Settings({ config, setConfig }: BlockProps) {
  const all = useWatchrooms()
  return <Manage kit={kit} mine={all} id={config.room} onPick={room => setConfig({ room })} />
}

const clock = (s: number) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, '0')}:${String(Math.floor(s) % 60).padStart(2, '0')}`
/** What someone else just did, in words. */
function change(a: RoomState, b: RoomState) {
  if (a.video?.id !== b.video?.id) return b.video ? 'put on a video' : 'took the video off'
  if (a.playing !== b.playing) return b.playing ? 'pressed play' : `paused at ${clock(b.pos)}`
  return a.rate !== b.rate ? `set the speed to ${b.rate}×` : `jumped to ${clock(b.pos)}`
}

function Inside({ room, blockId }: { room: Room; blockId: string }) {
  const me = useSession(s => s.me)!, focused = useBoard(s => s.focus?.id === blockId)
  const [share, setShare] = useState(false), [text, setText] = useState(''), [error, setError] = useState(''), [dragging, setDragging] = useState(false)
  const { state, queue } = room, here = room.members.filter(m => room.here.includes(m.id))
  useEffect(() => enterRoom(room.id), [room.id])
  useWatched(state.video?.url, (state.video && parseVideo(state.video.url)?.label) ?? 'Video', state.playing)

  // Frames swallow what's dragged over them, so something lies on top while a link is in the air.
  useEffect(() => {
    const on = (e: globalThis.DragEvent) => { if (e.dataTransfer?.types.includes('text/uri-list') && !e.dataTransfer.types.includes('Files')) setDragging(true) }
    const off = (e: globalThis.DragEvent) => { if (e.type !== 'dragleave' || !e.relatedTarget) setDragging(false) }
    addEventListener('dragenter', on); for (const t of ['dragend', 'drop', 'dragleave'] as const) addEventListener(t, off)
    return () => { removeEventListener('dragenter', on); for (const t of ['dragend', 'drop', 'dragleave'] as const) removeEventListener(t, off) }
  }, [])

  const [said, setSaid] = useState<{ rev: number; text: string } | null>(null), before = useRef(state)
  useEffect(() => {
    const old = before.current
    before.current = state
    const who = state.by !== me.id && state.rev > old.rev && room.members.find(m => m.id === state.by)
    if (who) setSaid({ rev: state.rev, text: `${called(who)} ${change(old, state)}` })
  }, [state])

  async function add(raw: string, later: boolean) {
    const url = /^https?:/i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`
    if (!raw.trim()) return
    if (!parseVideo(url)) return setError('That link can’t be played here. Try YouTube, Vimeo, Twitch, Kick, Niconico, Bilibili or a direct .mp4 link.')
    setText(''); setError('')
    if (!await roomCall('POST', `${room.id}/videos`, { url, later })) setText(t => t || raw)
  }
  const next = (to?: string) => void roomCall('POST', `${room.id}/next`, { from: state.video?.id ?? null, to })
  const drop = (e: DragEvent) => { const url = e.dataTransfer.getData('text/uri-list').split('\n').find(l => l && !l.startsWith('#')); if (url) { e.preventDefault(); void add(url, true) } }
  const toggle = () => (focused ? leaveFocus() : focusOn(blockId))

  return (
    <div className="room joint" onContextMenu={e => offer(e, [{ label: focused ? 'Leave focus' : 'Focus on this watchroom', icon: focused ? Minimize2 : Focus, run: toggle }, shareItem({ attachment: { room: room.id } }), copyItem('Copy code', room.code)],
      [queue.length > 0 && { label: 'Skip to next', icon: SkipForward, run: () => next() }, !!state.video && !queue.length && { label: 'Take the video off', icon: Square, run: () => next() }])}>
      <Head kit={kit} it={room} share={share} onShare={setShare} faces={!state.playing ? undefined : /* Listening counts too. */ { users: here, title: `Here now: ${here.map(called).join(', ')}` }}>
        <button type="button" className="btn ghost focus-room" onClick={toggle}>{focused ? <><Minimize2 size={15} />Leave focus</> : <><Focus size={15} />Focus</>}</button>
      </Head>
      {share && <Share kit={kit} it={room} listening={state.playing ? room.here : undefined} />}
      <div className="theatre">
        <div className="screen">
          {state.video ? <Screen key={state.video.id} roomId={room.id} video={state.video} more={queue.length > 0} />
            : <div className="state"><p>Paste a link below to watch it together.</p><p className="dim">Whoever plays, pauses or jumps does it for everyone.</p></div>}
          {said && <p className="said" key={said.rev} role="status">{said.text}</p>}
          {dragging && <div className="land" onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }} onDrop={drop}><ListPlus size={26} />Drop to watch it together</div>}
        </div>
        {queue.length > 0 && <ol className="next-up" aria-label="Up next">{queue.map(v => <Next key={v.id} video={v} onPlay={() => next(v.id)} onRemove={() => void roomCall('DELETE', `${room.id}/videos/${v.id}`)} />)}</ol>}
      </div>
      <form onSubmit={e => { e.preventDefault(); void add(text, false) }}>
        <input value={text} maxLength={1000} onChange={e => { setText(e.target.value); setError('') }} placeholder="Paste a video link" aria-label="Video link" autoComplete="off" />
        <IconButton label="Play now for everyone" onClick={() => void add(text, false)}><Play size={16} /></IconButton>
        <IconButton label="Play later" onClick={() => void add(text, true)}><ListPlus size={17} /></IconButton>
        {queue.length > 0 && <IconButton label="Skip to next" onClick={() => next()}><SkipForward size={16} /></IconButton>}
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

function Next({ video, onPlay, onRemove }: { video: RoomVideo; onPlay: () => void; onRemove: () => void }) {
  const v = parseVideo(video.url), youtube = v?.src.match(/youtube-nocookie\.com\/embed\/([\w-]{11})\?/)?.[1]
  return (
    <li><button type="button" title="Play now for everyone" onClick={onPlay}>
      <span className="pic">{youtube ? <img src={`https://i.ytimg.com/vi/${youtube}/mqdefault.jpg`} alt="" loading="lazy" draggable={false} /> : <Play size={16} />}</span>
      <span>{v?.label ?? 'Video'}<small>{video.url.replace(/^https?:\/\/(www\.)?/, '')}</small></span></button>
      <IconButton label="Remove from the list" onClick={onRemove}><X size={14} /></IconButton></li>
  )
}

function Screen({ roomId, video, more }: { roomId: number; video: RoomVideo; more: boolean }) {
  const [v] = useState(() => parseVideo(video.url))
  return v ? <Playing roomId={roomId} video={video} v={v} more={more} /> : <div className="state"><p className="dim">This link can’t be played here.</p></div>
}
function Playing({ roomId, video, v, more }: { roomId: number; video: RoomVideo; v: Playable; more: boolean }) {
  const el = useRef<HTMLVideoElement & HTMLIFrameElement>(null), start = useRef(() => {})
  const [blocked, setBlocked] = useState(false), [ended, setEnded] = useState(false), [failed, setFailed] = useState(false)
  const site = v.kind === 'frame' ? siteOf(v) : null
  const now = () => useRooms.getState().rooms[roomId]?.state
  const [src] = useState(() => { const s = now()!; return v.kind === 'file' ? v.src : frameSrc(v, s.playing || !site, spot(s)) })
  useEffect(() => {
    if (v.kind === 'frame' && !site) return
    let kept = now()!
    const p = v.kind === 'file' ? filePlayer(el.current!) : framePlayer(el.current!, site!)
    const f = follow(p, {
      want: () => { const s = now(); titled(video.url, p.read()?.title); if (s?.video?.id === video.id) kept = s; return { rev: kept.rev, playing: kept.playing, rate: kept.rate, pos: spot(kept) } },
      did: d => { setEnded(false); void control(roomId, d) }, ended: () => setEnded(true), blocked: setBlocked,
    })
    start.current = f.start
    return f.stop
  }, [])
  // Also when something is added after the last video ended.
  useEffect(() => { if (ended && more) { setEnded(false); void roomCall('POST', `${roomId}/next`, { from: video.id, ended: true }) } }, [ended, more])
  if (failed) return <div className="state"><p>This video didn’t load.</p><p className="dim">The site it’s on may not allow it, or it’s gone.</p></div>
  return <>
    {v.kind === 'file' ? <video ref={el} src={src} controls playsInline preload="auto" onError={() => setFailed(true)} />
      : <iframe ref={el} src={src} title={v.label} allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
    {blocked && <button type="button" className="join" onClick={() => { setBlocked(false); start.current() }}><span><Play size={30} fill="currentColor" /></span>Join in</button>}
    {v.kind === 'frame' && !site && !/(channel=|kick\.com)/.test(v.src) && <p className="alone">This site’s player can’t be kept in step. Everyone presses play themselves.</p>}
  </>
}
