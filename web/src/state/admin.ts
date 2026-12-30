import { create } from 'zustand'
import type { AdminView, DiscordView, Pages } from '../../../shared/types.ts'
import { api, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'

/** Loaded once the admin panel is opened, and kept up to date from then on. */
export const useAdmin = create<{ view: AdminView | null }>(() => ({ view: null }))
let wanted = false
export async function loadAdmin() { wanted = true; useAdmin.setState({ view: await get<AdminView>('/admin') }) }
const again = () => { if (wanted) loadAdmin().catch(() => { wanted = false; useAdmin.setState({ view: null }) }) }
onLive(e => { if (e.t === 'admin') again() })
onReconnect(again)

/** Who still has an old page open. Undefined until it's known, null if there's nothing to compare with. */
export const usePages = create<{ pages?: Pages | null }>(() => ({}))
const count = () => get<Pages | null>('/admin/pages').then(pages => usePages.setState({ pages }), () => {})
export const loadPages = () => { counting = true; return count() }
let counting = false
onLive(e => { if (e.t === 'pages') usePages.setState({ pages: e.pages }) })
onReconnect(() => { if (counting) void count() })
export const askToReload = () => api('POST', '/admin/renew')

export const askToTry = (what: 'pitch' | 'mal-news') => api('POST', `/admin/${what}`)

export const resetPassword = async (id: number) => (await api<{ password: string }>('POST', `/admin/users/${id}/password`)).password
export const lock = (id: number, on: boolean) => api('PUT', `/admin/users/${id}/lock`, { on })
export const setSpotify = (client: string | null) => api('PUT', '/admin/spotify', { client })
export const setDiscordFriends = (on: boolean) => api('PUT', '/admin/discord-friends', { on })
/** The token stays on the server, which looks for new Windows programs with it. */
export const setGithub = (key: string | null) => api('PUT', '/admin/desktop', { key })
/** Fills in GitHub's form for the app that writes issues, and goes there. It comes back by itself. */
export async function makeIssues() {
  const { to, manifest } = await api<{ to: string; manifest: string }>('POST', '/admin/issues'), form = document.createElement('form'), field = document.createElement('input')
  Object.assign(form, { method: 'post', action: to }); Object.assign(field, { type: 'hidden', name: 'manifest', value: manifest })
  form.append(field); document.body.append(form); form.submit()
}
export const checkIssues = () => api('POST', '/admin/issues/check')
export const dropIssues = () => api('DELETE', '/admin/issues')
export const sendOlder = () => api('POST', '/admin/suggestions/issues')
/** What the Discord bot can see and do, and which chats are linked. Kept up to date by the same event as the rest. */
export const useDiscord = create<{ view?: DiscordView }>(() => ({}))
let asked = false
export async function loadDiscord() { asked = true; useDiscord.setState({ view: await get<DiscordView>('/admin/discord') }) }
onLive(e => { if (asked && e.t === 'admin') loadDiscord().catch(() => {}) })
onReconnect(() => { if (asked) loadDiscord().catch(() => {}) })
/** On again makes a new address. */
export const setMonitor = (on: boolean) => api('PUT', '/admin/monitor', { on })
export const setYoutube = (key: string | null) => api('PUT', '/admin/youtube', { key })
export const maintain = (on: boolean, message?: string) => api('PUT', '/admin/maintenance', { on, message })
