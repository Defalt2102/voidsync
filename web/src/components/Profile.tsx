/** Your profile. What's used most is at the top, how things look comes below, and the rest is behind the settings button (SettingsPages.tsx). */
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ChevronRight, Pencil, Search, Settings as Gear } from 'lucide-react'
import { updateMe, useSession } from '../state/session.ts'
import { openProfile, useUI, type Section } from '../state/ui.ts'
import { Appearance } from './Appearance.tsx'
import { showProfile } from './FullProfile.tsx'
import { ProfilePicture } from './ProfilePicture.tsx'
import { About, findPages, settingsPages, SignOut, type PageId } from './SettingsPages.tsx'
import { Status } from './You.tsx'
import { Named } from './flair/Named.tsx'
import { Avatar, bannerStyle, IconButton } from './ui.tsx'

export const sectionName = (s: Section | null) => (s === null ? 'Your profile' : s === 'all' ? 'Settings' : settingsPages[s].name)

/** `apart`: how things look has its own page. */
export function You({ apart }: { apart?: boolean }) {
  const me = useSession(s => s.me)!
  const [name, setName] = useState(me.displayName), [hue, setHue] = useState(me.hue), [bio, setBio] = useState(me.bio)
  useEffect(() => { setName(me.displayName); setHue(me.hue); setBio(me.bio) }, [me.displayName, me.hue, me.bio])
  return (
    <>
      <div className={`profile ${me.banner ? 'bannered' : ''}`} style={bannerStyle(me)}><Avatar user={{ displayName: name || me.username, hue, avatar: me.avatar, flair: me.flair }} size={76} /><div><b><Named user={me} /></b><span className="dim">@{me.username}</span></div></div>
      <section className="looks">
        <Status />
        <button type="button" className="btn" onClick={() => showProfile(me, true)}><Pencil size={15} />Banner, decorations and widgets</button>
      </section>
      <section className="looks">
        <h3>Picture and name</h3>
        <ProfilePicture />
        <form className="field" onSubmit={e => { e.preventDefault(); void updateMe({ displayName: name.trim(), hue, bio: bio.trim() }) }}>
          <label className="field"><span className="label">Display name</span><input value={name} maxLength={32} required onChange={e => setName(e.target.value)} /><small>Friends add you with your username, @{me.username}.</small></label>
          <label className="field"><span className="label">About you</span><textarea value={bio} maxLength={300} rows={3} placeholder="Shown when someone clicks your name" onChange={e => setBio(e.target.value)} /></label>
          {!me.avatar && <label className="field"><span className="label">Colour behind your initial</span><input className="hue" type="range" min={0} max={359} value={hue} onChange={e => setHue(+e.target.value)} /></label>}
          <button className="btn primary" disabled={!name.trim() || (name.trim() === me.displayName && hue === me.hue && bio.trim() === me.bio)}>Save profile</button>
        </form>
      </section>
      {!apart && <Appearance />}
    </>
  )
}

function Categories() {
  const [q, setQ] = useState(''), found = findPages(q)
  return <>
    <label className="find-setting"><Search size={16} /><input value={q} placeholder="Search" aria-label="Search settings" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && found[0]) openProfile(found[0]) }} /></label>
    <ul className="categories">{found.map(k => {
      const { name, what, icon: Icon } = settingsPages[k]
      return <li key={k}><button type="button" onClick={() => openProfile(k)}><Icon size={20} /><span><b>{name}</b><small>{what}</small></span><ChevronRight size={18} /></button></li>
    })}</ul>
    {!found.length && <p className="dim">Nothing is called that.</p>}
    <SignOut /><About />
  </>
}

/** The way back sits in the panel's header, beside the title. */
export const Back = ({ from }: { from: Section }) => <IconButton label="Back" onClick={() => openProfile(from === 'all' ? null : 'all')}><ArrowLeft size={18} /></IconButton>

export function Profile() {
  const asked = useUI(s => s.section), at = asked, depth = at === null ? 0 : at === 'all' ? 1 : 2, was = useRef(depth), way = depth < was.current ? -1 : 1
  useEffect(() => { was.current = depth }, [depth])
  return <>
    <div className="pages"><AnimatePresence initial={false} custom={way}>
      <motion.div key={at ?? 'you'} className="scroll pad" custom={way} variants={{ in: (w: number) => ({ x: `${w * 100}%` }), out: (w: number) => ({ x: `${w * -100}%` }) }}
        initial="in" animate={{ x: 0 }} exit="out" transition={{ type: 'spring', stiffness: 380, damping: 38 }}>
        {at === null ? <You /> : at === 'all' ? <Categories /> : settingsPages[at as PageId].show()}
      </motion.div></AnimatePresence></div>
    {at === null && <footer><button className="btn primary big" onClick={() => openProfile('all')}><Gear size={18} />Settings</button></footer>}
  </>
}
