/** GitHub: what happens in your projects, their issues, pull requests and releases. Loading: lib/github.ts. */
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CircleDot, GitCommitHorizontal, GitPullRequest, Star, Tag, type LucideIcon } from 'lucide-react'
import { ListInput, Segmented, spring } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { dragLink } from '../lib/drag.ts'
import { look, myRepos, pace, thread, type Entry, type Page } from '../lib/github.ts'
import { openWindow, show } from '../lib/inside.ts'
import { copyItem, offer, shareItem, windowItem } from '../lib/menu.ts'
import { relative, useNow } from '../lib/time.ts'
import { useKeys } from '../state/keys.ts'
import { openProfile, toast } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import './github.css'

const ICONS: Record<Entry['kind'], LucideIcon> = { issue: CircleDot, pull: GitPullRequest, release: Tag, push: GitCommitHorizontal, other: Star }
const EMPTY: Record<Page, string> = { activity: 'Nothing has happened lately.', issues: 'No open issues.', pulls: 'No open pull requests.', releases: 'Nothing released yet.' }
/** Issues and releases are read here. Changes in code need GitHub's own page. */
async function read(e: Entry) {
  if (!e.html && !(e.number && e.kind !== 'push')) return openWindow(e.url)
  try {
    const html = e.number ? await thread(e) : e.html!
    show({ kind: 'article', url: e.url, title: e.title, source: e.repo, html })
  } catch (err) { toast(errorText(err)) }
}
const repoOf = (raw: string) => { const m = raw.trim().replace(/^https?:\/\/(www\.)?github\.com\//i, '').match(/^([\w-]{1,39}\/[\w.-]{1,100}?)(?:\.git)?(?:[/#?].*)?$/); return m ? m[1] : { error: 'Enter a project such as facebook/react, or its address.' } }

export function View({ config, setConfig }: BlockProps) {
  const repos: string[] = config.repos ?? [], page = (['issues', 'pulls', 'releases'].includes(config.page) ? config.page : 'activity') as Page, key = useKeys(k => k.github), now = useNow()
  const [state, set] = useState<{ of: string; items: Entry[]; error: string } | null>(null), of = `${page} ${repos.join()} ${key ?? ''}`
  useEffect(() => {
    if (!repos.length) return
    let here = true, timer = 0
    const go = (fresh: number) => { clearTimeout(timer); void look(page, repos, fresh).then(r => { if (here) { set({ of, ...r }); timer = window.setTimeout(next, pace(repos.length)) } }) }
    // Nobody looks at a hidden tab. It catches up when it's back.
    const next = () => { if (document.visibilityState === 'visible') go(0) }, back = () => { if (document.visibilityState === 'visible') go(pace(repos.length)) }
    go(pace(repos.length))
    document.addEventListener('visibilitychange', back)
    return () => { here = false; clearTimeout(timer); document.removeEventListener('visibilitychange', back) }
  }, [of])
  if (!repos.length) return <div className="scroll pad"><Repos config={config} setConfig={setConfig} />{!key && <p className="dim">Public projects work right away. <button className="btn" onClick={() => openProfile('connections')}>Add a token</button> to see your private ones.</p>}</div>
  const now_ = state?.of === of ? state : null
  return (
    <div className="github">
      <Segmented<Page> label="Page" value={page} onChange={page => setConfig({ page })} options={[['activity', 'Activity'], ['issues', 'Issues'], ['pulls', 'Pulls'], ['releases', 'Releases']]} />
      <div className="scroll">
        {!now_ ? <div className="skeleton" aria-label="Loading">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div> : <>
          {now_.error && <p className="notice">{now_.error}</p>}
          {!now_.items.length && !now_.error && <div className="state"><p>{EMPTY[page]}</p></div>}
          <AnimatePresence initial={false}>{now_.items.map(e => { const Icon = ICONS[e.kind]; return (
            <motion.a key={e.id} layout="position" transition={spring} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={`entry ${e.kind}`} href={e.url} target="_blank" rel="noreferrer" onDragStartCapture={ev => dragLink(ev, e.url, e.title)}
              onContextMenu={ev => offer(ev, [shareItem({ body: `${e.title}\n${e.url}` })], [copyItem('Copy link', e.url), windowItem(e.url)])}
              onClick={ev => { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); void read(e) }}>
              <Icon size={17} /><span><b>{e.title}</b><small>{[repos.length > 1 && e.repo, e.who, e.note].filter(Boolean).join(', ')}</small>{!!e.labels?.length && <em>{e.labels.map(l => <i key={l.name} style={{ '--l': `#${l.color}` } as any}>{l.name}</i>)}</em>}</span><time>{relative(e.at, now)}</time></motion.a>) })}</AnimatePresence></>}
      </div>
    </div>
  )
}
function Repos({ config, setConfig }: Pick<BlockProps, 'config' | 'setConfig'>) {
  const key = useKeys(k => k.github)
  return <ListInput label="Projects" items={config.repos ?? []} placeholder="owner/project" clean={repoOf} onChange={repos => setConfig({ repos: repos.slice(0, 12) })}
    suggest={key ? async q => (await myRepos()).filter(r => r.toLowerCase().includes(q.toLowerCase())).slice(0, 8).map(value => ({ value })) : undefined} />
}
export function Settings({ config, setConfig }: BlockProps) {
  const key = useKeys(k => k.github)
  return <><Repos config={config} setConfig={setConfig} /><p className="dim">{key ? 'Loads once a minute with your token, private projects included.' : 'Loads every few minutes. With a token, added under Connections in your settings, it’s once a minute and private projects work too.'}</p></>
}
