/**
 * User Streams: people show their screen or webcam to whom they chose, others tune in. All in a grid, or one large with the others in a
 * strip below. What's being watched lives in state/tuned.ts, one's own stream in state/streams.ts.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AudioLines, ChevronDown, LogOut, Maximize, Mic, MicOff, Minimize, MonitorOff, MonitorUp, PanelBottomClose, PanelBottomOpen, PictureInPicture2, ScreenShare, SlidersHorizontal, User as UserIcon, UsersRound, Video, VideoOff, Volume2, VolumeX } from 'lucide-react'
import type { Live } from '../../../shared/types.ts'
import { showCard } from '../components/ProfileCard.tsx'
import { IconButton, Segmented, Toggle } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { mirrored, useDevices } from '../lib/devices.ts'
import { offer, openMenu, type Section } from '../lib/menu.ts'
import { onStage, type Spot } from '../lib/stage.ts'
import { deskId } from '../state/desks.ts'
import { called } from '../state/social.ts'
import { audienceOn, canCam, canStream, goLive, HEIGHTS, needStreams, RATES, READ, remember, setCam, setQuality, setSound, setSource, stopStream, switchSource, usual, useStreams, wording, type Quality, type What } from '../state/streams.ts'
import { enlarge, hush, tuneIn, tuneOut, useTuned, type Tuned } from '../state/tuned.ts'
import { toast } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import { chooseDevice, DeviceSelect, Switch } from './stream/Devices.tsx'
import { Face, Loudness, Said, Screen } from './stream/Screen.tsx'
import { Ready } from './stream/Ready.tsx'
import { Viewers } from './stream/Viewers.tsx'
import { Who } from './stream/Who.tsx'
import './stream.css'

const attempt = (p: Promise<unknown>) => void p.catch(e => toast(errorText(e)))
const sizeName = (h: number) => (h ? `${h}p` : 'Source')
const inWords = (q: Quality) => (q.sharp ? 'text stays readable' : `${sizeName(q.height)} ${q.fps} fps`)

export function View({ block }: BlockProps) {
  const lives = useStreams(s => s.lives), mine = useStreams(s => s.mine), loaded = useStreams(s => s.loaded), wanted = useStreams(s => s.wanted), chosen = useStreams(s => s.who), tuned = useTuned(s => s.all), big = useTuned(s => s.big), desk = deskId(block.board)
  const [form, setForm] = useState<'options' | 'who' | 'cam' | null>(null), [plan, setPlan] = useState<{ title: string; what: What }>({ title: '', what: canStream() ? 'screen' : 'cam' }), [alone, setAlone] = useState(false), [busy, setBusy] = useState(false), box = useRef<HTMLDivElement>(null), { full, flip } = useFull(box), { idle, ...moves } = useIdle()
  useEffect(needStreams, [])
  useEffect(() => { useTuned.setState(s => ({ views: s.views + 1 })); return () => useTuned.setState(s => ({ views: s.views - 1 })) }, [])
  // Someone clicked on "is live" somewhere else.
  useEffect(() => { const l = wanted && lives.find(l => l.user.id === wanted); if (l) { useStreams.setState({ wanted: null }); if (l.peer !== mine?.peer) tuneIn(l) } }, [wanted, lives])
  // Those that just ended stay until they're closed. The ones for this board come first.
  const ended = Object.values(tuned).filter(t => t.now === 'ended' && !lives.some(l => l.peer === t.live.peer)).map(t => t.live)
  const rank = (l: Live) => Number(l.peer === big) * 4 + Number(!!tuned[l.peer]) * 2 + Number(!!desk && l.desk === desk)
  const list = [...lives, ...ended].sort((a, b) => rank(b) - rank(a) || a.since - b.since), large = !!big && list[0]?.peer === big, screen = canStream(), cam = canCam(), can = screen || cam, who = audienceOn(chosen, block.board), nobody = who.kind === 'people' && !who.people.length
  const ask = (f: 'options' | 'cam', what: What, title = '') => { setPlan({ title, what }); setForm(f) }
  // As on Discord: one click, and the browser asks what to share. Everything else was set before. A webcam is on at once, so that one is seen alone first.
  const share = (what: What = screen ? 'screen' : 'cam') => { if (nobody || what === 'cam') return ask(nobody ? 'options' : 'cam', what); setBusy(true); attempt(goLive(who, '', usual(), what).finally(() => setBusy(false))) }
  const options: Section[] = mine ? own(mine, () => setForm('who')) : [[screen && { label: 'Share your screen', icon: MonitorUp, run: () => share('screen') }, cam && { label: 'Share your webcam', icon: Video, run: () => share('cam') }], [{ label: 'Stream options', icon: SlidersHorizontal, run: () => ask('options', screen ? 'screen' : 'cam') }]]
  if (form === 'cam') return <div className="live-block" ref={box}><Ready board={block.board} title={plan.title} words={inWords(usual())} onChange={() => ask('options', 'cam', plan.title)} onDone={() => setForm(null)} /></div>
  if (form && !(form === 'who' && !mine)) return <div className="live-block" ref={box}>{form === 'who' ? <div className="live-form"><Who board={block.board} /><div className="row"><button type="button" className="btn primary" onClick={() => setForm(null)}>Done</button></div></div> : <Options board={block.board} first={plan} onCam={title => ask('cam', 'cam', title)} onDone={() => setForm(null)} />}</div>
  return (
    <div className={`live-block ${full ? 'full' : ''} ${large && (alone || list.length < 2) ? 'sole' : ''} ${idle ? 'idle' : ''}`} ref={box} {...moves}>
      {list.length ? <Stage list={list} large={large} alone={alone} full={full} flip={flip} onWho={() => setForm('who')} />
        : <div className="live-empty"><ScreenShare size={30} /><b>{loaded ? 'Nobody is live' : 'Looking who’s live…'}</b><p className="dim">{can ? `Share your ${screen ? 'screen or webcam' : 'webcam'}, or wait for someone else. Streams show up here by themselves.` : 'Streams show up here by themselves.'}</p>
          {can && <><div className="row">{screen && <button type="button" className="btn primary" disabled={busy} onClick={() => share('screen')}><MonitorUp size={16} />Share your screen</button>}{cam && <button type="button" className={`btn ${screen ? '' : 'primary'}`} disabled={busy} onClick={() => share('cam')}><Video size={16} />Webcam</button>}</div><small className="dim">For {wording(who)}, {inWords(usual())}. <button type="button" className="as-link" onClick={() => ask('options', screen ? 'screen' : 'cam')}>Change</button></small></>}</div>}
      {list.length > 0 && <div className="live-bar">
        {mine && <Controls m={mine} />}
        {can && <span className={`live-share ${mine ? 'on' : ''}`}><IconButton label={mine ? 'Stop streaming' : `Share your ${screen ? 'screen' : 'webcam'} with ${wording(who)}`} disabled={busy} onClick={mine ? stopStream : () => share()}>{mine ? <MonitorOff size={18} /> : <MonitorUp size={18} />}</IconButton><IconButton label={mine ? 'Your stream' : 'Stream options'} onClick={e => openMenu(e.currentTarget, ...options)}><ChevronDown size={14} /></IconButton></span>}
        {large && list.length > 1 && <IconButton label={alone ? 'Show the others' : 'Hide the others'} onClick={() => setAlone(!alone)}>{alone ? <PanelBottomOpen size={18} /> : <PanelBottomClose size={18} />}</IconButton>}
        {large && tuned[big] && <IconButton label="Stop watching" className="leave" onClick={() => tuneOut(big)}><LogOut size={18} /></IconButton>}
      </div>}
    </div>
  )
}

type Mine = NonNullable<ReturnType<typeof useStreams.getState>['mine']>
/** What others hear and see of someone who's live, each with its own switch: microphone, a second sound device, the sound of what's shown, webcam. */
function Controls({ m }: { m: Mine }) {
  const more = useDevices(s => s.picks.more)
  return <>
    <Switch use="mic" on={m.mic} label={m.mic ? 'Turn microphone off' : 'Turn microphone on'} icon={m.mic ? <Mic size={18} /> : <MicOff size={18} />} which="Which microphone" onFlip={() => void setSource('mic', !m.mic)} />
    <Switch use="more" on={m.more} label={m.more ? `Stop sending ${more?.name}` : more ? `Send ${more.name} too` : 'Send a second sound device'} icon={<AudioLines size={18} />} which="Which second device" onFlip={by => (more || m.more ? void setSource('more', !m.more) : chooseDevice(by, 'more'))} />
    {m.heard && <IconButton label={m.sound ? 'Stop sending its sound' : 'Send its sound'} aria-pressed={m.sound} className={m.sound ? '' : 'off'} onClick={() => setSound(!m.sound)}>{m.sound ? <Volume2 size={18} /> : <VolumeX size={18} />}</IconButton>}
    {canCam() && <Switch use="cam" on={!!m.face || m.what === 'cam'} label={m.what === 'cam' ? 'Your webcam is the picture' : m.face ? 'Turn webcam off' : 'Show your webcam in the corner'} icon={m.face || m.what === 'cam' ? <Video size={18} /> : <VideoOff size={18} />} which="Which webcam" onFlip={() => { if (m.what !== 'cam') void setCam(!m.face) }} />}
  </>
}
/** The menu of one's own stream. */
const own = (m: Mine, onWho: () => void): Section[] => [[
  canStream() && { label: m.what === 'cam' ? 'Share your screen instead' : 'Share something else', icon: MonitorUp, run: () => attempt(switchSource('screen')) },
  m.what === 'screen' && canCam() && { label: 'Share your webcam instead', icon: Video, run: () => attempt(switchSource('cam')) },
  { label: 'Stream quality', icon: SlidersHorizontal, more: [
    ...HEIGHTS.map(h => ({ label: `${sizeName(h)}${!m.sharp && h === m.height ? ' (now)' : ''}`, run: () => void setQuality({ height: h, sharp: false, fps: m.sharp ? 30 : m.fps }) })),
    ...RATES.map(f => ({ label: `${f} fps${!m.sharp && f === m.fps ? ' (now)' : ''}`, run: () => void setQuality({ fps: f, sharp: false, height: m.sharp ? 1080 : m.height }) })),
    { label: `Better readability${m.sharp ? ' (now)' : ''}`, run: () => void setQuality(READ) }] },
  !!m.heard && { label: m.sound ? 'Stop sending its sound' : 'Send its sound', icon: m.sound ? VolumeX : Volume2, run: () => setSound(!m.sound) },
  { label: 'Who can watch', icon: UsersRound, run: onWho }],
  [{ label: 'Stop streaming', icon: MonitorOff, danger: true, run: stopStream }]]

/** Full screen for the whole stage, with its strip and buttons. */
function useFull(el: React.RefObject<HTMLElement | null>) {
  const [full, setFull] = useState(false)
  useEffect(() => { const f = () => setFull(!!el.current && document.fullscreenElement === el.current); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }, [])
  return { full, flip: () => attempt(document.fullscreenElement === el.current ? document.exitFullscreen() : el.current!.requestFullscreen()) }
}
/** The buttons hide while nobody moves the mouse. */
function useIdle() {
  const [idle, setIdle] = useState(false), timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  return { idle, onPointerMove: () => { if (idle) setIdle(false); clearTimeout(timer.current); timer.current = window.setTimeout(setIdle, 2600, true) }, onPointerLeave: () => { clearTimeout(timer.current); setIdle(false) } }
}

interface Look { live: Live; at: Spot | null; big: boolean; full: boolean; flip: () => void }
function Stage({ list, large, alone, full, flip, onWho }: { list: Live[]; large: boolean; alone: boolean; full: boolean; flip: () => void; onWho: () => void }) {
  const mine = useStreams(s => s.mine), tuned = useTuned(s => s.all), box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = box.current!, read = () => setSize({ w: el.clientWidth, h: el.clientHeight }), o = new ResizeObserver(read)
    read(); o.observe(el)
    return () => o.disconnect()
  }, [])
  const { spots, more, rest, height } = onStage(list.length, large, size.w, size.h, alone)
  return (
    <div className={`live-stage ${large ? 'large' : ''}`} ref={box}>
      <div style={{ height }}>
        {list.map((l, i) => { const p = { live: l, at: spots[i] ?? null, big: large && !i, full, flip }; return l.peer === mine?.peer ? <Own key={l.peer} {...p} onWho={onWho} /> : tuned[l.peer] ? <Watching key={l.peer} {...p} t={tuned[l.peer]} /> : <Preview key={l.peer} {...p} /> })}
        {rest && <button type="button" className="live-more" style={place(rest)} onClick={() => enlarge(null)} title="Show all">+{more}</button>}
      </div>
    </div>
  )
}
const place = (s: Spot | null): CSSProperties => (s ? { left: s.x, top: s.y, width: s.w, height: s.h } : { display: 'none' })

function Tile({ live, at, big, full, flip, height, children, buttons, menu, onOpen, kind = '' }: Look & { height?: number; children: ReactNode; buttons?: ReactNode; menu: Section[]; onOpen?: () => void; kind?: string }) {
  // One click makes it large or puts it back, two are for full screen.
  const wait = useRef(0), el = useRef<HTMLElement>(null)
  useEffect(() => () => clearTimeout(wait.current), [])
  const onPlain = (f: () => void) => (e: React.MouseEvent) => { if (!(e.target as Element).closest('button, input, .live-note, .live-eyes')) f() }
  return (
    <article ref={el} className={`live-tile ${big ? 'big' : ''} ${kind}`} style={place(at)} aria-label={`${called(live.user)}’s stream`}
      onClick={onPlain(() => { clearTimeout(wait.current); wait.current = window.setTimeout(onOpen ?? (() => enlarge(big ? null : live.peer)), 210) })}
      onDoubleClick={onPlain(() => { clearTimeout(wait.current); if (!onOpen) { if (!full) enlarge(live.peer); flip() } })}
      onContextMenu={e => offer(e, ...menu, [{ label: 'Profile', icon: UserIcon, run: () => { if (el.current) showCard(live.user, el.current) } }])}>
      {children}
      <span className="live-badge"><small>{height || live.height}P {live.fps}FPS</small><b>LIVE</b></span>
      {live.title && <span className="live-title">{live.title}</span>}
      <footer><span className="live-who"><ScreenShare size={14} />{called(live.user)}</span><Viewers live={live} /><span className="live-buttons">{buttons}{!onOpen && <IconButton label={full ? 'Leave full screen' : 'Full screen'} onClick={() => { if (!full) enlarge(live.peer); flip() }}>{full ? <Minimize size={17} /> : <Maximize size={17} />}</IconButton>}</span></footer>
    </article>
  )
}
function Preview(p: Look) {
  const { live } = p, on = () => tuneIn(live)
  return <Tile {...p} kind="preview" onOpen={on} menu={[[{ label: 'Watch stream', icon: ScreenShare, run: on }]]}>{live.preview && <img src={live.preview} alt="" draggable={false} />}<button type="button" className="btn watch" onClick={on}>Watch stream</button></Tile>
}
function Watching({ t, ...p }: Look & { t: Tuned }) {
  const { live } = p, video = useRef<HTMLVideoElement>(null), [height, setHeight] = useState(0), [plain, setPlain] = useState(false), on = t.now === 'on', face = on && live.cam === 'small'
  const out = () => attempt(document.pictureInPictureElement === video.current ? document.exitPictureInPicture() : video.current!.requestPictureInPicture())
  return (
    <Tile {...p} height={height} kind={t.now === 'ended' ? 'over' : ''} menu={[[on && { label: t.quiet ? 'Sound on' : 'Mute', icon: t.quiet ? Volume2 : VolumeX, run: () => hush(live.peer) }, on && document.pictureInPictureEnabled && { label: 'Pop out', icon: PictureInPicture2, run: out }, face && { label: plain ? 'Show their webcam' : 'Hide their webcam', icon: plain ? Video : VideoOff, run: () => setPlain(!plain) }], [{ label: 'Stop watching', icon: LogOut, danger: true, run: () => tuneOut(live.peer) }]]}
      buttons={on && <><Loudness t={t} />{document.pictureInPictureEnabled && <IconButton label="Pop out" onClick={out}><PictureInPicture2 size={17} /></IconButton>}</>}>
      {live.preview && !on && t.now !== 'ended' && <img className="dimmed" src={live.preview} alt="" draggable={false} />}
      <Screen stream={t.stream} at={video} onSize={setHeight} />{face && !plain && <Face stream={t.face} />}<Said t={t} />
    </Tile>
  )
}
/** One's own picture rests while they're busy elsewhere, so a game keeps the computer for itself. Others see it all the same. */
function useHere() {
  const [here, setHere] = useState(true)
  useEffect(() => { const f = () => setTimeout(() => setHere(document.hasFocus()), 50); f(); addEventListener('focus', f); addEventListener('blur', f); return () => { removeEventListener('focus', f); removeEventListener('blur', f) } }, [])
  return here
}
function Own({ onWho, ...p }: Look & { onWho: () => void }) {
  const mine = useStreams(s => s.mine)!, here = useHere()
  return <Tile {...p} kind={mine.what === 'cam' && mirrored(mine.stream) ? 'mirror' : ''} menu={own(mine, onWho)}><Screen stream={here ? mine.stream : null} />{here && mine.face && <Face stream={mine.face} mirror={mirrored(mine.face)} />}{!here && <div className="live-note"><b>You’re still live</b><span>This preview rests while you’re elsewhere, to save power.</span></div>}</Tile>
}

/** Everything that's set before going live. */
function Options({ board, first, onCam, onDone }: { board?: string; first: { title: string; what: What }; onCam: (title: string) => void; onDone: () => void }) {
  const who = audienceOn(useStreams(s => s.who), board), nobody = who.kind === 'people' && !who.people.length
  const screen = canStream(), [what, setWhat] = useState<What>(first.what), picks = useDevices(s => s.picks), [q, keep] = useState<Quality>(usual), [title, setTitle] = useState(first.title), [busy, setBusy] = useState(false), [error, setError] = useState(''), set = (p: Partial<Quality>) => { const n = { ...q, ...p }; keep(n); remember(n) }
  const start = () => { if (what === 'cam') return onCam(title.trim()); setBusy(true); setError(''); goLive(who, title.trim(), q, what).then(ok => { if (ok) onDone() }, e => setError(errorText(e))).finally(() => setBusy(false)) }
  return (
    <form className="live-form" onSubmit={e => { e.preventDefault(); start() }}>
      <input value={title} maxLength={80} placeholder="What are you showing? (optional)" aria-label="Title" onChange={e => setTitle(e.target.value)} />
      {screen && canCam() && <Segmented label="What to show" value={what} options={[['screen', 'Screen or window'], ['cam', 'Webcam']]} onChange={setWhat} />}
      {what === 'cam' && <DeviceSelect use="cam" />}
      <Who board={board} />
      <span className="label">Stream quality</span>
      <Segmented label="What matters more" value={q.sharp ? 'sharp' : 'smooth'} options={[['smooth', 'Smoother video'], ['sharp', 'Better readability']]} onChange={v => set(v === 'sharp' ? READ : { sharp: false, height: 1080, fps: 30 })} />
      {q.sharp ? <small className="dim">As large as your screen is, with 5 pictures a second. Text stays easy to read. For games and videos, take the other one.</small> : <>
        <Segmented label="Resolution" value={String(q.height)} options={HEIGHTS.map(h => [String(h), sizeName(h)])} onChange={h => set({ height: Number(h) })} />
        <Segmented label="Frame rate" value={String(q.fps)} options={RATES.map(f => [String(f), `${f} fps`])} onChange={f => set({ fps: Number(f) })} /></>}
      <span className="label">What others hear and see</span>
      {what === 'screen' && <Toggle label="Its sound" hint="Tick “Also share audio” when your browser asks what to share." on={q.sound} onChange={sound => set({ sound })} />}
      <Toggle label="Microphone" on={q.mic} onChange={mic => set({ mic })} />{q.mic && <DeviceSelect use="mic" />}
      <Toggle label="Second sound device" hint="Goes out beside your voice, untouched and in stereo: a mixer, an instrument, a capture card or a virtual cable." on={q.more} onChange={more => set({ more })} />{q.more && <DeviceSelect use="more" />}
      {what === 'screen' && canCam() && <><Toggle label="Webcam in the corner" on={q.cam} onChange={cam => set({ cam })} />{q.cam && <DeviceSelect use="cam" />}</>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row"><button type="button" className="btn" onClick={onDone}>Back</button><button className="btn primary" disabled={busy || nobody || (q.more && !picks.more)} title={nobody ? 'Pick at least one friend first' : q.more && !picks.more ? 'Choose the second sound device first' : undefined}>{what === 'cam' ? <Video size={16} /> : <MonitorUp size={16} />}{what === 'cam' ? 'See your webcam first' : 'Share your screen'}</button></div>
    </form>
  )
}

export function Settings({ block }: BlockProps) {
  return <>
    <Who board={block.board} />
    <p className="dim">Picture and sound go straight from browser to browser, so a streamer and their viewers can find out each other’s IP address. Everyone who watches sees who else does. Each viewer adds to the upload of whoever streams, so with many viewers 720p looks better than 1080p.</p>
  </>
}
