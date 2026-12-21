import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Heart, Repeat2 } from 'lucide-react'
import type { Tweet, TweetPage } from '../../../shared/types.ts'
import { ListInput, Segmented } from '../components/ui.tsx'
import { compact, relative, useNow } from '../lib/time.ts'
import { address, useFeed } from '../lib/useFeed.ts'
import { useFollowValues, useLibrary } from '../state/library.ts'
import { useSession } from '../state/session.ts'
import { useUI } from '../state/ui.ts'
import { FeedShell } from './FeedShell.tsx'
import type { BlockProps } from './registry.ts'
import './twitter.css'

const keyOf = (t: Tweet) => t.id
export function View({ config }: BlockProps) {
  const follows = useFollowValues('twitter'), loaded = useLibrary(s => s.loaded)
  const following = config.mode === 'following'
  const watch: string[] = following ? follows.split(',').filter(Boolean).slice(-25) : config.watch
  const feed = useFeed<Tweet>(!watch.length || (following && !loaded) ? null : address('twitter', { q: watch }), keyOf)
  const now = useNow()
  if ((feed.page as TweetPage | undefined)?.mode === 'embed') return <Embeds handles={watch.filter(w => !w.startsWith('#'))} />
  return (
    <FeedShell feed={feed} empty={watch.length ? <p>No posts from the last few days.</p>
      : <><p>You don’t follow any accounts yet.</p><button className="btn primary" onClick={() => useUI.setState({ panel: 'follows' })}>Follow accounts</button></>}>
      <AnimatePresence initial={false}>
        {feed.items.map(t => (
          <motion.a key={t.id} className="tweet" href={t.url} target="_blank" rel="noreferrer" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
            {t.avatar ? <img className="face" src={t.avatar} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="face">{t.handle[0]?.toUpperCase()}</span>}
            <div>
              <p className="who"><b>{t.name}</b><span>@{t.handle}</span><time>{relative(t.createdAt, now)}</time></p>
              <p className="text">{t.text}</p>
              {t.media.length > 0 && <div className={`media n${Math.min(4, t.media.length)}`}>{t.media.slice(0, 4).map(m => <img key={m} src={m} alt="" loading="lazy" referrerPolicy="no-referrer" />)}</div>}
              {t.likes !== undefined && <p className="counts"><span><Repeat2 size={14} />{compact(t.reposts ?? 0)}</span><span><Heart size={13} />{compact(t.likes)}</span></p>}
            </div>
          </motion.a>
        ))}
      </AnimatePresence>
    </FeedShell>
  )
}

/** Without API access, X only allows its own embedded timeline, one account at a time. */
function Embeds({ handles }: { handles: string[] }) {
  const theme = useSession(s => s.theme)
  const [picked, pick] = useState('')
  const h = handles.includes(picked) ? picked : handles[0]
  if (!h) return <div className="state"><p>Hashtags need an X API token.</p><p className="dim">Accounts work without one.</p></div>
  return (
    <div className="embeds">
      <div className="tabs" role="tablist">{handles.map(x => <button key={x} role="tab" aria-selected={x === h} onClick={() => pick(x)}>@{x}</button>)}</div>
      <iframe key={h + theme} title={`Posts by @${h}`} loading="lazy" src={`https://syndication.twitter.com/srv/timeline-profile/screen-name/${h}?theme=${theme}&dnt=true&hideHeader=true&transparent=true`} />
      <p className="dim">Blank or limited? <button className="link" onClick={() => useUI.setState({ panel: 'profile' })}>Connect X in your profile</button> or <a href={`https://x.com/${h}`} target="_blank" rel="noreferrer">open @{h} on X</a></p>
    </div>
  )
}

const clean = (raw: string) => {
  const m = raw.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/(\w{1,15})|^@?(\w{1,15})$|^(#[\p{L}\p{N}_]+)$/u)
  return m ? m[1] ?? m[2] ?? m[3] : { error: 'Enter an account like @hololive_En or a hashtag like #fanart.' }
}
export const Settings = ({ config, setConfig }: BlockProps) => <>
  <Segmented label="Show" value={config.mode} onChange={mode => setConfig({ mode })} options={[['following', 'Following'], ['custom', 'Chosen accounts']]} />
  {config.mode === 'custom' && <ListInput label="Accounts and hashtags" items={config.watch} display={v => (v.startsWith('#') ? v : `@${v}`)} placeholder="@name or #tag" clean={clean} onChange={watch => setConfig({ watch })} />}
</>
