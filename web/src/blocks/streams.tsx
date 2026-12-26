/** Twitch and YouTube: who's live and what's new on the channels someone likes, and what they've planned (streams/Plan.tsx). */
import { useState, type FormEvent } from 'react'
import { ListVideo, Play, Plus, Trash2, X } from 'lucide-react'
import type { Stream } from '../../../shared/types.ts'
import { Segmented } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { readLink, type Link } from '../lib/channels.ts'
import { useCompanion } from '../lib/companion.ts'
import { dragLink } from '../lib/drag.ts'
import { NEEDS_COMPANION, onServer } from '../lib/feeds.ts'
import { copyItem, followItem, offer, shareItem, windowItem } from '../lib/menu.ts'
import { compact, relative, useNow } from '../lib/time.ts'
import { address, useFeed } from '../lib/useFeed.ts'
import { playVideo } from '../state/board.ts'
import { useFollowValues, useLibrary } from '../state/library.ts'
import { useHolodex } from '../state/keys.ts'
import { useUI } from '../state/ui.ts'
import { FeedShell } from './FeedShell.tsx'
import { Plan, PlanSettings } from './streams/Plan.tsx'
import type { BlockProps } from './registry.ts'
import './streams.css'

/** Shown for "VTubers" without a Holodex key, which would list all of them. */
const POPULAR = ['UC1DCedRgGHBdm81E1llLhOQ', 'UCCzUftO8KOVkV4wQG1vkUvg', 'UC5CwaMl1eIgY8h02uZw7u8A', 'UCL_qhgtOy0dy1Agp8vkySQg', 'UCgmPnx-EEeOrZSg5Tiw7ZRQ', 'UCmbs8T6MWqUHP1tIQvSgKrg', 'UC8rcEBzJSleTkf_-agPM20g', 'UCdn5BQ06XqgXoAxIhbqw5Rg']
const MAX = 60
const keyOf = (s: Stream) => s.url
const groups = [['live', 'Live now'], ['upcoming', 'Upcoming'], ['channel', 'Channels and links'], ['video', 'Latest videos']] as const
const sites: [RegExp, string][] = [[/youtu/, 'YouTube'], [/twitch\.tv/, 'Twitch'], [/kick\.com/, 'Kick'], [/vimeo/, 'Vimeo'], [/nico/, 'Niconico'], [/bilibili/, 'Bilibili']]
const siteOf = (url: string) => { const h = new URL(url).hostname; return sites.find(([r]) => r.test(h))?.[1] ?? h }
/** Everything in the list always has a row, whether or not its site can be asked right now. */
const row = (l: Link): Stream => {
  const video = l.url.match(/(?:[?&]v=|youtu\.be\/|\/(?:shorts|live|embed)\/)([\w-]{11})(?![\w-])/)?.[1]
  return { id: l.url, url: l.url, title: l.name, channel: siteOf(l.url), channelId: l.key ?? '', thumb: video && siteOf(l.url) === 'YouTube' ? `https://i.ytimg.com/vi/${video}/mqdefault.jpg` : '', status: 'channel', start: '' }
}

type Page = 'now' | 'planned'
export function View({ config, setConfig }: BlockProps) {
  const page: Page = (config.tab ?? config.first) === 'planned' ? 'planned' : 'now'
  return (
    <div className="stream-block">
      <Segmented<Page> label="Page" value={page} onChange={tab => setConfig({ tab })} options={[['now', 'Live and new'], ['planned', 'Planned']]} />
      {page === 'planned' ? <div className="stream-list"><Plan config={config} setConfig={setConfig} /></div> : <Now config={config} setConfig={setConfig} />}
    </div>
  )
}
function Now({ config, setConfig }: Pick<BlockProps, 'config' | 'setConfig'>) {
  const follows = useFollowValues('youtube'), loaded = useLibrary(s => s.loaded), version = useCompanion(s => s.version)
  const holodex = useHolodex(), now = useNow()
  const links: Link[] = config.links ?? [], mode = config.mode
  const all = mode !== 'mine' && mode !== 'following'
  const more = mode === 'following' ? follows.split(',').filter(Boolean) : all && !holodex ? POPULAR : []
  const channels = [...new Set([...links.flatMap(l => l.key ?? []), ...more])].slice(0, MAX)
  const everyone = all && holodex
  const feed = useFeed<Stream>((mode === 'following' && !loaded) || (!channels.length && !everyone) ? null : address('streams', { org: everyone ? config.org : '', everyone, channels }), keyOf, true)
  const missing = feed.error === NEEDS_COMPANION && !version && !onServer()
  const known = new Set(feed.items.flatMap(s => [s.channelId, s.url]))
  const items = [...feed.items, ...links.filter(l => !known.has(l.key ?? l.url)).map(row)]
  const own = new Map(links.map(l => [l.key ?? l.url, l]))
  // Links stay usable when their sites can't be asked.
  const shown = links.length ? { ...feed, items, loading: false, error: undefined } : { ...feed, items }
  return (
    <>
      <div className="stream-list"><FeedShell feed={shown} empty={mode === 'following' && !more.length
        ? <><p>You don’t follow any channels yet.</p><button className="btn primary" onClick={() => useUI.setState({ panel: 'follows' })}>Follow channels</button></>
        : all ? <p>Nobody is live and nothing is scheduled.</p>
        : <><ListVideo size={26} /><p>Add the channels you like below. Live streams and new videos show up here, and play with a click.</p><button className="btn" onClick={() => setConfig({ mode: 'all' })}>Show popular VTubers instead</button></>}>
        {links.length > 0 && missing ? <p className="notice">Seeing who’s live takes the VoidSync companion. <button className="link" onClick={() => useUI.setState({ guide: true })}>Set it up</button></p>
          : links.length > 0 && feed.error && <p className="notice">{feed.error}</p>}
        {groups.map(([status, name]) => {
          const list = items.filter(s => s.status === status)
          return list.length > 0 && (
            <section key={status} className={`streams ${status}`}>
              <h3>{name}<span>{list.length}</span></h3>
              {list.map(s => {
                const mine = own.get(s.channelId) ?? own.get(s.url)
                return (
                  <button key={keyOf(s)} onClick={() => playVideo(s.url)} title="Play it on this board" draggable onDragStart={e => dragLink(e, s.url, s.title)}
                    onContextMenu={e => offer(e, [{ label: 'Play', icon: Play, run: () => playVideo(s.url) }, shareItem({ body: `${s.title}\n${s.url}` }), s.channelId.startsWith('UC') && followItem('youtube', s.channelId, s.channel || s.title)],
                      [copyItem('Copy link', s.url), windowItem(s.url), mine && { label: `Take ${mine.name} off this list`, icon: Trash2, run: () => setConfig({ links: links.filter(l => l !== mine) }) }])}>
                    <span className="thumb">{s.thumb ? <img src={s.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.visibility = 'hidden' }} /> : <Play size={20} />}</span>
                    <span className="info"><b>{s.title}</b><span>{s.status !== 'channel' ? `${s.channel}${siteOf(s.url) === 'YouTube' ? '' : ` on ${siteOf(s.url)}`}` : siteOf(s.url)}</span>
                      <small>{status === 'live' ? <>{s.viewers ? `${compact(s.viewers)} watching` : 'Live'}{s.start && `, since ${relative(s.start, now)}`}</> : status === 'channel' ? /^(twitch|kick):/.test(s.channelId) && known.has(s.channelId) ? 'Not live right now' : '' : status === 'upcoming' && Date.parse(s.start) < now ? 'Starting soon' : relative(s.start, now)}</small></span>
                  </button>
                )
              })}
            </section>
          )
        })}
      </FeedShell></div>
      <Add links={links} onChange={links => setConfig({ links })} />
    </>
  )
}

function Add({ links, onChange }: { links: Link[]; onChange: (l: Link[]) => void }) {
  const [text, setText] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function add(e: FormEvent) {
    e.preventDefault()
    if (!text.trim() || busy) return
    setBusy(true); setError('')
    try {
      if (links.length >= MAX) throw new Error(`One block lists up to ${MAX} channels and links.`)
      const l = await readLink(text)
      if (links.some(x => (x.key ?? x.url) === (l.key ?? l.url))) throw new Error('This is already on the list.')
      onChange([...links, l]); setText('')
    } catch (e) {
      const m = errorText(e)
      setError(m === NEEDS_COMPANION ? 'Looking up a YouTube name takes the companion. A link with /channel/UC… works without it.' : m)
    } finally { setBusy(false) }
  }
  return <>
    {error && <p className="error stream-error" role="alert">{error}</p>}
    <form className="stream-add" onSubmit={e => void add(e)}>
      <input value={text} placeholder="Add a YouTube, Twitch or Kick link" aria-label="Add a channel or video link" autoComplete="off" spellCheck={false} onChange={e => { setText(e.target.value); setError('') }} />
      <button className="send" aria-label="Add" disabled={busy || !text.trim()}><Plus size={19} /></button>
    </form>
  </>
}

export function Settings({ config, setConfig }: BlockProps) {
  const holodex = useHolodex(), links: Link[] = config.links ?? []
  const mode = ['mine', 'following'].includes(config.mode) ? config.mode : 'all'
  return <>
    <div className="field"><span className="label">Show</span><Segmented label="Show" value={mode} onChange={mode => setConfig({ mode })} options={[['mine', 'My list'], ['following', 'Following'], ['all', 'VTubers']]} />
      <small>{mode === 'mine' ? 'Only what you add to this block.' : 'What you add to this block is shown as well.'}</small></div>
    {links.length > 0 && <div className="field"><span className="label">On this list</span>
      <ul className="chips">{links.map(l => <li key={l.key ?? l.url}>{l.name}{l.key && !l.key.startsWith('UC') ? ` (${siteOf(l.url)})` : ''}<button type="button" aria-label={`Remove ${l.name}`} onClick={() => setConfig({ links: links.filter(x => x !== l) })}><X size={13} /></button></li>)}</ul></div>}
    {mode === 'all' && holodex && <label className="field"><span className="label">Agency</span>
      <select value={config.org} onChange={e => setConfig({ org: e.target.value })}><option value="">All VTubers</option>{['Hololive', 'Nijisanji', 'VSpo', 'Phase Connect', 'Independents'].map(o => <option key={o}>{o}</option>)}</select></label>}
    {mode === 'all' && !holodex && <p className="dim">This shows a few popular channels. A free Holodex key, added under Connections in your settings, lists every VTuber who’s live.</p>}
    <PlanSettings config={config} setConfig={setConfig} />
  </>
}
