/** Steam: which friends are playing, what's on your wishlist and what's on sale. Read through server/outside.ts from what your profile shows everyone. */
import { useState, type FormEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Gamepad2 } from 'lucide-react'
import type { Deal, SteamFriend, SteamMe } from '../../../shared/types.ts'
import { Segmented, spring } from '../components/ui.tsx'
import { errorText, get } from '../lib/api.ts'
import { countryOf } from '../lib/games.ts'
import { usePolled } from '../lib/polled.ts'
import { useNow } from '../lib/time.ts'
import { Country } from './free.tsx'
import type { BlockProps } from './registry.ts'
import './steam.css'

type Tab = 'friends' | 'wishes' | 'deals'
type Friends = { hidden: boolean; total: number; list: SteamFriend[] }
const PRIVACY = 'https://steamcommunity.com/my/edit/settings'

export function View({ config, setConfig }: BlockProps) {
  const me = config.mine as SteamMe | undefined, tab: Tab = config.tab ?? 'friends'
  return (
    <div className="steam">
      <Segmented<Tab> label="Page" value={tab} onChange={tab => setConfig({ tab })} options={[['friends', 'Friends'], ['wishes', 'Wishlist'], ['deals', 'Sales']]} />
      <div className="page scroll">{tab === 'deals' ? <Sales cc={countryOf(config)} /> : !me ? <Link onDone={mine => setConfig({ mine })} /> : tab === 'friends' ? <Playing me={me} /> : <Wishes me={me} cc={countryOf(config)} />}</div>
    </div>
  )
}
function Link({ onDone }: { onDone: (me: SteamMe) => void }) {
  const [text, setText] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function save(e: FormEvent) { e.preventDefault(); if (!text.trim()) return; setBusy(true); setError(''); try { onDone(await get<SteamMe>(`/outside/steam/who?name=${encodeURIComponent(text.trim())}`)) } catch (x) { setError(errorText(x)) } finally { setBusy(false) } }
  return <form className="which" onSubmit={e => void save(e)}><Gamepad2 size={30} /><h3>Which one is you?</h3><p className="dim">Paste the address of your Steam profile, or its name in there. No sign-in needed.</p>
    <input value={text} maxLength={200} placeholder="steamcommunity.com/id/…" aria-label="Your Steam profile" onChange={e => { setText(e.target.value); setError('') }} />
    {error && <p className="error" role="alert">{error}</p>}<button className="btn primary" disabled={busy}>{busy ? 'Looking…' : 'That’s me'}</button>
    <p className="dim">Friends and wishlist show up if <a href={PRIVACY} target="_blank" rel="noreferrer">your privacy settings</a> on Steam are public for “My profile”, “Friends list” and “Game details”.</p></form>
}
const Waiting = ({ error }: { error?: string }) => (error ? <div className="state"><p>{error}</p></div> : <div className="skeleton" aria-label="Loading">{Array.from({ length: 5 }, (_, i) => <i key={i} />)}</div>)
const Closed = ({ children }: { children: ReactNode }) => <div className="state"><p>{children}</p><a className="btn" href={PRIVACY} target="_blank" rel="noreferrer">Open Steam’s privacy settings</a></div>

function Playing({ me }: { me: SteamMe }) {
  const { value: v, error } = usePolled(`steam:friends:${me.id}`, 90_000, () => get<Friends>(`/outside/steam/friends?id=${me.id}`))
  if (!v) return <Waiting error={error} />
  if (v.hidden) return <Closed>Steam shows no friends for {me.name}. Set “Friends list” to public to see who’s playing.</Closed>
  const playing = v.list.filter(f => f.state === 'in-game'), online = v.list.filter(f => f.state === 'online'), games = [...new Set(playing.map(f => f.game!))].map(g => ({ g, who: playing.filter(f => f.game === g) })).sort((a, b) => b.who.length - a.who.length || a.g.localeCompare(b.g))
  return <>
    {!playing.length && <p className="nothing dim">Nobody is playing right now.</p>}
    <AnimatePresence initial={false}>{games.map(({ g, who }) => <motion.section key={g} layout="position" transition={spring} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="game"><h3>{g}{who.length > 1 && <small>{who.length} friends</small>}</h3>{who.map(f => <Friend key={f.id} f={f} />)}</motion.section>)}</AnimatePresence>
    {online.length > 0 && <section><h4>Online, not playing<small>{online.length}</small></h4><div className="faces">{online.slice(0, 60).map(f => <Friend key={f.id} f={f} />)}{online.length > 60 && <small>and {online.length - 60} more</small>}</div></section>}
    <p className="foot">{v.total} friends on Steam. Whoever hides what they play doesn’t show up as playing.</p>
  </>
}
const Friend = ({ f }: { f: SteamFriend }) => <a className="friend" href={`https://steamcommunity.com/profiles/${f.id}`} target="_blank" rel="noreferrer">{f.avatar && <img src={f.avatar} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.visibility = 'hidden' }} />}<span>{f.name}</span></a>

function Game({ d, now }: { d: Deal; now: number }) {
  const left = d.until ? d.until - now : 0
  return <a className="deal" href={`https://store.steampowered.com/app/${d.id}`} target="_blank" rel="noreferrer">{d.image && !d.adult ? <img src={d.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.visibility = 'hidden' }} /> : <i />}<span><b>{d.name}</b><small>{d.soon ? `Coming ${/^\d{4}-/.test(d.soon) ? new Date(d.soon).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : d.soon.replace(/^coming /i, '')}` : left > 0 ? `${left > 86_400_000 ? `${Math.floor(left / 86_400_000)} days` : `${Math.max(1, Math.floor(left / 3_600_000))} h`} left` : ''}</small></span>
    {d.off > 0 && <em>−{d.off}%</em>}<strong>{d.was && <s>{d.was}</s>}{d.price ?? ''}</strong></a>
}
function Wishes({ me, cc }: { me: SteamMe; cc: string }) {
  const { value: v, error } = usePolled(`steam:wishes:${me.id}:${cc}`, 15 * 60_000, () => get<Deal[]>(`/outside/steam/wishlist?id=${me.id}&cc=${cc}`)), now = useNow()
  if (!v) return <Waiting error={error} />
  if (!v.length) return <Closed>Steam shows no wishlist for {me.name}. It’s empty, or “Game details” isn’t public.</Closed>
  const sale = v.filter(d => d.off > 0).sort((a, b) => b.off - a.off), rest = v.filter(d => !d.off)
  return <>{sale.length ? <section><h4>On sale<small>{sale.length}</small></h4>{sale.map(d => <Game key={d.id} d={d} now={now} />)}</section> : <p className="nothing dim">Nothing on your wishlist is on sale right now.</p>}{rest.length > 0 && <section><h4>Everything else<small>{rest.length}</small></h4>{rest.map(d => <Game key={d.id} d={d} now={now} />)}</section>}</>
}
function Sales({ cc }: { cc: string }) {
  const { value: v, error } = usePolled(`steam:deals:${cc}`, 20 * 60_000, () => get<Deal[]>(`/outside/steam/deals?cc=${cc}`)), now = useNow()
  return !v ? <Waiting error={error} /> : <section><h4>Popular and on sale</h4>{v.map(d => <Game key={d.id} d={d} now={now} />)}</section>
}
export function Settings(p: BlockProps) {
  const me = p.config.mine as SteamMe | undefined
  return <>{me && <div className="field"><span className="label">You on Steam</span><div className="steam-me">{me.avatar && <img src={me.avatar} alt="" referrerPolicy="no-referrer" />}<b>{me.name}</b><button type="button" className="btn" onClick={() => p.setConfig({ mine: undefined })}>Change</button></div></div>}<Country {...p} />
    <p className="dim">Your VoidSync server asks Steam, as Steam doesn’t let web pages do that. It only sees what your profile shows everyone. On a shared board, everyone sees their own friends and wishlist.</p></>
}
