/** What a collection is made of. Counted from what's shown, so a folder or a search has its own. */
import { useEffect, useMemo, useState } from 'react'
import type { Art } from '../../../../shared/types.ts'
import { get } from '../../lib/api.ts'
import { artists, pretty, tags, tally, type Count, type Pick } from '../../lib/sift.ts'
import { useLibrary } from '../../state/library.ts'

const SITES = { danbooru: 'Danbooru', gelbooru: 'Gelbooru', pixiv: 'Pixiv', pinterest: 'Pinterest', own: 'Own pictures' }
const num = (n: number) => n.toLocaleString('en')
function Bars({ title, list, of, onPick }: { title: string; list: Count[]; /** Of how many. */ of: number; onPick?: (name: string) => void }) {
  if (!list.length) return null
  const most = list[0].n
  return <section><h4>{title}</h4><ul className="tallies">{list.map(c => {
    const inner = <><span className="name">{pretty(c.name)}</span><span className="len"><i style={{ width: `${Math.max(1.5, c.n / most * 100)}%` }} /></span><b>{num(c.n)}</b></>, tip = `${pretty(c.name)}: ${num(c.n)} of ${num(of)}, ${c.n / of < 0.01 ? 'under 1' : Math.round(c.n / of * 100)} %`
    return <li key={c.name} title={tip}>{onPick ? <button type="button" onClick={() => onPick(c.name)}>{inner}</button> : <div>{inner}</div>}</li>
  })}</ul></section>
}
/** How many were saved in each of the last twelve months. */
function Months({ items, dates }: { items: Art[]; dates: Record<string, number> }) {
  const now = new Date(), months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)), n = months.map(() => 0)
  for (const a of items) { const d = new Date(dates[a.key] ?? 0), i = (d.getFullYear() - months[0].getFullYear()) * 12 + d.getMonth() - months[0].getMonth(); if (i >= 0 && i < 12) n[i]++ }
  const most = Math.max(...n), top = n.lastIndexOf(most)
  if (!most) return null
  return <section><h4>Saved in the last twelve months</h4><div className="months" role="img" aria-label={months.map((m, i) => `${m.toLocaleDateString('en', { month: 'long', year: 'numeric' })}: ${n[i]}`).join(', ')}>
    {months.map((m, i) => <div key={i} className={i === top ? 'most' : undefined}><span className="tip">{m.toLocaleDateString('en', { month: 'long', year: 'numeric' })}<b>{num(n[i])}</b></span><small className="n">{i === top ? num(most) : ''}</small><i style={{ height: `${n[i] / most * 100}%` }} /><small>{m.toLocaleDateString('en', { month: 'narrow' })}</small></div>)}</div></section>
}
export function Stats({ items, where, own, onPick, onFolder }: { items: Art[]; where: string; /** The person's own collection, not a shared folder. */ own: boolean; onPick: (p: Pick) => void; onFolder?: (id: number) => void }) {
  const [dates, setDates] = useState<Record<string, number>>({}), { folders, places } = useLibrary()
  useEffect(() => { if (own) get<Record<string, number>>('/saves/dates').then(setDates, () => {}) }, [own, items.length])
  const by = useMemo(() => artists(items), [items]), about = useMemo(() => tags(items), [items]), sites = useMemo(() => tally(items, a => [SITES[a.source]]), [items])
  const rates = useMemo(() => tally(items, a => [a.explicit === undefined ? 'Not known' : a.explicit ? 'Questionable or explicit' : 'SFW']), [items])
  const inside = useMemo(() => (onFolder ? folders.map(f => ({ name: f.name, id: f.id, n: items.filter(a => places[a.key] === f.id).length })).filter(f => f.n).sort((a, b) => b.n - a.n) : []), [items, folders, places])
  if (!items.length) return <div className="state"><p>There’s nothing to count here yet.</p></div>
  const month = Date.now() - 30 * 864e5, fresh = items.filter(a => (dates[a.key] ?? 0) > month).length
  return <div className="stats">
    <p className="dim">{where}</p>
    <dl className="tiles"><div><dt>Artworks</dt><dd>{num(items.length)}</dd></div><div><dt>Artists</dt><dd>{num(by.length)}</dd></div>{own && <div><dt>New in 30 days</dt><dd>{num(fresh)}</dd></div>}<div><dt>By your top artist</dt><dd>{Math.round(by[0]?.n / items.length * 100) || 0} %</dd></div></dl>
    <div className="cols">
      <Bars title="Favourite artists" list={by.slice(0, 8)} of={items.length} onPick={value => onPick({ kind: 'artist', value })} />
      <Bars title="Favourite tags" list={about.slice(0, 12)} of={items.length} onPick={value => onPick({ kind: 'tag', value })} />
      {own && <Months items={items} dates={dates} />}
      <Bars title="Where they’re from" list={sites} of={items.length} />
      <Bars title="Ratings" list={rates} of={items.length} />
      {inside.length > 1 && <Bars title="Folders" list={inside.slice(0, 10)} of={items.length} onPick={name => onFolder!(inside.find(f => f.name === name)!.id)} />}
    </div>
  </div>
}
