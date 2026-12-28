/** "Bring your MyAnimeList": tells people about the import, and does it right there. The window is the one of Pitch.tsx. */
import { useState } from 'react'
import { ArrowRight, Check, Clapperboard, Download } from 'lucide-react'
import { MalBusy } from '../blocks/watchlist/Mal.tsx'
import { inApp, open } from '../state/app.ts'
import { addBlock, allBoards, flyTo, seek, switchBoard, useBoard } from '../state/board.ts'
import { deskId } from '../state/desks.ts'
import { importMal, useMal } from '../state/mal.ts'
import { beginMal, putMalAway } from '../state/pitch.ts'
import { PitchWindow } from './Pitch.tsx'

function showList() {
  putMalAway()
  const had = seek(b => b.type === 'watchlist')
  // On a shared board a new one would be everyone's.
  if (!had && deskId(useBoard.getState().board)) switchBoard(allBoards()[0].id)
  const id = had?.id ?? addBlock('watchlist')
  if (id && inApp()) open({ kind: 'block', id }); else if (had) setTimeout(() => flyTo(had), 60)
}
export default function MalNews() {
  const { step, said, bad } = useMal(), [begun, setBegun] = useState(false), done = begun && step === 'no' && !!said && !bad
  const connect = () => { setBegun(true); beginMal(); void importMal() }
  return (
    <PitchWindow name="mal-news" close={putMalAway} show={<>
      <span className="mn-from">MyAnimeList</span>
      {[0, 1, 2, 3].map(i => <i key={i} style={{ '--i': i } as object}><Clapperboard size={17} /></i>)}
      <span className="mn-to"><img src="/logo.svg" alt="" />Watchlist</span></>}>
      <small>New</small><h2 id="mal-news">{done ? 'Your list is here' : 'Bring your MyAnimeList'}</h2>
      {done ? <p role="status"><Check size={17} /> {said}</p> : <p>Connect it once, and your shows and episodes are on your Anime Watchlist in VoidSync.</p>}
      {step !== 'no' ? <MalBusy /> : <>
        {begun && bad && <p className="error" role="alert">{said}</p>}
        <div className="row"><button type="button" className="btn" onClick={putMalAway}>{done ? 'Close' : 'Not now'}</button>
          {done ? <button type="button" className="btn primary" onClick={showList}>Open the watchlist<ArrowRight size={16} /></button> : <button type="button" className="btn primary" onClick={connect}><Download size={16} />Connect MyAnimeList</button>}</div>
      </>}
      <p className="dim">{done ? 'To bring over what’s new there, import again in the settings of the Anime Watchlist.' : 'You sign in on MyAnimeList’s own page, and VoidSync doesn’t keep the sign-in. It’s also in the settings of the Anime Watchlist.'}</p>
    </PitchWindow>
  )
}
