/** What the Danbooru and the Gelbooru block have in common: followed, popular or chosen tags on a wall, and the settings for it. */
import type { ReactNode } from 'react'
import { Search } from 'lucide-react'
import type { Art } from '../../../shared/types.ts'
import { AdultToggle } from '../components/AdultToggle.tsx'
import { Chips, ListInput, Segmented, SuggestInput, Toggle } from '../components/ui.tsx'
import { suggest } from '../lib/tags.ts'
import { address, useFeed, type Feed } from '../lib/useFeed.ts'
import { useFollowValues, useLibrary } from '../state/library.ts'
import { toast, useUI } from '../state/ui.ts'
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
  const feed = useFeed<Art>(!artist && following && (!loaded || !tags.length) ? null : address(site, { trend, q: trend ? [] : tags, hide: config.hide, sensitive: config.sensitive, explicit: config.explicit }), keyOf, false, !!trend)
  const wall = (
    <ByArtist source={site} artist={artist} onBack={() => setConfig({ artist: null })}><FeedShell feed={feed} tall empty={artist ? <NothingBy {...artist} /> : following && !tags.length
      ? <><p>You don’t follow any tags yet.</p><button className="btn primary" onClick={() => useUI.setState({ panel: 'follows' })}>Follow artists and tags</button></>
      : trend ? <p>Nothing here with these settings. Remove a hidden tag, or include more ratings.</p>
      : <p>Nothing matches. Remove a hidden tag or try another one.</p>}>
      {children(feed)}
    </FeedShell></ByArtist>
  )
  const chosen = config.mode === 'tags' && !artist && config.tags.length > 0
  return <div className="booru">{chosen && <Chips items={config.tags} display={pretty} onChange={tags => setConfig({ tags })} />}<div>{wall}</div></div>
}
/** Searching for tags, in the block's header. What's entered joins the chosen tags, which are then shown. */
export function BooruSearch({ site, config, setConfig, hint, narrow }: Pick<BlockProps, 'config' | 'setConfig'> & { site: Site; hint: string; /** No room for the block's name beside it. */ narrow: boolean }) {
  const add = (raw: string) => {
    const tag = cleanTag(raw)
    if (typeof tag !== 'string') { toast(tag.error); return false }
    if (tag) setConfig({ mode: 'tags', artist: null, tags: config.tags.includes(tag) ? config.tags : [...config.tags, tag] })
    return true
  }
  return <div className={`booru-search ${narrow ? 'narrow' : ''}`}><Search size={15} /><SuggestInput label="Search tags" placeholder="Search tags" suggest={suggest[site].search} onAdd={add} /><small>{hint}</small></div>
}

const cleanTag = (raw: string) => {
  const parts = raw.trim().toLowerCase().split(/\s+/)
  return parts.length > 12 ? { error: 'Up to 12 tags per entry. Write spaces inside a tag as underscores.' } : parts.join(' ')
}
const pretty = (t: string) => t.replace(/ /g, ' + ').replace(/_/g, ' ')
export function BooruSettings({ site, config, setConfig, now }: Pick<BlockProps, 'config' | 'setConfig'> & { site: Site; /** What the shortest time is called. */ now: string }) {
  const { tags: suggestTags } = suggest[site]
  return <>
    <Segmented label="Show" value={config.mode} onChange={mode => setConfig({ mode, artist: null })} options={[['following', 'Following'], ['trending', 'Trending'], ['tags', 'Chosen tags']]} />
    {config.mode === 'trending' && <div className="field"><span className="label">Popular</span><Segmented label="Popular" value={config.trend ?? 'now'} onChange={trend => setConfig({ trend, artist: null })} options={[['now', now], ['week', 'This week'], ['month', 'This month']]} /></div>}
    <ListInput label="Hide posts with" items={config.hide} display={pretty} placeholder="spider" suggest={suggestTags} clean={r => r.trim().toLowerCase().replace(/\s+/g, '_')} onChange={hide => setConfig({ hide })} />
    <div className="field"><span className="label">Image size</span><Segmented label="Image size" value={config.size} options={sizes} onChange={size => setConfig({ size })} /></div>
    <Toggle label="Include sensitive posts" hint="Swimwear and similar." on={!!config.sensitive} onChange={sensitive => setConfig({ sensitive })} />
    <AdultToggle label="Include explicit posts" hint="Questionable and explicit ratings. Adults only." yes="Yes, show explicit posts" on={!!config.explicit} onChange={explicit => setConfig({ explicit })} />
  </>
}
