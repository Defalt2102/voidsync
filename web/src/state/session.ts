import { calm } from '../lib/calm.ts'
import { create } from 'zustand'
import { flushSync } from 'react-dom'
import { readLook, toLook, type Look } from '../../../shared/look.ts'
import { ACCENT, type Features, type Me, type Theme } from '../../../shared/types.ts'
import { api, errorText, get, whenClosed, whenSignedOut } from '../lib/api.ts'
import { connect, disconnect, onLive } from '../lib/live.ts'
import { pictureWaits, wantPicture } from '../lib/discord.ts'
import { welcome, welcomeWaits } from '../lib/welcome.ts'
import { openProfile, toast, useUI } from './ui.ts'

interface Session { me: Me | null; ready: boolean; error?: string; features: Features; theme: Theme; /** The hue of the accent colour. */ accent: number; look: Look; /** Light mode, on this device only: see `worn`. */ light: boolean; /** Why VoidSync is closed right now. */ closed: string | null }
export const useSession = create<Session>(() => ({
  me: null, ready: false, closed: null, features: { demo: false, serverFeeds: false, holodex: false, discord: false, klipyKey: null, maxUpload: 50 * 1048576, relay: false, stations: false, maintenance: false, spotify: null, songs: false, mal: false, discordFriends: false, discordApp: null },
  theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  accent: Number(document.documentElement.style.getPropertyValue('--hue') || ACCENT),
  look: readLook(remembered()), light: 'light' in document.documentElement.dataset,
}))

function remembered() { try { return localStorage.getItem('voidsync-look') } catch { return null } }
/** What's really on: the look someone chose stays as it is while light mode is on, so it's all back afterwards. */
export const worn = (s: Pick<Session, 'look' | 'light'>): Look => (s.light ? { ...s.look, back: 'plain', calm: true } : s.look)
export function setLight(light: boolean) {
  try { if (light) localStorage.setItem('voidsync-light', '1'); else localStorage.removeItem('voidsync-light') } catch { /* private mode */ }
  useSession.setState({ light })
  paintLook(useSession.getState().look)
}
/** The bar around the page: the title of the app's window, and the top of phones. */
const paintBar = () => document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.body).backgroundColor)
/** Also done by theme.js, before anything is on the screen. */
export function paintLook(it: Look) {
  const look = toLook(it), { light } = useSession.getState(), { style, dataset } = document.documentElement
  for (const [k, v] of [['--round', look.round], ['--type', look.text], ['--airy', `${look.clear}%`]] as const) style.setProperty(k, String(v))
  if (look.calm || light) dataset.calm = ''; else delete dataset.calm
  if (light) dataset.light = ''; else delete dataset.light
  if (look.tint) { dataset.tint = ''; style.setProperty('--th', String(look.tint[0])); style.setProperty('--tc', String(look.tint[1])) } else delete dataset.tint
  try { localStorage.setItem('voidsync-look', JSON.stringify(look)) } catch { /* private mode */ }
  useSession.setState({ look })
  paintBar()
}

function paint(theme: Theme) {
  document.documentElement.dataset.theme = theme
  try { localStorage.setItem('voidsync-theme', theme) } catch { /* private mode */ }
  useSession.setState({ theme })
  paintBar()
}

/** Everything takes its accent colour from --hue, unless it has its own. */
export function paintAccent(accent: number) {
  document.documentElement.style.setProperty('--hue', String(accent))
  try { localStorage.setItem('voidsync-accent', String(accent)) } catch { /* private mode */ }
  useSession.setState({ accent })
}

async function enter(me: Me, early?: Promise<Features>) {
  paint(me.theme); paintAccent(me.accent); paintLook(me.look)
  if (me.mustChange) return useSession.setState({ me, ready: true, error: undefined })
  const features = await (early ?? get<Features>('/features')).catch(() => useSession.getState().features)
  useSession.setState({ me, ready: true, error: undefined, features, closed: null })
  connect()
  returned()
  if (welcomeWaits()) useUI.setState({ welcome: true })
}
/** Back from Discord: say how it went. */
const outcomes: Record<string, string> = {
  linked: 'Discord is linked.', cancelled: 'Discord wasn’t linked.', taken: 'That Discord account is already linked to someone else here.',
  expired: 'That took too long. Try linking Discord again.', failed: 'Discord didn’t confirm the link. Try again in a moment.',
}
function returned() {
  const made = new URLSearchParams(location.search).get('issues')
  if (made) { history.replaceState(null, '', '/'); toast(made === 'ready' ? 'Suggestions become issues from now on.' : 'That didn’t work out yet. See “Suggestions on GitHub”.'); useUI.setState({ panel: 'admin' }); return }
  const result = new URLSearchParams(location.search).get('discord')
  if (!result) return
  history.replaceState(null, '', '/')
  // The picture is waiting to be cropped on the first page.
  const picture = result === 'linked' && pictureWaits()
  if (result !== 'linked') wantPicture(false)
  if (outcomes[result]) toast(outcomes[result])
  openProfile(picture ? null : 'connections')
}
function leave() { disconnect(); useSession.setState({ me: null, ready: true }) }
whenSignedOut(leave)
whenClosed(closed => { leave(); useSession.setState({ closed }) })

export async function boot() {
  useSession.setState({ error: undefined })
  // Both at once, as whoever has a look saved here was signed in the last time.
  const early = remembered() ? get<Features>('/features') : undefined
  early?.catch(() => {})
  try { const me = await get<Me | null>('/me'); if (me) await enter(me, early); else leave() } catch (e) { useSession.setState({ error: errorText(e) }) }
}
export async function signIn(mode: 'login' | 'register', username: string, password: string) {
  const me = await api<Me>('POST', `/auth/${mode}`, { username, password })
  // A new account keeps the theme picked on the sign-in screen.
  if (mode === 'register') me.theme = (await api<Me>('PATCH', '/me', { theme: useSession.getState().theme })).theme
  await enter(me)
  if (mode === 'register') welcome()
}
/** Without `current` after a reset, when the temporary one was just used. */
export async function choosePassword(password: string, current?: string) {
  const me = await api<Me>('POST', '/me/password', { password, current })
  if (current === undefined) await enter(me)
}
export async function signOut() {
  try { await api('POST', '/auth/logout'); leave() } catch (e) { toast(errorText(e)) }
}
export async function updateMe(patch: Partial<Me>) {
  const before = useSession.getState().me!
  useSession.setState({ me: { ...before, ...patch } })
  try { await api('PATCH', '/me', patch) } catch (e) { useSession.setState({ me: before }); toast(errorText(e)) }
}

/** The new theme spreads out from the button that was pressed. */
export function toggleTheme(from: DOMRect) {
  const next: Theme = useSession.getState().theme === 'dark' ? 'light' : 'dark'
  const root = document.documentElement
  root.style.setProperty('--tx', `${from.x + from.width / 2}px`)
  root.style.setProperty('--ty', `${from.y + from.height / 2}px`)
  const apply = () => flushSync(() => paint(next))
  if (document.startViewTransition && !calm()) document.startViewTransition(apply)
  else apply()
  if (useSession.getState().me) void updateMe({ theme: next })
}

/** A whole theme at once, spreading out like the one above. What has to do with reading, such as the text size, stays. */
export function wear(t: { theme: Theme; accent: number; look: Look }, from: DOMRect, keep = true) {
  const { style } = document.documentElement, apply = () => flushSync(() => { paint(t.theme); paintAccent(t.accent); paintLook(t.look) })
  style.setProperty('--tx', `${from.x + from.width / 2}px`); style.setProperty('--ty', `${from.y + from.height / 2}px`)
  if (document.startViewTransition && !calm()) document.startViewTransition(apply); else apply()
  if (keep) void updateMe(t)
}

onLive(e => {
  if (e.t === 'out') { leave(); return toast(e.why) }
  if (e.t === 'maintenance') {
    const { me, features } = useSession.getState()
    if (me?.admin) return useSession.setState({ features: { ...features, maintenance: e.message !== null } })
    if (e.message !== null) { leave(); useSession.setState({ closed: e.message }) }
    return
  }
  if (e.t === 'songs') return useSession.setState(s => ({ features: { ...s.features, songs: e.on } }))
  if (e.t === 'discord-friends') return useSession.setState(s => ({ features: { ...s.features, discordFriends: e.on } }))
  if (e.t === 'mal') return useSession.setState(s => ({ features: { ...s.features, mal: e.on } }))
  if (e.t === 'spotify') return useSession.setState(s => ({ features: { ...s.features, spotify: e.client } }))
  if (e.t !== 'me') return
  useSession.setState({ me: e.me })
  if (e.me.theme !== useSession.getState().theme) paint(e.me.theme)
  if (e.me.accent !== useSession.getState().accent) paintAccent(e.me.accent)
  if (JSON.stringify(e.me.look) !== JSON.stringify(useSession.getState().look)) paintLook(e.me.look)
})
