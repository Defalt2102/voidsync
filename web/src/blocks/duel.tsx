/** Art duel: two pictures, everyone picks the better one, and a ranking builds up. One to five people meet in a lobby. */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronLeft, Crown, EyeOff, Flag, Heart, Images, Play, RotateCcw, Swords, Trash2, Trophy, UserPlus } from 'lucide-react'
import type { Art, Duel, DuelPic } from '../../../shared/types.ts'
import { Head, Manage, Share, Start, type Kit } from '../components/Joint.tsx'
import { SaveButton } from '../components/SaveButton.tsx'
import { Avatar, IconButton, Segmented, Toggle } from '../components/ui.tsx'
import { calm } from '../lib/calm.ts'
import { serverNow } from '../lib/clock.ts'
import { ART, artsBehind } from '../lib/drag.ts'
import { artItems, copyItem, offer, openMenu, openOne, shareItem } from '../lib/menu.ts'
import { FolderSelect, usePool, type PoolFolder } from '../lib/pool.tsx'
import { imageUrl, useRemoteImage } from '../lib/remoteImage.ts'
import { useThumb } from '../lib/thumb.ts'
import { useSeen } from '../lib/seeing.ts'
import { duels, putIn } from '../state/duels.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import type { BlockProps } from './registry.ts'
import './duel.css'

const PLAYERS = 5
const kit: Kit<Duel> = { noun: 'art duel', path: 'duels', example: 'Best of my wallpapers…', icon: Swords, detail: d => (d.pics.length ? `${d.pics.length} pictures` : ''), create: duels.create, join: duels.join, outgoing: duel => ({ duel }), how: `Whoever enters this code in an art duel block comes to the lobby. There’s room for ${PLAYERS}.` }
const call = (d: Duel, method: string, rest: string, body?: unknown) => void duels.call(method, `${d.id}/${rest}`, body)
const ranked = (d: Duel) => d.pics.filter(p => p.seen).sort((a, b) => b.score - a.score || b.wins - a.wins)

export function View({ config, setConfig }: BlockProps) {
  const it = duels.use(s => s.all[config.id]), all = duels.use(s => s.all), loaded = duels.use(s => s.loaded)
  useEffect(duels.need, [])
  if (!loaded) return null
  if (it) return <Arena key={it.id} d={it} />
  return <div className="scroll pad"><Start kit={kit} mine={all} gone={!!config.id} onPick={id => setConfig({ id })} /></div>
}
export function Settings({ config, setConfig }: BlockProps) {
  const all = duels.use(s => s.all)
  return <Manage kit={kit} mine={all} id={config.id} onPick={id => setConfig({ id })} />
}

function Arena({ d }: { d: Duel }) {
  const [share, setShare] = useState(false), [board, setBoard] = useState(false), going = d.phase === 'vote' || d.phase === 'shown'
  useEffect(() => { if (going) { setBoard(false); setShare(false) } }, [going])
  return (
    <div className="joint duel" onContextMenu={e => offer(e, [shareItem({ attachment: { duel: d.id } }), copyItem('Copy code', d.code)])}>
      <Head kit={kit} it={d} share={share} onShare={setShare}>{ranked(d).length > 0 && d.phase !== 'done' && <button type="button" className={`btn ghost ${board ? 'on' : ''}`} aria-expanded={board} onClick={() => setBoard(!board)}><Trophy size={15} />Ranking</button>}</Head>
      {share && <Share kit={kit} it={d} />}
      {board ? <div className="scroll"><Ranking d={d} onBack={() => setBoard(false)} /></div> : going ? <Round d={d} /> : d.phase === 'done' ? <Result d={d} /> : <Lobby d={d} />}
    </div>
  )
}

/* ---------- Lobby ---------- */

function Lobby({ d }: { d: Duel }) {
  const me = useSession(s => s.me!.id), here = useSeen(`duels:${d.id}`), [folder, setFolder] = useState<PoolFolder>('all'), [busy, setBusy] = useState(false), [over, setOver] = useState(false), [looking, setLooking] = useState(false), pool = usePool(folder, true, true)
  const mine = d.ownerId === me, away = !mine && !!d.ownerId && here.includes(d.ownerId), ready = d.ready.includes(me), others = d.members.filter(m => m.id !== me), few = d.pics.length < 4
  const put = async (arts: Art[]) => { setBusy(true); await putIn(d, arts); setBusy(false) }
  const rule = (p: Partial<Duel['rules']>) => call(d, 'PUT', 'rules', p)
  if (looking) return <Pictures d={d} onBack={() => setLooking(false)} />
  return (
    <div className={`scroll duel-lobby ${over ? 'over' : ''}`} onDragOver={e => { if (e.dataTransfer.types.includes(ART)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; setOver(true) } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={e => { setOver(false); const arts = artsBehind(e.dataTransfer); if (arts.length) { e.preventDefault(); e.stopPropagation(); void put(arts) } }}>
      <ul className="seats" aria-label="Players">{Array.from({ length: PLAYERS }, (_, i) => { const m = d.members[i], set = m && (d.ready.includes(m.id) || m.id === d.ownerId); return m ? (
        <motion.li key={m.id} layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={`${here.includes(m.id) || m.id === me ? '' : 'gone'} ${set ? 'set' : ''}`}><Avatar user={m} size={46} />{m.id === d.ownerId ? <i title="Starts the game"><Crown size={12} /></i> : set && <i><Check size={12} strokeWidth={3} /></i>}<small>{m.id === me ? 'You' : called(m)}</small></motion.li>)
        : <li key={i} className="free"><span><UserPlus size={17} /></span><small>Free</small></li> })}</ul>
      <button type="button" className="fan" disabled={!d.pics.length} onClick={() => setLooking(true)}>{d.pics.slice(-5).map((p, i, all) => <Fan key={p.id} p={p} style={{ '--i': i - (all.length - 1) / 2 } as CSSProperties} />)}<span><b>{d.pics.length}</b> {d.pics.length === 1 ? 'picture' : 'pictures'} in the pot{few && <small>{d.pics.length ? 'Four are needed to start' : 'Put in your favourites, or drag artworks here'}</small>}</span></button>
      <div className="row put-in"><FolderSelect value={folder} onChange={setFolder} label="Folder to put in" /><button type="button" className="btn" disabled={busy || !pool} onClick={() => void put(pool!)}><Images size={15} />{busy ? 'Putting in…' : 'Put in'}</button></div>
      <div className="duel-rules">
        <div className="field"><span className="label">Duels per game</span><Segmented label={`Duels ${d.id}`} value={String(d.rules.length)} onChange={v => rule({ length: +v })} options={[['10', '10'], ['20', '20'], ['40', '40'], ['0', 'Endless']]} /></div>
        <div className="field"><span className="label">Time to decide</span><Segmented label={`Time ${d.id}`} value={String(d.rules.pace)} onChange={v => rule({ pace: +v })} options={[['10', '10 s'], ['20', '20 s'], ['40', '40 s'], ['0', 'No limit']]} /></div>
        <Toggle label="Only SFW pictures" hint={d.rules.sfw ? 'Questionable, explicit and R-18 ones are left out.' : 'Turning this on takes out the others.'} on={d.rules.sfw} onChange={sfw => rule({ sfw })} />
      </div>
      <footer>
        {away ? <button type="button" className={`btn big ${ready ? '' : 'primary'}`} onClick={() => call(d, 'PUT', 'ready', { on: !ready })}>{ready ? <><Check size={17} />Ready. Waiting for the start</> : 'I’m ready'}</button>
          : <button type="button" className="btn primary big" disabled={few} onClick={() => call(d, 'POST', 'start')}><Play size={17} fill="currentColor" />{others.length ? `Start${d.ready.filter(u => u !== me).length ? ` with ${d.ready.filter(u => u !== me).length + 1} players` : ''}` : 'Start'}</button>}
        {!others.length && <small>Play alone, or share the lobby with up to four friends.</small>}
        {!away && others.length > 0 && <small>Others can also join in while it’s going.</small>}
      </footer>
    </div>
  )
}
/** Someone else's picture that isn't surely SFW is covered for people who haven't turned those on. */
function useVeil(p: DuelPic) { const me = useSession(s => s.me!); return p.art.explicit !== false && !me.explicit && p.by !== me.id }
function Fan({ p, style }: { p: DuelPic; style: CSSProperties }) { const { ref, src, failed, onError } = useThumb(p.art.thumb, 130), veil = useVeil(p); return <i style={style}>{!failed && <img ref={ref} src={src} className={veil ? 'veiled' : ''} alt="" referrerPolicy="no-referrer" onError={onError} />}</i> }

function Pictures({ d, onBack }: { d: Duel; onBack: () => void }) {
  const me = useSession(s => s.me!.id), mine = d.pics.filter(p => p.by === me)
  return (
    <div className="scroll duel-pics"><header className="row"><IconButton label="Back to the lobby" onClick={onBack}><ChevronLeft size={18} /></IconButton><b>{d.pics.length} pictures</b>
      {mine.length > 0 && <button type="button" className="btn ghost" onClick={e => openMenu(e.currentTarget, [{ label: `Take out ${mine.length === 1 ? 'mine' : `all ${mine.length} of mine`}`, icon: Trash2, danger: true, run: () => call(d, 'POST', 'pics/remove', { ids: mine.map(p => p.id) }) }])}>Take out mine</button>}</header>
      <div className="thumbs">{d.pics.map(p => <Thumb key={p.id} p={p} onRemove={() => call(d, 'POST', 'pics/remove', { ids: [p.id] })} />)}</div></div>
  )
}
function Thumb({ p, onRemove }: { p: DuelPic; onRemove: () => void }) {
  const { ref, src, failed, onError } = useThumb(p.art.thumb, 130), veil = useVeil(p)
  return <button type="button" title={`${p.art.title}\n${p.art.artist}`} onClick={veil ? undefined : openOne(p.art)} onContextMenu={e => offer(e, [{ label: 'Take out', icon: Trash2, run: onRemove }], ...artItems(p.art))}>{failed ? <span className="dim">?</span> : <img ref={ref} src={src} className={veil ? 'veiled' : ''} alt={p.art.title} loading="lazy" referrerPolicy="no-referrer" onError={onError} />}</button>
}

/* ---------- Playing ---------- */

function Round({ d }: { d: Duel }) {
  const me = useSession(s => s.me!.id), [mine, setMine] = useState<{ n: number; pick: string } | null>(null), root = useRef<HTMLDivElement>(null), byId = useMemo(() => new Map(d.pics.map(p => [p.id, p])), [d.pics])
  const shown = d.phase === 'shown', votes = shown ? d.votes : {}, picked = shown ? votes[me] : mine?.n === d.n ? mine.pick : undefined, playing = d.playing.includes(me), voted = d.voted.includes(me)
  const pick = (id: string) => { if (shown || (voted && !d.rules.pace && d.playing.length < 2)) return; setMine({ n: d.n, pick: id }); call(d, 'PUT', 'vote', { pick: id, n: d.n }) }
  // The next two are there in time.
  useEffect(() => { for (const id of d.next ?? []) { const p = byId.get(id), u = p && imageUrl(p.art.full); if (u) { const i = new Image(); i.referrerPolicy = 'no-referrer'; i.src = u } } }, [d.next?.join()])
  useEffect(() => {
    const block = root.current!.closest('.block')!
    const key = (e: Event) => { const k = (e as KeyboardEvent).key, id = k === 'ArrowLeft' || k === '1' ? d.pair?.[0] : k === 'ArrowRight' || k === '2' ? d.pair?.[1] : undefined; if (!id || (e.target as Element).closest('input')) return; e.preventDefault(); e.stopPropagation(); pick(id) }
    block.addEventListener('keydown', key)
    return () => block.removeEventListener('keydown', key)
  })
  if (!d.pair) return null
  const count = (id: string) => Object.values(votes).filter(v => v === id).length, best = shown ? Math.max(...d.pair.map(count)) : 0, tie = shown && count(d.pair[0]) === count(d.pair[1])
  const players = d.members.filter(m => d.playing.includes(m.id))
  return (
    <div className="duel-round" ref={root}>
      <div className="duel-top"><span>{d.rules.length ? <>Duel <b>{d.n}</b> of {d.rules.length}</> : <>Duel <b>{d.n}</b></>}</span><Clock d={d} />
        <span className="who">{players.map(m => <span key={m.id} className={d.voted.includes(m.id) ? 'done' : ''} title={`${called(m)}${d.voted.includes(m.id) ? ' has picked' : ' is thinking'}`}><Avatar user={m} size={24} /></span>)}</span>
        <button type="button" className="btn ghost" onClick={() => call(d, 'POST', 'stop')} hidden={players.length > 1 && d.ownerId !== me}><Flag size={14} />End</button></div>
      <div className="versus">
        <AnimatePresence mode="popLayout" initial={false}>
          {d.pair.map((id, i) => { const p = byId.get(id); return p && <Fighter key={`${d.n}-${id}`} p={p} side={i} picked={picked === id} state={!shown ? '' : tie ? 'tie' : count(id) === best ? 'won' : 'lost'} onPick={() => pick(id)} voters={shown ? d.members.filter(m => votes[m.id] === id) : []} /> })}
        </AnimatePresence>
        <b className="vs" key={d.n}>{shown ? (tie ? 'Tie' : <Trophy size={20} />) : 'or'}</b>
      </div>
      <p className="duel-hint" role="status">{shown ? tie ? 'You can’t agree on this one.' : players.length > 1 ? (Object.keys(votes).length === best ? 'All of you agree.' : 'That’s decided.') : 'On to the next.' : picked ? (players.length > 1 ? 'Waiting for the others. You can still change your mind.' : '') : playing ? 'Which one is better? Click it, or press ← or →.' : 'Pick one to join in.'}</p>
    </div>
  )
}
function Fighter({ p, side, picked, state, voters, onPick }: { p: DuelPic; side: number; picked: boolean; state: string; voters: Duel['members']; onPick: () => void }) {
  const { src, failed, onError } = useRemoteImage(p.art.full), [bare, setBare] = useState(false), veil = useVeil(p) && !bare, still = calm(), far = side ? 90 : -90, before = useRef(p.score), up = p.score - before.current
  return (
    <motion.div className={`fighter ${picked ? 'picked' : ''} ${state}`} initial={still ? { opacity: 0 } : { opacity: 0, x: far, rotate: side ? 5 : -5 }} animate={{ opacity: 1, x: 0, rotate: 0 }} exit={still ? { opacity: 0 } : state === 'lost' ? { opacity: 0, y: 90, rotate: side ? 9 : -9 } : { opacity: 0, scale: 1.12 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }} onContextMenu={e => offer(e, ...artItems(p.art, openOne(p.art)))}>
      <button type="button" aria-pressed={picked} aria-label={veil ? 'Explicit picture. Show it' : `${p.art.title} by ${p.art.artist}`} onClick={veil ? () => setBare(true) : onPick}>
        {failed ? <span className="dim">The picture didn’t load</span> : <><img className="haze" src={src} alt="" aria-hidden draggable={false} referrerPolicy="no-referrer" /><img className={`main ${veil ? 'veiled' : ''}`} src={src} alt="" draggable={false} referrerPolicy="no-referrer" onError={onError} /></>}{veil && <span className="cover"><EyeOff size={18} />Explicit. Click to see it</span>}</button>
      <SaveButton art={p.art} />
      <span className="plate"><b>{p.art.title}</b><small>{p.art.artist}</small></span>
      <span className="voters">{voters.map((m, i) => <motion.span key={m.id} initial={{ scale: 0, y: 30 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 20, delay: i * 0.07 }}><Avatar user={m} size={34} /></motion.span>)}</span>
      {state && up !== 0 && <motion.b className={`delta ${up > 0 ? 'up' : ''}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>{up > 0 ? '+' : ''}{up}</motion.b>}
    </motion.div>
  )
}
/** Runs down by itself, without React. */
function Clock({ d }: { d: Duel }) {
  const bar = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!d.until || !d.rules.pace) return
    const left = Math.max(0, d.until - serverNow()), a = bar.current!.animate([{ scale: `${left / (d.rules.pace * 1000)} 1` }, { scale: '0 1' }], { duration: left, fill: 'forwards' })
    return () => a.cancel()
  }, [d.until, d.n])
  return <span className={`clock-bar ${d.until ? '' : 'off'}`}><i ref={bar as any} /></span>
}

/* ---------- Afterwards ---------- */

/** How often you two chose the same. */
function tastes(d: Duel, me: number) {
  return d.members.filter(m => m.id !== me).flatMap(m => { const [same = 0, all = 0] = d.taste[me < m.id ? `${me}-${m.id}` : `${m.id}-${me}`] ?? [0, 0]; return all >= 3 ? [{ m, part: same / all }] : [] }).sort((a, b) => b.part - a.part)
}
function Result({ d }: { d: Duel }) {
  const top = ranked(d).slice(0, 3), me = useSession(s => s.me!.id)
  return (
    <div className="scroll duel-result">
      {top.length ? <><h3>The best {top.length === 3 ? 'three' : 'ones'} so far</h3>
        <ol className="podium">{[1, 0, 2].map(i => top[i] && <motion.li key={top[i].id} className={`p${i + 1}`} initial={calm() ? { opacity: 0 } : { opacity: 0, y: 80 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 20, delay: [0.7, 0.35, 0.1][i] }}><Winner p={top[i]} /><b>{i + 1}</b></motion.li>)}</ol></> : <p className="dim none">Nobody picked anything this time.</p>}
      {tastes(d, me).length > 0 && <div className="tastes">{tastes(d, me).map(({ m, part }) => <span key={m.id} title={`You and ${called(m)} picked the same ${Math.round(part * 100)} % of the time`}><Avatar user={m} size={24} /><Heart size={13} fill="currentColor" />{Math.round(part * 100)} %</span>)}<small>picked the same as you</small></div>}
      <div className="row center"><button type="button" className="btn primary" onClick={() => call(d, 'POST', 'lobby')}><Swords size={15} />Back to the lobby</button></div>
      {ranked(d).length > 3 && <Ranking d={d} />}
    </div>
  )
}
function Winner({ p }: { p: DuelPic }) { const { src, failed, onError } = useRemoteImage(p.art.full), veil = useVeil(p); return <button type="button" onClick={veil ? undefined : openOne(p.art)} title={`${p.art.title}\n${p.art.artist}`}>{!failed && <img className={veil ? 'veiled' : ''} src={src} alt={p.art.title} referrerPolicy="no-referrer" onError={onError} />}</button> }
function Ranking({ d, onBack }: { d: Duel; onBack?: () => void }) {
  const me = useSession(s => s.me!.id), all = ranked(d), left = d.pics.length - all.length
  return (
    <section className="duel-ranking">
      <header className="row">{onBack && <IconButton label="Back" onClick={onBack}><ChevronLeft size={18} /></IconButton>}<h3>Ranking</h3>{d.ownerId === me && d.phase !== 'vote' && d.phase !== 'shown' && <button type="button" className="btn ghost" onClick={e => openMenu(e.currentTarget, [{ label: 'Yes, forget all scores', icon: RotateCcw, danger: true, run: () => call(d, 'POST', 'reset') }])}><RotateCcw size={14} />Start over</button>}</header>
      <ol>{all.slice(0, 100).map((p, i) => <Ranked key={p.id} p={p} n={i + 1} />)}</ol>
      {left > 0 && <p className="dim">{left === 1 ? 'One picture hasn’t' : `${left} pictures haven’t`} been in a duel yet.</p>}
    </section>
  )
}
function Ranked({ p, n }: { p: DuelPic; n: number }) {
  const { ref, src, failed, onError } = useThumb(p.art.thumb, 130), veil = useVeil(p)
  return <li onContextMenu={e => offer(e, ...artItems(p.art, openOne(p.art)))}><b>{n}</b><button type="button" onClick={veil ? undefined : openOne(p.art)}>{!failed && <img ref={ref} className={veil ? 'veiled' : ''} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={onError} />}</button><span><b>{p.art.title}</b><small>{p.art.artist}</small></span><small>{p.wins} of {p.seen} won</small><em>{p.score}</em></li>
}
