import type { Art } from '../../../shared/types.ts'
import { blockedText, isBlocked } from '../../../shared/blocked.ts'
import { AdultToggle } from '../components/AdultToggle.tsx'
import { ListInput, Segmented, Toggle } from '../components/ui.tsx'
import { address, useFeed } from '../lib/useFeed.ts'
import { useFollowValues, useLibrary } from '../state/library.ts'
import { allowOnPixiv, signInToPixiv, usePixivState } from '../state/pixiv.ts'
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
  const feed = useFeed<Art>(idle ? null : address('pixiv', { mode, ranking: mode === 'ranking' ? config.ranking : undefined, q, sensitive: config.sensitive, explicit: config.explicit, ai: config.ai }), keyOf)
  return (
    <ByArtist source="pixiv" artist={artist} onBack={() => setConfig({ artist: null })}><FeedShell feed={feed} tall empty={artist ? <NothingBy name={artist.name} /> : !idle ? <p>Nothing matches right now.</p> : mode === 'artists'
      ? <><p>You don’t follow any Pixiv artists yet.</p><button className="btn primary" onClick={() => useUI.setState({ panel: 'follows' })}>Follow artists</button></>
      : <p>Add a tag in the block settings to start watching it.</p>}>
      <ArtWall items={feed.items} size={config.size} scroller={feed.scroller} onEnd={feed.more} />
    </FeedShell></ByArtist>
  )
}

export function Settings({ config, setConfig }: BlockProps) {
  const { state, adult } = usePixivState()
  return <>
    <Segmented label="Show" value={config.mode} onChange={mode => setConfig({ mode, artist: null })} options={[['ranking', 'Ranking'], ['artists', 'Following'], ['tags', 'Tags']]} />
    {config.mode === 'ranking' && <label className="field"><span className="label">Ranking</span>
      <select value={config.ranking} onChange={e => setConfig({ ranking: e.target.value, artist: null })}>
        <option value="daily">Today</option><option value="weekly">This week</option><option value="monthly">This month</option><option value="rookie">Newcomers</option><option value="original">Original works</option>
      </select></label>}
    {config.mode === 'tags' && <ListInput label="Tags" items={config.tags} placeholder="バーチャルYouTuber" clean={r => { const v = r.replace(/[,#]/g, '').trim(); return isBlocked(v, true) ? { error: blockedText(v) } : v }} onChange={tags => setConfig({ tags, artist: null })} />}
    <div className="field"><span className="label">Image size</span><Segmented label="Image size" value={config.size} options={sizes} onChange={size => setConfig({ size })} /></div>
    <Toggle label="Show AI-generated works" on={!!config.ai} onChange={ai => setConfig({ ai })} />
    {state === 'checking' ? null : state === 'out' ? <div className="field"><span className="label">Sensitive and R-18 works</span><small>Pixiv only shows them to people who are signed in.</small>
      <div className="row"><button className="btn" onClick={signInToPixiv}>Sign in to Pixiv</button></div></div> : <>
      <Toggle label="Include sensitive works" hint="Swimwear and similar." on={!!config.sensitive} onChange={sensitive => setConfig({ sensitive })} />
      <AdultToggle label="Include R-18 works" hint="Adults only." yes="Yes, show R-18 works" on={!!config.explicit} onChange={explicit => setConfig({ explicit })} />
      {state === 'in' && !adult && config.explicit && <div className="field"><small>Your Pixiv account hides R-18 works. Allow them in Pixiv’s settings, and they appear here.</small>
        <div className="row"><button className="btn" onClick={allowOnPixiv}>Open Pixiv’s settings</button></div></div>}
    </>}
  </>
}
