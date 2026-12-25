/** Season chart: every anime of a season. One click puts a show on the watchlist. */
import { useEffect, useMemo, useState } from 'react'
import { Bell, BellRing, Bookmark, ChevronLeft, ChevronRight, Clapperboard, ExternalLink, Images, Search, Star } from 'lucide-react'
import { IconButton } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { openWindow } from '../lib/inside.ts'
import { copyItem, offer, type Item } from '../lib/menu.ts'
import { seasonAt, seasonShows, type Airing } from '../lib/releases.ts'
import { relative, useNow } from '../lib/time.ts'
import { addBlock, flyTo, seek } from '../state/board.ts'
import { showGoesOn, useWired } from '../state/wires.ts'
import { toast } from '../state/ui.ts'
import { dropWatched, needWatchlist, setWatched, useWatchlist } from '../state/watchlist.ts'
import type { BlockProps } from './registry.ts'
import './season.css'

const KINDS: Record<string, [string, (s: Airing) => boolean]> = { all: ['Everything', () => true], new: ['New series', s => !s.going && /^(TV|ONA|TV_SHORT)$/.test(s.format)], going: ['Still running', s => s.going], films: ['Films', s => s.format === 'MOVIE'], other: ['Specials', s => /^(OVA|SPECIAL|MUSIC)$/.test(s.format)] }
const SORTS: Record<string, [string, (a: Airing, b: Airing) => number]> = { popular: ['Most watched', (a, b) => b.fans - a.fans], score: ['Best rated', (a, b) => b.score - a.score || b.fans - a.fans], next: ['Next episode', (a, b) => (a.next?.at ?? Infinity) - (b.next?.at ?? Infinity) || b.fans - a.fans], name: ['By name', (a, b) => a.title.localeCompare(b.title)] }
const FORMATS: Record<string, string> = { TV: 'Series', TV_SHORT: 'Short series', MOVIE: 'Film', SPECIAL: 'Special', OVA: 'OVA', ONA: 'Web series', MUSIC: 'Music' }
/** Under "Watching", and to the block that shows it. */
function follow(s: Airing) {
  setWatched(s, { state: 'watching' })
  toast(`“${s.title}” is on your watchlist.`, { label: 'Show', run: () => { const b = seek(b => b.type === 'watchlist'); if (b) flyTo(b); else addBlock('watchlist') } })
}
export function View({ block, config, setConfig }: BlockProps) {
  const wired = useWired(block.id, 'show')
  const [off, setOff] = useState(0), [state, set] = useState<{ off: number; list: Airing[]; done: boolean } | null>(null), [error, setError] = useState(''), [q, setQ] = useState(''), [again, setAgain] = useState(0), now = useNow(), season = seasonAt(now, off), key = `${season.name} ${season.year}`
  const watch = useWatchlist(s => s.items)
  useEffect(needWatchlist, [])
  useEffect(() => {
    let here = true
    setError('')
    seasonShows(season, (list, done) => { if (here) set({ off, list, done }) }, () => here).catch(e => { if (here) setError(errorText(e)) })
    return () => { here = false }
  }, [key, again])
  // Stays right on a board that's always open.
  useEffect(() => { const t = setInterval(() => setAgain(n => n + 1), 31 * 60_000); return () => clearInterval(t) }, [])
  const kind = KINDS[config.kind] ? config.kind : 'all', sort = SORTS[config.sort] ? config.sort : 'popular', list = state?.off === off ? state.list : null, word = q.trim().toLowerCase()
  const shown = useMemo(() => list?.filter(s => KINDS[kind][1](s) && (!word || `${s.title} ${s.studio} ${s.genres.join(' ')}`.toLowerCase().includes(word))).sort(SORTS[sort][1]) ?? [], [list, kind, sort, word])
  const card = (s: Airing) => {
    const saved = watch[s.id], tracked = saved?.state === 'watching', planned = saved?.state === 'planned', toggle = () => (tracked ? dropWatched(saved) : follow(s)), where: Item[] = s.watch.map(w => ({ label: w.site, run: () => openWindow(w.url) }))
    return (
      <article key={s.id} className={tracked ? 'on' : ''} onContextMenu={e => offer(e, [wired && { label: 'Show art of it', icon: Images, run: () => showGoesOn(block.id, s) }, { label: tracked ? 'Take off the watchlist' : 'Watch it', icon: Bell, run: toggle }, where.length > 0 && { label: 'Watch on', icon: ExternalLink, more: where }, { label: 'Open on AniList', icon: ExternalLink, run: () => openWindow(`https://anilist.co/anime/${s.id}`) }, copyItem('Copy the title', s.title)])}>
        <button type="button" className="cover" aria-pressed={tracked} aria-label={`${tracked ? 'Stop watching' : 'Watch'} ${s.title}`} title={tracked ? 'You’re watching this. Click to take it off your watchlist' : 'Put it under Watching on your watchlist'} onClick={toggle}>
          {s.cover ? <img src={s.cover} alt="" loading="lazy" draggable={false} /> : <Clapperboard size={22} />}<span className="bell">{tracked ? <BellRing size={17} /> : <Bell size={17} />}</span>{s.score > 0 && <span className="score"><Star size={11} fill="currentColor" />{(s.score / 10).toFixed(1)}</span>}</button>
        <div>{wired ? <button type="button" className="name" title={`Show art of ${s.title}`} onClick={() => void showGoesOn(block.id, s)}>{s.title}</button> : <b title={s.title}>{s.title}</b>}<small>{s.next ? <em>Ep. {s.next.episode} {relative(s.next.at, now)}</em> : s.state === 'finished' ? 'Finished' : s.starts || 'No date yet'}</small><small title={s.genres.join(', ')}>{[FORMATS[s.format], s.studio || s.genres[0]].filter(Boolean).join(', ')}</small></div>
        <IconButton label={planned ? 'Take off the watchlist' : 'Plan it for later'} aria-pressed={planned} onClick={() => (planned ? dropWatched(saved) : setWatched(s, { state: 'planned' }))}><Bookmark size={16} fill={planned ? 'currentColor' : 'none'} /></IconButton>
      </article>)
  }
  return (
    <div className="season">
      <header><IconButton label="Season before" onClick={() => setOff(off - 1)}><ChevronLeft size={18} /></IconButton><button type="button" className="which" title="Back to this season" onClick={() => setOff(0)}>{key[0] + season.name.slice(1).toLowerCase()} {season.year}</button><IconButton label="Season after" onClick={() => setOff(off + 1)}><ChevronRight size={18} /></IconButton>
        <span className="season-find"><Search size={14} /><input value={q} placeholder="Title, studio, genre" aria-label="Search this season" onChange={e => setQ(e.target.value)} /></span>
        <select aria-label="Show" value={kind} onChange={e => setConfig({ kind: e.target.value })}>{Object.entries(KINDS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="Order" value={sort} onChange={e => setConfig({ sort: e.target.value })}>{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></header>
      <div className="scroll">
        {error && <p className="error" role="alert">{error} <button type="button" className="link" onClick={() => setAgain(n => n + 1)}>Try again</button></p>}
        <div className="shows">{shown.map(card)}{!list && !error && Array.from({ length: 12 }, (_, i) => <article key={i} className="ghost"><span className="cover" /></article>)}</div>
        {list && !shown.length && <p className="dim none">{word ? 'Nothing goes by that name this season.' : list.length ? 'None of these this season.' : 'Nothing is announced for this season yet.'}</p>}
        {list && !state!.done && <p className="dim none">Loading more…</p>}
      </div>
    </div>
  )
}
export function Settings() {
  return <p className="dim">Click a show and it’s on your watchlist under “Watching”, which tells you when episodes come out. The bookmark puts it under “Planned”. Everything comes from AniList; dates are for the first broadcast in Japan.</p>
}
