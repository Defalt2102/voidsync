/** Shows on every board that your screen is being streamed, and ends it. */
import { ScreenShare } from 'lucide-react'
import { flyTo, switchBoard, useBoard } from '../state/board.ts'
import { stageOf, stopStream, useStreams } from '../state/streams.ts'

export function LiveStrip() {
  const mine = useStreams(s => s.mine), board = useBoard(s => s.board), n = useStreams(s => s.lives[s.mine?.stage ?? '']?.find(l => l.peer === s.mine?.peer)?.viewers.length ?? 0)
  if (!mine) return null
  const away = mine.stage !== 'admins' && stageOf(board) !== mine.stage
  const go = () => { if (away) switchBoard(mine.stage); setTimeout(() => { const b = Object.values(useBoard.getState().blocks).find(b => b.type === 'stream'); if (b) flyTo(b) }, 80) }
  return <div className="strip" role="status"><ScreenShare size={17} /><span><b>You’re live</b>, {n ? `${n} watching` : 'nobody’s watching yet'}</span>
    {away && <button type="button" className="btn" onClick={go}>Show</button>}<button type="button" className="btn danger" onClick={stopStream}>Stop</button></div>
}
