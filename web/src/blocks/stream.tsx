/** Streams: admins show their screen, others tune in. Several at once, one of them large if someone likes. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Eye, LogOut, Maximize, Mic, MicOff, Minimize, MonitorUp, PictureInPicture2, ScreenShare, Settings2, Square, SquareStack, Volume1, Volume2, VolumeX } from 'lucide-react'
import type { Live } from '../../../shared/types.ts'
import { Avatar, IconButton, Segmented, Toggle } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { openMenu } from '../lib/menu.ts'
import { useNow } from '../lib/time.ts'
import { deskId } from '../state/desks.ts'
import { useSession } from '../state/session.ts'
import { called, useSocial } from '../state/social.ts'
import { nameIn } from '../state/tours.ts'
import { canStream, goLive, HEIGHTS, needStreams, RATES, setMic, setQuality, setSound, stageOf, stopStream, switchSource, usual, useStreams, watch, type Quality, type Seeing } from '../state/streams.ts'
import { toast } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import './stream.css'

const attempt = (p: Promise<unknown>) => void p.catch(e => toast(errorText(e)))
const sizeName = (h: number) => (h ? `${h}p` : 'Source')
const NONE: Live[] = []

export function View({ block }: BlockProps) {
  const stage = stageOf(block.board), lives = useStreams(s => s.lives[stage] ?? NONE), mine = useStreams(s => s.mine), loaded = useStreams(s => s.loaded), me = useSession(s => s.me!)
  const [open, setOpen] = useState(false), [on, setOn] = useState<string[]>([]), [big, setBig] = useState<string | null>(null), here = mine?.stage === stage
  useEffect(needStreams, [])
  useEffect(() => { setOn(o => (o.some(p => !lives.some(l => l.peer === p)) ? o.filter(p => lives.some(l => l.peer === p)) : o)) }, [lives])
  const show = big && lives.some(l => l.peer === big) ? big : null, list = show ? [...lives].sort((a, b) => Number(b.peer === show) - Number(a.peer === show)) : lives, can = me.admin && canStream()
  return (
    <div className="live-block">
      {open && !here ? <GoLive stage={stage} desk={!!deskId(block.board)} onDone={() => setOpen(false)} />
        : !list.length ? <div className="live-empty"><ScreenShare size={28} /><p className="dim">{!loaded ? 'Looking who’s live…' : 'Nobody is live right now. Streams show up here by themselves.'}</p>{can && <button type="button" className="btn primary" onClick={() => setOpen(true)}><MonitorUp size={16} />Go live</button>}</div>
        : <div className={`live-tiles ${show ? 'one-big' : ''}`} data-n={Math.min(list.length, 5)}>{list.map(l => l.peer === mine?.peer
          ? <Own key={l.peer} live={l} big={show === l.peer} onBig={list.length > 1 ? () => setBig(show === l.peer ? null : l.peer) : undefined} />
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
  const me = useSession(s => s.me!), desk = live.stage === 'admins' ? 0 : Number(live.stage.slice(5)), friends = useSocial(s => s.friends)
  const names = live.viewers.map(v => { if (v === me.id) return 'You'; const f = friends.find(f => f.id === v); return f ? called(f) : nameIn(desk, v) })
  return <span className="live-eyes" title={names.length ? `Watching: ${names.join(', ')}` : 'Nobody is watching yet'}><Eye size={14} />{live.viewers.length}</span>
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
function Own({ live, big, onBig }: { live: Live; big: boolean; onBig?: () => void }) {
  const mine = useStreams(s => s.mine)!, video = useRef<HTMLVideoElement>(null)
  useEffect(() => { video.current!.srcObject = mine.stream; void video.current!.play().catch(() => {}) }, [mine.stream])
  const quality = (by: Element) => openMenu(by, HEIGHTS.map(h => ({ label: `${sizeName(h)}${h === mine.height ? ' (now)' : ''}`, run: () => setQuality({ height: h }) })), RATES.map(f => ({ label: `${f} fps${f === mine.fps ? ' (now)' : ''}`, run: () => setQuality({ fps: f }) })), [{ label: mine.sharp ? 'Smoother picture' : 'Sharper text', run: () => setQuality({ sharp: !mine.sharp }) }])
  return (
    <Tile live={live} big={big} onBig={onBig} buttons={<>
      <IconButton label={mine.mic ? 'Turn microphone off' : 'Turn microphone on'} aria-pressed={mine.mic} onClick={() => void setMic(!mine.mic)}>{mine.mic ? <Mic size={16} /> : <MicOff size={16} />}</IconButton>
      {mine.heard && <IconButton label={mine.sound ? 'Stop sending sound' : 'Send sound'} aria-pressed={mine.sound} onClick={() => setSound(!mine.sound)}>{mine.sound ? <Volume2 size={16} /> : <VolumeX size={16} />}</IconButton>}
      <IconButton label="Quality" onClick={e => quality(e.currentTarget)}><Settings2 size={16} /></IconButton>
      <IconButton label="Share something else" onClick={() => attempt(switchSource())}><MonitorUp size={16} /></IconButton>
      <button type="button" className="btn danger" onClick={stopStream}>Stop</button></>}>
      <video ref={video} muted autoPlay playsInline />
    </Tile>
  )
}

function GoLive({ stage, desk, onDone }: { stage: string; desk: boolean; onDone: () => void }) {
  const [q, setQ] = useState<Quality>(usual), [title, setTitle] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), set = (p: Partial<Quality>) => setQ({ ...q, ...p })
  const start = () => { setBusy(true); setError(''); goLive(stage, title.trim(), q).then(ok => { if (ok) onDone() }, e => setError(errorText(e))).finally(() => setBusy(false)) }
  return (
    <form className="live-form" onSubmit={e => { e.preventDefault(); start() }}>
      <input value={title} maxLength={80} placeholder="What are you showing? (optional)" aria-label="Title" onChange={e => setTitle(e.target.value)} />
      <Segmented label="Resolution" value={String(q.height)} options={HEIGHTS.map(h => [String(h), sizeName(h)])} onChange={h => set({ height: Number(h) })} />
      <Segmented label="Frame rate" value={String(q.fps)} options={RATES.map(f => [String(f), `${f} fps`])} onChange={f => set({ fps: Number(f) })} />
      <Segmented label="What matters more" value={q.sharp ? 'sharp' : 'smooth'} options={[['smooth', 'Smoother video'], ['sharp', 'Sharper text']]} onChange={v => set({ sharp: v === 'sharp' })} />
      <Toggle label="Send its sound" hint="Tick “Also share audio” when your browser asks what to share." on={q.sound} onChange={sound => set({ sound })} />
      <Toggle label="Microphone" on={q.mic} onChange={mic => set({ mic })} />
      <small className="dim">{desk ? 'Everyone on this board can watch.' : 'Only admins can watch here. Put the block on a shared board to show it to everyone there.'}</small>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row"><button type="button" className="btn" onClick={onDone}>Cancel</button><button className="btn primary" disabled={busy}><MonitorUp size={16} />Choose what to share</button></div>
    </form>
  )
}

export function Settings({ block }: BlockProps) {
  return <>
    <p className="dim">{deskId(block.board) ? 'Admins can go live here, and everyone on this board can watch.' : 'Only admins see this block and what’s streamed here. On a shared board, everyone there can watch.'}</p>
    <p className="dim">Picture and sound go straight from browser to browser. Each viewer adds to the upload of whoever streams, so with many viewers 720p looks better than 1080p.</p>
  </>
}
