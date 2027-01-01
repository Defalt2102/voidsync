import { lazy, Suspense, useEffect, useState } from 'react'
import { MotionConfig } from 'motion/react'
import { AuthScreen } from './components/AuthScreen.tsx'
import { Boards } from './components/Boards.tsx'
import { Canvas } from './components/Canvas.tsx'
import { Closed, NewPassword } from './components/Gates.tsx'
import { ContextMenu } from './components/ContextMenu.tsx'
import { Hints } from './components/Hint.tsx'
import { FullProfile } from './components/FullProfile.tsx'
import { Phone, usePhone } from './components/Phone.tsx'
import { ProfileCard } from './components/ProfileCard.tsx'
import { QuickSearch } from './components/QuickSearch.tsx'
import { InLine } from './components/InLine.tsx'
import { Pitch } from './components/Pitch.tsx'
import { Renew } from './components/Renew.tsx'
import { Sky } from './components/Sky.tsx'
import { useLooking } from './components/Shared.tsx'
import { Toasts } from './components/Toasts.tsx'
import { TryingOn } from './components/Themes.tsx'
import { TourStrip } from './components/TourStrip.tsx'
import { LiveStrip } from './components/LiveStrip.tsx'
import { useTuned } from './state/tuned.ts'
import { Compass } from './components/Compass.tsx'
import { TopBar } from './components/TopBar.tsx'
import { VoidDock } from './components/VoidDock.tsx'
import { Welcome } from './components/Welcome.tsx'
import { Widget } from './components/Widget.tsx'
import './lib/reminders.ts'
import './state/captures.ts'
import './state/couriers.ts'
import './state/history.ts'
import './state/spotify.ts'
import { errorText } from './lib/api.ts'
import { part } from './lib/fresh.ts'
import { WIDGET } from './lib/widget.ts'
import { useInApp } from './state/app.ts'
import { loadAlbums } from './state/albums.ts'
import { loadBoard, useBoard } from './state/board.ts'
import { loadEmotes } from './state/emotes.ts'
import { loadGifs } from './state/gifs.ts'
import { loadLibrary } from './state/library.ts'
import { loadNotices, useNotices } from './state/notices.ts'
import { useRadio } from './state/radio.ts'
import { boot, useSession, worn } from './state/session.ts'
import { loadSocial, useUnread } from './state/social.ts'
import { useSuite } from './state/suite.ts'
import { toast, useUI } from './state/ui.ts'

const AppMode = lazy(() => part(() => import('./components/app/AppMode.tsx')).then(m => ({ default: m.AppMode })))
const StreamPip = lazy(() => part(() => import('./components/StreamPip.tsx')))
/** What someone watches goes on where there's no block for it. */
function Pip() { const on = useTuned(s => !s.views && Object.keys(s.all).length > 0); return on ? <Suspense><StreamPip /></Suspense> : null }
const RadioPlayer = lazy(() => part(() => import('./components/RadioPlayer.tsx')))
/** Plays on whichever board you are, once you've tuned in to a radio. */
function Tuner() { const on = useRadio(s => !!s.tuned); return on ? <Suspense><RadioPlayer /></Suspense> : null }

const Suite = lazy(() => part(() => import('./dev/Suite.tsx')))
/** For admins who use it, see dev/Suite.tsx. */
function DevSuite() { const on = useSuite(s => s.open || s.changes.length > 0), admin = useSession(s => !!s.me?.admin); return on && admin ? <Suspense><Suite /></Suspense> : null }

const Extras = lazy(() => part(() => import('./components/Extras.tsx')))
const ASKS = ['panel', 'lightbox', 'viewer', 'source', 'editGroup', 'templates', 'guests', 'notes', 'wires', 'guide', 'discord'] as const
/** What isn't there at first loads once the browser has a moment, or right when it's asked for. */
function Later({ small = false }: { small?: boolean }) {
  const loaded = useBoard(s => s.loaded), asked = useUI(s => ASKS.some(k => s[k])), [on, go] = useState(false)
  useEffect(() => {
    if (!loaded || on) return
    // Safari has no idle callbacks.
    if (!('requestIdleCallback' in window)) { const t = setTimeout(() => go(true), 300); return () => clearTimeout(t) }
    const wait = requestIdleCallback(() => go(true), { timeout: 1200 })
    return () => cancelIdleCallback(wait)
  }, [loaded, on])
  useEffect(() => { if (asked) go(true) }, [asked])
  return on || asked ? <Suspense><Extras small={small} /></Suspense> : null
}

/** Boards, bottom left. On a phone, everything is at the bottom. */
function Places() { useLooking(); return usePhone() ? <Phone /> : <Boards /> }
/** On a phone there's no top bar: what's on it is at the bottom too, and in your profile. */
function Top() { return usePhone() ? null : <TopBar /> }

export function App() {
  const { ready, error, closed } = useSession()
  const id = useSession(s => (s.me?.mustChange ? undefined : s.me?.id)), choosing = useSession(s => s.me?.mustChange)
  const unread = useUnread(), app = useInApp()
  // Requests and pings in chats are counted already. The icon of the app shows it all.
  const waiting = unread + useNotices(s => s.list.filter(n => !n.seen && !['request', 'ping'].includes(n.kind)).length)
  useEffect(() => { void (waiting && id ? navigator.setAppBadge?.(waiting) : navigator.clearAppBadge?.())?.catch(() => {}) }, [waiting, id])
  useEffect(() => { if (!WIDGET) document.title = unread ? `(${unread}) VoidSync` : 'VoidSync' }, [unread])
  useEffect(() => {
    if (!id) return
    // Blocks can show up before the library and chats have arrived.
    for (const load of [loadBoard, loadLibrary, loadSocial, loadAlbums, loadGifs, loadEmotes, loadNotices]) load().catch(e => toast(errorText(e)))
  }, [id])

  const still = useSession(s => worn(s).calm)
  // A file dropped beside a chat shouldn't replace the page.
  useEffect(() => {
    const keep = (e: DragEvent) => { if (!e.defaultPrevented && e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'none' } }
    addEventListener('dragover', keep); addEventListener('drop', keep)
    return () => { removeEventListener('dragover', keep); removeEventListener('drop', keep) }
  }, [])

  return (
    <MotionConfig reducedMotion={still ? 'always' : 'user'}>
      {id && WIDGET ? <><Widget /><Tuner /><Later small /><Hints /><InLine /><Renew /><ContextMenu /><ProfileCard /><FullProfile /></> : id ? <>{app ? <Suspense><AppMode /></Suspense> : <><Canvas /><Compass /><Top /></>}<VoidDock /><div className="strips"><TryingOn /><TourStrip /><LiveStrip /></div>{!app && <Places />}<Tuner /><Pip /><QuickSearch /><Hints /><Welcome /><InLine /><Renew /><Pitch /><DevSuite /><Later /><ContextMenu /><ProfileCard /><FullProfile /></> : choosing ? <><Sky /><NewPassword /></> : closed !== null ? <><Sky /><Closed message={closed} /></> : ready ? <><Sky /><AuthScreen /></> : error && (
        <main className="offline"><p>{error}</p><button className="btn primary" onClick={() => void boot()}>Try again</button></main>
      )}
      <Toasts />
    </MotionConfig>
  )
}
