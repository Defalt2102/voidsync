/** Linked accounts in the profile panel. */
import { useState, type FormEvent, type ReactNode } from 'react'
import { Download, ExternalLink } from 'lucide-react'
import type { Keys } from '../../../sources/keys.ts'
import { api, errorText } from '../lib/api.ts'
import { useCompanion, viaCompanion } from '../lib/companion.ts'
import { sourcesChanged } from '../lib/feeds.ts'
import { setKeys, useKeys } from '../state/keys.ts'
import { useSession } from '../state/session.ts'
import { toast, useUI } from '../state/ui.ts'
import { signInToX, useX } from '../state/x.ts'

const Row = ({ name, text, children }: { name: string; text: ReactNode; children?: ReactNode }) => (
  <div className="account"><span><b>{name}</b><small>{text}</small></span>{children}</div>
)
const SignIn = ({ href }: { href: string }) => <a className="btn" href={href} target="_blank" rel="noreferrer"
  // Coming back from the sign-in window, feeds load again with the new session.
  onClick={() => addEventListener('focus', () => void sourcesChanged(() => {}), { once: true })}>Sign in<ExternalLink size={14} /></a>

/** Keys are typed in once and shown afterwards only as "added". */
function KeyForm({ fields, onSave }: { fields: [keyof Keys, string][]; onSave?: (k: Keys) => Promise<void> }) {
  const [draft, setDraft] = useState<Keys>({})
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try { await onSave?.(draft); setKeys(draft) } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }
  return (
    <form className="key-form" onSubmit={e => void save(e)}>
      {fields.map(([k, label]) => <input key={k} type={k === 'danbooruLogin' ? 'text' : 'password'} placeholder={label} aria-label={label} autoComplete="off" spellCheck={false} value={draft[k] ?? ''} onChange={e => { setDraft({ ...draft, [k]: e.target.value.trim() }); setError('') }} />)}
      <button className="btn" disabled={busy || fields.some(([k]) => !draft[k])}>{busy ? 'Checking…' : 'Add'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  )
}
async function checkDanbooru(k: Keys) {
  const url = `https://danbooru.donmai.us/profile.json?${new URLSearchParams({ login: k.danbooruLogin!, api_key: k.danbooruKey!, only: 'id,name' })}`
  const res = await (useCompanion.getState().version ? viaCompanion(url) : fetch(url)).catch(() => { throw new Error('Can’t reach Danbooru right now.') })
  if (res.status === 401) throw new Error('Danbooru doesn’t accept this name and key.')
  if (!res.ok) throw new Error('Danbooru couldn’t check this right now. Try again.')
}

function Companion({ version }: { version: string | null }) {
  const [open, setOpen] = useState(false), old = useX(s => s.state === 'old')
  if (version && !old) return <Row name="Companion" text="Connected. Feeds load from this browser." />
  return <>
    <Row name="Companion" text={old ? 'There’s a newer version, which can show X right in your blocks.' : 'A small extension for Chrome, Edge, Brave and Opera. Pixiv, X, YouTube and news don’t let web pages read them, and it bridges that.'}>
      <button className="btn primary" aria-expanded={open} onClick={() => setOpen(!open)}>{old ? 'Update' : 'Set up'}</button></Row>
    {open && old && <ol className="steps">
      <li><a href="/companion.zip" download><Download size={14} />Download the companion</a> and unpack it over the old folder.</li>
      <li>Open <code>chrome://extensions</code> and press the reload arrow on the VoidSync companion.</li>
      <li>Load this page again.</li>
    </ol>}
    {open && !old && <ol className="steps">
      <li><a href="/companion.zip" download><Download size={14} />Download the companion</a> and unpack it somewhere it can stay.</li>
      <li>Open <code>chrome://extensions</code> and turn on Developer mode.</li>
      <li>Choose “Load unpacked” and pick the <code>voidsync-companion</code> folder.</li>
      <li>Come back to this page and click the companion’s icon in the toolbar. It connects right away.</li>
    </ol>}
  </>
}

export function Accounts() {
  const discord = useSession(s => s.me!.discord), features = useSession(s => s.features)
  const keys = useKeys(), version = useCompanion(s => s.version), x = useX(s => s.state)
  const [busy, setBusy] = useState(false)
  async function run(job: () => Promise<unknown>) { setBusy(true); try { await job() } catch (e) { toast(errorText(e)) } finally { setBusy(false) } }
  const added = (name: string, text: string, clear: Keys) => <Row name={name} text={text}><button className="btn" onClick={() => setKeys(clear)}>Remove</button></Row>
  return (
    <section className="accounts">
      <h3>Linked accounts</h3>
      <Row name="Discord" text={discord !== null ? `Linked as ${discord}` : features.discord
        ? 'Shows your Discord banner here, and suggests friends. Others who linked Discord will see your name in their suggestions too.' : 'Not set up on this server yet.'}>
        {discord !== null ? <button className="btn" disabled={busy} onClick={() => void run(() => api('DELETE', '/discord'))}>Unlink</button>
          : features.discord && <button className="btn primary" disabled={busy} onClick={() => void run(async () => { location.href = (await api<{ url: string }>('POST', '/discord/link')).url })}>Link</button>}
      </Row>
      {!features.serverFeeds && !features.demo && <>
        <h3>Feeds</h3>
        <p className="dim">Feeds load from your own browser and connection. Sign-ins and keys stay in this browser and never reach the VoidSync server.</p>
        <Companion version={version} />
        {version && <>
          <Row name="Pixiv" text="Sign in on pixiv.net in this browser. The companion uses that."><SignIn href="https://accounts.pixiv.net/login" /></Row>
          <Row name="X / Twitter" text={x === 'in' ? 'Signed in. X blocks show your real X feed.' : 'Sign in on x.com in this browser, and X blocks show your real X feed. X may object to being shown inside other apps, so this is at your own risk.'}>
            {x === 'out' && <button className="btn" onClick={signInToX}>Sign in<ExternalLink size={14} /></button>}</Row>
        </>}
        {keys.danbooruKey ? added('Danbooru', `Signed in as ${keys.danbooruLogin}`, { danbooruLogin: '', danbooruKey: '' }) : <>
          <Row name="Danbooru" text="Works without an account. Yours can raise the limits. The API key is on your Danbooru profile page." />
          <KeyForm fields={[['danbooruLogin', 'Danbooru name'], ['danbooruKey', 'API key']]} onSave={checkDanbooru} /></>}
        {version && (keys.holodex ? added('Holodex', 'Key added. Live and upcoming streams are on.', { holodex: '' }) : <>
          <Row name="Holodex" text="A free key adds live and upcoming VTuber streams. It’s in your account settings on holodex.net." />
          <KeyForm fields={[['holodex', 'Holodex API key']]} /></>)}
      </>}
      <p className="dim">VoidSync {__VERSION__}. <button className="link" onClick={() => useUI.setState({ notes: true })}>See what’s new</button></p>
    </section>
  )
}
