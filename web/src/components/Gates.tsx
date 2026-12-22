/** Screens in front of the board: closed for maintenance, and choosing a password after a reset. */
import { useEffect, useState, type FormEvent } from 'react'
import { get, ApiError, errorText } from '../lib/api.ts'
import { choosePassword, signOut } from '../state/session.ts'
import { AuthScreen } from './AuthScreen.tsx'

export function Closed({ message }: { message: string }) {
  const [signingIn, setSigningIn] = useState(false)
  useEffect(() => {
    if (signingIn) return
    // Loaded afresh once it's open: there may be a new version. An unreachable server is still being worked on.
    const look = setInterval(() => get('/me').then(() => location.reload(), e => { if (e instanceof ApiError && e.status > 0 && e.status < 500) location.reload() }), 5000)
    return () => clearInterval(look)
  }, [signingIn])
  if (signingIn) return <AuthScreen only="login" />
  return (
    <main className="auth">
      <div className="auth-hero"><img className="auth-logo" src="/logo.svg" alt="" /><h1>VoidSync</h1><p role="status">{message}</p></div>
      <div className="auth-card"><p>This page comes back by itself.</p><button className="btn" onClick={() => setSigningIn(true)}>Admin sign-in</button></div>
    </main>
  )
}

export function NewPassword() {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget), password = String(f.get('password'))
    if (password !== f.get('again')) return setError('The two passwords aren’t the same.')
    setBusy(true); setError('')
    try { await choosePassword(password) } catch (err) { setError(errorText(err)); setBusy(false) }
  }
  return (
    <main className="auth">
      <div className="auth-hero"><img className="auth-logo" src="/logo.svg" alt="" /><h1>VoidSync</h1><p>Your password was reset. Choose a new one that only you know.</p></div>
      <form className="auth-card" onSubmit={submit}>
        <label className="field"><span className="label">New password</span><input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={200} autoFocus /><small>At least 8 characters.</small></label>
        <label className="field"><span className="label">New password again</span><input name="again" type="password" autoComplete="new-password" required maxLength={200} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary big" disabled={busy}>Save and continue</button>
        <button type="button" className="btn" onClick={() => void signOut()}>Sign out</button>
      </form>
    </main>
  )
}
