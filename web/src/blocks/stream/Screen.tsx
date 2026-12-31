import { useEffect, useRef, type RefObject } from 'react'
import { Volume1, Volume2, VolumeX } from 'lucide-react'
import { IconButton } from '../../components/ui.tsx'
import { called } from '../../state/social.ts'
import { hush, setLoud, tryAgain, tuneOut, type Tuned } from '../../state/tuned.ts'

/** Only the picture. The sound comes from state/tuned.ts. */
export function Screen({ stream, onSize, at }: { stream: MediaStream | null; onSize?: (height: number) => void; at?: RefObject<HTMLVideoElement | null> }) {
  const own = useRef<HTMLVideoElement>(null), el = at ?? own
  useEffect(() => { const v = el.current!; v.srcObject = stream; if (stream) void v.play().catch(() => {}); return () => { v.srcObject = null } }, [stream])
  const size = onSize && ((e: { currentTarget: HTMLVideoElement }) => onSize(e.currentTarget.videoHeight))
  return <video ref={el} muted autoPlay playsInline onResize={size} onLoadedMetadata={size} />
}
/** A webcam in the corner of a stream. */
export const Face = ({ stream, mirror }: { stream: MediaStream | null; mirror?: boolean }) => <div className={`live-face ${mirror ? 'mirror' : ''}`}><Screen stream={stream} /></div>
/** What's said instead of a picture. */
export function Said({ t }: { t: Tuned }) {
  const { peer, user } = t.live, again = <button type="button" className="btn" onClick={() => tryAgain(peer)}>Try again</button>
  if (t.now === 'on') return null
  return <div className="live-note" role="status">{t.now === 'connecting' ? <><i className="live-spin" />Tuning in…</>
    : t.now === 'ended' ? <><b>Stream ended</b><span>{called(user)} isn’t streaming anymore.</span><button type="button" className="btn" onClick={() => tuneOut(peer)}>Close</button></>
    : t.now === 'full' ? <>This stream has as many viewers as it can take.{again}</>
    : <>No way through to {called(user)}’s browser. A strict network on either side can cause that.{again}</>}</div>
}
export function Loudness({ t }: { t: Tuned }) {
  const { peer, user } = t.live, silent = t.quiet || !t.volume, Icon = silent ? VolumeX : t.volume < 0.5 ? Volume1 : Volume2, now = silent ? 0 : t.volume
  return <span className="live-volume"><input type="range" min={0} max={2} step={0.05} value={now} aria-label={`Volume of ${called(user)}`} title={`${Math.round(now * 100)}%`} onChange={e => setLoud(peer, +e.target.value)} /><IconButton label={silent ? 'Sound on' : 'Mute'} onClick={() => hush(peer)}><Icon size={17} /></IconButton></span>
}
