/**
 * Watchroom: a link at the top, the picture with its own bar and light around it, what's on, and a chat beside it.
 * The parts are in room/. For “Only you” there's a plain player instead, room/Solo.tsx. Steering the players is in lib/together.ts and lib/players.ts.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Focus, FolderUp, GripVertical, Link2, ListPlus, MessagesSquare, Minimize2, Play, Settings2, SkipForward, Square, Sun, TvMinimalPlay, UserPlus, UserRound, X } from 'lucide-react'
import type { Room, RoomVideo } from '../../../shared/types.ts'
import { Manage, Name, Share, Start, type Kit } from '../components/Joint.tsx'
import { Avatar, IconButton, Segmented, Toggle } from '../components/ui.tsx'
import { errorText, api } from '../lib/api.ts'
import { copyItem, offer, shareItem, windowItem } from '../lib/menu.ts'
import { listIn, LONGEST, videosOf } from '../lib/playlist.ts'
import { useReorder } from '../lib/reorder.ts'
import { HEAD, sniff, sniffSound } from '../../../shared/media.ts'
import { naming, prepare, upload } from '../lib/upload.ts'
import { useSeeing } from '../lib/seeing.ts'
import { useBoard } from '../state/board.ts'
import { focusOn, leaveFocus } from '../state/groups.ts'
import { openNotes, useNotes } from '../state/notes.ts'
import { createRoom, enterRoom, joinRoom, needRooms, roomCall, useRooms } from '../state/rooms.ts'
import { titled, useWatched } from '../state/activity.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import { toast, useUI } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import { jump, toggle, whereIs } from './room/Controls.tsx'
import { isOwn, parseShow } from './room/links.ts'
import type { Remote } from './room/Playing.tsx'
import { prefer, usePrefs } from './room/prefs.ts'
import { Solo, SoloSettings } from './room/Solo.tsx'
import { Stage } from './room/Stage.tsx'
import { Apart, openApart, Talk } from './room/Talk.tsx'
import './room.css'

const kit: Kit<Room> = {
  noun: 'watchroom', path: 'rooms', example: 'Movie night, clips…', icon: TvMinimalPlay, detail: r => (r.here.length ? `${r.here.length} watching` : ''),
  how: 'Save them a seat. Whoever enters this code in a watchroom block joins, and sees and hears the same as you.',
  create: name => createRoom(name), join: joinRoom, outgoing: room => ({ room }),
}
const useWatchrooms = () => { const all = useRooms(s => s.rooms); return Object.fromEntries(Object.entries(all).filter(([, r]) => !r.radio)) }
export function View({ block, config, setConfig }: BlockProps) { return config.solo ? <Solo config={config} setConfig={setConfig} /> : <Together block={block} config={config} setConfig={setConfig} /> }
function Together({ block, config, setConfig }: BlockProps) {
  const room = useRooms(s => s.rooms[config.room]), all = useWatchrooms(), loaded = useRooms(s => s.loaded)
  useEffect(needRooms, [])
  if (!loaded) return null
  if (room) return <Inside key={room.id} room={room} blockId={block.id} />
  return <div className="scroll pad"><Start kit={kit} mine={all} gone={!!config.room} onPick={room => setConfig({ room })} />
    <button type="button" className="btn ghost only-you" onClick={() => setConfig({ solo: true })}><UserRound size={16} />Only you: watch on your own</button></div>
}
export function Settings(props: BlockProps) {
  const all = useWatchrooms(), { config, setConfig } = props
  return <>
    <div className="field"><span className="label">Who’s watching</span><Segmented label="Who’s watching" value={config.solo ? 'me' : 'all'} onChange={v => setConfig({ solo: v === 'me' })} options={[['all', 'With friends'], ['me', 'Only you']]} /></div>
    {config.solo ? <SoloSettings config={config} setConfig={setConfig} /> : <Manage kit={kit} mine={all} id={config.room} onPick={room => setConfig({ room })} />}
  </>
}

/** From here on there's room for the chat without asking. Lower blocks can have it beside the picture a little earlier. */
const WIDE = 760, TALL = 640, NARROW = 540
export function Inside({ room, blockId }: { room: Room; blockId: string }) {
  const { state, queue } = room, focused = useBoard(s => s.focus?.id === blockId), online = useUI(s => s.online), me = useSession(s => s.me)!
  const root = useRef<HTMLDivElement>(null), den = useRef<HTMLDivElement>(null), head = useRef<HTMLElement>(null), link = useRef<HTMLInputElement>(null), remote = useRef<Remote | null>(null)
  const [share, setShare] = useState(false), [text, setText] = useState(''), [error, setError] = useState(''), [tuning, setTuning] = useState(false), [reading, setReading] = useState(false), [sending, setSending] = useState<string | null>(null), pick = useRef<HTMLInputElement>(null), most = useSession(s => s.features.maxUpload)
  const [size, setSize] = useState({ wide: false, tall: false, ample: false }), [full, setFull] = useState(false), [fullChat, setFullChat] = useState(false), [apart, setApart] = useState<Window | null>(null)
  const [heard, setHeard] = useState<{ id: string; title: string } | null>(null)
  const show = state.video && parseShow(state.video.url), prefs = usePrefs(), title = !state.video ? '' : (heard?.id === state.video.id && heard.title) || (state.video.title ?? show?.label ?? 'Video')
  useEffect(() => enterRoom(room.id), [room.id])
  useEffect(() => openNotes(room.id), [room.id])
  useWatched(isOwn(state.video?.url) ? undefined : state.video?.url, state.video?.title ?? show?.label ?? 'Video', state.playing)
  // The player knows what a video is called, the server doesn't. The first one here to hear it tells the others.
  useEffect(() => {
    if (!heard || heard.id !== state.video?.id || state.video.title) return
    const t = setTimeout(() => void api('PATCH', `/rooms/${room.id}/videos/${heard.id}`, { title: heard.title.slice(0, 200) }).catch(() => {}), Math.random() * 1500)
    return () => clearTimeout(t)
  }, [heard, state.video?.id, state.video?.title])
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => { const { width: w, height: h } = e.contentRect; setSize({ wide: w >= (h >= TALL ? WIDE : NARROW), tall: h >= TALL, ample: w >= WIDE }) })
    ro.observe(root.current!)
    const on = () => setFull(!!den.current?.matches(':fullscreen'))
    document.addEventListener('fullscreenchange', on)
    return () => { ro.disconnect(); document.removeEventListener('fullscreenchange', on) }
  }, [])

  // Playing with nobody looking counts too: they're listening.
  const seen = useSeeing(`rooms:${room.id}`, head), here = room.members.filter(m => (state.playing ? room.here : seen).includes(m.id))
  const chat = !apart && (full ? fullChat : size.wide ? prefs.beside ?? size.ample : prefs.below ?? size.tall)
  const showChat = (on: boolean) => (full ? setFullChat(on) : prefer(size.wide ? { beside: on } : { below: on }))
  const unread = useNotes(s => { const t = s[room.id]; return !t || chat || apart ? 0 : t.notes.filter(n => n.id > t.seen && n.userId !== me.id).length })
  const popOut = () => void openApart().then(w => (w ? setApart(w) : toast('The browser didn’t allow another window. Allow pop-ups for this site and try again.')))

  async function add(raw: string, later: boolean) {
    if (!raw.trim()) return link.current?.focus()
    if (reading) return
    const url = /^https?:/i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`
    if (!parseShow(url)) return setError('That link can’t be played here. Try YouTube, Vimeo, Twitch, Kick, SoundCloud, Niconico, Bilibili, or a direct link to a video or audio file.')
    setText(''); setError('')
    const list = listIn(url)
    if (list) {
      setReading(true)
      const { videos, more } = await videosOf(list)
      try {
        if (videos.length) {
          const { added } = await api<{ added: number }>('POST', `/rooms/${room.id}/list`, { videos, later })
          return toast(`${added} video${added === 1 ? '' : 's'} added.${added < videos.length ? ' The list is full now.' : more ? ` YouTube only gives out the first ${LONGEST} of a playlist.` : ''}`)
        }
        if (!list.video) { setText(t => t || raw); return setError('YouTube doesn’t say what’s in this playlist. It works with public and unlisted ones, not with private ones and mixes.') }
        toast('YouTube doesn’t say what’s in this playlist, so only the video was added.')
      } catch (e) { setText(t => t || raw); return toast(errorText(e)) } finally { setReading(false) }
    }
    if (!await roomCall('POST', `${room.id}/videos`, { url, later })) setText(t => t || raw)
  }
  /** Files from the computer. The first one starts if nothing is on. */
  async function bring(files: File[]) {
    if (sending) return
    setError('')
    for (const [n, f] of files.entries()) {
      const name = f.name.replace(/\.\w+$/, '').replace(/_+/g, ' ').trim() || 'Untitled', say = (part: number) => setSending(`Uploading ${files.length > 1 ? `${n + 1} of ${files.length}: ` : ''}“${name}”, ${Math.round(part * 100)} %`)
      say(0)
      try {
        if (f.size > most) throw new Error(`“${name}” is too big. Files can have up to ${Math.floor(most / 1048576)} MB here.`)
        const head = new Uint8Array(await f.slice(0, HEAD).arrayBuffer()), film = !!sniff(head)?.startsWith('video/')
        if (!film && !sniffSound(head)) throw new Error(`“${name}” isn’t a video or sound file VoidSync knows.`)
        const r = film ? await prepare(f) : null
        if (r) { if (!r.preview) throw new Error(`Browsers can’t play “${name}”. MP4 and WebM work best.`); URL.revokeObjectURL(r.preview) }
        const { id } = r ? await upload<{ id: string }>('POST', `/rooms/${room.id}/files?w=${r.w}&h=${r.h}${naming(f.name)}`, r.blob, say) : await upload<{ id: string }>('POST', `/rooms/${room.id}/sound-files`, new Blob([f], { type: 'application/octet-stream' }), say)
        await api('POST', `/rooms/${room.id}/films`, { file: id, title: name.slice(0, 200) })
      } catch (e) { setError(errorText(e)) }
    }
    setSending(null)
  }
  async function clear() {
    const old = queue.map(({ url, title }) => ({ url, title }))
    if (await roomCall('DELETE', `${room.id}/list`)) toast('The list is empty.', { label: 'Undo', run: () => void roomCall('POST', `${room.id}/list`, { videos: old, later: true }) })
  }
  const next = (to?: string) => void roomCall('POST', `${room.id}/next`, { from: state.video?.id ?? null, to })
  const focus = () => (focused ? leaveFocus() : focusOn(blockId))
  const fullscreen = () => void (full ? document.exitFullscreen() : den.current!.requestFullscreen()).catch(() => {})
  const speed = (v: string) => { const p = remote.current; p?.act({ playing: state.playing, pos: whereIs(state, p.read(), p.settled()), rate: +v }) }
  function keys(e: KeyboardEvent) {
    const at = e.target as HTMLElement
    if (e.ctrlKey || e.metaKey || e.altKey || at.closest('input:not([type=range]), textarea, [contenteditable], [popover], .talk')) return
    const run = { ' ': () => toggle(state, remote.current), k: () => toggle(state, remote.current), ArrowLeft: () => jump(state, remote.current, -5), ArrowRight: () => jump(state, remote.current, 5), m: () => prefer({ muted: !prefs.muted }), f: fullscreen }[e.key]
    // Buttons and sliders have their own use for these.
    if (!run || !state.video || (at.closest('button') && e.key === ' ') || (at.closest('input') && e.key.startsWith('Arrow'))) return
    e.preventDefault(); e.stopPropagation(); run()
  }
  const talk = <Talk room={room} apart={!!apart} onApart={() => (apart ? setApart(null) : popOut())} onClose={() => showChat(false)} />
  const sort = useReorder(queue.map(v => v.id), ids => void roomCall('PUT', `${room.id}/order`, { ids }), true)
  const steered = !!show && (show.kind === 'file' || /youtube|vimeo/.test(show.src))

  return (
    <div ref={root} className={`room joint ${size.wide ? 'wide' : ''} ${size.tall ? '' : 'short'} ${chat ? 'talking' : ''} ${state.video ? '' : 'bare'}`} onContextMenu={e => offer(e, [{ label: focused ? 'Leave focus' : 'Focus on this watchroom', icon: focused ? Minimize2 : Focus, run: focus }, shareItem({ attachment: { room: room.id } }), copyItem('Copy code', room.code)],
      [queue.length > 0 && { label: 'Skip to next', icon: SkipForward, run: () => next() }, !!state.video && !queue.length && { label: 'Take the video off', icon: Square, run: () => next() }, !!state.video && !isOwn(state.video.url) && windowItem(state.video.url)])}>
      <header ref={head}>
        <i className={`pulse ${online ? '' : 'off'}`} title={online ? 'Connected' : 'Reconnecting'} />
        <Name kit={kit} it={room} />
        {here.length > 0 && <span className="faces" title={`Here now: ${here.map(called).join(', ')}`}>{here.slice(0, 4).map(m => <Avatar key={m.id} user={m} size={24} />)}<small>{here.length} here</small></span>}
        <IconButton className="focus-room" label={focused ? 'Leave focus' : 'Focus'} onClick={focus}>{focused ? <Minimize2 size={17} /> : <Focus size={17} />}</IconButton>
        <IconButton className={`chat-room ${chat ? 'on' : ''}`} label={apart ? 'Bring the chat back' : chat ? 'Hide the chat' : 'Show the chat'} aria-pressed={chat} onClick={() => { if (apart) setApart(null); showChat(apart ? true : !chat) }}><MessagesSquare size={17} />{unread > 0 && <b className="badge">{unread}</b>}</IconButton>
        <button type="button" className={`btn invite-room ${share ? 'on' : ''}`} aria-expanded={share} aria-label="Invite friends" onClick={() => setShare(!share)}><UserPlus size={16} /><span>Invite friends</span></button>
      </header>
      {share && <Share kit={kit} it={room} listening={state.playing ? room.here : undefined} />}
      <div className="den" ref={den} onKeyDown={keys} tabIndex={-1}>
        <div className="wr-media">
          <form className="link-bar" onSubmit={e => { e.preventDefault(); void add(text, false) }}>
            <label><Link2 size={17} /><input ref={link} value={text} maxLength={1000} onChange={e => { setText(e.target.value); setError('') }} placeholder="Paste a YouTube, Twitch or file link" aria-label="Video link" autoComplete="off" />
              {text && <IconButton label="Clear" onClick={() => { setText(''); setError(''); link.current!.focus() }}><X size={15} /></IconButton>}</label>
            <button type="button" className="btn later" aria-label="Choose a file" title="Play a file from your device" disabled={!!sending} onClick={() => pick.current!.click()}><FolderUp size={17} /></button>
            <input ref={pick} type="file" hidden multiple accept="video/*,audio/*,.mkv" onChange={e => { const f = [...e.target.files ?? []]; e.target.value = ''; if (f.length) void bring(f) }} />
            {state.video && <button type="button" className="btn later" aria-label="Play later" title="Play later" disabled={reading} onClick={() => void add(text, true)}><ListPlus size={17} /></button>}
            <button className="btn primary" title="Play now for everyone" disabled={reading}><Play size={15} fill="currentColor" /><span>Play together</span></button>
          </form>
          {reading || sending ? <p className="reading" role="status">{sending ?? 'Getting the playlist from YouTube…'}</p> : error ? <p className="error" role="alert">{error}</p> : <p className="hint"><span>One link, everyone’s screen.</span><span>YouTube, Twitch, Vimeo, SoundCloud, or drop a file</span></p>}
          <Stage room={room} show={show} remote={remote} full={full} onFull={fullscreen} chat={chat || !!apart} onChat={() => setFullChat(!fullChat)} onAdd={url => void add(url, true)} onFiles={f => void bring(f)} onNext={queue.length ? () => next() : undefined} onAsk={() => link.current?.focus()}
            onTitle={t => { if (state.video) { titled(state.video.url, t); setHeard({ id: state.video.id, title: t }) } }} />
          {state.video && <div className="wr-now">
            <div className="what"><small>Now in the room</small><p><b title={title}>{title}</b>{show && <span className="wr-tag">{show.site}</span>}</p></div>
            <button type="button" className="toggle ambient" role="switch" aria-checked={prefs.light} aria-label="Ambient light" onClick={() => prefer({ light: !prefs.light })}><Sun size={15} /><span>Ambient light</span><i /></button>
            <IconButton className={tuning ? 'on' : ''} label="Picture and speed" aria-expanded={tuning} onClick={() => setTuning(!tuning)}><Settings2 size={17} /></IconButton>
            {tuning && <div className="tuning">
              <label className="strength"><span>Light intensity</span><input type="range" min={10} max={100} step={5} value={prefs.glow} disabled={!prefs.light} style={{ '--at': (prefs.glow - 10) / 90 } as any} onChange={e => prefer({ glow: +e.target.value })} /><b>{prefs.glow}%</b></label>
              {steered && <div className="strength"><span>Speed for everyone</span><Segmented label="Speed for everyone" value={String(state.rate)} options={['0.75', '1', '1.25', '1.5', '2'].map(v => [v, `${v}×`])} onChange={speed} /></div>}
              {show?.site === 'YouTube' && <Toggle label="YouTube’s own buttons" hint="For subtitles and quality" on={prefs.own} onChange={own => prefer({ own })} />}
            </div>}
          </div>}
          {queue.length > 0 && <div className="up-next"><header><small>Up next{queue.length > 1 && ` · ${queue.length}`}</small>{queue.length > 1 && <button type="button" onClick={() => void clear()}>Clear</button>}</header><ol className="next-up" aria-label="Up next">{queue.map(v => <Next key={v.id} video={v} sort={queue.length > 1 ? sort : null} onPlay={() => next(v.id)} onRemove={() => void roomCall('DELETE', `${room.id}/videos/${v.id}`)} />)}</ol></div>}
        </div>
        {chat && talk}
      </div>
      {apart && <Apart to={apart} onClosed={() => setApart(null)}>{talk}</Apart>}
    </div>
  )
}

function Next({ video, sort, onPlay, onRemove }: { video: RoomVideo; sort: ReturnType<typeof useReorder> | null; onPlay: () => void; onRemove: () => void }) {
  const v = parseShow(video.url)
  return (
    <li {...sort?.row(video.id)} onContextMenu={e => offer(e, [{ label: 'Play now for everyone', icon: Play, run: onPlay }, ...(sort?.items(video.id) ?? [])], [{ label: 'Remove from the list', icon: X, danger: true, run: onRemove }])}>
      {sort && <span className="row-grip" aria-hidden title="Drag to change the order"><GripVertical size={13} /></span>}
      <button type="button" title={`Play now for everyone: ${video.title ?? video.url}`} onClick={onPlay}>
      <span className="pic">{v?.cover ? <img src={v.cover} alt="" loading="lazy" draggable={false} /> : <Play size={16} />}</span>
      <span><b>{video.title ?? v?.label ?? 'Video'}</b><small>{isOwn(video.url) ? 'A file' : video.url.replace(/^https?:\/\/(www\.)?/, '')}</small></span></button>
      <IconButton label="Remove from the list" onClick={onRemove}><X size={14} /></IconButton></li>
  )
}
