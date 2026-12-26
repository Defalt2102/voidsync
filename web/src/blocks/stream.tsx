/** User Streams: people show their screen to whom they chose, others tune in. Several at once, one of them large if someone likes. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Eye, LogOut, Maximize, Mic, MicOff, Minimize, MonitorUp, PictureInPicture2, UsersRound, ScreenShare, Settings2, Square, SquareStack, Volume1, Volume2, VolumeX } from 'lucide-react'
import type { Audience, Live } from '../../../shared/types.ts'
import { Avatar, IconButton, Segmented, Toggle } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { openMenu } from '../lib/menu.ts'
import { useNow } from '../lib/time.ts'
import { deskId, desks } from '../state/desks.ts'
import { useSession } from '../state/session.ts'
import { called, useSocial } from '../state/social.ts'
import { audienceOn, canStream, goLive, HEIGHTS, needStreams, RATES, setMic, setQuality, setAudience, setSound, stopStream, switchSource, usual, useStreams, watch, type Quality, type Seeing } from '../state/streams.ts'
import { toast } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import { several } from '../lib/crowd.ts'
import { PickFriends } from './chat/PickFriends.tsx'
import './stream.css'

const attempt = (p: Promise<unknown>) => void p.catch(e => toast(errorText(e)))
const sizeName = (h: number) => (h ? `${h}p` : 'Source')

export function View({ block }: BlockProps) {
  const lives = useStreams(s => s.lives), mine = useStreams(s => s.mine), loaded = useStreams(s => s.loaded), wanted = useStreams(s => s.wanted), desk = deskId(block.board)
  const [open, setOpen] = useState(false), [on, setOn] = useState<string[]>([]), [big, setBig] = useState<string | null>(null), [asking, setAsking] = useState(false), here = !!mine
  useEffect(needStreams, [])
  useEffect(() => { setOn(o => (o.some(p => !lives.some(l => l.peer === p)) ? o.filter(p => lives.some(l => l.peer === p)) : o)) }, [lives])
  // Someone clicked on "is live" somewhere else.
  useEffect(() => { const l = wanted && lives.find(l => l.user.id === wanted); if (l) { useStreams.setState({ wanted: null }); if (l.peer !== mine?.peer) setOn(o => (o.includes(l.peer) ? o : [...o, l.peer])) } }, [wanted, lives])
  // Those for this board come first.
  const rank = (l: Live) => Number(l.peer === big) * 2 + Number(!!desk && l.desk === desk)
  const show = big && lives.some(l => l.peer === big) ? big : null, list = [...lives].sort((a, b) => rank(b) - rank(a) || a.since - b.since), can = canStream()
  return (
    <div className="live-block">
      {asking && here ? <div className="live-form"><Who board={block.board} /><div className="row"><button type="button" className="btn primary" onClick={() => setAsking(false)}>Done</button></div></div>
        : open && !here ? <GoLive board={block.board} onDone={() => setOpen(false)} />
        : !list.length ? <div className="live-empty"><ScreenShare size={28} /><p className="dim">{!loaded ? 'Looking who’s live…' : 'Nobody is live right now. Streams show up here by themselves.'}</p>{can && <button type="button" className="btn primary" onClick={() => setOpen(true)}><MonitorUp size={16} />Go live</button>}</div>
        : <div className={`live-tiles ${show ? 'one-big' : ''}`} data-n={Math.min(list.length, 5)}>{list.map(l => l.peer === mine?.peer
          ? <Own key={l.peer} live={l} onWho={() => setAsking(true)} big={show === l.peer} onBig={list.length > 1 ? () => setBig(show === l.peer ? null : l.peer) : undefined} />
          : on.includes(l.peer) ? <Watching key={l.peer} live={l} big={show === l.peer} onBig={list.length > 1 ? () => setBig(show === l.peer ? null : l.peer) : undefined} onLeave={() => setOn(on.filter(p => p !== l.peer))} />
          : <Preview key={l.peer} live={l} onWatch={() => setOn([...on, l.peer])} />)}</div>}
      {!open && list.length > 0 && !here && can && <button type="button" className="btn go-live" onClick={() => setOpen(true)}><MonitorUp size={15} />Go live too</button>}
    </div>
  )
}

const Badge = ({ live, height }: { live: Live; height?: number }) => <span className="live-badge"><b>LIVE</b><small>{height || live.height}p {live.fps} fps</small></span>
function Lasting({ since }: { since: number }) { const m = Math.max(0, Math.floor((useNow() - since) / 60_000)); return <>{m < 1 ? 'just started' : m < 60 ? `for ${m} min` : `for ${Math.floor(m / 60)} h ${m % 60} min`}</> }
/** Who's watching, by name when pointing at it. */
function Viewers({ live }: { live: Live }) {
  const me = useSession(s => s.me!.id), names = live.who?.map(u => (u.id === me ? 'You' : called(u))) ?? []
  return <span className="live-eyes" title={names.length ? `Watching: ${several(names)}` : live.viewers ? `${live.viewers} watching` : 'Nobody is watching yet'}><Eye size={14} />{live.viewers}</span>
}
const Name = ({ live }: { live: Live }) => <span className="live-who"><Avatar user={live.user} size={26} /><span><b>{called(live.user)}</b><small>{live.title || <Lasting since={live.since} />}</small></span></span>

function Preview({ live, onWatch }: { live: Live; onWatch: () => void }) {
  return <article className="live-tile preview">{live.preview && <img src={live.preview} alt="" draggable={false} />}<Badge live={live} />
    <button type="button" className="btn primary" onClick={onWatch}>Watch stream</button><footer><Name live={live} /><Viewers live={live} /></footer></article>
}

/** Full screen with the buttons, not just the picture. */
function useFull() {
  const el = useRef<HTMLElement>(null), [full, setFull] = useState(false)
  useEffect(() => { const f = () => setFull(!!el.current && document.fullscreenElement === el.current); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }, [])
  return { el, full, flip: () => attempt(full ? document.exitFullscreen() : el.current!.requestFullscreen()) }
}
/** The buttons hide while nobody moves the mouse. */
function useIdle() {
  const [idle, setIdle] = useState(false), timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  return { idle, onPointerMove: () => { if (idle) setIdle(false); clearTimeout(timer.current); timer.current = window.setTimeout(setIdle, 2600, true) }, onPointerLeave: () => { clearTimeout(timer.current); setIdle(false) } }
}
function Tile({ live, height, children, note, buttons, onBig, big }: { live: Live; height?: number; children: ReactNode; note?: ReactNode; buttons: ReactNode; onBig?: () => void; big: boolean }) {
  const { el, full, flip } = useFull(), { idle, ...moves } = useIdle()
  return (
    <article ref={el} className={`live-tile ${big ? 'big' : ''} ${idle ? 'idle' : ''}`} {...moves} onDoubleClick={e => { if (!(e.target as Element).closest('button, input')) flip() }}>
      {children}<Badge live={live} height={height} />{note && <div className="live-note">{note}</div>}
      <footer><Name live={live} /><Viewers live={live} /><span className="live-buttons">{buttons}
        {onBig && !full && <IconButton label={big ? 'Show all the same size' : 'Make this one large'} onClick={onBig}>{big ? <SquareStack size={16} /> : <Square size={16} />}</IconButton>}
        <IconButton label={full ? 'Leave full screen' : 'Full screen'} onClick={flip}>{full ? <Minimize size={16} /> : <Maximize size={16} />}</IconButton></span></footer>
    </article>
  )
}

const VOLUME = 'voidsync-stream-volume'
const volumes = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(VOLUME) ?? '{}') } catch { return {} } }
function Watching({ live, big, onBig, onLeave }: { live: Live; big: boolean; onBig?: () => void; onLeave: () => void }) {
  const video = useRef<HTMLVideoElement>(null), [now, setNow] = useState<Seeing>('connecting'), [turn, setTurn] = useState(0), [height, setHeight] = useState(0), [quiet, setQuiet] = useState(false), [volume, setVolume] = useState(() => volumes()[live.user.id] ?? 1)
  useEffect(() => {
    const v = video.current!
    const stop = watch(live, s => { if (v.srcObject !== s) { v.srcObject = s; v.play().catch(() => { v.muted = true; setQuiet(true); void v.play().catch(() => {}) }) } }, setNow)
    return () => { stop(); v.srcObject = null }
  }, [live.peer, turn])
  useEffect(() => { const v = video.current!; v.volume = volume; v.muted = quiet }, [volume, quiet])
  const loud = (n: number) => { setVolume(n); setQuiet(!n); try { localStorage.setItem(VOLUME, JSON.stringify({ ...volumes(), [live.user.id]: n })) } catch { /* private mode */ } }
  const out = () => attempt(document.pictureInPictureElement === video.current ? document.exitPictureInPicture() : video.current!.requestPictureInPicture())
  const silent = quiet || !volume, Icon = silent ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  return (
    <Tile live={live} height={height} big={big} onBig={onBig}
      note={now === 'connecting' ? <>Tuning in…</> : now === 'full' ? <>This stream has as many viewers as it can take.<button type="button" className="btn" onClick={() => setTurn(turn + 1)}>Try again</button></> : now === 'failed' ? <>No way through to {called(live.user)}’s browser. A strict network on either side can cause that.<button type="button" className="btn" onClick={() => setTurn(turn + 1)}>Try again</button></> : undefined}
      buttons={<>
        <span className="live-volume"><IconButton label={silent ? 'Sound on' : 'Mute'} onClick={() => (silent ? loud(volume || 1) : setQuiet(true))}><Icon size={16} /></IconButton><input type="range" min={0} max={1} step={0.05} value={silent ? 0 : volume} aria-label={`Volume of ${called(live.user)}`} onChange={e => loud(+e.target.value)} /></span>
        {document.pictureInPictureEnabled && <IconButton label="Pop out" onClick={out}><PictureInPicture2 size={16} /></IconButton>}
        <IconButton label="Stop watching" onClick={onLeave}><LogOut size={16} /></IconButton></>}>
      {live.preview && now !== 'on' && <img src={live.preview} alt="" draggable={false} />}
      <video ref={video} autoPlay playsInline onResize={e => setHeight(e.currentTarget.videoHeight)} onLoadedMetadata={e => setHeight(e.currentTarget.videoHeight)} />
    </Tile>
  )
}
function Own({ live, big, onBig, onWho }: { live: Live; onWho: () => void; big: boolean; onBig?: () => void }) {
  const mine = useStreams(s => s.mine)!, video = useRef<HTMLVideoElement>(null)
  useEffect(() => { video.current!.srcObject = mine.stream; void video.current!.play().catch(() => {}) }, [mine.stream])
  const quality = (by: Element) => openMenu(by, HEIGHTS.map(h => ({ label: `${sizeName(h)}${h === mine.height ? ' (now)' : ''}`, run: () => setQuality({ height: h }) })), RATES.map(f => ({ label: `${f} fps${f === mine.fps ? ' (now)' : ''}`, run: () => setQuality({ fps: f }) })), [{ label: mine.sharp ? 'Smoother picture' : 'Sharper text', run: () => setQuality({ sharp: !mine.sharp }) }])
  return (
    <Tile live={live} big={big} onBig={onBig} buttons={<>
      <IconButton label={mine.mic ? 'Turn microphone off' : 'Turn microphone on'} aria-pressed={mine.mic} onClick={() => void setMic(!mine.mic)}>{mine.mic ? <Mic size={16} /> : <MicOff size={16} />}</IconButton>
      {mine.heard && <IconButton label={mine.sound ? 'Stop sending sound' : 'Send sound'} aria-pressed={mine.sound} onClick={() => setSound(!mine.sound)}>{mine.sound ? <Volume2 size={16} /> : <VolumeX size={16} />}</IconButton>}
      <IconButton label={`Who can watch: ${wording(mine.to)}`} onClick={onWho}><UsersRound size={16} /></IconButton>
      <IconButton label="Quality" onClick={e => quality(e.currentTarget)}><Settings2 size={16} /></IconButton>
      <IconButton label="Share something else" onClick={() => attempt(switchSource())}><MonitorUp size={16} /></IconButton>
      <button type="button" className="btn danger" onClick={stopStream}>Stop</button></>}>
      <video ref={video} muted autoPlay playsInline />
    </Tile>
  )
}

const wording = (a: Audience) => (a.kind === 'everyone' ? 'everyone' : a.kind === 'friends' ? 'your friends' : a.kind === 'people' ? `${a.people.length} ${a.people.length === 1 ? 'friend' : 'friends'} you picked` : `everyone on “${desks.use.getState().all[a.desk]?.name ?? 'a shared board'}”`)
/** Who may see one's stream. Kept for the next ones, and the server sees to it. */
function Who({ board }: { board?: string }) {
  const who = useStreams(s => s.who), all = desks.use(s => s.all), friends = useSocial(s => s.friends), a = audienceOn(who, board), boards = Object.values(all)
  // Coming back from another choice finds the same people again.
  const [picked, setPicked] = useState(a.kind === 'people' ? a.people : []), pick = (people: number[]) => { setPicked(people); setAudience({ kind: 'people', people }) }
  const choose = (k: Audience['kind']) => { if (k !== a.kind) setAudience(k === 'people' ? { kind: k, people: picked } : k === 'board' ? { kind: k, desk: deskId(board) ?? boards[0].id } : { kind: k }) }
  return (
    <div className="live-who-may">
      <span className="label">Who can watch your stream</span>
      <Segmented label="Who can watch your stream" value={a.kind} options={[['everyone', 'Everyone'], ['friends', 'Friends'], ['people', 'Picked'], ...(boards.length ? [['board', 'A board'] as [Audience['kind'], string]] : [])]} onChange={choose} />
      {a.kind === 'board' && <select aria-label="Board" value={a.desk} onChange={e => setAudience({ kind: 'board', desk: Number(e.target.value) })}>{boards.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
      {a.kind === 'people' && (friends.length ? <div className="live-pick"><PickFriends friends={friends} picked={a.people.filter(id => friends.some(f => f.id === id))} onChange={pick} /></div> : <p className="dim">Add friends first, then you can pick them here.</p>)}
      <small className="dim">{a.kind === 'everyone' ? 'Everyone with an account here sees it in their User Streams block. Your friends also get a notification.' : a.kind === 'friends' ? 'All your friends see it, and get a notification.' : a.kind === 'people' ? 'Only those you pick see it. Nobody else learns that you’re live.' : 'Only people on that board see it.'} People you blocked never see it.</small>
    </div>
  )
}

function GoLive({ board, onDone }: { board?: string; onDone: () => void }) {
  const who = audienceOn(useStreams(s => s.who), board), nobody = who.kind === 'people' && !who.people.length
  const [q, setQ] = useState<Quality>(usual), [title, setTitle] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), set = (p: Partial<Quality>) => setQ({ ...q, ...p })
  const start = () => { setBusy(true); setError(''); goLive(who, title.trim(), q).then(ok => { if (ok) onDone() }, e => setError(errorText(e))).finally(() => setBusy(false)) }
  return (
    <form className="live-form" onSubmit={e => { e.preventDefault(); start() }}>
      <input value={title} maxLength={80} placeholder="What are you showing? (optional)" aria-label="Title" onChange={e => setTitle(e.target.value)} />
      <Who board={board} />
      <Segmented label="Resolution" value={String(q.height)} options={HEIGHTS.map(h => [String(h), sizeName(h)])} onChange={h => set({ height: Number(h) })} />
      <Segmented label="Frame rate" value={String(q.fps)} options={RATES.map(f => [String(f), `${f} fps`])} onChange={f => set({ fps: Number(f) })} />
      <Segmented label="What matters more" value={q.sharp ? 'sharp' : 'smooth'} options={[['smooth', 'Smoother video'], ['sharp', 'Sharper text']]} onChange={v => set({ sharp: v === 'sharp' })} />
      <Toggle label="Send its sound" hint="Tick “Also share audio” when your browser asks what to share." on={q.sound} onChange={sound => set({ sound })} />
      <Toggle label="Microphone" on={q.mic} onChange={mic => set({ mic })} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row"><button type="button" className="btn" onClick={onDone}>Cancel</button><button className="btn primary" disabled={busy || nobody} title={nobody ? 'Pick at least one friend first' : undefined}><MonitorUp size={16} />Choose what to share</button></div>
    </form>
  )
}

export function Settings({ block }: BlockProps) {
  return <>
    <Who board={block.board} />
    <p className="dim">Picture and sound go straight from browser to browser, so a streamer and their viewers can find out each other’s IP address. Each viewer adds to the upload of whoever streams, so with many viewers 720p looks better than 1080p.</p>
  </>
}
