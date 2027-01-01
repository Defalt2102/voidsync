/** The “Season” page of the Anime Watchlist: every anime of a season, and a search over all anime. One click puts a show on the watchlist. */
import { useEffect, useMemo, useState } from 'react'
import { Bell, BellRing, Bookmark, Check, ChevronLeft, ChevronRight, Clapperboard, ExternalLink, Images, Search, Star } from 'lucide-react'
import { IconButton } from '../../components/ui.tsx'
import { errorText } from '../../lib/api.ts'
import { openWindow } from '../../lib/inside.ts'
import { copyItem, offer, type Item } from '../../lib/menu.ts'
import { findAiring, seasonAt, seasonShows, type Airing } from '../../lib/releases.ts'
import { relative, useNow } from '../../lib/time.ts'
import { showGoesOn, useWired } from '../../state/wires.ts'
import { toast } from '../../state/ui.ts'
import { dropWatched, needWatchlist, setWatched, useWatchlist } from '../../state/watchlist.ts'
import type { BlockProps } from '../registry.ts'
import './season.css'

const KINDS: Record<string, [string, (s: Airing) => boolean]> = { all: ['Everything', () => true], new: ['New series', s => !s.going && /^(TV|ONA|TV_SHORT)$/.test(s.format)], going: ['Still running', s => s.going], films: ['Films', s => s.format === 'MOVIE'], other: ['Specials', s => /^(OVA|SPECIAL|MUSIC)$/.test(s.format)] }
const SORTS: Record<string, [string, (a: Airing, b: Airing) => number]> = { popular: ['Most watched', (a, b) => b.fans - a.fans], score: ['Best rated', (a, b) => b.score - a.score || b.fans - a.fans], next: ['Next episode', (a, b) => (a.next?.at ?? Infinity) - (b.next?.at ?? Infinity) || b.fans - a.fans], name: ['By name', (a, b) => a.title.localeCompare(b.title)] }
const FORMATS: Record<string, string> = { TV: 'Series', TV_SHORT: 'Short series', MOVIE: 'Film', SPECIAL: 'Special', OVA: 'OVA', ONA: 'Web series', MUSIC: 'Music' }
/** Under "Watching". `show` goes there. */
function follow(s: Airing, show: () => void) {
  setWatched(s, { state: 'watching' })
  toast(`“${s.title}” is on your watchlist.`, { label: 'Show', run: show })
}
export function Season({ block, config, setConfig }: BlockProps) {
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
  const word = q.trim(), [found, setFound] = useState<{ word: string; list: Airing[]; error: string } | null>(null)
  useEffect(() => {
    if (!word) return setFound(null)
    let here = true
    const t = setTimeout(() => { findAiring(word).then(list => { if (here) setFound({ word, list, error: '' }) }, e => { if (here) setFound({ word, list: [], error: errorText(e) }) }) }, 400)
    return () => { here = false; clearTimeout(t) }
  }, [word, again])
  // A search is over all anime, best match first: the season, the kind and the order don't apply to it.
  const kind = KINDS[config.kind] ? config.kind : 'all', sort = SORTS[config.sort] ? config.sort : 'popular', seasonList = state?.off === off ? state.list : null
  const hit = word && found?.word === word ? found : null, list = word ? hit?.list ?? null : seasonList, problem = word ? hit?.error : error
  const shown = useMemo(() => (word ? list : list?.filter(KINDS[kind][1]).sort(SORTS[sort][1])) ?? [], [list, kind, sort, word])
  const card = (s: Airing) => {
    const saved = watch[s.id], tracked = saved?.state === 'watching', planned = saved?.state === 'planned', finished = saved?.state === 'finished', toggle = () => (tracked ? dropWatched(saved) : follow(s, () => setConfig({ tab: 'watching' }))), where: Item[] = s.watch.map(w => ({ label: w.site, run: () => openWindow(w.url) }))
    return (
      <article key={s.id} className={tracked ? 'on' : finished ? 'done' : ''} onContextMenu={e => offer(e, [wired && { label: 'Show art of it', icon: Images, run: () => showGoesOn(block.id, s) }, { label: tracked ? 'Take off the watchlist' : 'Watch it', icon: Bell, run: toggle }, where.length > 0 && { label: 'Watch on', icon: ExternalLink, more: where }, { label: 'Open on AniList', icon: ExternalLink, run: () => openWindow(`https://anilist.co/anime/${s.id}`) }, copyItem('Copy the title', s.title)])}>
        <button type="button" className="cover" aria-pressed={tracked} aria-label={`${tracked ? 'Stop watching' : finished ? 'Finished, watch again:' : 'Watch'} ${s.title}`} title={tracked ? 'You’re watching this. Click to take it off your watchlist' : finished ? 'You’ve finished this. Click to watch it again' : 'Put it under Watching on your watchlist'} onClick={toggle}>
          {s.cover ? <img src={s.cover} alt="" loading="lazy" draggable={false} /> : <Clapperboard size={22} />}<span className="bell">{tracked ? <BellRing size={17} /> : finished ? <Check size={18} strokeWidth={3} /> : <Bell size={17} />}</span>{s.score > 0 && <span className="score"><Star size={11} fill="currentColor" />{(s.score / 10).toFixed(1)}</span>}</button>
        <div>{wired ? <button type="button" className="name" title={`Show art of ${s.title}`} onClick={() => void showGoesOn(block.id, s)}>{s.title}</button> : <b title={s.title}>{s.title}</b>}<small>{s.next ? <em>Ep. {s.next.episode} {relative(s.next.at, now)}</em> : s.state === 'finished' ? 'Finished' : s.starts || 'No date yet'}</small><small title={s.genres.join(', ')}>{[FORMATS[s.format], s.studio || s.genres[0], word && s.starts.slice(-4)].filter(Boolean).join(', ')}</small></div>
        <IconButton label={planned ? 'Take off the watchlist' : 'Plan it for later'} aria-pressed={planned} onClick={() => (planned ? dropWatched(saved) : setWatched(s, { state: 'planned' }))}><Bookmark size={16} fill={planned ? 'currentColor' : 'none'} /></IconButton>
      </article>)
  }
  return (
    <div className="season">
      <header><IconButton label="Season before" disabled={!!word} onClick={() => setOff(off - 1)}><ChevronLeft size={18} /></IconButton><button type="button" className="which" title="Back to this season" disabled={!!word} onClick={() => setOff(0)}>{key[0] + season.name.slice(1).toLowerCase()} {season.year}</button><IconButton label="Season after" disabled={!!word} onClick={() => setOff(off + 1)}><ChevronRight size={18} /></IconButton>
        <span className="season-find"><Search size={14} /><input value={q} placeholder="Search all anime" aria-label="Search all anime" onChange={e => setQ(e.target.value)} /></span>
        <select aria-label="Show" disabled={!!word} value={kind} onChange={e => setConfig({ kind: e.target.value })}>{Object.entries(KINDS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <select aria-label="Order" disabled={!!word} value={sort} onChange={e => setConfig({ sort: e.target.value })}>{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></header>
      <div className="scroll">
        {problem && <p className="error" role="alert">{problem} <button type="button" className="link" onClick={() => setAgain(n => n + 1)}>Try again</button></p>}
        <div className="shows">{shown.map(card)}{!list && !problem && Array.from({ length: 12 }, (_, i) => <article key={i} className="ghost"><span className="cover" /></article>)}</div>
        {list && !problem && !shown.length && <p className="dim none">{word ? 'Nothing goes by that name.' : list.length ? 'None of these this season.' : 'Nothing is announced for this season yet.'}</p>}
        {!word && list && !state!.done && <p className="dim none">Loading more…</p>}
      </div>
    </div>
  )
}
