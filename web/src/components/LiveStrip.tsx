/** Shows on every board that your screen or webcam is being streamed, and ends it. */
import { AudioLines, Mic, MicOff, ScreenShare } from 'lucide-react'
import { several } from '../lib/crowd.ts'
import { useDevices } from '../lib/devices.ts'
import { flyTo, seek, useBoard } from '../state/board.ts'
import { called } from '../state/social.ts'
import { setSource, stopStream, useStreams, wording } from '../state/streams.ts'
import { IconButton } from './ui.tsx'

export function LiveStrip() {
  const mine = useStreams(s => s.mine), here = useBoard(s => Object.values(s.blocks).some(b => b.type === 'stream')), elsewhere = useBoard(s => Object.values(s.elsewhere).some(b => b.type === 'stream')), live = useStreams(s => s.lives.find(l => l.peer === s.mine?.peer)), n = live?.viewers ?? 0, more = useDevices(s => s.picks.more)
  if (!mine) return null
  const go = () => { const b = seek(b => b.type === 'stream'); if (b) setTimeout(() => flyTo(b), 80) }
  return <div className="strip" role="status"><ScreenShare size={17} /><span title={live?.who?.length ? `Watching: ${several(live.who.map(called))}` : undefined}><b>You’re live</b> for {wording(mine.to)}, {n ? `${n} watching` : 'nobody’s watching yet'}</span>
    <IconButton label={mine.mic ? 'Turn microphone off' : 'Turn microphone on'} aria-pressed={mine.mic} onClick={() => void setSource('mic', !mine.mic)}>{mine.mic ? <Mic size={16} /> : <MicOff size={16} />}</IconButton>
    {more && <IconButton label={mine.more ? `Stop sending ${more.name}` : `Send ${more.name} too`} aria-pressed={mine.more} className={mine.more ? 'on' : ''} onClick={() => void setSource('more', !mine.more)}><AudioLines size={16} /></IconButton>}
    {!here && elsewhere && <button type="button" className="btn" onClick={go}>Show</button>}<button type="button" className="btn danger" onClick={stopStream}>Stop</button></div>
}
