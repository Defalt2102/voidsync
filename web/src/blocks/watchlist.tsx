/** Watchlist: what you plan, watch and have finished, with friends' progress next to yours. */
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Bookmark, Check, Clapperboard, Clock, ExternalLink, Plus, Trash2, Undo2 } from 'lucide-react'
import type { Friend, Watched, WatchState } from '../../../shared/types.ts'
import { Avatar, IconButton, Segmented, spring, Toggle } from '../components/ui.tsx'
import { openWindow } from '../lib/inside.ts'
import { offer, openMenu, type Item } from '../lib/menu.ts'
import { useShows, watchShows, type Show } from '../lib/releases.ts'
import { relative, useNow } from '../lib/time.ts'
import { track, useTracked } from '../lib/tracker.ts'
import { updateMe, useSession } from '../state/session.ts'
import { called, useSocial } from '../state/social.ts'
import { dropWatched, needWatchlist, setWatched, useWatchlist } from '../state/watchlist.ts'
import { Add } from './releases.tsx'
import type { BlockProps } from './registry.ts'
import './watchlist.css'

const TABS: [WatchState, string, typeof Check][] = [['watching', 'Watching', Clapperboard], ['planned', 'Planned', Bookmark], ['finished', 'Finished', Check]]
export function View({ config, setConfig }: BlockProps) {
  const { items, friends, loaded } = useWatchlist(), people = useSocial(s => s.friends), [adding, setAdding] = useState(false), all = Object.values(items), tab: WatchState = config.tab ?? 'watching'
  useEffect(needWatchlist, [])
  const list = all.filter(i => i.state === tab).sort((a, b) => b.at - a.at), ids = tab === 'finished' ? '' : list.map(i => i.id).slice(0, 100).sort((a, b) => a - b).join()
  useEffect(() => watchShows(ids ? ids.split(',').map(Number) : []), [ids])
  if (!loaded) return null
  if (adding || !all.length) return <div className="releases"><Add have={all} onAdd={s => setWatched(s, { state: tab === 'finished' ? 'finished' : tab === 'watching' && s.last ? 'watching' : 'planned' })} onDrop={id => dropWatched(items[id])} onDone={all.length ? () => setAdding(false) : undefined} /></div>
  return (
    <div className="watchlist">
      <Segmented<WatchState> label={`List ${config.tab ?? ''}`} value={tab} onChange={tab => setConfig({ tab })} options={TABS.map(([s, l]) => [s, <>{l}<small>{all.filter(i => i.state === s).length || ''}</small></>])} />
      <div className="scroll">
        <AnimatePresence initial={false} mode="popLayout">{list.map(i => <Row key={i.id} i={i} with={friends.filter(f => f.show === i.id).flatMap(f => { const u = people.find(p => p.id === f.user); return u ? [{ u, episode: f.episode, state: f.state }] : [] })} />)}</AnimatePresence>
        {!list.length && <p className="dim none">{tab === 'watching' ? 'You’re not watching anything right now.' : tab === 'planned' ? 'Nothing planned. Add shows for later.' : 'What you finish shows up here.'}</p>}
      </div>
      <button type="button" className="btn ghost more" onClick={() => setAdding(true)}><Plus size={16} />Add a show</button>
    </div>
  )
}

function Row({ i, with: others }: { i: Watched; with: { u: Friend; episode: number; state: WatchState }[] }) {
  const s = useShows(x => x.shows[i.id]) as Show | undefined, now = useNow(), tracked = useTracked().split(',').includes(String(i.id)), [typing, setTyping] = useState(false)
  const total = i.total ?? s?.total ?? null, aired = s?.last?.episode ?? 0, end = total ?? Math.max(aired, i.episode, ...others.map(o => o.episode), 12), at = (n: number) => `${Math.min(100, (n / end) * 100)}%`
  const show = { id: i.id, title: s?.title ?? i.title, cover: s?.cover || i.cover, total }, behind = Math.max(0, aired - i.episode)
  const menu = (): Item[] => [...TABS.filter(([t]) => t !== i.state).map(([t, l, icon]) => ({ label: t === 'finished' ? 'Mark as finished' : `Move to ${l.toLowerCase()}`, icon, run: () => setWatched(show, { state: t }) })),
    ...(i.episode && i.state !== 'finished' ? [{ label: 'One episode back', icon: Undo2, run: () => setWatched(show, { episode: i.episode - 1 }) }] : []), ...(s && !tracked && s.state !== 'finished' ? [{ label: 'Put on the release tracker', icon: Clock, run: () => track(s) }] : []),
    ...((s?.watch ?? []).length ? [{ label: 'Watch on', icon: ExternalLink, more: s!.watch.map(w => ({ label: w.site, run: () => openWindow(w.url) })) }] : []), { label: 'Take off the list', icon: Trash2, run: () => dropWatched(i) }]
  return (
    <motion.article layout transition={spring} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }} onContextMenu={e => offer(e as any, menu())}>
      <button type="button" className="cover" aria-label={`Options for ${i.title}`} onClick={e => openMenu(e.currentTarget, menu())}>{i.cover ? <img src={i.cover} alt="" loading="lazy" draggable={false} /> : <Clapperboard size={18} />}</button>
      <div className="watch-info"><b title={i.title}>{i.title}</b>
        <small>{typing ? <form onSubmit={e => { e.preventDefault(); (e.currentTarget.elements[0] as HTMLInputElement).blur() }}><input type="number" autoFocus min={0} max={total ?? 9999} defaultValue={i.episode} aria-label="Last episode you’ve seen" onFocus={e => e.target.select()} onBlur={e => { setTyping(false); const n = Math.round(+e.target.value); if (Number.isFinite(n) && n !== i.episode) setWatched(show, { episode: n }) }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setTyping(false) } }} /></form>
          : <button type="button" title="Set the episode" onClick={() => setTyping(true)}>{i.state === 'planned' && !i.episode ? (total ? `${total} episodes` : 'Not started') : `Episode ${i.episode}${total ? ` of ${total}` : ''}`}</button>}
          {i.state !== 'finished' && (i.state === 'watching' && behind > 0 ? <em>{behind === 1 ? '1 to watch' : `${behind} to watch`}</em> : s?.next ? <span>next {relative(s.next.at, now)}</span> : s?.state === 'soon' && s.starts ? <span>starts {s.starts}</span> : null)}</small>
        {(i.state !== 'planned' || others.length > 0) && <div className={`watch-bar ${others.length ? 'shared' : ''}`} role="img" aria-label={`You: ${i.episode}${others.map(o => `, ${called(o.u)}: ${o.episode}`).join('')}`}>
          {aired > 0 && i.state !== 'finished' && <i className="aired" style={{ width: at(aired) }} />}<i className="mine" style={{ width: at(i.episode) }} />
          {others.map(o => <span key={o.u.id} style={{ left: at(o.episode) }} title={`${called(o.u)}: ${o.state === 'finished' ? 'finished' : o.state === 'planned' && !o.episode ? 'planned' : `episode ${o.episode}`}`}><Avatar user={o.u} size={20} /></span>)}</div>}
      </div>
      {i.state !== 'finished' && <IconButton label={i.state === 'planned' && !i.episode ? 'Start watching' : `I’ve seen episode ${i.episode + 1}`} className="plus" disabled={!!total && i.episode >= total} onClick={() => setWatched(show, i.state === 'planned' && !i.episode ? { state: 'watching' } : { episode: i.episode + 1 })}>{i.state === 'planned' && !i.episode ? <Clapperboard size={16} /> : '+1'}</IconButton>}
    </motion.article>
  )
}
export function Settings() {
  const me = useSession(s => s.me!)
  return <>
    <Toggle label="Show friends how far I am" hint="Only the episode number, and only for shows they have on their list too." on={me.progress} onChange={progress => void updateMe({ progress })} />
    <p className="dim">Friends’ pictures on the bar show how far they are. The lighter part is what has aired so far. Shows come from AniList.</p>
  </>
}
