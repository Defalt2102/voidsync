/** Your profile. It opens with how things look; everything else is behind the settings button, sorted into categories. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AppWindow, ArrowLeft, Bell, ChevronRight, Eye, KeyRound, Link2, LogOut, Pencil, Settings as Gear, type LucideIcon } from 'lucide-react'
import { signOut, updateMe, useSession } from '../state/session.ts'
import { openProfile, useUI, type Section } from '../state/ui.ts'
import { Accounts } from './Accounts.tsx'
import { AdultToggle } from './AdultToggle.tsx'
import { Appearance } from './Appearance.tsx'
import { CircleList } from './Circles.tsx'
import { showProfile } from './FullProfile.tsx'
import { GetApp } from './GetApp.tsx'
import { PingSettings } from './Pings.tsx'
import { ProfilePicture } from './ProfilePicture.tsx'
import { Blocked, Password, Sharing, Status } from './You.tsx'
import { Named } from './flair/Named.tsx'
import { Avatar, bannerStyle, IconButton } from './ui.tsx'

type Category = Exclude<Section, 'all' | 'looks' | 'follows' | 'admin'>
export const categories: Record<Category, { name: string; what: string; icon: LucideIcon; show: () => ReactNode }> = {
  connections: { name: 'Connections', what: 'Discord, Spotify, X, Pixiv and other accounts', icon: Link2, show: () => <Accounts /> },
  app: { name: 'VoidSync as an app', what: 'Its own icon and window on Android and Windows', icon: AppWindow, show: () => <GetApp /> },
  notifications: { name: 'Notifications', what: 'Sounds, and being told while VoidSync is closed', icon: Bell, show: () => <PingSettings /> },
  privacy: { name: 'Privacy and content', what: 'What friends see, explicit pictures, blocked people', icon: Eye, show: () => <><Sharing /><CircleList /><Explicit /><Blocked /></> },
  account: { name: 'Account', what: 'Password and signing out', icon: KeyRound, show: () => <><Password /><button className="btn" onClick={() => { useUI.setState({ panel: null }); void signOut() }}><LogOut size={16} />Sign out</button></> },
}
export const sectionName = (s: Section | null) => (s === null ? 'Your profile' : s === 'all' ? 'Settings' : categories[s as Category]?.name ?? 'Your profile')

function Explicit() {
  const on = useSession(s => s.me!.explicit)
  return (
    <section className="accounts"><h3>Explicit pictures</h3>
      <AdultToggle label="Show explicit pictures in chats" hint="Adults only. While this is off, they’re blurred with a warning." yes="Yes, show them" on={on} onChange={explicit => void updateMe({ explicit })} />
    </section>
  )
}

/** `apart`: how things look has its own page. */
export function You({ apart }: { apart?: boolean }) {
  const me = useSession(s => s.me)!
  const [name, setName] = useState(me.displayName), [hue, setHue] = useState(me.hue), [bio, setBio] = useState(me.bio)
  useEffect(() => { setName(me.displayName); setHue(me.hue); setBio(me.bio) }, [me.displayName, me.hue, me.bio])
  return (
    <>
      <div className={`profile ${me.banner ? 'bannered' : ''}`} style={bannerStyle(me)}><Avatar user={{ displayName: name || me.username, hue, avatar: me.avatar, flair: me.flair }} size={76} /><div><b><Named user={me} /></b><span className="dim">@{me.username}</span></div></div>
      {!apart && <Appearance />}
      <section className="looks">
        <h3>How others see you</h3>
        <button type="button" className="btn" onClick={() => showProfile(me, true)}><Pencil size={15} />Edit your full profile</button>
        <Status />
        <ProfilePicture />
        <form className="field" onSubmit={e => { e.preventDefault(); void updateMe({ displayName: name.trim(), hue, bio: bio.trim() }) }}>
          <label className="field"><span className="label">Display name</span><input value={name} maxLength={32} required onChange={e => setName(e.target.value)} /><small>Friends add you with your username, @{me.username}.</small></label>
          <label className="field"><span className="label">About you</span><textarea value={bio} maxLength={300} rows={3} placeholder="Shown when someone clicks your name" onChange={e => setBio(e.target.value)} /></label>
          {!me.avatar && <label className="field"><span className="label">Colour behind your initial</span><input className="hue" type="range" min={0} max={359} value={hue} onChange={e => setHue(+e.target.value)} /></label>}
          <button className="btn primary" disabled={!name.trim() || (name.trim() === me.displayName && hue === me.hue && bio.trim() === me.bio)}>Save profile</button>
        </form>
      </section>
    </>
  )
}

const Categories = () => <>
  <ul className="categories">{(Object.keys(categories) as (keyof typeof categories)[]).map(k => {
    const { name, what, icon: Icon } = categories[k]
    return <li key={k}><button type="button" onClick={() => openProfile(k)}><Icon size={20} /><span><b>{name}</b><small>{what}</small></span><ChevronRight size={18} /></button></li>
  })}</ul>
  <p className="dim">VoidSync {__VERSION__}. <button className="link" onClick={() => useUI.setState({ notes: true })}>See what’s new</button> or <button className="link" onClick={() => useUI.setState({ welcome: true, panel: null })}>take the first steps again</button></p>
</>

/** The way back sits in the panel's header, beside the title. */
export const Back = ({ from }: { from: Section }) => <IconButton label="Back" onClick={() => openProfile(from === 'all' ? null : 'all')}><ArrowLeft size={18} /></IconButton>

export function Profile() {
  const asked = useUI(s => s.section), at = asked === 'all' || asked === null || asked in categories ? asked as 'all' | Category | null : null, depth = at === null ? 0 : at === 'all' ? 1 : 2, was = useRef(depth), way = depth < was.current ? -1 : 1
  useEffect(() => { was.current = depth }, [depth])
  return <>
    <div className="pages"><AnimatePresence initial={false} custom={way}>
      <motion.div key={at ?? 'you'} className="scroll pad" custom={way} variants={{ in: (w: number) => ({ x: `${w * 100}%` }), out: (w: number) => ({ x: `${w * -100}%` }) }}
        initial="in" animate={{ x: 0 }} exit="out" transition={{ type: 'spring', stiffness: 380, damping: 38 }}>
        {at === null ? <You /> : at === 'all' ? <Categories /> : categories[at].show()}
      </motion.div></AnimatePresence></div>
    {at === null && <footer><button className="btn primary big" onClick={() => openProfile('all')}><Gear size={18} />Settings</button></footer>}
  </>
}
