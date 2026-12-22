/**
 * A linked Spotify account. The sign-in happens between this browser and Spotify, and stays in this browser: the VoidSync
 * server never sees it. Whoever runs the server gives their app's client ID in the admin panel, which isn't a secret.
 */
import { create } from 'zustand'
import { useSession } from './session.ts'
import { openProfile, toast } from './ui.ts'

interface Link { client: string; name: string; access: string; refresh: string; expires: number }
/** `trouble` is why whole songs don't play here although it's linked. Spotify's own player takes over then. */
export const useSpotify = create<{ link: Link | null; trouble: string | null }>(() => ({ link: null, trouble: null }))
export const useLinked = () => useSpotify(s => !!s.link)

const SCOPES = 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative'
const LEFT = 'voidsync-spotify-login'
const place = () => `voidsync-spotify-${useSession.getState().me?.id}`
const redirect = () => `${location.origin}/spotify`
export const spotifyRedirect = redirect

/** Spotify only comes back to secure addresses, and to this computer by its number. */
export function wrongAddress(): string | null {
  if (location.hostname === 'localhost') return `Spotify doesn’t accept “localhost”. Open VoidSync at ${location.protocol}//127.0.0.1${location.port && `:${location.port}`} to link it.`
  return isSecureContext ? null : 'Spotify only works where VoidSync has an address that starts with https.'
}
function saved(): Link | null {
  try { const l = JSON.parse(localStorage.getItem(place()) ?? 'null') as Link | null; return l && l.client === useSession.getState().features.spotify ? l : null } catch { return null }
}
function keep(link: Link | null) {
  try { if (link) localStorage.setItem(place(), JSON.stringify(link)); else localStorage.removeItem(place()) } catch { /* private mode */ }
  useSpotify.setState({ link })
}

const base64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const random = () => base64(crypto.getRandomValues(new Uint8Array(48)))
export async function linkSpotify() {
  const client = useSession.getState().features.spotify, wrong = wrongAddress()
  if (!client || wrong) throw new Error(wrong ?? 'Spotify isn’t set up on this server yet.')
  const verifier = random(), state = random()
  const challenge = base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  sessionStorage.setItem(LEFT, JSON.stringify({ verifier, state, client }))
  location.href = `https://accounts.spotify.com/authorize?${new URLSearchParams({ client_id: client, response_type: 'code', redirect_uri: redirect(), state, scope: SCOPES, code_challenge_method: 'S256', code_challenge: challenge })}`
}
export function unlinkSpotify() { keep(null); useSpotify.setState({ trouble: null }) }

class Ended extends Error {}
async function askToken(fields: Record<string, string>) {
  const res = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', body: new URLSearchParams(fields), signal: AbortSignal.timeout(15_000) }).catch(() => { throw new Error('Can’t reach Spotify right now.') })
  const b = await res.json().catch(() => null)
  if (b?.error === 'invalid_grant') throw new Ended('Spotify ended the link. Link it again under Connections in your settings.')
  if (!res.ok) throw new Error(b?.error === 'invalid_client' ? 'Spotify doesn’t know this server’s client ID. Whoever runs VoidSync can check it in the admin panel.' : 'Spotify didn’t answer as expected. Try again in a moment.')
  return b as { access_token: string; refresh_token?: string; expires_in: number }
}
/** A token that still works. The one for getting new ones can only be used once, so tabs take turns. */
export async function spotifyToken(fresh = false): Promise<string> {
  const good = (l: Link | null) => (l && l.expires > Date.now() + 60_000 ? l.access : null), old = useSpotify.getState().link?.access
  const now = good(useSpotify.getState().link)
  if (now && !fresh) return now
  return navigator.locks.request('voidsync-spotify', async () => {
    const l = saved()
    if (!l) { useSpotify.setState({ link: null }); throw new Error('Spotify isn’t linked in this browser.') }
    // Another tab was faster.
    if (good(l) && (!fresh || l.access !== old)) { useSpotify.setState({ link: l }); return l.access }
    try {
      const t = await askToken({ grant_type: 'refresh_token', refresh_token: l.refresh, client_id: l.client })
      keep({ ...l, access: t.access_token, refresh: t.refresh_token ?? l.refresh, expires: Date.now() + t.expires_in * 1000 })
      return t.access_token
    } catch (e) { if (e instanceof Ended) { keep(null); toast(e.message) } throw e }
  })
}

/** Back from Spotify, at `/spotify`. */
async function returned() {
  const q = new URLSearchParams(location.search), code = q.get('code')
  history.replaceState(null, '', '/')
  let left: { verifier: string; state: string; client: string } | null = null
  try { left = JSON.parse(sessionStorage.getItem(LEFT) ?? 'null'); sessionStorage.removeItem(LEFT) } catch { /* storage is blocked */ }
  openProfile('connections')
  if (!code) return toast('Spotify wasn’t linked.')
  if (!left || left.state !== q.get('state')) return toast('That took too long. Try linking Spotify again.')
  try {
    const t = await askToken({ grant_type: 'authorization_code', code, redirect_uri: redirect(), client_id: left.client, code_verifier: left.verifier })
    // Signing in works for everyone. Only a real question shows whether Spotify lets this person use the app.
    const me = await fetch('https://api.spotify.com/v1/me', { headers: { Authorization: `Bearer ${t.access_token}` } }).catch(() => { throw new Error('Can’t reach Spotify right now.') })
    if (me.status === 403) throw new Error('Spotify doesn’t let this account in yet. Ask whoever runs VoidSync to add your Spotify email in their Spotify dashboard.')
    if (!me.ok || !t.refresh_token) throw new Error('Spotify didn’t confirm the link. Try again in a moment.')
    const who = await me.json()
    keep({ client: left.client, name: String(who.display_name || who.id || 'Spotify'), access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000 })
    useSpotify.setState({ trouble: null })
    toast('Spotify is linked.')
  } catch (e) { toast((e as Error).message) }
}

const load = () => useSpotify.setState({ link: useSession.getState().me ? saved() : null, trouble: null })
useSession.subscribe((s, p) => {
  if (s.me?.id === p.me?.id && s.features.spotify === p.features.spotify) return
  load()
  if (s.me && !p.me && location.pathname === '/spotify') void returned()
})
addEventListener('storage', e => { if (e.key === place()) useSpotify.setState({ link: saved() }) })
