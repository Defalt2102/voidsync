/**
 * Suggestions as issues in this project's repository. A small GitHub App of the owner's own writes them, so they come from an account
 * that isn't a person's and can do nothing but handle issues there. GitHub makes the app from a filled in form and hands its key to `made`.
 * The key stays in the database. What was sent is told by `issue` in the suggestion, so whatever GitHub missed is sent later.
 */
import { createSign, randomBytes } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError } from './http.ts'
import type { IssuesView, Suggestion } from '../shared/types.ts'

const REPO = 'defalt2102/voidsync', AGAIN = 5 * 60_000
interface App { id: number; slug: string; pem: string }
/** What suggestions.ts offers: all of them, and keeping an issue's number. */
export interface Shelf { read: () => Suggestion[]; keep: (id: string, more: Pick<Suggestion, 'issue' | 'issueState'>) => void }
const KIND = { idea: 'Idea', change: 'Improvement', bug: 'Broken' }, OVER: Partial<Record<Suggestion['state'], string>> = { done: 'completed', declined: 'not_planned' }
const stateOf = (s: Suggestion) => OVER[s.state] ?? 'open'
/** Nobody on GitHub is called by an @ someone typed here. */
const quiet = (t: string) => t.replace(/@(?=\w)/g, '@\u200b')
export function asIssue(s: Suggestion) {
  const first = s.text.trim().split('\n')[0], short = first.length > 80 ? `${first.slice(0, 80).replace(/\s+\S*$/, '')}…` : first
  // Without a name: the repository's readers aren't VoidSync's admins. Those find it by its id.
  return { title: quiet(`${s.about ? `${s.about}: ` : ''}${short}`), body: `${quiet(s.text)}\n\n---\n${KIND[s.kind]} from the Suggestions block, version ${quiet(s.version) || 'unknown'}, id \`${s.id}\``, labels: [s.kind === 'bug' ? 'bug' : 'enhancement'] }
}

export function issues(db: DB, changed: () => void, api = 'https://api.github.com') {
  const saved = (db.prepare("SELECT value FROM settings WHERE key = 'issues'").get() as any)?.value
  let app: App | null = saved ? JSON.parse(saved) : null, trouble: string | null = null, pass: { token: string; until: number } | null = null, busy: Promise<void> | null = null, more = false, shelf: Shelf | null = null
  const states = new Map<string, { by: number; until: number }>()
  const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url')
  function proof(a: App) { const s = Math.floor(Date.now() / 1000), head = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iat: s - 60, exp: s + 500, iss: String(a.id) })}`; return `${head}.${createSign('RSA-SHA256').update(head).sign(a.pem, 'base64url')}` }
  const ask = (method: string, path: string, key: string | null, body?: unknown) => fetch(`${api}/${path}`, { method, headers: { ...(key && { Authorization: `Bearer ${key}` }), Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'User-Agent': 'VoidSync' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
  async function key(a: App) {
    if (pass && pass.until > Date.now()) return pass.token
    const at = await ask('GET', `repos/${REPO}/installation`, proof(a))
    if (at.status === 404) throw new Error('One step is left: install the app on the VoidSync repository.')
    if (at.status === 401) throw new Error('GitHub doesn’t know the app anymore. Turn this off and set it up again.')
    if (!at.ok) throw new Error(`GitHub answered with an error (${at.status}).`)
    const { id } = await at.json() as any, t = await ask('POST', `app/installations/${id}/access_tokens`, proof(a), { repositories: [REPO.split('/')[1]], permissions: { issues: 'write' } })
    if (!t.ok) throw new Error(`GitHub answered with an error (${t.status}).`)
    const { token, expires_at } = await t.json() as any
    pass = { token, until: Date.parse(expires_at) - 5 * 60_000 }
    return token as string
  }
  /** One after the other, as GitHub wants it. */
  async function send() {
    const a = app!, todo = shelf?.read().filter(s => (s.issue === undefined ? s.wanted : s.issueState !== stateOf(s))) ?? [], token = await key(a)
    for (const s of todo) {
      if (app !== a) return
      const state = stateOf(s), res = s.issue === undefined ? await ask('POST', `repos/${REPO}/issues`, token, asIssue(s)) : await ask('PATCH', `repos/${REPO}/issues/${s.issue}`, token, state === 'open' ? { state } : { state: 'closed', state_reason: state })
      if (res.status === 401) pass = null
      // Deleted there. Nothing left to keep in step.
      if (s.issue !== undefined && (res.status === 404 || res.status === 410)) { shelf!.keep(s.id, { issue: s.issue, issueState: state }); continue }
      if (!res.ok) throw new Error(res.status === 410 ? 'Issues are turned off in the repository.' : res.status === 403 || res.status === 429 ? 'GitHub wants a break. It goes on in a few minutes.' : `GitHub didn’t take a suggestion (${res.status}).`)
      if (s.issue === undefined) { shelf!.keep(s.id, { issue: (await res.json() as any).number, issueState: 'open' }); if (state !== 'open') more = true } else shelf!.keep(s.id, { issue: s.issue, issueState: state })
    }
  }
  const say = (t: string | null) => { if (t !== trouble) { trouble = t; changed() } }
  function sync(): Promise<void> {
    if (!app) return Promise.resolve()
    if (busy) { more = true; return busy }
    more = false
    return busy = send().then(() => say(null), e => say(e instanceof TypeError || e?.name === 'TimeoutError' ? 'GitHub can’t be reached right now.' : e.message)).finally(() => { busy = null; if (more) return sync() })
  }
  const timer = setInterval(() => void sync(), AGAIN)
  timer.unref()

  const r = Router()
  /** What the form on GitHub is filled in with. */
  r.post('/admin/issues', (req, res) => {
    for (const [k, s] of states) if (s.until < Date.now()) states.delete(k)
    const state = randomBytes(24).toString('base64url'), here = `${(process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '')}/api/admin/issues`
    states.set(state, { by: req.user.id, until: Date.now() + 60 * 60_000 })
    res.json({ to: `https://github.com/settings/apps/new?state=${state}`, manifest: JSON.stringify({ name: `VoidSync suggestions ${randomBytes(2).toString('hex')}`, description: 'Opens an issue for each suggestion made in VoidSync.', url: `https://github.com/${REPO}`, hook_attributes: { url: `https://github.com/${REPO}`, active: false }, redirect_url: `${here}/made`, setup_url: `${here}/installed`, public: false, default_permissions: { issues: 'write' }, default_events: [] }) })
  })
  r.get('/admin/issues/made', async (req, res) => {
    const { code, state } = req.query, known = states.get(String(state))
    states.delete(String(state))
    if (!known || known.by !== req.user.id || known.until < Date.now() || typeof code !== 'string' || !/^[\w-]{10,200}$/.test(code)) return res.redirect(303, '/?issues=failed')
    const t = await ask('POST', `app-manifests/${code}/conversions`, null).catch(() => null), got = z.object({ id: z.number().int(), slug: z.string().regex(/^[\w-]+$/), pem: z.string().includes('PRIVATE KEY') }).safeParse(t?.ok ? await t.json().catch(() => null) : null)
    if (!got.success) return res.redirect(303, '/?issues=failed')
    app = got.data; pass = null; trouble = null
    db.prepare("INSERT OR REPLACE INTO settings VALUES ('issues', ?)").run(JSON.stringify(app))
    changed()
    res.redirect(303, `https://github.com/apps/${app.slug}/installations/new`)
  })
  r.get('/admin/issues/installed', async (_req, res) => { pass = null; await sync(); res.redirect(303, app && !trouble ? '/?issues=ready' : '/?issues=failed') })
  r.post('/admin/issues/check', async (_req, res) => { if (!app) throw new HttpError(400, 'It isn’t set up.'); await sync(); res.status(204).end() })
  r.delete('/admin/issues', (_req, res) => {
    app = null; pass = null; trouble = null
    db.prepare("DELETE FROM settings WHERE key = 'issues'").run()
    changed()
    res.status(204).end()
  })
  /** Someone took it back. If GitHub can't be reached, it stays open there. */
  const drop = (n: number) => { if (app) key(app).then(k => ask('PATCH', `repos/${REPO}/issues/${n}`, k, { state: 'closed', state_reason: 'not_planned' })).catch(() => {}) }
  return { router: r, sync, drop, on: () => !!app, use: (s: Shelf) => { shelf = s; void sync() }, view: (): IssuesView => ({ on: !!app, slug: app?.slug ?? null, repo: REPO, trouble }), stop: () => clearInterval(timer) }
}
