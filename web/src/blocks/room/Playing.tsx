/** The player itself, kept in step with the room. What VoidSync's own buttons need of it goes into `remote`. */
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Play } from 'lucide-react'
import type { RoomVideo } from '../../../../shared/types.ts'
import { filePlayer, framePlayer, frameSrc, siteOf, type Reading } from '../../lib/players.ts'
import { follow, type Did } from '../../lib/together.ts'
import { titled } from '../../state/activity.ts'
import { control, roomCall, spot, steer, useRooms } from '../../state/rooms.ts'
import type { Show } from './links.ts'
import { usePrefs } from './prefs.ts'

export interface Remote {
  read: () => Reading | null; settled: () => boolean; blocked: () => boolean
  /** Does it for everyone. */
  act: (d: Did) => void
  again: () => void; volume: (v: number) => void
  el: HTMLElement
}

export function Playing({ roomId, video, show, more, remote, onTitle }: { roomId: number; video: RoomVideo; show: Show; more: boolean; remote: RefObject<Remote | null>; onTitle: (t: string) => void }) {
  const el = useRef<HTMLVideoElement & HTMLIFrameElement>(null), start = useRef(() => {}), stuck = useRef(false)
  const [blocked, setBlocked] = useState(false), [ended, setEnded] = useState(false), [failed, setFailed] = useState(false)
  const site = show.kind === 'frame' ? siteOf(show) : null
  const now = () => useRooms.getState().rooms[roomId]?.state
  const [src] = useState(() => { const s = now()!; return show.kind === 'file' ? show.src : frameSrc(show, s.playing || !site, spot(s), !usePrefs.getState().own) })
  const block = (on: boolean) => { stuck.current = on; setBlocked(on) }
  useEffect(() => {
    if (show.kind === 'frame' && !site) return
    let kept = now()!, title = '', set = -1
    const p = show.kind === 'file' ? filePlayer(el.current!) : framePlayer(el.current!, site!)
    const loud = () => { const { volume, muted } = usePrefs.getState(); return muted ? 0 : volume }
    const f = follow(p, {
      want: () => {
        const s = now(), r = p.read()
        if (r && set !== loud()) { set = loud(); p.volume(set) }
        if (r?.title && r.title !== title) { title = r.title; titled(video.url, title); onTitle(title) }
        if (s?.video?.id === video.id) kept = s
        return { rev: kept.rev, playing: kept.playing, rate: kept.rate, pos: spot(kept) }
      },
      did: d => { setEnded(false); void control(roomId, d) }, ended: () => setEnded(true), blocked: block,
    })
    start.current = f.start
    remote.current = {
      read: p.read, settled: f.settled, blocked: () => stuck.current, again: f.again, el: el.current!,
      act: d => { setEnded(false); void steer(roomId, d); f.now() },
      volume: v => { set = v; p.volume(v) },
    }
    return () => { f.stop(); remote.current = null }
  }, [])
  // Also when something is added after the last video ended.
  useEffect(() => { if (ended && more) { setEnded(false); void roomCall('POST', `${roomId}/next`, { from: video.id, ended: true }) } }, [ended, more])
  if (failed) return <div className="state"><p>This {show.audio ? 'song' : 'video'} didn’t load.</p><p className="dim">The site it’s on may not allow it, or it’s gone.</p></div>
  return <>
    {show.kind === 'file' ? <video ref={el} src={src} playsInline preload="auto" onError={() => setFailed(true)} />
      : <iframe ref={el} src={src} title={show.label} allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
    {blocked && <button type="button" className="join" onClick={() => { block(false); start.current() }}><span><Play size={30} fill="currentColor" /></span>Join in</button>}
  </>
}
