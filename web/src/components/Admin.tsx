/** The admin panel. Only admins get here, and the server checks every step again. */
import { useEffect, useState } from 'react'
import { Copy, KeyRound, Lock, LockOpen } from 'lucide-react'
import type { AdminUser } from '../../../shared/types.ts'
import { errorText } from '../lib/api.ts'
import { loadAdmin, lock, maintain, resetPassword, useAdmin } from '../state/admin.ts'
import { toast } from '../state/ui.ts'
import { Avatar } from './ui.tsx'
import './admin.css'

const run = (p: Promise<unknown>) => p.catch(e => toast(errorText(e)))

function Maintenance({ message }: { message: string | null }) {
  const [text, setText] = useState(''), [asking, setAsking] = useState(false)
  if (message !== null) return (
    <section className="admin-part"><h3>Maintenance</h3>
      <p>VoidSync is closed for everyone but admins. They see: “{message}”</p>
      <button className="btn primary" onClick={() => void run(maintain(false))}>Open VoidSync again</button></section>
  )
  return (
    <section className="admin-part"><h3>Maintenance</h3>
      <p className="dim">Closes VoidSync for everyone but admins. When you open it again, their pages come back by themselves.</p>
      <label className="field"><span className="label">Message (optional)</span><input value={text} maxLength={200} placeholder="Back in an hour" onChange={e => setText(e.target.value)} /></label>
      {asking ? <div className="row"><button className="btn danger" onClick={() => { setAsking(false); void run(maintain(true, text)) }}>Close it now</button><button className="btn" onClick={() => setAsking(false)}>Cancel</button></div>
        : <button className="btn" onClick={() => setAsking(true)}>Close for maintenance</button>}
    </section>
  )
}

function Person({ u }: { u: AdminUser }) {
  const [asking, setAsking] = useState<'reset' | 'lock' | null>(null), [password, setPassword] = useState('')
  const status = u.admin ? 'Admin' : u.locked ? 'Locked' : u.waiting ? 'Password was reset' : ''
  async function go() {
    const what = asking
    setAsking(null)
    if (what === 'lock') return void run(lock(u.id, true))
    try { setPassword(await resetPassword(u.id)) } catch (e) { toast(errorText(e)) }
  }
  return (
    <li className={u.locked ? 'locked' : ''}>
      <div className="row"><Avatar user={u} size={34} /><span className="who"><b>{u.displayName}</b><small>@{u.username}{status && `, ${status.toLowerCase()}`}</small></span></div>
      {!u.admin && !asking && <div className="row">
        <button className="btn" onClick={() => { setPassword(''); setAsking('reset') }}><KeyRound size={15} />Reset password</button>
        {u.locked ? <button className="btn" onClick={() => void run(lock(u.id, false))}><LockOpen size={15} />Unlock</button>
          : <button className="btn danger" onClick={() => setAsking('lock')}><Lock size={15} />Lock</button>}</div>}
      {asking && <div className="field" role="alert"><small>{asking === 'lock' ? `${u.displayName} is signed out everywhere and can’t sign in until you unlock the account. Nothing is deleted.` : `The old password stops working and ${u.displayName} is signed out everywhere. You get a temporary one to pass on.`}</small>
        <div className="row"><button className="btn danger" onClick={() => void go()}>{asking === 'lock' ? 'Lock account' : 'Reset password'}</button><button className="btn" onClick={() => setAsking(null)}>Cancel</button></div></div>}
      {password && <div className="field" role="status"><div className="row"><code>{password}</code><button className="btn" onClick={() => void navigator.clipboard.writeText(password).then(() => toast('Copied.'), () => toast('Select the password and copy it.'))}><Copy size={15} />Copy</button></div>
        <small>Shown only once. {u.displayName} chooses a new password right after signing in with it.</small></div>}
    </li>
  )
}

export function Admin() {
  const view = useAdmin(s => s.view), [error, setError] = useState(''), [q, setQ] = useState('')
  useEffect(() => { loadAdmin().catch(e => setError(errorText(e))) }, [])
  if (!view) return <p className={error ? 'error' : 'dim'}>{error || 'Loading…'}</p>
  const find = q.trim().toLowerCase().replace(/^@/, ''), shown = view.users.filter(u => u.username.toLowerCase().includes(find) || u.displayName.toLowerCase().includes(find))
  return (
    <>
      <Maintenance message={view.maintenance} />
      <section className="admin-part"><h3>Accounts</h3>
        <input value={q} placeholder="Search names" aria-label="Search accounts" onChange={e => setQ(e.target.value)} />
        <ul className="people">{shown.map(u => <Person key={u.id} u={u} />)}</ul>
        {!shown.length && <p className="dim">Nobody by that name.</p>}
      </section>
    </>
  )
}
