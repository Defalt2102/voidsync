/** Discord Bot Connection: posts pictures from a connected collection to a Discord channel. Only for admins. The server does the work, see server/discordbot.ts. */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, Check, Hash, Library, Pause, Play, RotateCcw, Send, TriangleAlert } from 'lucide-react'
import { toFolder } from '../../../shared/bots.ts'
import type { Bot } from '../../../shared/types.ts'
import { Segmented, Toggle } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { openOne } from '../lib/menu.ts'
import { useThumb } from '../lib/thumb.ts'
import { useAlbums } from '../state/albums.ts'
import { readArrow, writeArrow } from '../state/arrows.ts'
import { useBoard } from '../state/board.ts'
import { loadBots, postNow, setBot, startOver, useBots } from '../state/bots.ts'
import { useLibrary } from '../state/library.ts'
import { useSession } from '../state/session.ts'
import { toast } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import './bot.css'

const run = (p: Promise<unknown>) => p.catch(e => toast(errorText(e)))
const UNITS = { m: 1, h: 60, d: 1440 }
type Unit = keyof typeof UNITS
const unitOf = (every: number): Unit => (every % UNITS.d === 0 ? 'd' : every % UNITS.h === 0 ? 'h' : 'm')
const words: Record<Unit, [string, string]> = { m: ['minute', 'minutes'], h: ['hour', 'hours'], d: ['day', 'days'] }
const often = (every: number) => { const u = unitOf(every), n = every / UNITS[u]; return n === 1 ? `every ${words[u][0]}` : `every ${n} ${words[u][1]}` }
/** A stretch of time, in the largest unit that fits. */
function span(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000)), [n, w] = s < 90 ? [s, 'second'] : s < 5400 ? [Math.round(s / 60), 'minute'] : s < 129_600 ? [Math.round(s / 3600), 'hour'] : [Math.round(s / 86_400), 'day']
  return `${n} ${w}${n === 1 ? '' : 's'}`
}
function useNow(soon: boolean) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), soon ? 1000 : 10_000); return () => clearInterval(t) }, [soon])
  return now
}

/** Token and channel, saved together once Discord accepts them. */
function Connection({ id, bot, children }: { id: string; bot?: Bot; children?: ReactNode }) {
  const shared = useBots(s => s.shared), [token, setToken] = useState(''), [channel, setChannel] = useState(bot?.channel ?? ''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const has = !!bot?.ownToken, need = !token.trim() && !has && !shared, same = !token.trim() && channel.trim() === (bot?.channel ?? '')
  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try { await setBot(id, { ...(token.trim() ? { token } : {}), channel }); setToken(''); if (bot?.channel) toast('Saved.') } catch (e) { setError(errorText(e)) }
    setBusy(false)
  }
  return (
    <form className="bot-form" onSubmit={save} autoComplete="off">
      <label className="field"><span className="label">Bot token</span>
        <input type="password" autoComplete="new-password" spellCheck={false} value={token} onChange={e => { setToken(e.target.value); setError('') }} placeholder={has ? 'Saved. Paste a new one to replace it' : shared ? 'Leave empty to use the emotes bot' : 'Paste the token'} />
        <small>{has ? <>Stays on the server and is never shown again.{shared && <> <button type="button" className="as-link" onClick={() => run(setBot(id, { token: '' }))}>Use the emotes bot instead</button></>}</> : <>From the Bot page of your app on <a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer">Discord’s developer site</a>. It stays on the server.</>}</small></label>
      <label className="field"><span className="label">Channel ID</span>
        <input inputMode="numeric" spellCheck={false} value={channel} onChange={e => { setChannel(e.target.value); setError('') }} placeholder="123456789012345678" />
        <small>Right-click the channel in Discord and pick “Copy channel ID” or “Copy link”.</small></label>
      {children}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn primary" disabled={busy || need || !channel.trim() || same}>{busy ? 'Checking…' : bot?.channel ? 'Save' : 'Connect'}</button>
        {bot?.invite && (error || !bot.channel) && <a className="btn" href={bot.invite} target="_blank" rel="noreferrer">Invite {bot.bot}</a>}
      </div>
    </form>
  )
}
function Frequency({ id, every }: { id: string; every: number }) {
  const [unit, setUnit] = useState<Unit>(unitOf(every)), [n, setN] = useState(String(every / UNITS[unitOf(every)]))
  const save = (n: string, unit: Unit) => { setN(n); setUnit(unit); const v = Math.round(+n * UNITS[unit]); if (+n >= 1 && Number.isInteger(+n) && v <= 43_200) run(setBot(id, { every: v })) }
  return <div className="field"><span className="label">Post frequency</span><div className="row often">
    <span>Every</span><input type="number" min={1} max={43_200 / UNITS[unit]} aria-label="How many" value={n} onChange={e => save(e.target.value, unit)} />
    <Segmented<Unit> label={`Unit ${id}`} value={unit} onChange={u => save(+n * UNITS[u] > 43_200 ? String(43_200 / UNITS[u]) : n, u)} options={[['m', 'Minutes'], ['h', 'Hours'], ['d', 'Days']]} /></div></div>
}

function Links({ bot }: { bot: Bot }) {
  const folders = useLibrary(s => s.folders), albums = useAlbums(s => s.albums), blocks = useBoard(s => s.blocks)
  if (!bot.links.length) return <div className="bot-hint"><span aria-hidden><Library size={18} /><i /><ArrowRight size={18} /></span><p><b>Connect a collection.</b> Open the folder you want in a collection block, then drag from a dot at its edge onto this block.</p></div>
  return <ul className="bot-links">{bot.links.map(l => (
    <li key={l.from + l.arrow}><Library size={16} />
      <select aria-label="Folder to post from" value={l.name === null ? '' : String(l.folder)} onChange={e => { const a = readArrow(l.from, l.arrow), v = e.target.value; if (a) writeArrow(l.from, l.arrow, { ...a, folder: toFolder(/^\d+$/.test(v) ? +v : v) }) }} disabled={!blocks[l.from]}>
        {l.name === null && <option value="">Folder is gone, pick another</option>}
        <option value="all">Everything I saved</option>{folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}{folders.length > 0 && <option value="none">Unsorted</option>}
        {Object.values(albums).map(a => <option key={a.id} value={`a${a.id}`}>{a.name} (shared)</option>)}
      </select><small>{l.count}</small></li>))}</ul>
}
function Last({ post, now }: { post: NonNullable<Bot['post']>; now: number }) {
  const { ref, src, failed, onError } = useThumb(post.art.thumb, 120), ago = now - post.at
  return <button type="button" className="bot-last" title="Show it" onClick={openOne(post.art)}>
    <span className="pic">{!failed && <img ref={ref} src={src} alt="" referrerPolicy="no-referrer" onError={onError} />}</span>
    <span className="what"><small>Posted {ago < 60_000 ? 'just now' : `${span(ago)} ago`}</small><b>{post.art.title}</b><small>{post.art.artist}</small></span></button>
}

export function View({ block }: BlockProps) {
  const admin = useSession(s => !!s.me?.admin), bot = useBots(s => s.all[block.id]), loaded = useBots(s => s.loaded), [failed, setFailed] = useState('')
  const now = useNow(!!bot?.next && bot.next - Date.now() < 95_000), [asking, setAsking] = useState(false)
  useEffect(() => { if (admin) loadBots().catch(e => setFailed(errorText(e))) }, [admin])
  if (!admin) return <div className="state"><p className="dim">Only admins can use this block.</p></div>
  if (!loaded) return <div className="state">{failed && <p className="error">{failed}</p>}</div>
  if (!bot?.channel) return <div className="discord-bot scroll"><div className="bot-setup"><p>A bot of yours posts pictures from a folder of your collection to a Discord channel, by itself.</p><Connection id={block.id} bot={bot}><Frequency id={block.id} every={bot?.every ?? 60} /></Connection></div></div>
  const done = bot.total - bot.left, empty = bot.links.length > 0 && !bot.total, out = bot.total > 0 && !bot.left && !bot.again
  const [look, text] = bot.busy ? ['on', 'Posting…'] : bot.error ? ['bad', bot.running ? 'Trying again soon' : 'Stopped'] : !bot.links.length ? ['', 'Not connected yet'] : empty ? ['', 'The folder is empty'] : out ? ['', 'Everything was posted'] : !bot.running ? ['', 'Paused']
    : ['on', bot.next && bot.next > now + 1000 ? `Next picture in ${span(bot.next - now)}` : 'Posting…']
  const start = () => run(setBot(block.id, { running: !bot.running }))
  return (
    <div className="discord-bot scroll"><div className="bot-body">
      <header><span className={`lamp ${look}`} /><b role="status">{text}</b><small title={`${bot.bot} posts ${often(bot.every)}`}><Hash size={13} />{bot.channelName}{bot.server && <> · {bot.server}</>}</small></header>
      {bot.error && <p className="bot-error" role="alert"><TriangleAlert size={16} /><span>{bot.error}</span></p>}
      <Links bot={bot} />
      {bot.total > 0 && <div className="bot-count"><div role="progressbar" aria-label="Posted" aria-valuenow={done} aria-valuemax={bot.total}><i style={{ width: `${done / bot.total * 100}%` }} /></div><small><span>{done} of {bot.total} posted</span><span>{bot.left ? `${bot.left} left, ${often(bot.every)}` : bot.again ? 'Starts over' : 'Add more, or start over'}</span></small></div>}
      <div className="bot-do">
        {out ? <button type="button" className="btn primary" onClick={() => run(startOver(block.id))}><RotateCcw size={16} />Start over</button>
          : <button type="button" className={`btn ${bot.running ? '' : 'primary'}`} disabled={!bot.running && !bot.links.length} onClick={start}>{bot.running ? <><Pause size={16} />Pause</> : <><Play size={16} />{bot.last ? 'Go on posting' : 'Start posting'}</>}</button>}
        <button type="button" className="btn" disabled={bot.busy || asking || !bot.total || out} onClick={() => { setAsking(true); void run(postNow(block.id)).finally(() => setAsking(false)) }}><Send size={15} />Post now</button>
      </div>
      {bot.post && <Last post={bot.post} now={now} />}
    </div></div>
  )
}
export function Settings({ block }: BlockProps) {
  const bot = useBots(s => s.all[block.id]), id = block.id, [fresh, setFresh] = useState(false)
  if (!bot?.channel) return <p className="dim">Connect the bot in the block first.</p>
  return <>
    <Frequency id={id} every={bot.every} />
    <div className="field"><span className="label">Order</span><Segmented label={`Order ${id}`} value={bot.order} onChange={order => run(setBot(id, { order }))} options={[['random', 'Random'], ['oldest', 'Oldest first']]} /></div>
    <Toggle label="Start over by itself" hint="Once everything in the folder was posted. Otherwise it waits until you add more." on={bot.again} onChange={again => run(setBot(id, { again }))} />
    <Connection key={`${bot.channel} ${bot.ownToken}`} id={id} bot={bot} />
    {bot.left < bot.total && <button type="button" className="btn" disabled={fresh} onClick={() => run(startOver(id).then(() => setFresh(true)))}>{fresh ? <><Check size={15} />Everything counts as new</> : <><RotateCcw size={15} />Forget what was posted</>}</button>}
  </>
}
