/** The window of FullProfile.tsx. The widgets are in Widgets.tsx. */
import { useEffect, useRef, useState } from 'react'
import { Check, ImageUp, MessageCircle, Pencil, Plus, UserPlus, X } from 'lucide-react'
import type { Me, Profile, ProfileWidget, User } from '../../../../shared/types.ts'
import { Entry } from '../../blocks/activity.tsx'
import { GroupFace } from '../../blocks/chat/GroupFace.tsx'
import { api, errorText, get } from '../../lib/api.ts'
import { useOverlay } from '../../lib/overlay.ts'
import { useNow } from '../../lib/time.ts'
import { shrunk, upload } from '../../lib/upload.ts'
import { showChat } from '../../state/board.ts'
import { updateMe, useSession } from '../../state/session.ts'
import { openDm, useSocial } from '../../state/social.ts'
import { toast } from '../../state/ui.ts'
import { useProfile } from '../FullProfile.tsx'
import { ProfilePicture } from '../ProfilePicture.tsx'
import { Named } from '../flair/Named.tsx'
import { Picker } from '../flair/Picker.tsx'
import { Worn } from '../flair/Worn.tsx'
import { useTrying } from '../../state/flair.ts'
import { Avatar, bannerStyle, IconButton, modes } from '../ui.tsx'
import { lineOf } from '../../state/focus.ts'
import { Ends } from '../You.tsx'
import { AddWidget, WidgetBox } from './Widgets.tsx'
import './profile.css'

export default function Window({ user }: { user: User }) {
  const dialog = useRef<HTMLDialogElement>(null), close = () => useProfile.setState({ open: null }), me = useSession(s => s.me!), mine = user.id === me.id, editing = useProfile(s => s.editing) && mine, edit = (editing: boolean) => useProfile.setState({ editing })
  const { friends, online, notes, conversations, outgoing } = useSocial(), [p, setP] = useState<Profile | null>(null), [gone, setGone] = useState(''), [tab, setTab] = useState<'board' | 'activity'>('board'), [adding, setAdding] = useState(false), now = useNow()
  useOverlay(dialog, true, close)
  useEffect(() => { let on = true; get<Profile>(`/users/${user.id}/profile`).then(x => on && setP(x), e => on && setGone(errorText(e))); return () => { on = false } }, [user.id, friends, me])
  const trying = useTrying(s => s.on), u = mine ? { ...me, flair: trying ?? me.flair } : p ?? user, here = mine || online.includes(user.id), kept = notes[user.id], widgets = mine ? me.widgets : p?.widgets ?? [], groups = mine ? [] : conversations.filter(c => c.type === 'group' && c.members.some(m => m.id === user.id)), friend = friends.some(f => f.id === user.id)
  async function save(next: ProfileWidget[]) {
    const before = useSession.getState().me!
    useSession.setState({ me: { ...before, widgets: next } })
    try { useSession.setState({ me: await api<Me>('PUT', '/me/widgets', { widgets: next }) }) } catch (e) { useSession.setState({ me: before }); toast(errorText(e)) }
  }
  const [lifted, lift] = useState<string | null>(null)
  const move = (to: string) => { if (!lifted || lifted === to) return; const all = widgets.filter(w => w.id !== lifted), it = widgets.find(w => w.id === lifted)!; all.splice(widgets.findIndex(w => w.id === to), 0, it); void save(all) }
  const pronouns = mine ? me.pronouns : p?.pronouns, bio = mine ? me.bio : p?.bio
  return (
    <dialog ref={dialog} className={`full-profile ${editing ? 'dressing' : ''}`} aria-label={`Profile of ${u.displayName}`} onCancel={e => { e.preventDefault(); close() }} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); if (e.target === e.currentTarget && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close() }}>
      {editing && <Picker me={me} />}
      <div className="profile-room"><div className="frame" tabIndex={-1} data-first>
        <aside><div className="top" style={{ '--h': u.hue, ...bannerStyle(u) } as object}>{editing && <Banner me={me} />}</div>
          <div className="scroll">
            <Avatar user={u} online={here} size={112} />
            {editing ? <Edit me={me} onDone={() => edit(false)} /> : <>
              <h2><Named user={u} name={kept?.nick} /></h2><p className="at">{kept?.nick && `${u.displayName}, `}{u.username}{pronouns && ` • ${pronouns}`}</p>
              <p className="now"><i className={u.focus ? 'focus' : here ? u.mode : 'off'} />{lineOf(u) || (here ? modes[u.mode] : 'Offline')}</p>
              {gone && <p className="error">{gone}</p>}
              <div className="row">{mine ? <button type="button" className="btn primary" onClick={() => edit(true)}><Pencil size={15} />Edit profile</button>
                : friend ? <button type="button" className="btn primary" onClick={() => { close(); openDm(user.id).then(showChat, e => toast(errorText(e))) }}><MessageCircle size={16} />Message</button>
                  : <button type="button" className="btn primary" disabled={outgoing.some(f => f.id === user.id)} onClick={() => void api('POST', '/friends', { username: u.username }).catch(e => toast(errorText(e)))}><UserPlus size={16} />{outgoing.some(f => f.id === user.id) ? 'Request sent' : 'Add friend'}</button>}</div>
              {bio && <><h4>About me</h4><p className="bio">{bio}</p></>}
              {p && <><h4>Here since</h4><p>{new Date(p.since).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}</p></>}
              {groups.length > 0 && <><h4>Groups you share</h4><div className="shared-groups">{groups.map(g => <button key={g.id} type="button" onClick={() => { close(); showChat(g.id) }}><GroupFace chat={g} size={24} />{g.name}</button>)}</div></>}
            </>}
          </div></aside>
        <section>
          <header role="tablist"><button type="button" role="tab" aria-selected={tab === 'board'} onClick={() => setTab('board')}>Board</button><button type="button" role="tab" aria-selected={tab === 'activity'} onClick={() => setTab('activity')}>Activity</button><IconButton label="Close" onClick={close}><X size={19} /></IconButton></header>
          <div className="scroll">
            {tab === 'activity' ? <div className="activity">{p?.activity.map(a => <Entry key={a.id} a={a} now={now} />)}{p && !p.activity.length && <p className="nothing">{mine ? 'What you save, watch and finish shows up here once you share it, under Settings, Privacy and content.' : 'Nothing they share with you yet.'}</p>}</div>
              : <div className="widgets">
                {widgets.map(w => <WidgetBox key={w.id} w={w} p={p} mine={mine} onChange={n => void save(widgets.map(x => (x.id === n.id ? n : x)))} onRemove={() => void save(widgets.filter(x => x.id !== w.id))}
                  drag={mine ? { draggable: true, onDragStart: e => { if ((e.target as Element) !== e.currentTarget) return; lift(w.id); e.dataTransfer.setData('text/x-widget', w.id); e.dataTransfer.effectAllowed = 'move' }, onDragOver: e => { if (lifted) e.preventDefault() }, onDrop: e => { if (lifted) { e.preventDefault(); move(w.id) } }, onDragEnd: () => lift(null) } : undefined} />)}
                {mine && widgets.length < 8 && (adding ? <AddWidget has={widgets} onAdd={w => { setAdding(false); void save([...widgets, w]) }} onClose={() => setAdding(false)} /> : <button type="button" className="add-widget" onClick={() => setAdding(true)}><Plus size={20} />Add a widget</button>)}
                {!mine && p && !widgets.length && <p className="nothing">{p.displayName} hasn’t put anything here yet.</p>}
              </div>}
          </div>
        </section>
      </div><Worn flair={u.flair} r={20} /></div>
    </dialog>
  )
}

function Banner({ me }: { me: Me }) {
  const input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false)
  const run = async (job: () => Promise<unknown>) => { setBusy(true); try { await job() } catch (e) { toast(errorText(e)) } finally { setBusy(false) } }
  return <div className="row"><button type="button" className="btn" disabled={busy} onClick={() => input.current!.click()}><ImageUp size={15} />{busy ? 'One moment…' : me.cover ? 'Another banner' : 'Upload a banner'}</button>{me.cover && <button type="button" className="btn" disabled={busy} onClick={() => void run(() => api('DELETE', '/me/cover'))}>Remove</button>}
    <input ref={input} type="file" hidden accept="image/*" onChange={e => { const f = e.target.files![0]; e.target.value = ''; if (f) void run(async () => upload('PUT', '/me/cover', f.type === 'image/gif' ? f : await shrunk(f, 1200))) }} /></div>
}
function Edit({ me, onDone }: { me: Me; onDone: () => void }) {
  const [d, set] = useState({ displayName: me.displayName, pronouns: me.pronouns, status: me.status, bio: me.bio }), [until, setUntil] = useState(me.statusUntil), field = (k: keyof typeof d) => ({ value: d[k], onChange: (e: { target: { value: string } }) => set({ ...d, [k]: e.target.value }) })
  return (
    <form className="field" onSubmit={e => { e.preventDefault(); void updateMe({ displayName: d.displayName.trim(), pronouns: d.pronouns.trim(), status: d.status.trim(), statusUntil: until && until > Date.now() ? until : null, bio: d.bio.trim() }); onDone() }}>
      <ProfilePicture />
      <label className="field"><span className="label">Display name</span><input {...field('displayName')} maxLength={32} required /></label>
      <label className="field"><span className="label">Pronouns</span><input {...field('pronouns')} maxLength={24} placeholder="Only if you like" /></label>
      <label className="field"><span className="label">Status</span><input {...field('status')} maxLength={80} placeholder="What are you up to?" /></label>
      {d.status.trim() && <Ends until={until} onChange={setUntil} />}
      <label className="field"><span className="label">About me</span><textarea {...field('bio')} maxLength={300} rows={4} /></label>
      <div className="row"><button className="btn primary" disabled={!d.displayName.trim()}><Check size={16} />Save</button><button type="button" className="btn" onClick={onDone}>Cancel</button></div>
    </form>
  )
}
