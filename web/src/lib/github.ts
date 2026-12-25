/** Reads GitHub straight from the browser. A token is optional: it raises the limit and opens your own private projects. It never leaves this browser for anywhere but GitHub. */
import { useKeys } from '../state/keys.ts'

export interface Entry { id: string; kind: 'issue' | 'pull' | 'release' | 'push' | 'other'; repo: string; title: string; who: string; at: number; url: string; note: string; open?: boolean; html?: string; labels?: { name: string; color: string }[]; number?: number }
export type Page = 'activity' | 'issues' | 'pulls' | 'releases'
const API = 'https://api.github.com'
/** Unchanged answers don't count against the limit for those with a token, and are quick for everyone. */
const known = new Map<string, { tag: string; at: number; body: any }>(), asking = new Map<string, Promise<any>>()
let until = 0
useKeys.subscribe((s, p) => { if (s.github !== p.github) { known.clear(); until = 0 } })

export function ask(path: string, fresh = 0): Promise<any> {
  const had = known.get(path)
  if (had && Date.now() - had.at < fresh) return Promise.resolve(had.body)
  const running = asking.get(path)
  if (running) return running
  const p = (async () => {
    if (Date.now() < until) { if (had) return had.body; throw limited() }
    const key = useKeys.getState().github
    const res = await fetch(API + path, { headers: { Accept: 'application/vnd.github.html+json', ...(key && { Authorization: `Bearer ${key}` }), ...(had && { 'If-None-Match': had.tag }) }, cache: 'no-store', signal: AbortSignal.timeout(15_000) }).catch(() => { throw new Error('GitHub can’t be reached right now.') })
    if (res.status === 304 && had) { had.at = Date.now(); return had.body }
    if (res.status === 401) throw new Error('GitHub doesn’t accept your token anymore. Add a new one under Connections in your settings.')
    if (res.status === 429 || (res.status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after')))) { until = Number(res.headers.get('x-ratelimit-reset')) * 1000 || Date.now() + Number(res.headers.get('retry-after') ?? 60) * 1000; if (had) return had.body; throw limited() }
    if (res.status === 404) throw new Error(`There’s no project ${path.split('/').slice(2, 4).join('/')}, or it’s private.${key ? '' : ' Your own private ones need a token, see Connections in your settings.'}`)
    if (!res.ok) throw new Error(`GitHub answered with an error (${res.status}).`)
    const body = await res.json()
    known.delete(path); known.set(path, { tag: res.headers.get('etag') ?? '', at: Date.now(), body })
    if (known.size > 80) known.delete(known.keys().next().value!)
    return body
  })().finally(() => asking.delete(path))
  asking.set(path, p)
  return p
}
const limited = () => new Error(`GitHub allows only 60 looks an hour without a token. It goes on at ${new Date(until).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}, or right away with a token under Connections in your settings.`)

const s = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
/** What happened, in one line. Null leaves it out. */
export function happened(e: any): Entry | null {
  const repo = e.repo?.name ?? '', p = e.payload ?? {}, base = { id: `e${e.id}`, repo, who: e.actor?.display_login ?? e.actor?.login ?? '', at: Date.parse(e.created_at), url: `https://github.com/${repo}`, note: '' }, branch = String(p.ref ?? '').replace('refs/heads/', '')
  if (e.type === 'PushEvent') { const c = p.commits ?? []; return { ...base, kind: 'push', title: c.at(-1)?.message?.split('\n')[0] ?? `Pushed to ${branch}`, note: `${p.size ? `${s(p.size, 'commit')} to` : 'to'} ${branch}`, url: p.before && p.head ? `${base.url}/compare/${p.before.slice(0, 12)}...${p.head.slice(0, 12)}` : base.url } }
  if (e.type === 'IssuesEvent' && p.issue) return { ...base, kind: 'issue', title: p.issue.title, note: `${p.action} issue #${p.issue.number}`, url: p.issue.html_url, number: p.issue.number }
  if (e.type === 'PullRequestEvent') { const n = p.number ?? p.pull_request?.number; return { ...base, kind: 'pull', title: p.pull_request?.title ?? `Pull request #${n}`, note: `${p.action === 'closed' && p.pull_request?.merged ? 'merged' : String(p.action).replace(/_/g, ' ')} pull request #${n}`, url: p.pull_request?.html_url ?? `${base.url}/pull/${n}`, number: n } }
  if (e.type === 'IssueCommentEvent' && p.issue) return { ...base, kind: 'issue', title: p.issue.title, note: `commented on #${p.issue.number}`, url: p.comment?.html_url ?? p.issue.html_url, number: p.issue.number }
  if (e.type === 'ReleaseEvent' && p.release) return { ...base, kind: 'release', title: p.release.name || p.release.tag_name, note: 'published a release', url: p.release.html_url }
  if (e.type === 'WatchEvent') return { ...base, kind: 'other', title: 'Starred the project', note: '' }
  if (e.type === 'ForkEvent') return { ...base, kind: 'other', title: 'Forked the project', note: '' }
  if (e.type === 'CreateEvent' && p.ref) return { ...base, kind: 'other', title: `New ${p.ref_type} ${p.ref}`, note: '' }
  return null
}
const issue = (repo: string) => (i: any): Entry => ({ id: `i${i.id}`, kind: i.pull_request ? 'pull' : 'issue', repo, title: i.title, who: i.user?.login ?? '', at: Date.parse(i.updated_at), url: i.html_url, note: `#${i.number}${i.comments ? `, ${s(i.comments, 'comment')}` : ''}`, open: i.state === 'open', html: i.body_html, number: i.number, labels: (i.labels ?? []).slice(0, 4).map((l: any) => ({ name: l.name, color: /^[0-9a-f]{6}$/i.test(l.color) ? l.color : '888888' })) })
const release = (repo: string) => (r: any): Entry => ({ id: `r${r.id}`, kind: 'release', repo, title: r.name || r.tag_name, who: r.author?.login ?? '', at: Date.parse(r.published_at ?? r.created_at), url: r.html_url, note: `${r.tag_name}${r.prerelease ? ', test version' : ''}`, html: r.body_html })

const PATHS: Record<Page, string> = { activity: 'events?per_page=40', issues: 'issues?state=open&sort=updated&per_page=40', pulls: 'issues?state=open&sort=updated&per_page=40', releases: 'releases?per_page=12' }
export async function look(page: Page, repos: string[], fresh = 0): Promise<{ items: Entry[]; error: string }> {
  const all = await Promise.allSettled(repos.map(async r => {
    const list = await ask(`/repos/${r}/${PATHS[page]}`, fresh) as any[]
    return page === 'activity' ? list.map(happened).filter(x => x !== null) : page === 'releases' ? list.filter(x => !x.draft).map(release(r)) : list.map(issue(r)).filter(x => (x.kind === 'pull') === (page === 'pulls'))
  }))
  const items = all.flatMap(a => (a.status === 'fulfilled' ? a.value : [])), bad = all.find(a => a.status === 'rejected')
  return { items: items.sort((a, b) => b.at - a.at).slice(0, 80), error: bad ? (bad.reason as Error).message : '' }
}
/** An issue with everything said about it, as one text. */
export async function thread(e: Entry): Promise<string> {
  const [i, comments] = await Promise.all([ask(`/repos/${e.repo}/issues/${e.number}`, 60_000), ask(`/repos/${e.repo}/issues/${e.number}/comments?per_page=60`, 60_000)])
  const who = (x: any) => `<h4>${String(x.user?.login ?? '').replace(/[^\w[\]-]/g, '')}, ${new Date(x.created_at).toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' })}</h4>`
  return [i, ...comments].map(x => who(x) + (x.body_html || '<p>Nothing written.</p>')).join('<hr>')
}
export const myRepos = async (): Promise<string[]> => (useKeys.getState().github ? ((await ask('/user/repos?sort=pushed&per_page=60', 300_000)) as any[]).map(r => r.full_name) : [])
export async function checkToken(key: string): Promise<void> {
  const res = await fetch(`${API}/user`, { headers: { Authorization: `Bearer ${key.trim()}` } }).catch(() => { throw new Error('GitHub can’t be reached right now.') })
  if (!res.ok) throw new Error('GitHub doesn’t accept this token.')
}
/** How often to look: gently without a token, so an hour's 60 looks last. */
export const pace = (repos: number) => (useKeys.getState().github ? 60_000 : Math.max(5 * 60_000, repos * 90_000))
