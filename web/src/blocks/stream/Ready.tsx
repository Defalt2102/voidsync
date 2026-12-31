/** One's webcam before it goes live. Nobody else sees it until they say so. */
import { useEffect, useRef, useState } from 'react'
import { Video } from 'lucide-react'
import { errorText } from '../../lib/api.ts'
import { mirrored, useDevices } from '../../lib/devices.ts'
import { audienceOn, drop, goLive, lookFirst, usual, useStreams, wording } from '../../state/streams.ts'
import { DeviceSelect } from './Devices.tsx'
import { Screen } from './Screen.tsx'

export function Ready({ board, title, words, onChange, onDone }: { board?: string; title: string; words: string; onChange: () => void; onDone: () => void }) {
  const who = audienceOn(useStreams(s => s.who), board), pick = useDevices(s => s.picks.cam?.id), named = useDevices(s => s.named.video), [cam, setCam] = useState<MediaStream | null>(null), [error, setError] = useState(''), [turn, setTurn] = useState(0), sent = useRef<MediaStream | null>(null)
  useEffect(() => {
    let over = false, s: MediaStream | null = null
    setCam(null); setError('')
    lookFirst().then(got => {
      if (over) return drop(got)
      s = got; setCam(got)
      got.getVideoTracks()[0].onended = () => { setCam(null); setError('Your webcam was unplugged.') }
    }, e => { if (!over) setError(errorText(e)) })
    // It's off again when they leave, unless it's what goes out.
    return () => { over = true; if (s !== sent.current) drop(s) }
  }, [pick, turn])
  const live = () => { sent.current = cam; goLive(who, title, usual(), 'cam', cam!).then(onDone, e => { sent.current = null; setError(errorText(e)) }) }
  return (
    <div className="live-form">
      <div className={`live-mirror ${mirrored(cam) ? 'mirror' : ''}`}>{cam ? <Screen stream={cam} /> : error ? <div className="live-note" role="alert">{error}<button type="button" className="btn" onClick={() => setTurn(turn + 1)}>Try again</button></div> : <div className="live-note" role="status"><i className="live-spin" />Turning your webcam on…</div>}</div>
      {named && <DeviceSelect use="cam" open={cam?.getVideoTracks()[0]?.getSettings().deviceId} />}
      <small className="dim">Only you see this. Going live shows it to {wording(who)}, {words}{usual().mic ? ', with your microphone' : ''}. <button type="button" className="as-link" onClick={onChange}>Change</button></small>
      <div className="row"><button type="button" className="btn" onClick={onDone}>Back</button><button type="button" className="btn primary" disabled={!cam} onClick={live}><Video size={16} />Go live</button></div>
    </div>
  )
}
