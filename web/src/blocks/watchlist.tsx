/**
 * Anime Watchlist: what you plan, watch and have finished, which episode is out and when the next one airs, with friends' progress
 * next to yours, and every anime of a season (watchlist/Season.tsx). The list is the person's own (state/watchlist.ts), on shared boards too: everyone there sees theirs.
 */
import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Bookmark, Check, CheckCheck, Clapperboard, ExternalLink, Images, Plus, Search, Trash2, Undo2 } from 'lucide-react'
import type { Friend, Watched, WatchState } from '../../../shared/types.ts'
import { Avatar, IconButton, Segmented, spring, Toggle } from '../components/ui.tsx'
import { hinting } from '../components/Hint.tsx'
import { behind, goesOn, sections } from '../lib/airing.ts'
import { openWindow } from '../lib/inside.ts'
import { copyItem, offer, openMenu, type Item } from '../lib/menu.ts'
import { useShows, watchShows, type Show } from '../lib/releases.ts'
import { askToRemind, useReminded } from '../lib/reminders.ts'
import { relative, useNow } from '../lib/time.ts'
import { updateMe, useSession } from '../state/session.ts'
import { called, useSocial } from '../state/social.ts'
import { dropWatched, needWatchlist, setWatched, useWatchlist } from '../state/watchlist.ts'
import { showGoesOn, useWired } from '../state/wires.ts'
import type { BlockProps } from './registry.ts'
import { Add } from './watchlist/Add.tsx'
import { Mal } from './watchlist/Mal.tsx'
import { Season } from './watchlist/Season.tsx'
import './watchlist.css'

const TABS: [WatchState, string, typeof Check][] = [['watching', 'Watching', Clapperboard], ['planned', 'Planned', Bookmark], ['finished', 'Finished', Check]]
type Tab = WatchState | 'season'
export function View({ block, config, setConfig }: BlockProps) {
  const { items, friends, loaded } = useWatchlist(), { shows, error } = useShows(), people = useSocial(s => s.friends), [adding, setAdding] = useState(false), all = Object.values(items)
  // Up to 1.94.7, shared boards also had a page “together”.
  const at = config.tab ?? config.first, tab: Tab = at === 'season' || TABS.some(t => t[0] === at) ? at : 'watching'
  const wired = useWired(block.id, 'show')
  useEffect(needWatchlist, [])
  const list = all.filter(i => i.state === tab)
  const ids = tab === 'finished' || tab === 'season' ? '' : [...list].sort((a, b) => b.at - a.at).slice(0, 200).map(i => i.id).sort((a, b) => a - b).join()
  useEffect(() => watchShows(ids ? ids.split(',').map(Number) : []), [ids])
  // Looks through the open page only, and starts empty on the next one.
  const [q, setQ] = useState(''), word = q.trim().toLowerCase()
  useEffect(() => setQ(''), [tab])
  const found = word ? list.filter(i => [i.title, ...(shows[i.id]?.names ?? [])].some(n => n.toLowerCase().includes(word))) : list
  const parts = useMemo(() => sections(tab === 'season' ? 'watching' : tab, found, shows), [tab, items, shows, word])
  if (!loaded) return null
  const count = (n: number) => <small>{n || ''}</small>
  const tabs = <Segmented<Tab> label={`List ${config.tab ?? ''}`} value={tab} onChange={tab => { setAdding(false); setConfig({ tab }) }} options={[...TABS.map(([s, l]) => [s, <>{l}{count(all.filter(i => i.state === s).length)}</>] as [Tab, React.ReactNode]), ['season', 'Season']]} />
  const add = tab === 'season' || !(adding || !all.length) ? null
    : <Add to={TABS.find(t => t[0] === tab)![1]} have={all} onAdd={s => { setAdding(true); setWatched(s, { state: tab }) }} onDrop={id => dropWatched(items[id])} onDone={all.length ? () => setAdding(false) : undefined} />
  if (add) return <div className="watch-page">{tabs}{add}</div>
  if (tab === 'season') return <div className="watch-page">{tabs}<Season block={block} config={config} setConfig={setConfig} /></div>
  return (
    <div className="watchlist">
      {tabs}
      {list.length > 0 && <span className="watch-find"><Search size={14} /><input value={q} placeholder="Search" aria-label={`Search ${tab}`} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape' && q) { e.stopPropagation(); setQ('') } }} /></span>}
      <div className="scroll">
        {error && tab !== 'finished' && list.length > 0 && <p className="error" role="status">{error}</p>}
        {parts.map(({ name, list }) => <section key={name}>{name && <h3>{name}</h3>}
          <AnimatePresence initial={false} mode="popLayout">{list.map(i => <Row key={i.id} i={i} art={wired ? show => void showGoesOn(block.id, show) : undefined} with={friends.filter(f => f.show === i.id).flatMap(f => { const u = people.find(p => p.id === f.user); return u ? [{ u, episode: f.episode, state: f.state }] : [] })} />)}</AnimatePresence></section>)}
        {!list.length && <p className="dim none">{{ watching: 'You’re not watching anything right now.', planned: 'Nothing planned. Add shows for later.', finished: 'What you finish shows up here.' }[tab as Exclude<Tab, 'season'>]}</p>}
        {list.length > 0 && !found.length && <p className="dim none">Nothing here goes by that name.</p>}
      </div>
      <button type="button" className="btn ghost more" onClick={() => setAdding(true)}><Plus size={16} />Add a show</button>
    </div>
  )
}

function Row({ i, art, with: others }: { i: Watched; art?: (show: { title: string; names?: string[] }) => void; with: { u: Friend; episode: number; state: WatchState }[] }) {
  const s = useShows(x => x.shows[i.id]) as Show | undefined, now = useNow(), [typing, setTyping] = useState(false)
  const total = i.total ?? s?.total ?? null, aired = s?.last?.episode ?? 0, end = total ?? Math.max(aired, i.episode, ...others.map(o => o.episode), 12), at = (n: number) => `${Math.min(100, (n / end) * 100)}%`
  const show = { id: i.id, title: s?.title ?? i.title, cover: s?.cover || i.cover, total }, left = behind(i, s), fresh = i.state === 'planned' && !i.episode, over = !!total && i.episode >= total
  const seen = (episode: number) => setWatched(show, { episode })
  const menu = (): Item[] => [...(art ? [{ label: 'Show art of it', icon: Images, run: () => art(s ?? i) }] : []), ...((s?.watch ?? []).length ? [{ label: 'Watch on', icon: ExternalLink, more: s!.watch.map(w => ({ label: w.site, run: () => openWindow(w.url) })) }] : []),
    ...(left > 0 && i.state !== 'finished' ? [{ label: `I’m caught up, episode ${aired}`, icon: CheckCheck, run: () => seen(aired) }] : []), ...(i.episode && i.state !== 'finished' ? [{ label: 'One episode back', icon: Undo2, run: () => seen(i.episode - 1) }] : []),
    ...TABS.filter(([t]) => t !== i.state).map(([t, l, icon]) => ({ label: t === 'finished' ? 'Mark as finished' : `Move to ${l.toLowerCase()}`, icon, run: () => setWatched(show, { state: t }) })),
    copyItem('Copy link', `https://anilist.co/anime/${i.id}`), { label: 'Take off the list', icon: Trash2, run: () => dropWatched(i) }]
  const out = s?.last?.at && left > 0 ? `${aired === total ? 'Last episode' : `Episode ${aired}`} came out ${relative(s.last.at, now).replace(/^(\d.*)$/, '$1 ago')}` : null
  // What's next comes first, also for someone who still has some to catch up on.
  const date = i.state === 'finished' || !s ? null : (s.next || !out ? goesOn(s, now) : null) ?? (i.state === 'watching' ? out : null)
  return (
    <motion.article layout transition={spring} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }} onContextMenu={e => offer(e as any, menu())}>
      <button type="button" className="cover" title="Options" aria-label={`Options for ${i.title}`} onClick={e => openMenu(e.currentTarget, menu())}>{i.cover ? <img src={i.cover} alt="" loading="lazy" draggable={false} /> : <Clapperboard size={18} />}</button>
      <div className="watch-info"><b title={i.title}>{i.title}</b>
        <small>{typing ? <form onSubmit={e => { e.preventDefault(); (e.currentTarget.elements[0] as HTMLInputElement).blur() }}><input type="number" autoFocus min={0} max={total ?? 9999} defaultValue={i.episode} aria-label="Last episode you’ve seen" onFocus={e => e.target.select()} onBlur={e => { setTyping(false); const n = Math.round(+e.target.value); if (Number.isFinite(n) && n !== i.episode) seen(n) }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setTyping(false) } }} /></form>
          : <button type="button" title="Set the episode" onClick={() => setTyping(true)}>{fresh ? (total ? `${total} episodes` : 'Not started') : `Episode ${i.episode}${total ? ` of ${total}` : ''}`}</button>}
          {i.state === 'watching' && left > 0 && <em title={out ?? undefined}>{left === 1 ? '1 to watch' : `${left} to watch`}</em>}</small>
        {date && <small className="when" title={date}>{date}</small>}
        {(i.state !== 'planned' || others.length > 0) && (() => {
          const bar = <div className="watch-bar" role="img" aria-label={`You: ${i.episode}`}>{aired > 0 && i.state !== 'finished' && <i className="aired" style={{ width: at(aired) }} />}<i className="mine" style={{ width: at(i.episode) }} /></div>
          return others.length ? <Friends others={others} end={end} mine={i.episode}>{bar}</Friends> : bar
        })()}
      </div>
      {i.state === 'watching' && <IconButton label="Take off the list" className="drop" onClick={() => dropWatched(i)}><Trash2 size={16} /></IconButton>}
      {i.state === 'watching' && left > 1 && <IconButton label={`I’m caught up, episode ${aired}`} className="caught" onClick={() => seen(aired)}><CheckCheck size={17} /></IconButton>}
      {i.state !== 'finished' && (over ? <IconButton label="Mark as finished" className="plus" onClick={() => setWatched(show, { state: 'finished' })}><Check size={16} /></IconButton>
        : <IconButton label={fresh ? 'Start watching' : `I’ve seen episode ${i.episode + 1}`} className="plus" onClick={() => (fresh ? setWatched(show, { state: 'watching' }) : seen(i.episode + 1))}>{fresh ? <Clapperboard size={16} /> : '+1'}</IconButton>)}
    </motion.article>
  )
}
/** A dot for each friend above the bar, in a column for their episode. Long shows have several episodes to a column. */
function Friends({ others, end, mine, children }: { others: { u: Friend; episode: number; state: WatchState }[]; end: number; mine: number; children: React.ReactNode }) {
  const cols = Math.max(1, Math.min(end, end > 24 ? 12 : end)), col = (episode: number) => Math.min(cols, Math.round((episode / end) * cols))
  const spots = Array.from({ length: cols + 1 }, (_, k) => others.filter(o => col(o.episode) === k))
  const where = (o: (typeof others)[number]) => o.state === 'finished' ? 'Finished' : o.state === 'planned' && !o.episode ? 'Planned' : `Episode ${o.episode}`
  const said = (o: (typeof others)[number]) => `${called(o.u)}: ${where(o).toLowerCase()}`
  // The card over a column: where they are, then who. A shared column of a long show says the range and each one’s episode.
  const card = (l: typeof others) => {
    const one = l.every(o => where(o) === where(l[0])), at = l.map(o => o.episode), from = Math.min(...at), to = Math.max(...at)
    return <div className="watch-who"><b>{one ? where(l[0]) : from === to ? `Episode ${from}` : `Episodes ${from} to ${to}`}<small>{l.length === 1 ? '1 friend' : `${l.length} friends`}</small></b>
      {[...l].sort((a, b) => b.episode - a.episode).slice(0, 8).map(o => <p key={o.u.id}><Avatar user={o.u} size={20} /><span>{called(o.u)}</span>{!one && <small>{where(o)}</small>}</p>)}
      {l.length > 8 && <small>{l.length - 8} more, click to see all</small>}</div>
  }
  // Every number fits under a season of up to 13, beyond that only the start, middle and end.
  const numbered = (k: number) => end <= 13 || k === 0 || k === cols || k === Math.round(cols / 2)
  return (
    <div className="watch-friends" style={{ '--cols': cols + 1 } as React.CSSProperties}>
      <div className="watch-cols">{spots.map((l, k) => l.length
        ? <button key={k} type="button" {...hinting(() => card(l))} aria-label={l.map(said).join(', ')} onClick={e => openMenu(e.currentTarget, l.map(o => ({ label: said(o) })))}>
          <span>{l.slice(0, l.length > 12 ? 10 : 12).map(o => <i key={o.u.id} style={{ '--h': o.u.hue } as React.CSSProperties} />)}</span>{l.length > 12 && <small>+{l.length - 10}</small>}</button>
        : <span key={k} />)}</div>
      {children}
      <div className="watch-cols numbers" aria-hidden>{spots.map((_, k) => <span key={k} className={k === col(mine) ? 'mine' : ''}>{numbered(k) && Math.round((k * end) / cols)}</span>)}</div>
    </div>
  )
}
export function Settings({ config, setConfig }: BlockProps) {
  const me = useSession(s => s.me!), reminded = useReminded()
  return <>
    <Mal />
    <Toggle label="Remind me when an episode airs" hint={`For what you’re watching and the first episode of what you planned. ${config.remind ? reminded : 'Without this, new episodes of what you’re watching only appear under the bell.'}`} on={!!config.remind} onChange={on => { if (on) askToRemind(); setConfig({ remind: on }) }} />
    <Toggle label="Show friends how far I am" hint="Only the episode number, and only for shows they have on their list too." on={me.progress} onChange={progress => void updateMe({ progress })} />
    <p className="dim">Under “Season”, click a show and it’s under “Watching”. The bookmark puts it under “Planned”.</p>
    <p className="dim">Each dot above the bar is a friend, at the episode they’re on. Click a dot for names. The lighter part is what has aired so far. Dates come from AniList and are for the first broadcast in Japan. Streaming sites may take a little longer.</p>
  </>
}
