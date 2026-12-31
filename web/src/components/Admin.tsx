/** The admin panel. Only admins get here, and the server checks every step again. */
import { useEffect, useState } from 'react'
import { Copy, Download, KeyRound, Lock, LockOpen } from 'lucide-react'
import type { AdminUser, DesktopView, IssuesView, PitchView, SuggestionState } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { askToReload, askToTry, checkIssues, dropIssues, loadAdmin, loadDiscord, loadPages, useDiscord, lock, maintain, makeIssues, resetPassword, sendOlder, setDiscordFriends, setGithub, setMonitor, setSpotify, setYoutube, useAdmin, usePages } from '../state/admin.ts'
import { useMalNews, usePitch } from '../state/pitch.ts'
import { useRenew } from '../state/renew.ts'
import { spotifyRedirect } from '../state/spotify.ts'
import { useSession } from '../state/session.ts'
import { asText, KINDS, loadSuggestions, mark, STATES, takeBack, useSuggestions } from '../state/suggestions.ts'
import { useSuite } from '../state/suite.ts'
import { toast, useUI } from '../state/ui.ts'
import { relative } from '../lib/time.ts'
import { copyText, save } from '../lib/save.ts'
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

/** Pages that were open during an update of the server stay as they were until they're reloaded. */
function NewVersion() {
  const p = usePages(s => s.pages), [busy, setBusy] = useState(false)
  useEffect(() => { void loadPages() }, [])
  if (!p) return null
  const ask = () => { setBusy(true); void run(askToReload().then(() => toast(p.old === 1 ? 'Asked one person to reload.' : `Asked ${p.old} people to reload.`))).finally(() => setBusy(false)) }
  return (
    <section className="admin-part"><h3>New version</h3>
      <p>Version {p.version} is running. {p.old ? `${p.old} of ${p.people} ${p.people === 1 ? 'person' : 'people'} here still ${p.old === 1 ? 'has' : 'have'} an older page open.` : 'Everyone who’s here has it already.'}</p>
      <p className="dim">{p.asked && p.old ? 'You asked them to reload. This number goes down as they do.' : 'Asks them to reload, in a popup with what’s new. Whoever comes back later with an old page gets it too, and everyone else is left alone.'}</p>
      {p.mute > 0 && <p className="dim">{p.mute === 1 ? 'One of them has a page' : `${p.mute} of them have pages`} from before 1.61, which can’t show the popup. Closing VoidSync for maintenance and opening it again reloads those.</p>}
      <div className="row"><button className="btn primary" disabled={busy || !p.old} onClick={ask}>{p.asked && p.old ? 'Ask again' : 'Ask them to reload'}</button>
        <button className="btn" onClick={() => useRenew.setState({ now: { version: p.version, news: p.news, at: Date.now(), preview: true }, later: false })}>See the popup</button></div>
    </section>
  )
}

/** Shows people on the canvas what Application mode is. */
function Advert() {
  const [v, setV] = useState<PitchView | null>(null), [busy, setBusy] = useState(false), load = () => get<PitchView>('/admin/pitch').then(setV)
  useEffect(() => { void load().catch(() => {}) }, [])
  if (!v) return null
  const send = () => { setBusy(true); void run(askToTry('pitch').then(load).then(() => toast('It’s on their screens now.'))).finally(() => setBusy(false)) }
  return (
    <section className="admin-part"><h3>Application mode</h3>
      <p>{v.app} of {v.people} {v.people === 1 ? 'person uses' : 'people use'} it.{v.at > 0 && ` You showed it ${relative(v.at)}${v.waiting ? `, and ${v.waiting} ${v.waiting === 1 ? 'person hasn’t' : 'people haven’t'} seen it yet.` : '.'}`}</p>
      <p className="dim">Opens a popup for everyone on the canvas that shows Application mode, with a button to try it. Whoever isn’t here gets it next time, within a month. Phones don’t show it.</p>
      <div className="row"><button className="btn primary" disabled={busy || v.app === v.people} onClick={send}>{v.at ? 'Show it to everyone again' : 'Show it to everyone'}</button><button className="btn" onClick={() => usePitch.setState({ at: Date.now(), preview: true })}>See the popup</button></div>
    </section>
  )
}

/** Spotify wants every site to have an app of its owner's. */
function SpotifyApp({ client }: { client: string | null }) {
  const [id, setId] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function save(next: string | null) { setBusy(true); setError(''); try { await setSpotify(next); setId('') } catch (e) { setError(errorText(e)) } finally { setBusy(false) } }
  if (client) return <section className="admin-part"><h3>Spotify</h3><p>People can link Spotify in their profile. New ones have to be added under “User Management” in your Spotify dashboard first.</p><button className="btn" disabled={busy} onClick={() => void save(null)}>Turn off</button></section>
  const back = spotifyRedirect().replace('//localhost', '//127.0.0.1')
  return (
    <section className="admin-part"><h3>Spotify</h3>
      <p className="dim">Lets people link Spotify, for whole songs in the radio and live Jams. Spotify allows this for you and five others, for private use. You need Premium.</p>
      <ol>
        <li>Create an app at <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">developer.spotify.com/dashboard</a>. Tick “Web API” and “Web Playback SDK”.</li>
        <li>Give it this redirect address: <button className="link" title="Copy" onClick={() => void navigator.clipboard.writeText(back).then(() => toast('Copied.'), () => toast('Select the address and copy it.'))}>{back}</button></li>
        <li>Under “User Management”, add the Spotify email of everyone who may link.</li>
        <li>Paste the app’s client ID here. The client secret isn’t needed.</li>
      </ol>
      <form className="row" onSubmit={e => { e.preventDefault(); void save(id) }}><input value={id} placeholder="Client ID" aria-label="Client ID of your Spotify app" autoComplete="off" spellCheck={false} onChange={e => { setId(e.target.value.trim()); setError('') }} /><button className="btn primary" disabled={!id || busy}>Save</button></form>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

/** The popup that tells people about it, with a button to connect. */
function MalPopup({ on }: { on: boolean }) {
  const [v, setV] = useState<PitchView | null>(null), [busy, setBusy] = useState(false), load = () => get<PitchView>('/admin/mal-news').then(setV)
  useEffect(() => { void load().catch(() => {}) }, [])
  const send = () => { setBusy(true); void run(askToTry('mal-news').then(load).then(() => toast('It’s on their screens now.'))).finally(() => setBusy(false)) }
  return <>
    <p className="dim">A popup tells everyone about it, with a button to connect. {on ? `It comes by itself once, when someone opens the new version.${v ? ` ${v.waiting === 1 ? '1 person hasn’t' : `${v.waiting} people haven’t`} seen it yet.` : ''}` : 'It goes out once you’ve saved the client ID.'}</p>
    <div className="row"><button className="btn primary" disabled={!on || busy} onClick={send}>Show it to everyone now</button><button className="btn" onClick={() => useMalNews.setState({ at: Date.now(), preview: true, busy: false })}>See the popup</button></div>
  </>
}
/** Like Spotify, MyAnimeList wants an app of the owner's. */
function MalApp() {
  const [at, setAt] = useState<{ client: string | null; back: string } | null>(null), [id, setId] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), on = useSession(s => s.features.mal)
  useEffect(() => { get<{ client: string | null; back: string }>('/admin/mal').then(setAt, e => setError(errorText(e))) }, [on])
  async function save(client: string | null) { setBusy(true); setError(''); try { await api('PUT', '/admin/mal', { client }); setId('') } catch (e) { setError(errorText(e)) } finally { setBusy(false) } }
  if (at?.client) return <section className="admin-part"><h3>MyAnimeList</h3><p>People can import their list in the settings of the Anime Watchlist.</p><button className="btn" disabled={busy} onClick={() => void save(null)}>Turn off</button><MalPopup on /></section>
  return (
    <section className="admin-part"><h3>MyAnimeList</h3>
      <p className="dim">Lets people import their anime list into the Anime Watchlist. It’s free, and you do this once.</p>
      <ol>
        <li>Create an app at <a href="https://myanimelist.net/apiconfig" target="_blank" rel="noreferrer">myanimelist.net/apiconfig</a>. As “App Type”, choose “other”.</li>
        {at && <li>As “App Redirect URL”, enter: <button className="link" title="Copy" onClick={() => void navigator.clipboard.writeText(at.back).then(() => toast('Copied.'), () => toast('Select the address and copy it.'))}>{at.back}</button></li>}
        <li>Paste the app’s client ID here.</li>
      </ol>
      <form className="row" onSubmit={e => { e.preventDefault(); void save(id) }}><input value={id} placeholder="Client ID" aria-label="Client ID of your MyAnimeList app" autoComplete="off" spellCheck={false} onChange={e => { setId(e.target.value.trim()); setError('') }} /><button className="btn primary" disabled={!id || busy}>Save</button></form>
      {error && <p className="error" role="alert">{error}</p>}
      <MalPopup on={false} />
    </section>
  )
}

/** Its new versions come from GitHub, where only this server can look with the owner's token. */
function WindowsProgram({ d }: { d: DesktopView }) {
  const [key, setKey] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function save(next: string | null) { setBusy(true); setError(''); try { await setGithub(next); setKey('') } catch (e) { setError(errorText(e)) } finally { setBusy(false) } }
  if (d.on) return <section className="admin-part"><h3>Windows program</h3>
    <p>{d.version ? `Version ${d.version} is handed out. ` : 'Nothing to hand out yet. '}New versions reach everyone’s program within minutes of being published on GitHub.</p>
    {d.trouble && <p className="error" role="alert">{d.trouble}</p>}
    <button className="btn" disabled={busy} onClick={() => void save(null)}>Turn off and delete the token</button>{error && <p className="error" role="alert">{error}</p>}</section>
  return (
    <section className="admin-part"><h3>Windows program</h3>
      <p className="dim">Lets the Windows program update itself, and everyone here download it. The repository is private, so this server needs a token to read it.</p>
      <ol>
        <li>Create a token at <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">github.com</a>. Under “Repository access”, select only the VoidSync repository.</li>
        <li>Under “Permissions”, add “Contents” and leave it at “Read-only”. Once it expires, you need a new one.</li>
        <li>Paste it here. It stays on this server, and nobody can read it again.</li>
      </ol>
      <form className="row" onSubmit={e => { e.preventDefault(); void save(key) }}><input type="password" value={key} placeholder="github_pat_…" aria-label="GitHub token" autoComplete="off" spellCheck={false} onChange={e => { setKey(e.target.value.trim()); setError('') }} /><button className="btn primary" disabled={!key || busy}>Save</button></form>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
/** Where the VoidMonitor page in Claude asks, see server/monitor.ts. */
function Monitor({ path }: { path: string | null }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), at = path && location.origin + path
  async function turn(on: boolean) { setBusy(true); setError(''); try { await setMonitor(on) } catch (e) { setError(errorText(e)) } finally { setBusy(false) } }
  return (
    <section className="admin-part"><h3>VoidMonitor</h3>
      <p className="dim">Lets your VoidMonitor page in Claude see whether VoidSync and Voidlink are up, who’s here right now, when everyone last used it, and which versions of VoidSync, the companion and the Windows program everyone uses. It can’t change anything.</p>
      {at && <ol>
        <li>In Claude’s settings, add a custom connector with the name <b>VoidMonitor</b>.</li>
        <li>As its address, enter: <button className="link" title="Copy" onClick={() => void copyText(at).then(() => toast('Copied.'), () => toast('Select the address and copy it.'))}>{at}</button></li>
      </ol>}
      {at && <p className="dim">Whoever has this address can see everyone’s names and when they were here, so keep it to yourself.</p>}
      <div className="row">{at ? <><button className="btn" disabled={busy} onClick={() => void turn(false)}>Turn off</button><button className="btn" disabled={busy} onClick={() => void turn(true)}>Make a new address</button></> : <button className="btn primary" disabled={busy} onClick={() => void turn(true)}>Turn on</button>}</div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
/** The companion finds songs without a key. This is for everyone who doesn't have it. */
function SongSearch({ on }: { on: boolean }) {
  const [key, setKey] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function save(next: string | null) { setBusy(true); setError(''); try { await setYoutube(next); setKey('') } catch (e) { setError(errorText(e)) } finally { setBusy(false) } }
  if (on) return <section className="admin-part"><h3>Song search</h3><p>People without the companion can search songs in the radio too, about 100 times a day in total.</p><button className="btn" disabled={busy} onClick={() => void save(null)}>Turn off and delete the key</button></section>
  return (
    <section className="admin-part"><h3>Song search</h3>
      <p className="dim">Optional. With the companion, songs in the radio are found without this. A free YouTube key lets everyone else search too, about 100 times a day in total.</p>
      <ol>
        <li>Create a project at <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">console.cloud.google.com</a> and turn on “YouTube Data API v3”.</li>
        <li>Under “Credentials”, create an API key. Restrict it to that API.</li>
        <li>Paste it here. It stays on this server, and nobody can read it again.</li>
      </ol>
      <form className="row" onSubmit={e => { e.preventDefault(); void save(key) }}><input type="password" value={key} placeholder="API key" aria-label="YouTube API key" autoComplete="off" spellCheck={false} onChange={e => { setKey(e.target.value.trim()); setError('') }} /><button className="btn primary" disabled={!key || busy}>Save</button></form>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

/** The bot that brings emotes also links groups with channels, see server/bridge.ts, and puts “Send to VoidSync” and /watch into Discord, see server/discordmenu.ts. */
function DiscordBot() {
  const v = useDiscord(s => s.view)
  useEffect(() => { void run(loadDiscord()) }, [])
  if (!v) return null
  if (!v.connected) return <section className="admin-part"><h3>Discord bot</h3><p className="dim">{v.on ? 'It isn’t connected right now. VoidSync keeps trying.' : 'Optional. Brings emotes from your Discord server, links groups with channels there, and puts “Send to VoidSync” and /watch into Discord. The readme says how to set it up, under “GIFs and Discord”.'}</p></section>
  return (
    <section className="admin-part"><h3>Discord bot</h3>
      <p>To link a group with a channel, open the group, click its member count and pick “Link to Discord”.</p>
      {v.open === false && <p className="error" role="alert">Only you can add “Send to VoidSync” and /watch to your Discord account so far. To let everyone, turn on “Public Bot” on the Bot page of your Discord application.</p>}
      {v.links.length > 0 && <ul className="admin-people">{v.links.map(l => <li key={l.chat}><div className="row"><span className="who"><b>{l.name}</b><small>#{l.channel} on {l.server}, {l.people} {l.people === 1 ? 'person' : 'people'} here</small></span>
        <button className="btn" onClick={() => void run(api('DELETE', `/conversations/${l.chat}/discord`))}>Unlink</button></div>{l.trouble && <p className="error" role="alert">{l.trouble}</p>}</li>)}</ul>}
      {v.invite && <a className="btn" href={v.invite} target="_blank" rel="noreferrer">Invite the bot to a server</a>}
    </section>
  )
}

/** Discord gives friends lists only to apps it granted access, and nobody but their owner can tell. */
function DiscordFriends({ on }: { on: boolean }) {
  return (
    <section className="admin-part"><h3>Discord friends</h3>
      {on ? <p>“People you may know” shows friends from Discord who are here too. If linking Discord stops with an error about scopes, turn this off again.</p> : <>
        <p className="dim">“People you may know” only shows friends from Discord, so it stays empty until Discord lets your app read friends lists.</p>
        <ol>
          <li>Open your app at <a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer">discord.com/developers</a>, the one VoidSync links accounts with.</li>
          <li>Under “Social SDK”, fill in the form to get access.</li>
          <li>Turn it on here, then link your own Discord to test it. If Discord shows an error, turn it off again.</li>
        </ol></>}
      <button className={`btn ${on ? '' : 'primary'}`} onClick={() => void run(setDiscordFriends(!on))}>{on ? 'Turn off' : 'Discord gave access, turn on'}</button>
    </section>
  )
}

/** Suggestions as issues, written by a GitHub App of the owner's, see server/issues.ts. */
function Issues({ v }: { v: IssuesView }) {
  const [busy, setBusy] = useState(false), older = useSuggestions(s => s.all?.filter(x => x.issue === undefined && !x.wanted && (x.state === 'new' || x.state === 'planned')).length ?? 0)
  const go = (job: Promise<unknown>) => { setBusy(true); void run(job).finally(() => setBusy(false)) }
  if (v.on) return <section className="admin-part"><h3>Suggestions on GitHub</h3>
    <p>Each suggestion becomes an issue in {v.repo}, without the name of who sent it. Marking it as built or not planned closes the issue.</p>
    {v.trouble && <><p className="error" role="alert">{v.trouble}</p><div className="row"><a className="btn" href={`https://github.com/apps/${v.slug}/installations/new`}>Install the app</a><button className="btn" disabled={busy} onClick={() => go(checkIssues())}>Check again</button></div></>}
    {older > 0 && !v.trouble && <button className="btn" disabled={busy} onClick={() => go(sendOlder())}>Send {older} older {older === 1 ? 'one' : 'ones'} too</button>}
    <button className="btn" disabled={busy} onClick={() => go(dropIssues())}>Turn off and delete the key</button></section>
  return <section className="admin-part"><h3>Suggestions on GitHub</h3>
    <p className="dim">Optional. Turns each suggestion into an issue. A small GitHub App of your own writes them, which can do nothing but handle issues in this one repository.</p>
    <ol><li>GitHub opens with everything filled in. Press “Create GitHub App”.</li><li>Pick “Only select repositories”, choose VoidSync and press “Install”. You come back here by yourself.</li></ol>
    <button className="btn primary" disabled={busy} onClick={() => go(makeIssues())}>Set up on GitHub</button></section>
}
/** From everyone's Suggestions block. The server keeps them in a file, see server/suggestions.ts. */
function Suggestions() {
  const all = useSuggestions(s => s.all), [only, setOnly] = useState<SuggestionState | 'all'>('new')
  useEffect(() => { void run(loadSuggestions('all')) }, [])
  if (!all) return null
  const list = all.filter(s => only === 'all' || s.state === only)
  return (
    <section className="admin-part"><h3>Suggestions</h3>
      <select aria-label="Which suggestions" value={only} onChange={e => setOnly(e.target.value as typeof only)}><option value="all">All ({all.length})</option>{(Object.keys(STATES) as SuggestionState[]).map(k => <option key={k} value={k}>{STATES[k]} ({all.filter(s => s.state === k).length})</option>)}</select>
      {list.length > 0 && <div className="row"><button className="btn" onClick={() => void run(copyText(asText(list)).then(() => toast('Copied.')))}><Copy size={15} />Copy these</button><button className="btn" onClick={() => save(new Blob([asText(list)], { type: 'text/markdown' }), 'voidsync-suggestions.md')}><Download size={15} />Download</button></div>}
      <ul className="admin-people suggested">{list.map(s => <li key={s.id}><small>{[KINDS[s.kind], s.about, s.name, new Date(s.at).toLocaleDateString('en', { month: 'short', day: 'numeric' }), s.version].filter(Boolean).join(', ')}{s.issue !== undefined && <>, <a href={`https://github.com/defalt2102/voidsync/issues/${s.issue}`} target="_blank" rel="noreferrer">issue #{s.issue}</a></>}</small><p>{s.text}</p>
        <div className="row"><select aria-label="State" value={s.state} onChange={e => void run(mark(s.id, e.target.value as SuggestionState))}>{Object.entries(STATES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><button className="btn" onClick={() => void run(takeBack(s.id))}>Delete</button></div></li>)}</ul>
      {!list.length && <p className="dim">{all.length ? 'None of these.' : 'Nobody suggested anything yet.'}</p>}
      <p className="dim">They’re in <code>suggestions.jsonl</code> in the data folder of the server, one per line.</p>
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
      <section className="admin-part"><h3>Dev suite</h3><p className="dim">Change how VoidSync looks and works, right here and without code. Only you see it. Export it as a file to have it built in.</p>
        <button className="btn" onClick={() => { useSuite.setState({ open: true }); useUI.setState({ panel: null, section: null }) }}>Open the dev suite</button></section>
      <NewVersion />
      <Advert />
      <Maintenance message={view.maintenance} />
      <Suggestions />
      <Issues v={view.issues} />
      {view.discordFriends !== null && <DiscordFriends on={view.discordFriends} />}
      <DiscordBot />
      <WindowsProgram d={view.desktop} />
      <Monitor path={view.monitor} />
      <SongSearch on={view.youtube} />
      <SpotifyApp client={view.spotify} />
      <MalApp />
      <section className="admin-part"><h3>Accounts</h3>
        <input value={q} placeholder="Search names" aria-label="Search accounts" onChange={e => setQ(e.target.value)} />
        <ul className="admin-people">{shown.map(u => <Person key={u.id} u={u} />)}</ul>
        {!shown.length && <p className="dim">Nobody by that name.</p>}
      </section>
    </>
  )
}
