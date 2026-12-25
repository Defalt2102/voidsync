/** Says that you're giving a tour or following one, and ends it. */
import { useEffect } from 'react'
import { Footprints } from 'lucide-react'
import { several } from '../lib/crowd.ts'
import { switchBoard, useBoard } from '../state/board.ts'
import { deskId, desks, keyOf } from '../state/desks.ts'
import { leadIn, nameIn, needTours, stopTour, unfollow, useTours } from '../state/tours.ts'

export function TourStrip() {
  const { all, following } = useTours(), board = useBoard(s => s.board), names = desks.use(s => s.all)
  useEffect(needTours, [])
  const led = leadIn(all), t = following ? all[following] : undefined
  if (led) {
    const n = led.followers.length, here = deskId(board) === led.desk
    return <div className="strip" role="status"><Footprints size={17} /><span title={n ? several(led.followers.map(u => nameIn(led.desk, u))) : undefined}>{here ? <>You’re giving a tour of <b>{names[led.desk]?.name}</b>, {n ? `${n} following` : 'nobody follows yet'}</> : 'Your tour is waiting on its board'}</span>
      {!here && <button type="button" className="btn primary" onClick={() => switchBoard(keyOf(led.desk))}>Go back</button>}<button type="button" className="btn" onClick={() => void stopTour(led.desk)}>End the tour</button></div>
  }
  return t ? <div className="strip" role="status"><Footprints size={17} /><span>Following <b>{nameIn(t.desk, t.by)}</b></span><button type="button" className="btn" onClick={() => void unfollow()}>Stop following</button></div> : null
}
