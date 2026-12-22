import type { Art } from '../../../shared/types.ts'
import { AdultToggle } from '../components/AdultToggle.tsx'
import { ListInput, Segmented, Toggle } from '../components/ui.tsx'
import { suggestSearch, suggestTags } from '../lib/tags.ts'
import { address, useFeed } from '../lib/useFeed.ts'
import { useFollowValues, useLibrary } from '../state/library.ts'
import { useUI } from '../state/ui.ts'
import { ByArtist, NothingBy } from './ByArtist.tsx'
import { ArtWall, sizes } from './ArtWall.tsx'
import { useWalled } from '../lib/remoteImage.ts'
import { FeedShell, NeedsCompanion } from './FeedShell.tsx'
import type { BlockProps } from './registry.ts'

const MAX = 40
const keyOf = (a: Art) => a.key
export function View({ config, setConfig }: BlockProps) {
  const follows = useFollowValues('danbooru'), loaded = useLibrary(s => s.loaded)
  const walled = useWalled(s => s['cdn.donmai.us'])
  const following = config.mode === 'following', trend = config.mode === 'trending' && !config.artist ? config.trend ?? 'now' : undefined
  const { artist } = config
  const tags = artist ? [artist.key] : following ? follows.split(',').filter(Boolean).slice(-MAX) : config.tags
  const feed = useFeed<Art>(!artist && following && (!loaded || !tags.length) ? null : address('danbooru', { trend, q: trend ? [] : tags, hide: config.hide, sensitive: config.sensitive, explicit: config.explicit }), keyOf, false, !!trend)
  // Rather than a wall of holes.
  if (walled) return <NeedsCompanion>Danbooru stopped showing its pictures inside other websites. With the VoidSync companion, they work.</NeedsCompanion>
  return (
    <ByArtist source="danbooru" artist={artist} onBack={() => setConfig({ artist: null })}><FeedShell feed={feed} tall empty={artist ? <NothingBy name={artist.name} /> : following && !tags.length
      ? <><p>You don’t follow any tags yet.</p><button className="btn primary" onClick={() => useUI.setState({ panel: 'follows' })}>Follow artists and tags</button></>
      : trend ? <p>Nothing here with these settings. Remove a hidden tag, or include more ratings.</p>
      : <p>Nothing matches. Remove a hidden tag or try another one in the block settings.</p>}>
      <ArtWall items={feed.items} size={config.size} scroller={feed.scroller} onEnd={feed.more} />
    </FeedShell></ByArtist>
  )
}

const cleanTag = (raw: string) => {
  const parts = raw.trim().toLowerCase().split(/\s+/)
  return parts.length > 12 ? { error: 'Up to 12 tags per entry. Write spaces inside a tag as underscores.' } : parts.join(' ')
}
const pretty = (t: string) => t.replace(/ /g, ' + ').replace(/_/g, ' ')
export function Settings({ config, setConfig }: BlockProps) {
  return <>
    <Segmented label="Show" value={config.mode} onChange={mode => setConfig({ mode, artist: null })} options={[['following', 'Following'], ['trending', 'Trending'], ['tags', 'Chosen tags']]} />
    {config.mode === 'trending' && <div className="field"><span className="label">Popular</span><Segmented label="Popular" value={config.trend ?? 'now'} onChange={trend => setConfig({ trend, artist: null })} options={[['now', 'Right now'], ['week', 'This week'], ['month', 'This month']]} /></div>}
    {config.mode === 'tags' && <ListInput label="Tags" items={config.tags} display={pretty} placeholder="hatsune_miku" hint="Put a space between tags to find posts with all of them. Free accounts can use two, Gold more." suggest={suggestSearch} clean={cleanTag} onChange={tags => setConfig({ tags, artist: null })} />}
    <ListInput label="Hide posts with" items={config.hide} display={pretty} placeholder="spider" suggest={suggestTags} clean={r => r.trim().toLowerCase().replace(/\s+/g, '_')} onChange={hide => setConfig({ hide })} />
    <div className="field"><span className="label">Image size</span><Segmented label="Image size" value={config.size} options={sizes} onChange={size => setConfig({ size })} /></div>
    <Toggle label="Include sensitive posts" hint="Swimwear and similar." on={!!config.sensitive} onChange={sensitive => setConfig({ sensitive })} />
    <AdultToggle label="Include explicit posts" hint="Questionable and explicit ratings. Adults only." yes="Yes, show explicit posts" on={!!config.explicit} onChange={explicit => setConfig({ explicit })} />
  </>
}
