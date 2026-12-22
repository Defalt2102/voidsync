/** What the Danbooru and the Gelbooru block have in common: followed, popular or chosen tags on a wall, and the settings for it. */
import type { ReactNode } from 'react'
import type { Art } from '../../../shared/types.ts'
import { blockedIn, blockedText, isBlocked } from '../../../shared/blocked.ts'
import { AdultToggle } from '../components/AdultToggle.tsx'
import { ListInput, Segmented, Toggle } from '../components/ui.tsx'
import { suggest } from '../lib/tags.ts'
import { address, useFeed, type Feed } from '../lib/useFeed.ts'
import { useFollowValues, useLibrary } from '../state/library.ts'
import { useUI } from '../state/ui.ts'
import { ByArtist, NothingBy } from './ByArtist.tsx'
import { sizes } from './ArtWall.tsx'
import { FeedShell } from './FeedShell.tsx'
import type { BlockProps } from './registry.ts'

type Site = 'danbooru' | 'gelbooru'
const MAX = 40
const keyOf = (a: Art) => a.key
export function BooruWall({ site, config, setConfig, children }: Pick<BlockProps, 'config' | 'setConfig'> & { site: Site; children: (feed: Feed<Art>) => ReactNode }) {
  const follows = useFollowValues(site), loaded = useLibrary(s => s.loaded)
  const following = config.mode === 'following', trend = config.mode === 'trending' && !config.artist ? config.trend ?? 'now' : undefined
  const { artist } = config
  const tags = artist ? [artist.key] : following ? follows.split(',').filter(Boolean).slice(-MAX) : config.tags
  const feed = useFeed<Art>(!artist && following && (!loaded || !tags.length) ? null : address(site, { trend, q: trend ? [] : tags, hide: config.hide, sensitive: config.sensitive, explicit: config.explicit, ...(site === 'gelbooru' && { all: config.all }) }), keyOf, false, !!trend)
  return (
    <ByArtist source={site} artist={artist} onBack={() => setConfig({ artist: null })}><FeedShell feed={feed} tall empty={artist ? <NothingBy name={artist.name} /> : following && !tags.length
      ? <><p>You don’t follow any tags yet.</p><button className="btn primary" onClick={() => useUI.setState({ panel: 'follows' })}>Follow artists and tags</button></>
      : trend ? <p>Nothing here with these settings. Remove a hidden tag, or include more ratings.</p>
      : <p>Nothing matches. Remove a hidden tag or try another one in the block settings.</p>}>
      {children(feed)}
    </FeedShell></ByArtist>
  )
}

/** A search as it's stored, for every block that takes tags from these sites. */
export const cleanTag = (raw: string) => {
  const parts = raw.trim().toLowerCase().split(/\s+/)
  const bad = blockedIn(raw.trim()) ?? (isBlocked(raw) ? raw.trim() : undefined)
  return bad ? { error: blockedText(bad) } : parts.length > 12 ? { error: 'Up to 12 tags per entry. Write spaces inside a tag as underscores.' } : parts.join(' ')
}
const pretty = (t: string) => t.replace(/ /g, ' + ').replace(/_/g, ' ')
export function BooruSettings({ site, config, setConfig, now, hint, children }: Pick<BlockProps, 'config' | 'setConfig'> & { site: Site; /** What the shortest time is called. */ now: string; hint: string; /** Switches only this site has. */ children?: ReactNode }) {
  const { tags: suggestTags, search } = suggest[site]
  return <>
    <Segmented label="Show" value={config.mode} onChange={mode => setConfig({ mode, artist: null })} options={[['following', 'Following'], ['trending', 'Trending'], ['tags', 'Chosen tags']]} />
    {config.mode === 'trending' && <div className="field"><span className="label">Popular</span><Segmented label="Popular" value={config.trend ?? 'now'} onChange={trend => setConfig({ trend, artist: null })} options={[['now', now], ['week', 'This week'], ['month', 'This month']]} /></div>}
    {config.mode === 'tags' && <ListInput label="Tags" items={config.tags} display={pretty} placeholder="hatsune_miku" hint={hint} suggest={search} clean={cleanTag} onChange={tags => setConfig({ tags, artist: null })} />}
    <ListInput label="Hide posts with" items={config.hide} display={pretty} placeholder="spider" suggest={suggestTags} clean={r => r.trim().toLowerCase().replace(/\s+/g, '_')} onChange={hide => setConfig({ hide })} />
    <div className="field"><span className="label">Image size</span><Segmented label="Image size" value={config.size} options={sizes} onChange={size => setConfig({ size })} /></div>
    <Toggle label="Include sensitive posts" hint="Swimwear and similar." on={!!config.sensitive} onChange={sensitive => setConfig({ sensitive })} />
    <AdultToggle label="Include explicit posts" hint="Questionable and explicit ratings. Adults only." yes="Yes, show explicit posts" on={!!config.explicit} onChange={explicit => setConfig({ explicit })} />
    {children}
  </>
}
