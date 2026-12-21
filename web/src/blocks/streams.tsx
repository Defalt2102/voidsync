import type { Stream } from '../../../shared/types.ts'
import { Segmented } from '../components/ui.tsx'
import { compact, relative, useNow } from '../lib/time.ts'
import { address, useFeed } from '../lib/useFeed.ts'
import { playVideo } from '../state/board.ts'
import { useFollowValues, useLibrary } from '../state/library.ts'
import { useSession } from '../state/session.ts'
import { useUI } from '../state/ui.ts'
import { FeedShell } from './FeedShell.tsx'
import type { BlockProps } from './registry.ts'
import './streams.css'

/** Shown without a Holodex key, when there is no way to ask who is live. */
const POPULAR = ['UC1DCedRgGHBdm81E1llLhOQ', 'UCCzUftO8KOVkV4wQG1vkUvg', 'UC5CwaMl1eIgY8h02uZw7u8A', 'UCL_qhgtOy0dy1Agp8vkySQg', 'UCgmPnx-EEeOrZSg5Tiw7ZRQ', 'UCmbs8T6MWqUHP1tIQvSgKrg', 'UC8rcEBzJSleTkf_-agPM20g', 'UCdn5BQ06XqgXoAxIhbqw5Rg']
const keyOf = (s: Stream) => s.channelId + s.id
const groups = [['live', 'Live now'], ['upcoming', 'Upcoming'], ['video', 'Latest videos']] as const

export function View({ config }: BlockProps) {
  const follows = useFollowValues('youtube'), loaded = useLibrary(s => s.loaded)
  const { holodex, demo } = useSession(s => s.features)
  const following = config.mode === 'following'
  const channels = following ? follows.split(',').filter(Boolean).slice(-60) : holodex || demo ? [] : POPULAR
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
              <button key={keyOf(s)} onClick={() => playVideo(`https://www.youtube.com/watch?v=${s.id}`)} title="Play in your video block">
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
  const { holodex, demo } = useSession(s => s.features)
  return <>
    <Segmented label="Show" value={config.mode} onChange={mode => setConfig({ mode })} options={[['all', 'Everyone'], ['following', 'Following']]} />
    {config.mode === 'all' && (holodex || demo) && <label className="field"><span className="label">Agency</span>
      <select value={config.org} onChange={e => setConfig({ org: e.target.value })}><option value="">All VTubers</option>{['Hololive', 'Nijisanji', 'VSpo', 'Phase Connect', 'Independents'].map(o => <option key={o}>{o}</option>)}</select></label>}
    {!holodex && !demo && <p className="dim">This server has no Holodex key, so only recent videos are shown. A free key adds live and upcoming streams.</p>}
  </>
}
