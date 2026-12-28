/** The bar under the picture. Playing, pausing and jumping is for everyone, the volume only for this person. */
import { useEffect, useReducer, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Maximize, MessagesSquare, Minimize, Pause, Play, RefreshCw, RotateCcw, SkipForward, Volume1, Volume2, VolumeX } from 'lucide-react'
import type { RoomState } from '../../../../shared/types.ts'
import { IconButton } from '../../components/ui.tsx'
import { spot } from '../../state/rooms.ts'
import { useUI } from '../../state/ui.ts'
import { clock } from './links.ts'
import type { Remote } from './Playing.tsx'
import { prefer, usePrefs } from './prefs.ts'

/** Where it is, whatever the player is doing at the moment. */
export function whereIs(state: RoomState, r: ReturnType<Remote['read']> | undefined, settled: boolean) {
  const at = r && settled ? r.pos : spot(state)
  return r?.duration ? Math.min(at, r.duration) : at
}
/** Plays or pauses for everyone. At the end, from the beginning. */
export function toggle(state: RoomState, p: Remote | null) {
  if (!p) return
  const r = p.read(), at = whereIs(state, r, p.settled()), over = !!r?.duration && at >= r.duration - 0.5
  p.act({ playing: over || !state.playing, pos: over ? 0 : at, rate: state.rate })
}
export function jump(state: RoomState, p: Remote | null, by: number) {
  if (p) p.act({ playing: state.playing, pos: Math.max(0, whereIs(state, p.read(), p.settled()) + by), rate: state.rate })
}

export function Controls({ state, remote, steered, loudness, onNext, full, onFull, chat, onChat, children }: {
  state: RoomState; remote: RefObject<Remote | null>; /** This site's player can be told what to do. */ steered: boolean; /** And how loud to be. */ loudness: boolean
  onNext?: () => void; full: boolean; onFull: () => void; chat: boolean; onChat: () => void; children?: ReactNode
}) {
  const [, look] = useReducer((n: number) => n + 1, 0), online = useUI(s => s.online), { volume, muted } = usePrefs()
  const [drag, setDrag] = useState<number | null>(null), moved = useRef<number | null>(null)
  useEffect(() => { const t = setInterval(look, 250); return () => clearInterval(t) }, [])
  const p = remote.current, r = p?.read(), at = drag ?? whereIs(state, r, !!p?.settled()), length = r?.duration ?? 0, over = length > 0 && at >= length - 0.5 && drag === null
  const how = !online ? ['off', 'Reconnecting'] : !steered ? ['', 'Not in step'] : p?.blocked() ? ['off', 'Waiting for you'] : !r || r.playing === null ? ['off', 'Loading'] : r.live ? ['on', 'Live'] : p!.settled() ? ['on', 'In sync'] : ['off', 'Catching up']
  const commit = () => { if (moved.current !== null && p) p.act({ playing: state.playing, pos: moved.current, rate: state.rate }); moved.current = null; setDrag(null) }
  const Loud = muted || !volume ? VolumeX : volume < 0.5 ? Volume1 : Volume2, loud = muted ? 0 : volume
  return (
    <div className="wr-bar">
      {steered && !r?.live && <input className="wr-seek" type="range" min={0} max={length || 1} step={0.1} value={length ? Math.min(at, length) : 0} disabled={!length} style={{ '--at': length ? at / length : 0 } as any}
        aria-label="Jump for everyone" aria-valuetext={`${clock(at)} of ${clock(length)}`}
        onChange={e => { moved.current = +e.target.value; setDrag(+e.target.value) }} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />}
      <div className="buttons">
        {steered && <IconButton className="play" label={over ? 'Play again for everyone' : state.playing ? 'Pause for everyone' : 'Play for everyone'} onClick={() => toggle(state, p)}>
          {over ? <RotateCcw size={18} /> : state.playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</IconButton>}
        {onNext && <IconButton label="Skip to next" onClick={onNext}><SkipForward size={17} fill="currentColor" /></IconButton>}
        {steered && loudness && <span className="loud"><IconButton label={muted ? 'Sound on' : 'Mute, only for you'} aria-pressed={muted} onClick={() => prefer(!volume ? { muted: false, volume: 0.5 } : { muted: !muted })}><Loud size={18} /></IconButton>
          <input type="range" min={0} max={1} step={0.02} value={loud} style={{ '--at': loud } as any} aria-label="Volume, only for you" title="Only for you" onChange={e => prefer({ volume: +e.target.value, muted: false })} /></span>}
        {steered && !r?.live && <time>{clock(at)}<i> / {clock(length)}</i></time>}
        <span className="grow" />
        <span className={`sync ${how[0]}`} role="status"><i /><span>{how[1]}</span></span>
        {steered && <IconButton className="resync" label="Resync, only for you" onClick={() => p?.again()}><RefreshCw size={16} /></IconButton>}
        {full && <IconButton label={chat ? 'Hide the chat' : 'Show the chat'} aria-pressed={chat} onClick={onChat}><MessagesSquare size={17} /></IconButton>}
        {children}
        {document.fullscreenEnabled && <IconButton label={full ? 'Leave fullscreen' : 'Fullscreen'} onClick={onFull}>{full ? <Minimize size={17} /> : <Maximize size={17} />}</IconButton>}
      </div>
    </div>
  )
}
