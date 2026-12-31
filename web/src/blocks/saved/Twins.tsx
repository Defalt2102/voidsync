/** Pictures that are there more than once, side by side. Nothing goes before someone presses the button. */
import { useEffect, useRef, useState } from 'react'
import { Check, Trash2, Undo2 } from 'lucide-react'
import type { Art } from '../../../../shared/types.ts'
import { findTwins, setApart, type Twins as Set_ } from '../../lib/alike.ts'
import { openOne } from '../../lib/menu.ts'
import { useThumb } from '../../lib/thumb.ts'
import { putInFolder, removeSaves, useLibrary } from '../../state/library.ts'

const SITES = { danbooru: 'Danbooru', gelbooru: 'Gelbooru', pixiv: 'Pixiv', pinterest: 'Pinterest', own: 'Own pictures' }
const Picture = ({ art }: { art: Art }) => { const { ref, src, onError } = useThumb(art.thumb, 180); return <img ref={ref} src={src} style={{ aspectRatio: `${art.w}/${art.h}` }} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={onError} /> }
export function Twins({ onDone }: { onDone: () => void }) {
  const saves = useLibrary(s => s.saves), saved = useLibrary(s => s.saved), folders = useLibrary(s => s.folders), places = useLibrary(s => s.places)
  const [sets, setSets] = useState<Set_[] | null>(null), [step, setStep] = useState({ done: 0, of: 0, failed: 0 }), [apart, setAparts] = useState<Set<string>>(new Set())
  /** What someone decided themselves: whether one stays. */
  const [own, setOwn] = useState<Record<string, boolean>>({}), start = useRef(saves)
  useEffect(() => {
    let off = false
    void findTwins(start.current, (done, of, failed, found) => { setStep({ done, of, failed }); if (found) setSets(found) }, () => off)
    return () => { off = true }
  }, [])
  const now = (sets ?? []).map(s => ({ ...s, id: s.arts.map(a => a.key).join(), arts: s.arts.filter(a => saved.has(a.key)) })).filter(s => s.arts.length > 1 && !apart.has(s.id))
  const stays = (s: Set_, a: Art) => own[a.key] ?? (!s.sure || a === s.arts[0]), going = now.flatMap(s => s.arts.filter(a => !stays(s, a))), busy = step.done < step.of
  async function clear() {
    // The one that stays takes over the folder.
    for (const s of now) {
      const left = s.arts.filter(a => stays(s, a)), from = s.arts.find(a => !stays(s, a) && places[a.key]), folder = from && folders.find(f => f.id === places[from.key])
      if (folder && left.length && left.every(a => !places[a.key]) && (!folder.sfw || left[0].explicit === false)) await putInFolder(left[0], folder.id, false)
    }
    await removeSaves(going.map(a => a.key), n => (n === 1 ? 'One duplicate removed.' : `${n} duplicates removed.`))
  }
  return <div className="twins">
    <div className="scroll">
      {busy && <div className="progress" role="status"><span>Looking at your pictures. {step.done} of {step.of}</span><i><b style={{ width: `${step.done / step.of * 100}%` }} /></i></div>}
      {!busy && sets && !now.length && <div className="state"><p>{sets.length ? 'All sorted out.' : 'No duplicates.'}</p><p className="dim">{step.failed ? `${step.failed} ${step.failed === 1 ? 'picture' : 'pictures'} couldn’t be loaded, so ${step.failed === 1 ? 'it wasn’t' : 'they weren’t'} compared. Try again later.` : 'Every picture is in your collection once.'}</p></div>}
      {now.map(s => <section key={s.id}>
        <header><b>{s.sure ? 'The same picture' : 'Very similar'}</b><span className="dim">{s.sure ? 'Click one to keep it or not' : 'Could be versions of one drawing. Click those to remove'}</span><button className="btn" onClick={() => { setApart(s.arts); setAparts(new Set(apart).add(s.id)) }}>Not duplicates</button></header>
        <div className="row">{s.arts.map(a => { const on = stays(s, a), folder = folders.find(f => f.id === places[a.key]); return <button key={a.key} type="button" aria-pressed={on} className={on ? 'stays' : ''} title={`${a.title} by ${a.artist}\nDouble-click to view`} onClick={() => setOwn({ ...own, [a.key]: !on })} onDoubleClick={openOne(a)}>
          <Picture art={a} /><span className="mark">{on ? <><Check size={13} />Stays</> : <><Trash2 size={13} />Goes</>}</span><small>{SITES[a.source]}{a.w > 1 && a.h > 1 ? `, ${a.w} × ${a.h}` : ''}{folder && <><br />in {folder.name}</>}</small></button> })}</div>
      </section>)}
      {!busy && now.length > 0 && step.failed > 0 && <p className="dim more">{step.failed} {step.failed === 1 ? 'picture' : 'pictures'} couldn’t be loaded and compared.</p>}
    </div>
    <div className="picking"><span role="status">{now.length ? <><b>{now.length} {now.length === 1 ? 'match' : 'matches'}.</b> Nothing is removed before you say so.</> : busy ? 'This takes longer only the first time.' : ''}</span>
      <button className="btn" onClick={onDone}><Undo2 size={15} />Back</button>{now.length > 0 && <button className="btn primary" disabled={!going.length} onClick={() => void clear()}><Trash2 size={15} />{going.length ? `Remove ${going.length}` : 'Remove'}</button>}</div>
  </div>
}
