/** Anime you follow: which episode is new, and when the next one airs. */
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, Clapperboard, ExternalLink, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { IconButton, spring, Toggle } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { useCompanion } from '../lib/companion.ts'
import { openWindow } from '../lib/inside.ts'
import { copyItem, offer, openMenu, type Item } from '../lib/menu.ts'
import { popularShows, searchShows, useShows, watchShows, type Pick, type Show } from '../lib/releases.ts'
import { canRemind, readyToRemind } from '../lib/reminders.ts'
import { relative, useNow } from '../lib/time.ts'
import { deskId } from '../state/desks.ts'
import type { BlockProps } from './registry.ts'
import './releases.css'

const MAX = 100, WEEK = 7 * 86_400_000
const day = (t: number, now: number) => {
  const d = new Date(t), days = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000), time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return `${!days ? 'Today' : days === 1 ? 'Tomorrow' : days > 0 && days < 7 ? d.toLocaleDateString('en', { weekday: 'long' }) : d.toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ${time}`
}
type Seen = Record<number, number>

export function View({ config, setConfig }: BlockProps) {
  const picks: Pick[] = Array.isArray(config.shows) ? config.shows : [], seen: Seen = config.seen ?? {}, { shows, error } = useShows(), now = useNow(), [adding, setAdding] = useState(false)
  const ids = picks.map(p => p.id).join()
  useEffect(() => watchShows(ids ? ids.split(',').map(Number) : []), [ids])
  const all = picks.map(p => ({ p, s: shows[p.id] as Show | undefined }))
  /** How many episodes are out that weren't ticked off. Someone who never ticked anything sees those of this week. */
  const waiting = ({ p, s }: (typeof all)[number]) => (!s?.last ? 0 : seen[p.id] !== undefined ? Math.max(0, s.last.episode - seen[p.id]) : s.last.at && now - s.last.at < WEEK ? 1 : 0)
  const out = all.filter(waiting).sort((a, b) => (b.s!.last!.at ?? 0) - (a.s!.last!.at ?? 0)), next = all.filter(x => x.s?.next && !waiting(x)).sort((a, b) => a.s!.next!.at - b.s!.next!.at), rest = all.filter(x => !out.includes(x) && !next.includes(x))
  const mark = (id: number, episode: number) => setConfig({ seen: { ...seen, [id]: episode } })
  const add = (s: Show) => { if (picks.length < MAX && !picks.some(p => p.id === s.id)) setConfig({ shows: [...picks, { id: s.id, title: s.title, cover: s.cover }], ...(s.last && { seen: { ...seen, [s.id]: s.last.at && now - s.last.at < WEEK ? s.last.episode - 1 : s.last.episode } }) }) }
  const drop = (id: number) => { const { [id]: _, ...left } = seen; setConfig({ shows: picks.filter(p => p.id !== id), seen: left }) }

  const row = (x: (typeof all)[number]) => {
    const { p, s } = x, n = waiting(x), last = s?.last
    const where: Item[] = (s?.watch ?? []).map(w => ({ label: w.site, icon: ExternalLink, run: () => openWindow(w.url) }))
    return (
      <motion.article key={p.id} layout="position" transition={spring} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onContextMenu={e => offer(e as any, [where.length > 0 && { label: 'Watch on', icon: ExternalLink, more: where }, !!last && !n && { label: 'Mark the last episode as not seen', icon: RotateCcw, run: () => mark(p.id, last.episode - 1) }, { label: 'Stop tracking', icon: Trash2, run: () => drop(p.id) }], [copyItem('Copy link', `https://anilist.co/anime/${p.id}`)])}>
        <button type="button" className="what" title={where.length ? 'Where to watch' : p.title} onClick={e => where.length && openMenu(e.currentTarget, where)}>
          {p.cover ? <img src={p.cover} alt="" loading="lazy" draggable={false} /> : <span className="no-cover"><Clapperboard size={18} /></span>}
          <span><b>{p.title}</b>
            {n > 0 ? <em>{n > 1 ? `${n} episodes to catch up on` : `Episode ${last!.episode}${last!.episode === s!.total ? ', the last one' : ''} is out`}</em> : s?.next ? <em className="calm">Episode {s.next.episode}{s.total ? ` of ${s.total}` : ''}</em> : null}
            <small>{!s ? (error ? 'No news from AniList' : 'Looking it up…') : n && last?.at ? relative(last.at, now).replace(/^(\d.*)$/, '$1 ago') : s.next ? `${day(s.next.at, now)}, ${relative(s.next.at, now)}` : s.state === 'finished' ? `Finished${s.total ? `, ${s.total} episodes` : ''}` : s.state === 'paused' ? 'On a break' : s.starts ? `Starts ${s.starts}` : 'No date yet'}</small></span></button>
        {n > 0 && <IconButton label={n > 1 ? 'I’m caught up' : 'I’ve seen it'} onClick={() => mark(p.id, last!.episode)}><Check size={17} /></IconButton>}
      </motion.article>)
  }
  return (
    <div className="releases">
      {(adding || !picks.length) && <Add have={picks} onAdd={add} onDrop={drop} onDone={picks.length ? () => setAdding(false) : undefined} />}
      {picks.length > 0 && !adding && <>
        <div className="scroll">
          {error && <p className="error" role="status">{error}</p>}
          {([['Out now', out], ['Coming up', next], ['Not airing', rest]] as const).map(([name, list]) => list.length > 0 && <section key={name}><h3>{name}</h3><AnimatePresence initial={false}>{list.map(row)}</AnimatePresence></section>)}
        </div>
        <button type="button" className="btn ghost more" onClick={() => setAdding(true)}><Plus size={16} />Add a show</button></>}
    </div>
  )
}

/** Finds shows on AniList. In an element with the class `releases`, for its looks. */
export function Add({ have, onAdd, onDrop, onDone }: { have: { id: number }[]; onAdd: (s: Show) => void; onDrop: (id: number) => void; onDone?: () => void }) {
  const [q, setQ] = useState(''), [list, setList] = useState<Show[] | null>(null), [error, setError] = useState('')
  useEffect(() => {
    let on = true
    const t = setTimeout(() => { (q.trim() ? searchShows(q.trim()) : popularShows()).then(l => { if (on) { setList(l); setError('') } }, e => { if (on) setError(errorText(e)) }) }, q.trim() ? 400 : 0)
    return () => { on = false; clearTimeout(t) }
  }, [q])
  return <>
    <div className="row find"><input autoFocus={!!onDone} value={q} placeholder="Search for an anime" aria-label="Search for an anime" onChange={e => setQ(e.target.value)} />{onDone && <IconButton label="Done" onClick={onDone}><X size={17} /></IconButton>}</div>
    <div className="scroll"><section><h3>{q.trim() ? 'Found' : 'Popular right now'}</h3>
      {error && <p className="error" role="alert">{error}</p>}
      {list && !list.length && <p className="dim none">Nothing goes by that name.</p>}
      {list?.map(s => { const on = have.some(p => p.id === s.id); return (
        <article key={s.id}><button type="button" className="what" aria-pressed={on} onClick={() => (on ? onDrop(s.id) : onAdd(s))}>
          {s.cover ? <img src={s.cover} alt="" loading="lazy" draggable={false} /> : <span className="no-cover"><Clapperboard size={18} /></span>}
          <span><b>{s.title}</b><small>{s.next ? `Episode ${s.next.episode} ${relative(s.next.at)}` : s.state === 'finished' ? 'Finished' : s.starts && s.state === 'soon' ? `Starts ${s.starts}` : 'No date yet'}</small></span>{on ? <Check size={18} /> : <Plus size={18} />}</button></article>) })}</section></div>
  </>
}

export function Settings({ block, config, setConfig }: BlockProps) {
  const version = useCompanion(s => s.version)
  return <>
    <Toggle label="Remind me when an episode airs" hint={canRemind(version) ? 'Your companion shows it, also while VoidSync is closed.' : 'The companion shows reminders, version 1.7 or newer.'} on={!!config.remind} onChange={on => { if (!on || readyToRemind()) setConfig({ remind: on }) }} />
    {deskId(block.board) && <p className="dim">Everyone on this shared board sees the same list. An episode ticked off by one is ticked off for all.</p>}
    <p className="dim">Dates come from AniList and are for the first broadcast in Japan. Streaming sites may take a little longer.</p>
  </>
}
