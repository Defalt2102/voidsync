/**
 * Anime Watchlist: what you plan, watch and have finished, which episode is out and when the next one airs, with friends' progress
 * next to yours, and every anime of a season (watchlist/Season.tsx). The list is the person's own (state/watchlist.ts). On a shared board there are also the shows people there
 * watch together: those are in the block (`config.shows`), and everyone's progress stays their own.
 */
import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Bookmark, Check, CheckCheck, Clapperboard, ExternalLink, Images, Plus, Trash2, Undo2, UsersRound } from 'lucide-react'
import type { Friend, Watched, WatchState } from '../../../shared/types.ts'
import { Avatar, IconButton, Segmented, spring, Toggle } from '../components/ui.tsx'
import { behind, goesOn, sections } from '../lib/airing.ts'
import { openWindow } from '../lib/inside.ts'
import { copyItem, offer, openMenu, type Item } from '../lib/menu.ts'
import { useShows, watchShows, type Pick, type Show } from '../lib/releases.ts'
import { askToRemind, useReminded } from '../lib/reminders.ts'
import { relative, useNow } from '../lib/time.ts'
import { deskId } from '../state/desks.ts'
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
type Tab = WatchState | 'together' | 'season'
const MAX_TOGETHER = 100
export function View({ block, config, setConfig }: BlockProps) {
  const { items, friends, loaded } = useWatchlist(), { shows, error } = useShows(), people = useSocial(s => s.friends), [adding, setAdding] = useState(false), shared = !!deskId(block.board), all = Object.values(items)
  const together: Pick[] = shared && Array.isArray(config.shows) ? config.shows : [], at: Tab = config.tab ?? config.first ?? (shared ? 'together' : 'watching'), tab: Tab = at === 'together' && !shared ? 'watching' : at
  const wired = useWired(block.id, 'show')
  useEffect(needWatchlist, [])
  // Not on your own list yet: from where the board's old release tracker was, if there was one.
  const list = tab === 'together' ? together.map((p): Watched => items[p.id] ?? { id: p.id, title: p.title, cover: p.cover, total: null, state: 'watching', episode: Number(config.seen?.[p.id]) || 0, at: 0 }) : all.filter(i => i.state === tab)
  const ids = tab === 'finished' || tab === 'season' ? '' : [...list].sort((a, b) => b.at - a.at).slice(0, 200).map(i => i.id).sort((a, b) => a - b).join()
  useEffect(() => watchShows(ids ? ids.split(',').map(Number) : []), [ids])
  const parts = useMemo(() => sections(tab === 'together' || tab === 'season' ? 'watching' : tab, list, shows), [tab, items, shows, config.shows])
  if (!loaded) return null
  const drop = (id: number) => setConfig({ shows: together.filter(p => p.id !== id) })
  const count = (n: number) => <small>{n || ''}</small>
  const tabs = <Segmented<Tab> label={`List ${config.tab ?? ''}`} value={tab} onChange={tab => { setAdding(false); setConfig({ tab }) }} options={[...(shared ? [['together', <>Together{count(together.length)}</>] as [Tab, React.ReactNode]] : []), ...TABS.map(([s, l]) => [s, <>{l}{count(all.filter(i => i.state === s).length)}</>] as [Tab, React.ReactNode]), ['season', 'Season']]} />
  const add = tab === 'season' || !(adding || (!all.length && !shared)) ? null : tab === 'together'
    ? <Add to="everyone on this board" have={together} onAdd={s => { if (together.length < MAX_TOGETHER) setConfig({ shows: [...together, { id: s.id, title: s.title, cover: s.cover }] }) }} onDrop={drop} onDone={() => setAdding(false)} />
    : <Add to={TABS.find(t => t[0] === tab)![1]} have={all} onAdd={s => { setAdding(true); setWatched(s, { state: tab }) }} onDrop={id => dropWatched(items[id])} onDone={all.length || shared ? () => setAdding(false) : undefined} />
  if (add) return <div className="watch-page">{tabs}{add}</div>
  if (tab === 'season') return <div className="watch-page">{tabs}<Season block={block} config={config} setConfig={setConfig} /></div>
  return (
    <div className="watchlist">
      {tabs}
      <div className="scroll">
        {error && tab !== 'finished' && list.length > 0 && <p className="error" role="status">{error}</p>}
        {parts.map(({ name, list }) => <section key={name}>{name && <h3>{name}</h3>}
          <AnimatePresence initial={false} mode="popLayout">{list.map(i => <Row key={i.id} i={i} own={!!items[i.id]} art={wired ? show => void showGoesOn(block.id, show) : undefined} drop={tab === 'together' ? drop : undefined} with={friends.filter(f => f.show === i.id).flatMap(f => { const u = people.find(p => p.id === f.user); return u ? [{ u, episode: f.episode, state: f.state }] : [] })} />)}</AnimatePresence></section>)}
        {!list.length && <p className="dim none">{{ watching: 'You’re not watching anything right now.', planned: 'Nothing planned. Add shows for later.', finished: 'What you finish shows up here.', together: 'Nothing yet. Add shows you watch together, and everyone here sees them.' }[tab as Exclude<Tab, 'season'>]}</p>}
      </div>
      <button type="button" className="btn ghost more" onClick={() => setAdding(true)}><Plus size={16} />Add a show</button>
    </div>
  )
}

/** `drop` takes it off the board's list. `own` says whether it's on the person's own. */
function Row({ i, own, art, drop, with: others }: { i: Watched; own: boolean; art?: (show: { title: string; names?: string[] }) => void; drop?: (id: number) => void; with: { u: Friend; episode: number; state: WatchState }[] }) {
  const s = useShows(x => x.shows[i.id]) as Show | undefined, now = useNow(), [typing, setTyping] = useState(false)
  const total = i.total ?? s?.total ?? null, aired = s?.last?.episode ?? 0, end = total ?? Math.max(aired, i.episode, ...others.map(o => o.episode), 12), at = (n: number) => `${Math.min(100, (n / end) * 100)}%`
  const show = { id: i.id, title: s?.title ?? i.title, cover: s?.cover || i.cover, total }, left = behind(i, s), fresh = i.state === 'planned' && !i.episode, over = !!total && i.episode >= total
  const seen = (episode: number) => setWatched(show, { episode })
  const menu = (): Item[] => [...(art ? [{ label: 'Show art of it', icon: Images, run: () => art(s ?? i) }] : []), ...((s?.watch ?? []).length ? [{ label: 'Watch on', icon: ExternalLink, more: s!.watch.map(w => ({ label: w.site, run: () => openWindow(w.url) })) }] : []),
    ...(left > 0 && i.state !== 'finished' ? [{ label: `I’m caught up, episode ${aired}`, icon: CheckCheck, run: () => seen(aired) }] : []), ...(i.episode && i.state !== 'finished' ? [{ label: 'One episode back', icon: Undo2, run: () => seen(i.episode - 1) }] : []),
    ...TABS.filter(([t]) => t !== i.state || !own).map(([t, l, icon]) => ({ label: t === 'finished' ? 'Mark as finished' : `${own ? 'Move' : 'Add'} to ${own ? '' : 'my '}${l.toLowerCase()}`, icon, run: () => setWatched(show, { state: t }) })),
    copyItem('Copy link', `https://anilist.co/anime/${i.id}`), ...(own ? [{ label: drop ? 'Take off my own list' : 'Take off the list', icon: Trash2, run: () => dropWatched(i) }] : []), ...(drop ? [{ label: 'Take off for everyone here', icon: UsersRound, danger: true, run: () => drop(i.id) }] : [])]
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
        {(i.state !== 'planned' || others.length > 0) && <div className={`watch-bar ${others.length ? 'friends' : ''}`} role="img" aria-label={`You: ${i.episode}${others.map(o => `, ${called(o.u)}: ${o.episode}`).join('')}`}>
          {aired > 0 && i.state !== 'finished' && <i className="aired" style={{ width: at(aired) }} />}<i className="mine" style={{ width: at(i.episode) }} />
          {others.map(o => <span key={o.u.id} style={{ left: at(o.episode) }} title={`${called(o.u)}: ${o.state === 'finished' ? 'finished' : o.state === 'planned' && !o.episode ? 'planned' : `episode ${o.episode}`}`}><Avatar user={o.u} size={20} /></span>)}</div>}
      </div>
      {i.state === 'watching' && left > 1 && <IconButton label={`I’m caught up, episode ${aired}`} className="caught" onClick={() => seen(aired)}><CheckCheck size={17} /></IconButton>}
      {i.state !== 'finished' && (over ? <IconButton label="Mark as finished" className="plus" onClick={() => setWatched(show, { state: 'finished' })}><Check size={16} /></IconButton>
        : <IconButton label={fresh ? 'Start watching' : `I’ve seen episode ${i.episode + 1}`} className="plus" onClick={() => (fresh ? setWatched(show, { state: 'watching' }) : seen(i.episode + 1))}>{fresh ? <Clapperboard size={16} /> : '+1'}</IconButton>)}
    </motion.article>
  )
}
export function Settings({ block, config, setConfig }: BlockProps) {
  const me = useSession(s => s.me!), reminded = useReminded(), shared = !!deskId(block.board)
  return <>
    <Mal />
    <Toggle label="Remind me when an episode airs" hint={`For what you’re watching${shared ? ', what this board watches together' : ''} and the first episode of what you planned. ${config.remind ? reminded : 'Without this, new episodes of what you’re watching only appear under the bell.'}`} on={!!config.remind} onChange={on => { if (on) askToRemind(); setConfig({ remind: on }) }} />
    <Toggle label="Show friends how far I am" hint="Only the episode number, and only for shows they have on their list too." on={me.progress} onChange={progress => void updateMe({ progress })} />
    {shared && <p className="dim">Everyone on this board sees the shows under “Together”. The other lists and your progress are your own.</p>}
    <p className="dim">Under “Season”, click a show and it’s under “Watching”. The bookmark puts it under “Planned”.</p>
    <p className="dim">Friends’ pictures on the bar show how far they are. The lighter part is what has aired so far. Dates come from AniList and are for the first broadcast in Japan. Streaming sites may take a little longer.</p>
  </>
}
