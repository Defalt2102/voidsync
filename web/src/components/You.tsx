/** Parts of your profile: status, what friends see, your password, and who you blocked. */
import { useEffect, useState, type FormEvent } from 'react'
import type { Me, Mode } from '../../../shared/types.ts'
import { api, errorText } from '../lib/api.ts'
import { stopFocus, timeOf } from '../state/focus.ts'
import { choosePassword, updateMe, useSession } from '../state/session.ts'
import { useSocial } from '../state/social.ts'
import { toast } from '../state/ui.ts'
import { Shares } from './Shares.tsx'
import { Avatar, modes, Segmented, Toggle } from './ui.tsx'

export function Status() {
  const me = useSession(s => s.me)!, [text, setText] = useState(me.status)
  useEffect(() => setText(me.status), [me.status])
  const save = () => { if (text.trim() !== me.status) void updateMe({ status: text.trim() }) }
  return (
    <div className="field">
      {me.focus && <div className="row own-focus"><span>You’re focusing until {timeOf(me.focus.until)}. Nothing notifies you.</span><button type="button" className="btn" onClick={() => void stopFocus()}>Stop</button></div>}
      <Segmented<Mode> label="Your status" value={me.mode} options={[['on', 'Online'], ['away', 'Away'], ['dnd', 'Busy']]} onChange={mode => void updateMe({ mode })} />
      {me.mode === 'dnd' && <small>{modes.dnd}: messages and pings make no sound and show no notification.</small>}
      <input value={text} maxLength={80} placeholder="What are you up to?" aria-label="Status text" onChange={e => setText(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }} />
      {text.trim() && <Ends until={me.statusUntil} onChange={statusUntil => void updateMe({ status: text.trim(), statusUntil })} />}
    </div>
  )
}

const local = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
const dated = (t: number) => `${new Date(t).toDateString() === new Date().toDateString() ? 'Today' : new Date(t).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })} at ${timeOf(t)}`
const midnight = () => new Date().setHours(24, 0, 0, 0)
/** When a status goes away by itself. Only what's chosen here counts, never what the text says. */
export function Ends({ until, onChange }: { until: Me['statusUntil']; onChange: (until: number | null) => void }) {
  const [own, setOwn] = useState<string | null>(null), at = own ? new Date(own).getTime() : NaN
  const pick = (v: string) => {
    setOwn(v === 'own' ? local(until ?? Math.ceil((Date.now() + 600_000) / 3600_000) * 3600_000) : null)
    if (v === 'never') onChange(null)
    else if (v === 'midnight') onChange(midnight())
    else if (Number(v)) onChange(Date.now() + Number(v) * 60_000)
  }
  return <>
    <label className="row status-ends"><span>Ends</span><select value={own !== null ? 'own' : until ? 'set' : 'never'} onChange={e => pick(e.target.value)}>
      <option value="never">Never</option>{until && <option value="set">{dated(until)}</option>}<option value="30">In 30 minutes</option><option value="60">In 1 hour</option><option value="240">In 4 hours</option><option value="midnight">At midnight</option><option value="own">At a time you pick</option></select></label>
    {own !== null && <div className="row"><input type="datetime-local" aria-label="When your status ends" max="9999-12-31T23:59" value={own} onChange={e => setOwn(e.target.value)} /><button type="button" className="btn primary" disabled={!(at > Date.now())} onClick={() => { onChange(at); setOwn(null) }}>Set</button></div>}
  </>
}

export function Sharing() {
  const me = useSession(s => s.me)!
  return (
    <section className="accounts"><h3>What friends see</h3>
      <Toggle label="Show which watchroom or radio I’m in" hint="Friends can join you there with one click. On Discord, cards from /watch then name you too." on={me.watching} onChange={watching => void updateMe({ watching })} />
      <Toggle label="Show how far I am in shows" hint="On the watchlist, and only for shows a friend has on theirs too." on={me.progress} onChange={progress => void updateMe({ progress })} />
      <OwnBirthday />
      <Shares />
    </section>
  )
}

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString('en', { month: 'long' }))
export const dayName = (day: string) => new Date(2024, +day.slice(0, 2) - 1, +day.slice(3)).toLocaleDateString('en', { month: 'long', day: 'numeric' })
/** A month and a day, written like `05-17`. */
export function PickDay({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  const m = +value.slice(0, 2), d = +value.slice(3), most = (m: number) => new Date(2024, m, 0).getDate(), pick = (m: number, d: number) => onChange(`${String(m).padStart(2, '0')}-${String(Math.min(d, most(m))).padStart(2, '0')}`)
  return (
    <div className="row"><select aria-label="Month" value={m} onChange={e => pick(+e.target.value, d)}>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
      <select aria-label="Day" value={d} onChange={e => pick(m, +e.target.value)}>{Array.from({ length: most(m) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></div>
  )
}
/** Yours, without a year. Also in the birthdays block. */
export function OwnBirthday() {
  const day = useSession(s => s.me?.birthday ?? null), [open, setOpen] = useState(false), [at, setAt] = useState(day ?? '01-01')
  const save = (birthday: string | null) => { setOpen(false); void updateMe({ birthday }) }
  return (
    <div className="field own-birthday"><span className="label">Your birthday</span>
      {open ? <><PickDay value={at} onChange={setAt} />
        <div className="row"><button type="button" className="btn primary" onClick={() => save(at)}>Save</button><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button></div></>
        : <div className="row"><button type="button" className="btn" onClick={() => setOpen(true)}>{day ? dayName(day) : 'Enter it'}</button>{day && <button type="button" className="btn ghost" onClick={() => save(null)}>Remove</button>}</div>}
      <small>{day ? 'Friends and people you share a chat or board with see the day.' : 'Friends and people you share a chat or board with then see it. No year needed.'}</small></div>
  )
}

export function Password() {
  const [open, setOpen] = useState(false), [current, setCurrent] = useState(''), [next, setNext] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function save(e: FormEvent) {
    e.preventDefault(); setError(''); setBusy(true)
    try { await choosePassword(next, current); setOpen(false); setCurrent(''); setNext(''); toast('Your password is changed. Other devices are signed out.') } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  return (
    <section className="accounts"><h3>Password</h3>
      {!open ? <button className="btn" onClick={() => setOpen(true)}>Change password</button> : <form className="field" onSubmit={e => void save(e)}>
        <label className="field"><span className="label">Current password</span><input type="password" autoFocus autoComplete="current-password" required value={current} onChange={e => setCurrent(e.target.value)} /></label>
        <label className="field"><span className="label">New password</span><input type="password" autoComplete="new-password" required minLength={8} maxLength={200} value={next} onChange={e => setNext(e.target.value)} /><small>At least 8 characters.</small></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row"><button className="btn primary" disabled={busy || !current || next.length < 8}>Change password</button><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button></div></form>}
    </section>
  )
}

export function Blocked() {
  const blocked = useSocial(s => s.blocked)
  return blocked.length > 0 && (
    <section className="accounts"><h3>Blocked people</h3>
      {blocked.map(u => <div className="row" key={u.id}><Avatar user={u} size={28} /><span style={{ flex: 1 }}>{u.displayName} <span className="dim">@{u.username}</span></span>
        <button className="btn" onClick={() => void api('DELETE', `/users/${u.id}/block`).catch(e => toast(errorText(e)))}>Unblock</button></div>)}
    </section>
  )
}
