/** Slideshow: pictures from a folder or from tags pass by calmly. On a shared board everyone sees the same one at the same time. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, EyeOff, Pause, Play } from 'lucide-react'
import type { Art } from '../../../shared/types.ts'
import { AdultToggle } from '../components/AdultToggle.tsx'
import { SaveButton } from '../components/SaveButton.tsx'
import { IconButton, ListInput, Segmented, Toggle } from '../components/ui.tsx'
import { errorText } from '../lib/api.ts'
import { askClock, serverNow } from '../lib/clock.ts'
import { dragArt } from '../lib/drag.ts'
import { NEEDS_COMPANION, loadFeed, useEpoch } from '../lib/feeds.ts'
import { artItems, offer, openOne } from '../lib/menu.ts'
import { FolderSelect, usePool } from '../lib/pool.tsx'
import { imageUrl, useRemoteImage, useWalled } from '../lib/remoteImage.ts'
import { suggest } from '../lib/tags.ts'
import { address } from '../lib/useFeed.ts'
import { deskId } from '../state/desks.ts'
import { useSession } from '../state/session.ts'
import { useBoard } from '../state/board.ts'
import { NeedsCompanion } from './FeedShell.tsx'
import type { BlockProps } from './registry.ts'
import './slides.css'

/** How many are kept at once. A shared board stores them with the block, so it's a few less there. */
const MOST = 400, SHARED = 80
/** Which picture is shown: number `at` at `since` by the server's clock, and one more every few seconds, unless it's held. */
interface Run { at: number; since: number; held?: boolean }
interface Show { pics: Art[]; wish: string }
const everyOf = (c: Record<string, any>) => Math.max(4, Math.min(3600, Number(c.every) || 12)) * 1000
const stepOf = (r: Run, every: number) => r.at + (r.held ? 0 : Math.max(0, Math.floor((serverNow() - r.since) / every)))
const at = (n: number, all: number) => ((n % all) + all) % all
function shuffled<T>(list: T[]) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
/** Only what a slideshow needs, as a block can't hold much. */
const slim = (a: Art): Art => ({ ...a, title: a.title.slice(0, 80), artist: a.artist.slice(0, 60), tags: [] })

export function View({ block, config, setConfig }: BlockProps) {
  const desk = deskId(block.board), me = useSession(s => s.me!), saved = config.from !== 'tags', every = everyOf(config)
  const pool = usePool(config.folder, saved, !!desk), epoch = useEpoch(e => e.n), walled = useWalled(s => s['cdn.donmai.us'])
  const [own, setOwn] = useState<Show | null>(null), [ownRun, setOwnRun] = useState<Run>({ at: 0, since: serverNow() }), [error, setError] = useState(''), [, tick] = useState(0), busy = useRef(false)
  const show: Show | null = desk ? config.show ?? null : own, run: Run = desk ? config.run ?? { at: 0, since: 0 } : ownRun, pics = show?.pics ?? []
  const setRun = (r: Run) => (desk ? setConfig({ run: r }) : setOwnRun(r))
  useEffect(() => { if (desk) void askClock().then(() => tick(n => n + 1)) }, [desk])
  // On a shared board only the browser of who set it up looks for pictures.
  const mine = !desk || (config.by === me.id && !!config.mine)
  const wish = JSON.stringify(saved ? ['saved', config.folder, config.order] : ['tags', config.tags, config.hide, config.sensitive, config.explicit])
  const step = stepOf(run, every), index = pics.length ? at(step, pics.length) : 0, now = useRef({ step, index, pics, show, run })
  now.current = { step, index, pics, show, run }

  const put = useCallback((next: Art[], first = false) => {
    const { pics, index, run } = now.current, seen = pics[index], room = desk ? SHARED : MOST
    // The one that's showing stays, wherever it is in the new list.
    let list = next, i = first || !seen ? 0 : next.findIndex(a => a.key === seen.key)
    if (list.length > room) { const from = Math.max(0, Math.min(i, list.length - room)); list = list.slice(from, from + room); i -= from }
    const show = { pics: desk ? list.map(slim) : list, wish }, to: Run = { at: Math.max(0, i), since: serverNow(), held: first ? false : run.held }
    if (desk) setConfig({ show, run: to }); else { setOwn(show); setOwnRun(to) }
  }, [desk, wish, setConfig])
  const more = useCallback(async (first: boolean) => {
    if (busy.current) return
    busy.current = true
    try {
      const page = await loadFeed<Art>(address('danbooru', { q: config.tags, hide: config.hide, sensitive: config.sensitive, explicit: config.explicit, random: Math.random().toString(36).slice(2, 12) }))
      const old = first ? [] : now.current.pics.slice(Math.max(0, now.current.index - 10)), had = new Set(old.map(a => a.key))
      setError('')
      put([...old, ...page.items.filter(a => !had.has(a.key))], first)
    } catch (e) { setError(errorText(e)) } finally { busy.current = false }
  }, [wish, put])
  useEffect(() => { if (mine && !saved && show?.wish !== wish) void more(true) }, [mine, saved, wish, epoch])
  useEffect(() => {
    if (!mine || !saved || !pool) return
    if (show?.wish !== wish) return put(config.order === 'new' ? pool : shuffled(pool), true)
    // Pictures saved or removed in the meantime.
    const keys = new Set(pool.map(a => a.key)), had = new Set(show.pics.map(a => a.key)), fresh = pool.filter(a => !had.has(a.key))
    if (desk ? show.pics.some(a => !keys.has(a.key)) : fresh.length || show.pics.some(a => !keys.has(a.key))) { const left = show.pics.filter(a => keys.has(a.key)); put(config.order === 'new' ? pool : [...left, ...shuffled(fresh)]) }
  }, [mine, saved, wish, pool])
  // Tags never run out: there are new ones before the end.
  useEffect(() => { if (mine && !saved && pics.length && show?.wish === wish && index >= pics.length - 3) void more(false) }, [index])

  // Wakes up right when the next one is due. A changed pace goes on from the picture that's showing.
  const pace = useRef(every)
  useEffect(() => { if (pace.current !== every) { pace.current = every; if (!desk) setOwnRun(r => ({ ...r, at: now.current.index, since: serverNow() })) } }, [every])
  useEffect(() => {
    if (run.held || pics.length < 2) return
    const t = setTimeout(() => tick(n => n + 1), Math.max(60, every - ((serverNow() - run.since) % every) + 30))
    return () => clearTimeout(t)
  }, [step, run.since, run.held, every, pics.length])
  const next = pics.length > 1 ? pics[at(index + 1, pics.length)] : undefined
  useEffect(() => { const u = next && imageUrl(next.full); if (u) { const i = new Image(); i.referrerPolicy = 'no-referrer'; i.src = u } }, [next?.key])

  const go = (by: number) => setRun({ at: at(index + by, pics.length), since: serverNow(), held: run.held })
  const hold = () => setRun({ at: index, since: serverNow(), held: !run.held })
  const art = pics[index], settings = () => useBoard.setState({ settings: block.id })
  if (walled && !saved && !desk) return <NeedsCompanion>Danbooru stopped showing its pictures inside other websites. With the VoidSync companion, they work.</NeedsCompanion>
  if (error === NEEDS_COMPANION && !art) return <NeedsCompanion>Pictures from Danbooru take the VoidSync companion.</NeedsCompanion>
  if (!art) return <div className="state">{error ? <p className="error">{error}</p> : desk && !show && !mine ? <><p className="dim">Nobody picked what to show yet. Everyone on this board will see the same pictures.</p><button type="button" className="btn primary" onClick={settings}>Pick pictures</button></>
    : show ? <><p className="dim">{saved ? 'Nothing is saved here yet. Save artworks with the star, or show pictures by tag.' : 'Nothing matches these tags.'}</p><button type="button" className="btn" onClick={settings}>Pick something else</button></> : null}</div>
  return (
    <div className={`slides ${config.motion ?? 'drift'} ${config.fit === 'fill' ? 'fill' : ''}`} style={{ '--every': `${every + 2500}ms` } as any} tabIndex={0} aria-label="Slideshow" draggable onDragStart={e => dragArt(e, art)}
      onKeyDown={e => { const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (by) { e.preventDefault(); e.stopPropagation(); go(by) } else if (e.key === ' ' && e.target === e.currentTarget) { e.preventDefault(); hold() } }}
      onContextMenu={e => offer(e, [{ label: 'Next picture', icon: ChevronRight, run: () => go(1) }, { label: run.held ? 'Go on' : 'Stay on this one', icon: run.held ? Play : Pause, run: hold }], ...artItems(art, openOne(art)))}>
      <Stack art={art} veil={!!desk && art.explicit !== false && !me.explicit && config.by !== me.id} still={!!run.held} onBroken={() => { if (pics.length > 1 && !run.held && !desk) go(1) }} />
      <div className="slides-bar">
        {config.about !== false && <button type="button" className="about" onClick={openOne(art)} title="Open it"><b>{art.title}</b><small>{art.artist}</small></button>}
        <span className="keys"><IconButton label="Previous picture" onClick={() => go(-1)}><ChevronLeft size={19} /></IconButton><IconButton label={run.held ? 'Go on' : 'Stay on this one'} onClick={hold}>{run.held ? <Play size={17} /> : <Pause size={17} />}</IconButton><IconButton label="Next picture" onClick={() => go(1)}><ChevronRight size={19} /></IconButton></span>
        <SaveButton art={art} />
      </div>
    </div>
  )
}

/** The new one fades in over the last once it has loaded, so there's never a gap. */
function Stack({ art, veil, still, onBroken }: { art: Art; veil: boolean; still: boolean; onBroken: () => void }) {
  const [layers, setLayers] = useState<{ art: Art; veil: boolean }[]>([{ art, veil }]), top = layers.at(-1)!
  if (top.art.key !== art.key) setLayers([...layers.slice(-1), { art, veil }])
  const settled = useCallback((key: string) => setLayers(l => (l.at(-1)?.art.key === key ? l.slice(-1) : l)), [])
  return <div className={`stack ${still ? 'still' : ''}`}>{layers.map(l => <Slide key={l.art.key} {...l} onIn={settled} onBroken={onBroken} />)}</div>
}
function Slide({ art, veil, onIn, onBroken }: { art: Art; veil: boolean; onIn: (key: string) => void; onBroken: () => void }) {
  const { src, failed, onError } = useRemoteImage(art.full), [ready, setReady] = useState(false), [bare, setBare] = useState(false), side = [...art.key].reduce((n, c) => n + c.charCodeAt(0), 0) % 4
  useEffect(() => { if (!failed) return; const t = setTimeout(onBroken, 1200); return () => clearTimeout(t) }, [failed])
  useEffect(() => { if (!ready && !failed) return; const t = setTimeout(onIn, 2100, art.key); return () => clearTimeout(t) }, [ready, failed])
  const covered = veil && !bare
  return (
    <div className={`slide s${side} ${ready || failed ? 'in' : ''}`} data-explicit={art.explicit || undefined}>
      {failed ? <span className="dim">This picture didn’t load</span> : <><img className="haze" src={src} alt="" aria-hidden draggable={false} referrerPolicy="no-referrer" /><img className={`main ${covered ? 'veiled' : 'pull'}`} src={src} alt={art.artist ? `${art.title} by ${art.artist}` : art.title} draggable={covered ? false : undefined} referrerPolicy="no-referrer" onError={onError} onLoad={() => setReady(true)} /></>}
      {covered && !failed && <button type="button" className="uncover" onClick={() => setBare(true)}><EyeOff size={17} />Explicit. Click to see it</button>}
    </div>
  )
}

const clean = (raw: string) => { const parts = raw.trim().toLowerCase().split(/\s+/); return parts.length > 12 ? { error: 'Up to 12 tags per entry.' } : parts.join(' ') }
const pretty = (t: string) => t.replace(/ /g, ' + ').replace(/_/g, ' ')
export function Settings({ block, config, setConfig }: BlockProps) {
  const desk = deskId(block.board), me = useSession(s => s.me!.id), saved = config.from !== 'tags', every = everyOf(config) / 1000
  /** On a shared board, what's shown is then what this person picked. */
  const source = (c: Record<string, unknown>) => setConfig({ ...c, ...(desk && { by: me, mine: true }) })
  const pace = (s: number) => setConfig({ every: s, ...(config.run && { run: { ...config.run, at: stepOf(config.run, every * 1000), since: serverNow() } }) })
  return <>
    {desk && <div className="field"><p className="dim">Everyone on this board sees the same picture at the same time. What you pick here is shown to all.</p>{!(config.by === me && config.mine) && <button type="button" className="btn" onClick={() => source({})}>Show my pick below</button>}</div>}
    <div className="field"><span className="label">Show</span><Segmented label={`Show ${block.id}`} value={saved ? 'saved' : 'tags'} onChange={from => source({ from })} options={[['saved', 'My collection'], ['tags', 'Danbooru tags']]} /></div>
    {saved ? <><label className="field"><span className="label">Folder</span><FolderSelect value={config.folder} onChange={folder => source({ folder })} /></label>
      <div className="field"><span className="label">Order</span><Segmented label={`Order ${block.id}`} value={config.order === 'new' ? 'new' : 'mixed'} onChange={order => source({ order })} options={[['mixed', 'Shuffled'], ['new', 'Newest first']]} /></div></>
      : <><ListInput label="Tags" items={config.tags ?? []} display={pretty} placeholder="scenery" hint="Pictures match one of these. Put a space between tags to combine them." suggest={suggest.danbooru.search} clean={clean} onChange={tags => source({ tags })} />
        <ListInput label="Never with" items={config.hide ?? []} display={pretty} placeholder="spider" suggest={suggest.danbooru.tags} clean={r => r.trim().toLowerCase().replace(/\s+/g, '_')} onChange={hide => source({ hide })} />
        <Toggle label="Include sensitive posts" hint="Swimwear and similar." on={!!config.sensitive} onChange={sensitive => source({ sensitive })} />
        <AdultToggle label="Include explicit posts" hint={desk ? 'Questionable and explicit ratings. They stay covered for people who don’t show explicit pictures.' : 'Questionable and explicit ratings. Adults only.'} yes="Yes, show explicit posts" on={!!config.explicit} onChange={explicit => source({ explicit })} /></>}
    <label className="field"><span className="label">Each stays for {every < 90 ? `${every} seconds` : `${Math.round(every / 60)} minutes`}</span><input type="range" min={0} max={PACES.length - 1} value={PACES.reduce((b, p, i) => (Math.abs(p - every) < Math.abs(PACES[b] - every) ? i : b), 0)} onChange={e => pace(PACES[+e.target.value])} /></label>
    <div className="field"><span className="label">Movement</span><Segmented label={`Movement ${block.id}`} value={config.motion ?? 'drift'} onChange={motion => setConfig({ motion })} options={[['drift', 'Slow drift'], ['fade', 'Only fade'], ['slide', 'Slide']]} /></div>
    <div className="field"><span className="label">Size</span><Segmented label={`Size ${block.id}`} value={config.fit === 'fill' ? 'fill' : 'whole'} onChange={fit => setConfig({ fit })} options={[['whole', 'Whole picture'], ['fill', 'Fill the block']]} /></div>
    <Toggle label="Show title and artist" on={config.about !== false} onChange={about => setConfig({ about })} />
  </>
}
const PACES = [5, 8, 12, 20, 30, 60, 120, 300, 600, 1800]
