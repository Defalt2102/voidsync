import { lazy, Suspense, useEffect } from 'react'
import { MotionConfig } from 'motion/react'
import { AuthScreen } from './components/AuthScreen.tsx'
import { Boards } from './components/Boards.tsx'
import { Canvas } from './components/Canvas.tsx'
import { CompanionGuide } from './components/CompanionGuide.tsx'
import { Closed, NewPassword } from './components/Gates.tsx'
import { ContextMenu } from './components/ContextMenu.tsx'
import { DiscordOffer } from './components/DiscordOffer.tsx'
import { GuestDoor } from './components/GuestDoor.tsx'
import { Hints } from './components/Hint.tsx'
import { FullProfile } from './components/FullProfile.tsx'
import { EditGroup } from './blocks/chat/EditGroup.tsx'
import { SourceFinder } from './components/SourceFinder.tsx'
import { Lightbox } from './components/Lightbox.tsx'
import { Phone, usePhone } from './components/Phone.tsx'
import { ProfileCard } from './components/ProfileCard.tsx'
import { QuickSearch } from './components/QuickSearch.tsx'
import { Pitch } from './components/Pitch.tsx'
import { Renew } from './components/Renew.tsx'
import { SendTo } from './components/SendTo.tsx'
import { Connections } from './components/Connections.tsx'
import { SidePanel } from './components/SidePanel.tsx'
import { Sky } from './components/Sky.tsx'
import { useLooking } from './components/Shared.tsx'
import { Templates } from './components/Templates.tsx'
import { Toasts } from './components/Toasts.tsx'
import { TryingOn } from './components/Themes.tsx'
import { TourStrip } from './components/TourStrip.tsx'
import { LiveStrip } from './components/LiveStrip.tsx'
import { useTuned } from './state/tuned.ts'
import { TopBar } from './components/TopBar.tsx'
import { Viewer } from './components/Viewer.tsx'
import { VoidDock } from './components/VoidDock.tsx'
import { Welcome } from './components/Welcome.tsx'
import { Widget } from './components/Widget.tsx'
import { WhatsNew } from './components/WhatsNew.tsx'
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
import { loadBoard } from './state/board.ts'
import { loadEmotes } from './state/emotes.ts'
import { loadGifs } from './state/gifs.ts'
import { loadLibrary } from './state/library.ts'
import { loadNotices, useNotices } from './state/notices.ts'
import { useRadio } from './state/radio.ts'
import { boot, useSession, worn } from './state/session.ts'
import { loadSocial, useUnread } from './state/social.ts'
import { useSuite } from './state/suite.ts'
import { toast } from './state/ui.ts'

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

/** Boards, bottom left. On a phone, everything is at the bottom. */
function Places() { useLooking(); return usePhone() ? <Phone /> : <Boards /> }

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
      {id && WIDGET ? <><Widget /><Tuner /><SidePanel /><Hints /><Lightbox /><Viewer /><SendTo /><Renew /><ContextMenu /><ProfileCard /><FullProfile /><SourceFinder /><EditGroup /></> : id ? <>{app ? <Suspense><AppMode /></Suspense> : <><Canvas /><TopBar /></>}<VoidDock /><div className="strips"><TryingOn /><TourStrip /><LiveStrip /></div>{!app && <Places />}<Tuner /><Pip /><Templates /><GuestDoor /><QuickSearch /><SidePanel /><Hints /><Lightbox /><Viewer /><WhatsNew /><Welcome /><SendTo /><Connections /><Renew /><Pitch /><DevSuite /><CompanionGuide /><DiscordOffer /><ContextMenu /><ProfileCard /><FullProfile /><SourceFinder /><EditGroup /></> : choosing ? <><Sky /><NewPassword /></> : closed !== null ? <><Sky /><Closed message={closed} /></> : ready ? <><Sky /><AuthScreen /></> : error && (
        <main className="offline"><p>{error}</p><button className="btn primary" onClick={() => void boot()}>Try again</button></main>
      )}
      <Toasts />
    </MotionConfig>
  )
}
