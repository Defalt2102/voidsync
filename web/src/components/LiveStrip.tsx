/** Shows on every board that your screen is being streamed, and ends it. */
import { ScreenShare } from 'lucide-react'
import { flyTo, seek, useBoard } from '../state/board.ts'
import { stopStream, useStreams } from '../state/streams.ts'

export function LiveStrip() {
  const mine = useStreams(s => s.mine), here = useBoard(s => Object.values(s.blocks).some(b => b.type === 'stream')), elsewhere = useBoard(s => Object.values(s.elsewhere).some(b => b.type === 'stream')), n = useStreams(s => s.lives.find(l => l.peer === s.mine?.peer)?.viewers ?? 0)
  if (!mine) return null
  const go = () => { const b = seek(b => b.type === 'stream'); if (b) setTimeout(() => flyTo(b), 80) }
  return <div className="strip" role="status"><ScreenShare size={17} /><span><b>You’re live</b>, {n ? `${n} watching` : 'nobody’s watching yet'}</span>
    {!here && elsewhere && <button type="button" className="btn" onClick={go}>Show</button>}<button type="button" className="btn danger" onClick={stopStream}>Stop</button></div>
}
