import { AnimatePresence, motion } from 'motion/react'
import type { NewsItem } from '../../../shared/types.ts'
import { ListInput } from '../components/ui.tsx'
import { BookOpen } from 'lucide-react'
import { dragLink } from '../lib/drag.ts'
import { copyItem, offer, shareItem, windowItem } from '../lib/menu.ts'
import { openInside, openWindow, show } from '../lib/inside.ts'
import { relative, useNow } from '../lib/time.ts'
import { address, useFeed } from '../lib/useFeed.ts'
import { FeedShell } from './FeedShell.tsx'
import type { BlockProps } from './registry.ts'
import './news.css'

const keyOf = (n: NewsItem) => n.id
/** Reddit only works as its own page. The link leads there through Google News, so it can't be told from the address. */
const onReddit = (n: NewsItem) => !n.html && /^(r\/|Reddit$)/.test(n.source)
const read = (n: NewsItem) => { if (n.html) show({ kind: 'article', ...n }); else if (onReddit(n)) openWindow(n.url); else openInside(n.url, n) }
export function View({ config }: BlockProps) {
  const any = config.topics.length + config.subs.length > 0
  const feed = useFeed<NewsItem>(any ? address('news', { topics: config.topics, subs: config.subs }) : null, keyOf)
  const now = useNow()
  return (
    <FeedShell feed={feed} empty={<p>{any ? feed.page?.notice ?? 'No headlines in the last two weeks.' : 'Add a topic or subreddit in the block settings.'}</p>}>
      <AnimatePresence initial={false}>
        {feed.items.map(n => (
          <motion.a key={n.id} className="headline" href={n.url} target="_blank" rel="noreferrer" onDragStartCapture={e => dragLink(e, n.url, n.title)}
            onContextMenu={e => offer(e, [{ label: onReddit(n) ? 'Open on Reddit' : 'Read here', icon: BookOpen, run: () => read(n) }, shareItem({ body: `${n.title}\n${n.url}` })], [copyItem('Copy link', n.url), windowItem(n.url)])}
            onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); read(n) }} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
            {n.image && <img src={n.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => e.currentTarget.remove()} />}
            <span><b>{n.title}</b><small>{n.source}<time>{relative(n.createdAt, now)}</time></small></span>
          </motion.a>
        ))}
      </AnimatePresence>
    </FeedShell>
  )
}
export const Settings = ({ config, setConfig }: BlockProps) => <>
  <ListInput label="News topics" items={config.topics} placeholder="Hololive" clean={r => { const v = r.replace(/,/g, ' ').trim(); return v.length < 2 ? { error: 'Use at least two characters.' } : v }} onChange={topics => setConfig({ topics })} />
  <ListInput label="Subreddits" items={config.subs} display={v => `r/${v}`} placeholder="Hololive" hint="Posts come through Google News, which has many subreddits but not all."
    clean={r => r.trim().replace(/^.*\br\//, '').replace(/\/.*$/, '').match(/^\w{2,30}$/)?.[0] ?? { error: 'Enter a subreddit name such as Hololive.' }} onChange={subs => setConfig({ subs })} />
</>
