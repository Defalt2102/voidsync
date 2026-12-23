/** Finds shows on AniList and puts them on a list. */
import { useEffect, useState } from 'react'
import { Check, Clapperboard, Plus, X } from 'lucide-react'
import { IconButton } from '../../components/ui.tsx'
import { errorText } from '../../lib/api.ts'
import { popularShows, searchShows, type Show } from '../../lib/releases.ts'
import { relative } from '../../lib/time.ts'

export function Add({ to, have, onAdd, onDrop, onDone }: { to: string; have: { id: number }[]; onAdd: (s: Show) => void; onDrop: (id: number) => void; onDone?: () => void }) {
  const [q, setQ] = useState(''), [list, setList] = useState<Show[] | null>(null), [error, setError] = useState('')
  useEffect(() => {
    let on = true
    const t = setTimeout(() => { (q.trim() ? searchShows(q.trim()) : popularShows()).then(l => { if (on) { setList(l); setError('') } }, e => { if (on) setError(errorText(e)) }) }, q.trim() ? 400 : 0)
    return () => { on = false; clearTimeout(t) }
  }, [q])
  return (
    <div className="show-add">
      <div className="row find"><input autoFocus={!!onDone} value={q} placeholder="Search for an anime" aria-label="Search for an anime" onChange={e => setQ(e.target.value)} />{onDone && <IconButton label="Done" onClick={onDone}><X size={17} /></IconButton>}</div>
      <div className="scroll"><section><h3>{q.trim() ? 'Found' : 'Popular right now'}<small>goes to {to}</small></h3>
        {error && <p className="error" role="alert">{error}</p>}
        {list && !list.length && <p className="dim none">Nothing goes by that name.</p>}
        {list?.map(s => { const on = have.some(p => p.id === s.id); return (
          <article key={s.id}><button type="button" className="what" aria-pressed={on} onClick={() => (on ? onDrop(s.id) : onAdd(s))}>
            {s.cover ? <img src={s.cover} alt="" loading="lazy" draggable={false} /> : <span className="no-cover"><Clapperboard size={18} /></span>}
            <span><b>{s.title}</b><small>{s.next ? `Episode ${s.next.episode} ${relative(s.next.at)}` : s.state === 'finished' ? 'Finished' : s.starts && s.state === 'soon' ? `Starts ${s.starts}` : 'No date yet'}</small></span>{on ? <Check size={18} /> : <Plus size={18} />}</button></article>) })}</section></div>
    </div>
  )
}
