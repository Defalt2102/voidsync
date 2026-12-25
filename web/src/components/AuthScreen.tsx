import { useState, type FormEvent } from 'react'
import { motion } from 'motion/react'
import { Moon, Sun } from 'lucide-react'
import { errorText } from '../lib/api.ts'
import { signIn, toggleTheme, useSession } from '../state/session.ts'
import { IconButton, Segmented, spring } from './ui.tsx'

export function AuthScreen({ only }: { only?: 'login' }) {
  const theme = useSession(s => s.theme)
  const [mode, setMode] = useState<'login' | 'register'>(only ?? 'register')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true); setError('')
    try { await signIn(mode, String(f.get('username')), String(f.get('password'))) } catch (err) { setError(errorText(err)); setBusy(false) }
  }
  return (
    <main className={`auth ${busy ? 'entering' : ''}`}>
      <IconButton className="auth-theme" label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={e => toggleTheme(e.currentTarget.getBoundingClientRect())}>
        {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
      </IconButton>
      <motion.div className="auth-hero" initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}>
        <img className="auth-logo" src="/logo.svg" alt="" />
        <h1>VoidSync</h1>
        <p>Danbooru, Gelbooru, Pixiv, X, VTubers and your friends, live on one endless canvas.</p>
      </motion.div>
      <motion.form className="auth-card" onSubmit={submit} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.25 }}>
        {!only && <Segmented label="Account" value={mode} onChange={m => { setMode(m); setError('') }} options={[['register', 'Create account'], ['login', 'Sign in']]} />}
        <label className="field"><span className="label">Username</span>
          <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={20} /></label>
        <label className="field"><span className="label">Password</span>
          <input name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 8 : undefined} />
          {mode === 'register' && <small>At least 8 characters. Keep it safe: only the person who runs this VoidSync can reset it.</small>}</label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary big" disabled={busy}>{mode === 'login' ? 'Sign in' : 'Create account'}</button>
      </motion.form>
    </main>
  )
}
