import { lazy, Suspense, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { LogOut, X } from 'lucide-react'
import type { FollowSource } from '../../../shared/types.ts'
import { errorText } from '../lib/api.ts'
import { pixivArtist, youtubeChannel } from '../lib/feeds.ts'
import { suggest } from '../lib/tags.ts'
import { toggleFollow, useLibrary } from '../state/library.ts'
import { signOut, updateMe, useSession } from '../state/session.ts'
import { useUI } from '../state/ui.ts'
import { Accounts } from './Accounts.tsx'
import { part } from '../lib/fresh.ts'
import { PingSettings } from './Pings.tsx'
import { ProfilePicture } from './ProfilePicture.tsx'
import { Blocked, Password, Sharing, Status } from './You.tsx'
import { Avatar, bannerStyle, IconButton, spring, SuggestInput, Toggle } from './ui.tsx'

const Admin = lazy(() => part(() => import('./Admin.tsx')).then(m => ({ default: m.Admin })))
const titles = { follows: 'Following', profile: 'Your profile', admin: 'Admin' }

type Found = { value: string; label: string }
const byTag = async (raw: string) => {
  const value = raw.trim().toLowerCase().replace(/ /g, '_')
  return { value, label: value.replace(/_/g, ' ') }
}
/** Each source turns what people paste into something it can follow. */
const sources: Record<FollowSource, { name: string; what: string; placeholder: string; find: (raw: string) => Promise<Found> }> = {
  danbooru: { name: 'Danbooru', what: 'Artists, characters or any tag', placeholder: 'Search tags', find: byTag },
  gelbooru: { name: 'Gelbooru', what: 'Artists, characters or any tag', placeholder: 'Search tags', find: byTag },
  pixiv: { name: 'Pixiv', what: 'Artists, by profile link or ID', placeholder: 'pixiv.net/users/…', find: async raw => {
    const id = raw.match(/users\/(\d+)/)?.[1] ?? raw.match(/^\s*(\d+)\s*$/)?.[1]
    if (!id) throw new Error('Paste a Pixiv profile link or its numeric ID.')
    return { value: id, label: await pixivArtist(id) }
  } },
  twitter: { name: 'X / Twitter', what: 'Accounts', placeholder: '@name', find: async raw => {
    const h = raw.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/(\w{1,15})|^@?(\w{1,15})$/)
    if (!h) throw new Error('Enter an account name such as @hololive_En.')
    return { value: h[1] ?? h[2], label: `@${h[1] ?? h[2]}` }
  } },
  youtube: { name: 'YouTube', what: 'Channels', placeholder: '@handle or channel link', find: async raw => {
    const id = raw.match(/(UC[\w-]{22})/)?.[1]
    if (id) return { value: id, label: id }
    const handle = raw.trim().match(/@([^/?\s]+)/)?.[1] ?? raw.trim()
    const c = await youtubeChannel(handle)
    return { value: c.id, label: c.name }
  } },
}

function Follows({ source }: { source: FollowSource }) {
  const all = useLibrary(s => s.follows)
  const mine = all.filter(f => f.source === source)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const s = sources[source]
  async function add(raw: string) {
    setError(''); setBusy(true)
    try {
      const f = { source, ...(await s.find(raw)) }
      if (!mine.some(x => x.value === f.value)) await toggleFollow(f)
      return true
    } catch (e) { setError(errorText(e)); return false } finally { setBusy(false) }
  }
  return (
    <section className="follow-group">
      <h3>{s.name}</h3><p className="dim">{s.what}</p>
      <SuggestInput label={`Follow on ${s.name}`} placeholder={s.placeholder} suggest={source === 'danbooru' || source === 'gelbooru' ? suggest[source].tags : undefined} onAdd={add} onType={() => setError('')} busy={busy} />
      {error && <p className="error" role="alert">{error}</p>}
      <ul className="chips">
        <AnimatePresence mode="popLayout">
          {mine.map(f => (
            <motion.li key={f.value} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={spring}>
              {f.label}<button aria-label={`Unfollow ${f.label}`} onClick={() => void toggleFollow(f)}><X size={13} /></button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  )
}

function ExplicitSetting() {
  const on = useSession(s => s.me!.explicit), [asking, setAsking] = useState(false)
  return (
    <section className="accounts">
      <h3>Explicit pictures</h3>
      <Toggle label="Show explicit pictures in chats" hint="Adults only. While this is off, they’re blurred with a warning." on={on} onChange={want => (want ? setAsking(true) : void updateMe({ explicit: false }))} />
      {asking && !on && <div className="field" role="alert"><span>Are you 18 or older?</span>
        <div className="row"><button className="btn primary" onClick={() => { setAsking(false); void updateMe({ explicit: true }) }}>Yes, show them</button><button className="btn" onClick={() => setAsking(false)}>No</button></div></div>}
    </section>
  )
}

function Profile() {
  const me = useSession(s => s.me)!
  const [name, setName] = useState(me.displayName)
  const [hue, setHue] = useState(me.hue)
  const [bio, setBio] = useState(me.bio)
  useEffect(() => { setName(me.displayName); setHue(me.hue); setBio(me.bio) }, [me.displayName, me.hue, me.bio])
  return (
    <>
      <div className={`profile ${me.banner ? 'bannered' : ''}`} style={bannerStyle(me)}><Avatar user={{ displayName: name || me.username, hue, avatar: me.avatar }} size={76} /><div><b>{me.displayName}</b><span className="dim">@{me.username}</span></div></div>
      <Status />
      <ProfilePicture />
      <p className="dim">Friends add you with your username.</p>
      <form className="field" onSubmit={e => { e.preventDefault(); void updateMe({ displayName: name.trim(), hue, bio: bio.trim() }) }}>
        <label className="field"><span className="label">Display name</span><input value={name} maxLength={32} required onChange={e => setName(e.target.value)} /></label>
        <label className="field"><span className="label">About you</span><textarea value={bio} maxLength={300} rows={3} placeholder="Shown when someone clicks your name" onChange={e => setBio(e.target.value)} /></label>
        <label className="field"><span className="label">Colour without a picture</span><input className="hue" type="range" min={0} max={359} value={hue} onChange={e => setHue(+e.target.value)} /></label>
        <button className="btn primary" disabled={!name.trim() || (name.trim() === me.displayName && hue === me.hue && bio.trim() === me.bio)}>Save profile</button>
      </form>
      <ExplicitSetting />
      <PingSettings />
      <Sharing />
      <Accounts />
      <Password />
      <Blocked />
      <button className="btn" onClick={() => { useUI.setState({ panel: null }); void signOut() }}><LogOut size={16} />Sign out</button>
    </>
  )
}

export function SidePanel() {
  const asked = useUI(s => s.panel), admin = useSession(s => s.me!.admin), panel = asked === 'admin' && !admin ? null : asked
  const close = () => useUI.setState({ panel: null })
  useEffect(() => {
    if (!panel) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [panel])
  return (
    <AnimatePresence>
      {panel && (
        <motion.aside key="panel" className="side" aria-label={titles[panel]} initial={{ x: '110%' }} animate={{ x: 0 }} exit={{ x: '110%' }} transition={{ type: 'spring', stiffness: 340, damping: 34 }}>
          <header><h2>{titles[panel]}</h2><IconButton label="Close" onClick={close}><X size={18} /></IconButton></header>
          <div className="scroll pad">
            {panel === 'profile' ? <Profile /> : panel === 'admin' ? <Suspense><Admin /></Suspense> : <>
              <p className="dim">Blocks set to “Following” show new work from everything listed here.</p>
              {(Object.keys(sources) as FollowSource[]).map(s => <Follows key={s} source={s} />)}
            </>}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
