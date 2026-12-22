import type { Art } from '../../../shared/types.ts'
import { ListInput, Segmented, Toggle } from '../components/ui.tsx'
import { address, useFeed } from '../lib/useFeed.ts'
import { useFollowValues, useLibrary } from '../state/library.ts'
import { useUI } from '../state/ui.ts'
import { ByArtist, NothingBy } from './ByArtist.tsx'
import { ArtWall, sizes } from './ArtWall.tsx'
import { FeedShell } from './FeedShell.tsx'
import type { BlockProps } from './registry.ts'

const MAX = 25
const keyOf = (a: Art) => a.key
export function View({ config, setConfig }: BlockProps) {
  const follows = useFollowValues('pixiv'), loaded = useLibrary(s => s.loaded)
  const { artist } = config, mode = artist ? 'artists' : config.mode
  const q = artist ? [artist.key] : mode === 'artists' ? follows.split(',').filter(Boolean).slice(-MAX) : mode === 'tags' ? config.tags : []
  const idle = !artist && mode !== 'ranking' && (!q.length || (mode === 'artists' && !loaded))
  const feed = useFeed<Art>(idle ? null : address('pixiv', { mode, ranking: mode === 'ranking' ? config.ranking : undefined, q, sensitive: config.sensitive, ai: config.ai }), keyOf)
  return (
    <ByArtist source="pixiv" artist={artist} onBack={() => setConfig({ artist: null })}><FeedShell feed={feed} tall empty={artist ? <NothingBy name={artist.name} /> : !idle ? <p>Nothing matches right now.</p> : mode === 'artists'
      ? <><p>You don’t follow any Pixiv artists yet.</p><button className="btn primary" onClick={() => useUI.setState({ panel: 'follows' })}>Follow artists</button></>
      : <p>Add a tag in the block settings to start watching it.</p>}>
      <ArtWall items={feed.items} size={config.size} scroller={feed.scroller} onEnd={feed.more} />
    </FeedShell></ByArtist>
  )
}

export function Settings({ config, setConfig }: BlockProps) {
  return <>
    <Segmented label="Show" value={config.mode} onChange={mode => setConfig({ mode, artist: null })} options={[['ranking', 'Ranking'], ['artists', 'Following'], ['tags', 'Tags']]} />
    {config.mode === 'ranking' && <label className="field"><span className="label">Ranking</span>
      <select value={config.ranking} onChange={e => setConfig({ ranking: e.target.value, artist: null })}>
        <option value="daily">Today</option><option value="weekly">This week</option><option value="monthly">This month</option><option value="rookie">Newcomers</option><option value="original">Original works</option>
      </select></label>}
    {config.mode === 'tags' && <ListInput label="Tags" items={config.tags} placeholder="バーチャルYouTuber" clean={r => r.replace(/[,#]/g, '').trim()} onChange={tags => setConfig({ tags, artist: null })} />}
    <div className="field"><span className="label">Image size</span><Segmented label="Image size" value={config.size} options={sizes} onChange={size => setConfig({ size })} /></div>
    <Toggle label="Show AI-generated works" on={!!config.ai} onChange={ai => setConfig({ ai })} />
    <Toggle label="Include sensitive works" hint="R-18 works never appear." on={!!config.sensitive} onChange={sensitive => setConfig({ sensitive })} />
  </>
}
