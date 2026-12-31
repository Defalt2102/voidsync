/** Everything VoidSync connects to: the page Connections in the settings. Discord and the companion are among the useful settings. */
import { DiscordData } from './DiscordData.tsx'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { alreadyIn } from '../../../sources/danbooru.ts'
import type { Keys } from '../../../sources/keys.ts'
import { api, errorText } from '../lib/api.ts'
import { useCompanion, viaCompanion } from '../lib/companion.ts'
import { tryDirect, useBlocked } from '../lib/relay.ts'
import { setKeys, useKeys } from '../state/keys.ts'
import { useSession } from '../state/session.ts'
import { toast, useUI } from '../state/ui.ts'
import { linkSpotify, unlinkSpotify, useSpotify, wrongAddress } from '../state/spotify.ts'
import { canCarry, connectHere, disconnect, loadCouriers, useCouriers } from '../state/couriers.ts'
import { signInToPixiv, usePixivState } from '../state/pixiv.ts'
import { signInToX, useX } from '../state/x.ts'
import { outdated, updatable } from './CompanionGuide.tsx'

const Row = ({ name, text, children }: { name: string; text: ReactNode; children?: ReactNode }) => (
  <div className="account"><span><b>{name}</b><small>{text}</small></span>{children}</div>
)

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
      {fields.map(([k, label]) => <input key={k} type={k === 'danbooruLogin' ? 'text' : 'password'} placeholder={label} aria-label={label} autoComplete="off" spellCheck={false} value={draft[k] ?? ''} onChange={e => { setDraft({ ...draft, [k]: e.target.value.replace(/[\u200b-\u200f\u2060\ufeff]/g, '').trim() }); setError('') }} />)}
      <button className="btn" disabled={busy || fields.some(([k]) => !draft[k])}>{busy ? 'Checking…' : 'Add'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  )
}
/** The form only shows once it's asked for. */
function KeyRow({ name, text, ...form }: { name: string; text: string; fields: [keyof Keys, string][]; onSave?: (k: Keys) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  return <><Row name={name} text={text}><button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Cancel' : 'Add key'}</button></Row>{open && <KeyForm {...form} />}</>
}
async function checkDanbooru(k: Keys) {
  const ask = (path: string, params: Record<string, string>) => {
    const url = `https://danbooru.donmai.us/${path}.json?${new URLSearchParams({ login: k.danbooruLogin!, api_key: k.danbooruKey!, ...params })}`
    return (useCompanion.getState().version ? viaCompanion(url) : fetch(url)).catch(() => { throw new Error('Can’t reach Danbooru right now.') })
  }
  // The companion asks for this one without your Danbooru sign-in, so it's about the key alone.
  let res = await ask('profile', { only: 'id,name' })
  // Keys can be limited to parts of Danbooru. Reading posts is all that's needed.
  if (res.status === 403) {
    res = await ask('posts', { limit: '1' })
    if (res.status === 401 && alreadyIn(await res.clone().text())) return
  }
  if (res.status === 403) throw new Error('This key isn’t allowed to read posts. On Danbooru, let it read posts from any IP address, or add one without limits.')
  if (res.status === 401) throw new Error('Danbooru doesn’t accept this name and key. It takes your user name, not your email address, and a key from your profile there, not your password.')
  if (!res.ok) throw new Error(`Danbooru couldn’t check this right now (HTTP ${res.status}). Try again.`)
}

function Companion({ version }: { version: string | null }) {
  const old = outdated(version), more = !old && updatable(version)
  return (
    <Row name="Companion" text={old ? 'There’s a newer version.' : more ? 'Connected, and works. The newest one sends pictures and links from any site straight to one of your last four chats, with a right-click.' : version ? 'Connected. Feeds load from this browser.' : 'A small extension that lets your browser show Danbooru’s pictures, Pixiv, X, streams and news here.'}>
      {(!version || old || more) && <button className={`btn ${more ? '' : 'primary'}`} onClick={() => useUI.setState({ guide: true, panel: null })}>{old || more ? 'Update' : 'Set up'}</button>}</Row>
  )
}

/** Browsers whose right-click menu sends to chats. They show up here by themselves, see state/couriers.ts. */
function Couriers() {
  const list = useCouriers(s => s.list), version = useCompanion(s => s.version)
  useEffect(() => { void loadCouriers().catch(() => {}) }, [])
  const shown = list?.filter(c => c.on || (c.here && canCarry(version))) ?? []
  const run = (job: Promise<unknown>) => void job.catch(e => toast(errorText(e)))
  return shown.length > 0 && <>
    <h3>Right-click to send</h3>
    <p className="dim">In these browsers, the companion can put pictures and links into your chats. It can’t read them, and it doesn’t know your password. Signing out there ends it too.</p>
    {shown.map(c => <Row key={c.id} name={c.here ? `${c.name} (this one)` : c.name} text={c.on ? `Last used ${new Date(c.used).toLocaleDateString('en', { month: 'long', day: 'numeric' })}` : 'Disconnected'}>
      {c.on ? <button className="btn" onClick={() => run(disconnect(c))}>Disconnect</button> : <button className="btn" onClick={() => run(connectHere())}>Connect</button>}</Row>)}
  </>
}

/** Whole songs in the radio, and what's playing in a Jam. */
function Spotify() {
  const possible = useSession(s => !!s.features.spotify), admin = useSession(s => s.me!.admin), { link, trouble } = useSpotify(), [busy, setBusy] = useState(false)
  const wrong = wrongAddress()
  if (link) return <Row name="Spotify" text={trouble ?? `Linked as ${link.name}, in this browser. The radio’s settings let you play Spotify links from Spotify, and your Jams show what’s on.`}><button className="btn" onClick={unlinkSpotify}>Unlink</button></Row>
  if (!possible) return <Row name="Spotify" text={admin ? 'For Jams that show what’s on, and songs straight from Spotify. The radio plays Spotify links without it. It needs a Spotify app of yours first.' : 'Not set up on this server yet.'}>{admin && <button className="btn" onClick={() => useUI.setState({ panel: 'admin' })}>Set up</button>}</Row>
  return <Row name="Spotify" text={wrong ?? 'Not needed for Spotify links, the radio plays those anyway. With Premium they can come straight from Spotify, and your Jams show what’s on. The sign-in stays in this browser.'}>
    {!wrong && <button className="btn primary" disabled={busy} onClick={() => { setBusy(true); linkSpotify().catch(e => { toast(errorText(e)); setBusy(false) }) }}>Link</button>}</Row>
}

export function DiscordPart() {
  const discord = useSession(s => s.me!.discord), features = useSession(s => s.features), [busy, setBusy] = useState(false)
  const unlink = () => { setBusy(true); api('DELETE', '/discord').catch(e => toast(errorText(e))).finally(() => setBusy(false)) }
  return (
    <section className="accounts"><h3>Discord</h3>
      <Row name={discord !== null ? 'Linked' : 'Link your account'} text={discord !== null ? `As ${discord}` : features.discord
        ? `Brings your banner and picture here${features.discordFriends ? ', and finds your Discord friends. That reads your friends list' : ''}.` : 'Not set up on this server yet.'}>
        {discord !== null ? <button className="btn" disabled={busy} onClick={() => unlink()}>Unlink</button>
          : features.discord && <button className="btn primary" onClick={() => useUI.setState({ discord: true })}>Link</button>}
      </Row>
      {discord !== null && features.discordApp && <Row name="VoidSync in Discord’s own menus" text="Add it to your Discord account. Type /watch anywhere there, with or without a link, to open a watchroom and post a card to join it. Or right-click a message there (on a phone, hold it), choose Apps, then “Send to VoidSync”, and pick a chat, your notes or a folder. VoidSync only gets that one message.">
        <a className="btn" target="_blank" rel="noreferrer" href={`https://discord.com/oauth2/authorize?${new URLSearchParams({ client_id: features.discordApp, integration_type: '1', scope: 'applications.commands' })}`}>Add to Discord</a></Row>}
      {(discord !== null || features.discord) && <details className="discord-more"><summary>What VoidSync does with your Discord data</summary><DiscordData /></details>}
    </section>
  )
}
/** Not where the server loads the feeds. */
export function CompanionPart() {
  const features = useSession(s => s.features), version = useCompanion(s => s.version)
  return !features.serverFeeds && !features.demo && <section className="accounts"><h3>Companion</h3><Companion version={version} /></section>
}

export function Accounts() {
  const features = useSession(s => s.features), blocked = useBlocked(), keys = useKeys(), version = useCompanion(s => s.version), x = useX(s => s.state), pixiv = usePixivState().state
  const added = (name: string, text: string, clear: Keys) => <Row name={name} text={text}><button className="btn" onClick={() => setKeys(clear)}>Remove</button></Row>
  return (
    <section className="accounts">
      <h3>Music</h3>
      <Spotify />
      {!features.serverFeeds && !features.demo && <>
        <h3>Sites in this browser</h3>
        <p className="dim">Feeds load from your own browser and connection. Sign-ins and keys stay in this browser and never reach the VoidSync server.</p>
        {version && features.relay && (['Danbooru', 'Pixiv'] as const).filter(s => (blocked[s] ?? 0) > Date.now()).map(s => (
          <Row key={s} name={`${s} is blocked here`} text={`Your country or provider seems to block it, so it comes through your VoidSync server, without your ${s} account.`}><button className="btn" onClick={() => tryDirect(s)}>Try directly</button></Row>))}
        {version && <>
          {pixiv !== 'none' && <Row name="Pixiv" text={pixiv === 'in' ? 'Signed in. Pixiv blocks can show sensitive and R-18 works, if you turn them on in the block settings.' : pixiv === 'checking' ? 'Checking…'
            : pixiv === 'out' ? 'Not signed in. You sign in on pixiv.net itself, and VoidSync notices by itself.' : 'VoidSync couldn’t tell whether you’re signed in.'}>
            {(pixiv === 'out' || pixiv === 'unsure') && <button className="btn" onClick={signInToPixiv}>Sign in<ExternalLink size={14} /></button>}</Row>}
          <Row name="X / Twitter" text={x === 'in' ? 'Signed in. X blocks show your real X feed.' : 'Sign in on x.com in this browser, and X blocks show your real X feed. X may object to being shown inside other apps, so this is at your own risk.'}>
            {x === 'out' && <button className="btn" onClick={signInToX}>Sign in<ExternalLink size={14} /></button>}</Row>
        </>}
        {keys.danbooruKey ? added('Danbooru', `Signed in as ${keys.danbooruLogin}`, { danbooruLogin: '', danbooruKey: '' }) : <>
          <KeyRow name="Danbooru" text="Works without an account. Yours can raise the limits. The API key is on your Danbooru profile page." fields={[['danbooruLogin', 'Danbooru name'], ['danbooruKey', 'API key']]} onSave={checkDanbooru} /></>}
        {version && (keys.holodex ? added('Holodex', 'Key added. Every live VTuber can be listed.', { holodex: '' }) : <>
          <KeyRow name="Holodex" text="Optional. A free key lists every VTuber who’s live, not only the channels you add. It’s in your account settings on holodex.net." fields={[['holodex', 'Holodex API key']]} /></>)}
      </>}
      <Couriers />
    </section>
  )
}
