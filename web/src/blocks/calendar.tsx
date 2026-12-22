/** Streams that are coming up on your channels, day by day in your own time zone. */
import { useMemo } from 'react'
import { Bell, CalendarDays, Play } from 'lucide-react'
import type { Stream } from '../../../shared/types.ts'
import { IconButton, Segmented, Toggle } from '../components/ui.tsx'
import type { Link } from '../lib/channels.ts'
import { copyItem, offer, shareItem, windowItem } from '../lib/menu.ts'
import { AHEAD, canRemind, readyToRemind } from '../lib/reminders.ts'
import { useCompanion } from '../lib/companion.ts'
import { relative, useNow } from '../lib/time.ts'
import { address, useFeed } from '../lib/useFeed.ts'
import { playVideo, useBoard } from '../state/board.ts'
import { useHolodex } from '../state/keys.ts'
import { useFollowValues, useLibrary } from '../state/library.ts'
import { useUI } from '../state/ui.ts'
import { FeedShell } from './FeedShell.tsx'
import type { BlockProps } from './registry.ts'
import './calendar.css'

const keyOf = (s: Stream) => s.url
const midnight = (t: number, days = 0) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days); return d.getTime() }
const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
type Marks = Record<string, { at: number; title: string }>

/** YouTube channels from every streams block, and followed ones. The others don't announce their streams. */
function useChannels() {
  const follows = useFollowValues('youtube')
  const listed = useBoard(s => [...Object.values(s.blocks), ...Object.values(s.elsewhere)].filter(b => b.type === 'streams').flatMap(b => ((b.config.links ?? []) as Link[]).map(l => l.key ?? '')).filter(k => k.startsWith('UC')).sort().join())
  return useMemo(() => [...new Set([...follows.split(','), ...listed.split(',')].filter(Boolean))].slice(0, 60), [follows, listed])
}
export function View({ config, setConfig }: BlockProps) {
  const channels = useChannels(), loaded = useLibrary(s => s.loaded), holodex = useHolodex(), now = useNow(), everyone = !!config.everyone && holodex
  const feed = useFeed<Stream>(!loaded || (!channels.length && !everyone) ? null : address('streams', { channels, everyone, org: everyone ? config.org : '', week: true }), keyOf, true)
  const live = feed.items.filter(s => s.status === 'live'), next = feed.items.filter(s => s.status === 'upcoming' && Date.parse(s.start) > now - 3600_000).sort((a, b) => a.start.localeCompare(b.start))
  const days = Array.from({ length: 7 }, (_, i) => { const from = midnight(now, i), to = midnight(now, i + 1); return { from, list: next.filter(s => { const t = Date.parse(s.start); return (t >= from || !i) && t < to }) } })
  const later = next.filter(s => Date.parse(s.start) >= midnight(now, 7)), marks: Marks = config.remind ?? {}
  function mark(s: Stream) {
    // Those that are over are cleared on the way.
    const rest = Object.fromEntries(Object.entries(marks).filter(([url, m]) => url !== s.url && m.at > Date.now() - 86_400_000))
    if (marks[s.url]) return setConfig({ remind: rest })
    if (readyToRemind()) setConfig({ remind: { ...rest, [s.url]: { at: Date.parse(s.start), title: `${s.channel}: ${s.title}`.slice(0, 200) } } })
  }
  const Row = (s: Stream) => {
    const at = Date.parse(s.start), on = !!marks[s.url]
    return (
      <article key={s.url} className={on ? 'on' : ''} onContextMenu={e => offer(e, [{ label: s.status === 'live' ? 'Play' : 'Open the waiting room', icon: Play, run: () => playVideo(s.url) }, s.status !== 'live' && { label: on ? 'Don’t remind me' : 'Remind me', icon: Bell, run: () => mark(s) }, shareItem({ body: `${s.title}\n${s.url}` })], [copyItem('Copy link', s.url), windowItem(s.url)])}>
        <button type="button" title={s.title} onClick={() => playVideo(s.url)}><time>{s.status === 'live' ? 'Live' : clock(at)}</time><span><b>{s.channel}</b>{s.title}<small>{s.status === 'live' ? (s.start ? `Since ${relative(s.start, now)}` : '') : at < now ? 'Starting soon' : relative(at, now)}</small></span></button>
        {s.status !== 'live' && <IconButton label={on ? 'Don’t remind me' : 'Remind me'} aria-pressed={on} onClick={() => mark(s)}><Bell size={15} fill={on ? 'currentColor' : 'none'} /></IconButton>}
      </article>
    )
  }
  return (
    <div className="calendar"><FeedShell feed={feed} empty={!channels.length && !everyone
      ? <><CalendarDays size={26} /><p>Follow YouTube channels, or add them to a streams block. What they plan shows up here.</p><button className="btn primary" onClick={() => useUI.setState({ panel: 'follows' })}>Follow channels</button></>
      : <p>Nothing is planned.</p>}>
      {live.length > 0 && <section className="live"><h3>Live now</h3>{live.map(Row)}</section>}
      <div className="week">{days.map((d, i) => <section key={d.from} className={d.list.length ? '' : 'none'}><h3>{i ? new Date(d.from).toLocaleDateString('en', { weekday: 'short' }) : 'Today'}<span>{new Date(d.from).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</span></h3>{d.list.map(Row)}</section>)}</div>
      {later.length > 0 && <section><h3>Later</h3>{later.map(s => <div key={s.url}><small className="dim day">{new Date(s.start).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })}</small>{Row(s)}</div>)}</section>}
      {!live.length && !next.length && <div className="state"><p>Nothing is planned right now.</p><p className="dim">New dates show up by themselves.</p></div>}
      <p className="zone">Times are in {Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ')}.</p>
    </FeedShell></div>
  )
}
export function Settings({ block, config, setConfig }: BlockProps) {
  const holodex = useHolodex(), version = useCompanion(s => s.version)
  return <>
    <p className="dim">Shows the YouTube channels you follow and those in your streams blocks. Twitch and Kick don’t announce streams in a way VoidSync can read.</p>
    <div className="field"><span className="label">Remind me before</span><Segmented label={`Ahead ${block.id}`} value={String(config.ahead ?? '10')} onChange={ahead => setConfig({ ahead })} options={AHEAD.map(([v, l]): [string, string] => [v, v === '0' ? 'On time' : l.replace(' minutes', ' min')])} />
      <small>{canRemind(version) ? 'Your companion shows the reminder, also while VoidSync is closed.' : 'Reminders are shown by the companion, version 1.7 or newer.'}</small></div>
    {holodex ? <><Toggle label="Every VTuber" hint="Next to your own channels, from Holodex." on={!!config.everyone} onChange={everyone => setConfig({ everyone })} />
      {config.everyone && <label className="field"><span className="label">Agency</span><select value={config.org ?? ''} onChange={e => setConfig({ org: e.target.value })}><option value="">All VTubers</option>{['Hololive', 'Nijisanji', 'VSpo', 'Phase Connect', 'Independents'].map(o => <option key={o}>{o}</option>)}</select></label>}</>
      : <p className="dim">Without a Holodex key, only the next stream of each channel is known. With one, added under Connections in your settings, you see everything they have planned.</p>}
  </>
}
