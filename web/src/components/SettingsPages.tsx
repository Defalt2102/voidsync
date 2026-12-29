/** The pages of the settings, in their order. The canvas shows them in the side panel (Profile.tsx), Application mode in a window (app/Settings.tsx). */
import type { ReactNode } from 'react'
import { AppWindow, Bell, Eye, Link2, LogOut, Paintbrush, Zap, type LucideIcon } from 'lucide-react'
import { fits } from '../lib/crowd.ts'
import { signOut, updateMe, useSession } from '../state/session.ts'
import { useUI, type Section } from '../state/ui.ts'
import { Accounts, CompanionPart, DiscordPart } from './Accounts.tsx'
import { AdultToggle } from './AdultToggle.tsx'
import { Appearance } from './Appearance.tsx'
import { CircleList } from './Circles.tsx'
import { GetApp } from './GetApp.tsx'
import { PingSettings } from './Pings.tsx'
import { Blocked, Password, Sharing } from './You.tsx'

/** `words`: what someone may look for that isn't in the name. */
interface SettingsPage { name: string; what: string; words: string; icon: LucideIcon; show: () => ReactNode }
export type PageId = Exclude<Section, 'all'>
export const settingsPages: Record<PageId, SettingsPage> = {
  useful: { name: 'Useful Settings', what: 'Explicit pictures, Discord, companion, friend circles, password', words: 'nsfw adult 18 link banner extension update groups change', icon: Zap, show: () => <><Explicit /><DiscordPart /><CompanionPart /><CircleList /><Password /></> },
  looks: { name: 'Appearance', what: 'Themes, colours, background, text size', words: 'dark light accent picture animations blocks corners see-through', icon: Paintbrush, show: () => <Appearance /> },
  notifications: { name: 'Notifications', what: 'Sounds, and being told while VoidSync is closed', words: 'ping message volume push', icon: Bell, show: () => <PingSettings /> },
  privacy: { name: 'Privacy', what: 'What friends see of you, birthday, blocked people', words: 'activity friends sharing watching', icon: Eye, show: () => <><Sharing /><Blocked /></> },
  connections: { name: 'Connections', what: 'Spotify, X, Pixiv, Danbooru and Holodex', words: 'accounts twitter youtube key sign in right-click send', icon: Link2, show: () => <Accounts /> },
  app: { name: 'VoidSync as an app', what: 'Its own icon and window on Android and Windows', words: 'install download program', icon: AppWindow, show: () => <GetApp /> },
}
export const pageIds = Object.keys(settingsPages) as PageId[]
export const findPages = (q: string) => pageIds.filter(id => { const p = settingsPages[id]; return !q || fits(q, p.name, p.what, p.words) })

function Explicit() {
  const on = useSession(s => s.me!.explicit)
  return (
    <section className="accounts"><h3>Explicit pictures</h3>
      <AdultToggle label="Show explicit pictures in chats" hint="Adults only. While this is off, they’re blurred with a warning." yes="Yes, show them" on={on} onChange={explicit => void updateMe({ explicit })} />
    </section>
  )
}
export const SignOut = () => <button type="button" className="btn ghost sign-out" onClick={() => { useUI.setState({ panel: null }); void signOut() }}><LogOut size={16} />Sign out</button>
/** Below the list of pages. */
export const About = () => <p className="dim about">VoidSync {__VERSION__}<br /><button className="link" onClick={() => useUI.setState({ notes: true })}>What’s new</button>, <button className="link" onClick={() => useUI.setState({ welcome: true, panel: null })}>first steps</button></p>
