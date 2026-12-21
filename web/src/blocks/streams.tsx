import type { Stream } from '../../../shared/types.ts'
import { Segmented } from '../components/ui.tsx'
import { Play } from 'lucide-react'
import { dragLink } from '../lib/drag.ts'
import { copyItem, followItem, offer, shareItem, windowItem } from '../lib/menu.ts'
import { compact, relative, useNow } from '../lib/time.ts'
import { address, useFeed } from '../lib/useFeed.ts'
import { playVideo } from '../state/board.ts'
import { useFollowValues, useLibrary } from '../state/library.ts'
import { useHolodex } from '../state/keys.ts'
import { useUI } from '../state/ui.ts'
import { FeedShell } from './FeedShell.tsx'
import type { BlockProps } from './registry.ts'
import './streams.css'

/** Shown without a Holodex key, when there is no way to ask who is live. */
const POPULAR = ['UC1DCedRgGHBdm81E1llLhOQ', 'UCCzUftO8KOVkV4wQG1vkUvg', 'UC5CwaMl1eIgY8h02uZw7u8A', 'UCL_qhgtOy0dy1Agp8vkySQg', 'UCgmPnx-EEeOrZSg5Tiw7ZRQ', 'UCmbs8T6MWqUHP1tIQvSgKrg', 'UC8rcEBzJSleTkf_-agPM20g', 'UCdn5BQ06XqgXoAxIhbqw5Rg']
const watchUrl = (s: Stream) => `https://www.youtube.com/watch?v=${s.id}`
const keyOf = (s: Stream) => s.channelId + s.id
const groups = [['live', 'Live now'], ['upcoming', 'Upcoming'], ['video', 'Latest videos']] as const

export function View({ config }: BlockProps) {
  const follows = useFollowValues('youtube'), loaded = useLibrary(s => s.loaded)
  const holodex = useHolodex()
  const following = config.mode === 'following'
  const channels = following ? follows.split(',').filter(Boolean).slice(-60) : holodex ? [] : POPULAR
  const feed = useFeed<Stream>(following && (!loaded || !channels.length) ? null : address('streams', { org: following ? '' : config.org, channels }), keyOf, true)
  const now = useNow()
  return (
    <FeedShell feed={feed} empty={following && !channels.length
      ? <><p>You don’t follow any channels yet.</p><button className="btn primary" onClick={() => useUI.setState({ panel: 'follows' })}>Follow channels</button></>
      : <p>Nobody is live and nothing is scheduled.</p>}>
      {groups.map(([status, name]) => {
        const list = feed.items.filter(s => s.status === status)
        return list.length > 0 && (
          <section key={status} className={`streams ${status}`}>
            <h3>{name}<span>{list.length}</span></h3>
            {list.map(s => (
              <button key={keyOf(s)} onClick={() => playVideo(watchUrl(s))} title="Play in your video block" draggable onDragStart={e => dragLink(e, watchUrl(s), s.title)}
                onContextMenu={e => offer(e, [{ label: 'Play', icon: Play, run: () => playVideo(watchUrl(s)) }, shareItem({ body: `${s.title}\n${watchUrl(s)}` }), followItem('youtube', s.channelId, s.channel)], [copyItem('Copy link', watchUrl(s)), windowItem(watchUrl(s))])}>
                <span className="thumb"><img src={s.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /></span>
                <span className="info"><b>{s.title}</b><span>{s.channel}</span>
                  <small>{status === 'live' ? <>{s.viewers ? `${compact(s.viewers)} watching, ` : ''}since {relative(s.start, now)}</> : status === 'upcoming' && Date.parse(s.start) < now ? 'Starting soon' : relative(s.start, now)}</small></span>
              </button>
            ))}
          </section>
        )
      })}
    </FeedShell>
  )
}

export function Settings({ config, setConfig }: BlockProps) {
  const holodex = useHolodex()
  return <>
    <Segmented label="Show" value={config.mode} onChange={mode => setConfig({ mode })} options={[['all', 'Everyone'], ['following', 'Following']]} />
    {config.mode === 'all' && holodex && <label className="field"><span className="label">Agency</span>
      <select value={config.org} onChange={e => setConfig({ org: e.target.value })}><option value="">All VTubers</option>{['Hololive', 'Nijisanji', 'VSpo', 'Phase Connect', 'Independents'].map(o => <option key={o}>{o}</option>)}</select></label>}
    {!holodex && <p className="dim">Only recent videos are shown. A free Holodex key, added in your profile, brings live and upcoming streams.</p>}
  </>
}
