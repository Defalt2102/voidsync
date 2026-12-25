/** The whole page for a guest: one board, only to look at. Everything it shows comes from server/guests.ts, already without what isn't for guests. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, DoorClosed, Maximize, Minus, Plus } from 'lucide-react'
import type { GuestBlock, GuestPic, GuestView, Stroke } from '../../../shared/types.ts'
import { meta } from '../blocks/meta.ts'
import { registry } from '../blocks/registry.ts'
import { GUEST } from '../lib/guest.ts'
import { nextOf, parts } from '../lib/countdown.ts'
import { context, H, ink, PAPER, SCALE, W, wipe } from '../lib/ink.ts'
import { numbers, parse, type Run } from '../lib/note.ts'
import { parseVideo } from '../lib/video.ts'
import { hueOf } from './BlockFrame.tsx'
import { IconButton } from './ui.tsx'
import './mat.css'
import './guest.css'

const page = Math.random().toString(36).slice(2, 12), at = (src: string) => src.replace(/^\/api\/files\//, `/api/guest/${GUEST}/files/`)
type Shows<K extends string> = NonNullable<GuestBlock['shows']> & Record<K, any>

/** Asks every few seconds while someone looks. Unchanged, the answer is empty. */
function useView() {
  const [state, set] = useState<{ view?: GuestView; over?: string; lost?: boolean }>({})
  useEffect(() => {
    let timer = 0, tag = '', here = true
    const go = async () => {
      clearTimeout(timer)
      if (document.visibilityState === 'visible') try {
        const res = await fetch(`/api/guest/${encodeURIComponent(GUEST!)}?page=${page}`, { headers: tag ? { 'If-None-Match': tag } : {}, cache: 'no-store' })
        if (!here) return
        if (res.status === 404) return set({ over: 'This link is over. Ask for a new one.' })
        if (res.status === 200) { tag = res.headers.get('etag') ?? ''; const view = await res.json(); set({ view }) } else set(s => (s.lost ? { view: s.view } : s))
        if (res.status >= 400) set(s => ({ ...s, lost: true }))
      } catch { if (here) set(s => ({ ...s, lost: true })) }
      if (here) timer = window.setTimeout(go, 4000)
    }
    const back = () => { if (document.visibilityState === 'visible') void go() }
    void go(); document.addEventListener('visibilitychange', back)
    return () => { here = false; clearTimeout(timer); document.removeEventListener('visibilitychange', back) }
  }, [])
  return state
}

const Words = ({ runs }: { runs: Run[] }) => runs.map((r, i) => {
  let x: ReactNode = r.t
  if (r.c) x = <code>{x}</code>
  if (r.b) x = <b>{x}</b>
  if (r.i) x = <i>{x}</i>
  if (r.s) x = <s>{x}</s>
  return r.href && /^https?:\/\//.test(r.href) ? <a key={i} href={r.href} target="_blank" rel="noreferrer nofollow">{x}</a> : <span key={i}>{x}</span>
})
function Note({ text, pics }: Shows<'text' | 'pics'>) {
  const lines = useMemo(() => parse(text), [text]), n = useMemo(() => numbers(lines), [lines])
  return <div className="g-note">{lines.map((l, i) => {
    const p = l.pic && (pics as (GuestPic & { id: string })[]).find(p => p.id === l.pic), words = <Words runs={l.runs} />
    if (l.k === 'pic') return p ? <img key={i} className={l.size} src={at(p.src)} alt={l.alt} style={{ aspectRatio: `${p.w} / ${p.h}` }} /> : null
    if (l.k === 'hr') return <hr key={i} />
    if (l.k === 'todo') return <p key={i} className={`li todo ${l.done ? 'done' : ''}`} style={{ '--in': l.in } as CSSProperties}><i>{l.done && <Check size={12} strokeWidth={3} />}</i>{words}</p>
    if (l.k === 'ul' || l.k === 'ol') return <p key={i} className="li" style={{ '--in': l.in } as CSSProperties}><i>{l.k === 'ol' ? `${n[i]}.` : '•'}</i>{words}</p>
    return <p key={i} className={l.k}>{words}{!l.runs.length && <br />}</p>
  })}</div>
}
const Shot = ({ p, whole }: { p: GuestPic; whole?: boolean }) => (p.video ? <video src={at(p.src)} controls loop muted playsInline /> : <img src={at((!whole && p.thumb) || p.src)} alt={p.title} loading="lazy" style={{ aspectRatio: `${p.w} / ${p.h}` }} />)
const useSecond = () => { const [now, set] = useState(Date.now); useEffect(() => { const t = setInterval(() => set(Date.now()), 1000); return () => clearInterval(t) }, []); return now }
function Counting({ name, at, yearly }: Shows<'name' | 'at' | 'yearly'>) {
  const now = useSecond(), t = at ? nextOf({ at, yearly: !!yearly }, now) : null, p = t ? parts(t - now) : null
  return <div className="g-count"><small>{name}</small>{!t ? <b>No time yet</b> : t <= now ? <b>It’s time</b> : <div>{([['days', p!.days], ['h', p!.hours], ['min', p!.minutes], ['s', p!.seconds]] as const).map(([k, v]) => <span key={k}><b>{v}</b><small>{k}</small></span>)}</div>}</div>
}
function Clocks({ zones }: Shows<'zones'>) { const now = useSecond(); return <div className="g-clock">{(zones as string[]).map(z => { try { return <div key={z}><b>{new Date(now).toLocaleTimeString('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit' })}</b><small>{z.split('/').at(-1)!.replace(/_/g, ' ')}</small></div> } catch { return null } })}</div> }
function Paper({ strokes }: Shows<'strokes'>) {
  const c = useRef<HTMLCanvasElement>(null)
  useEffect(() => { const x = context(c.current!); wipe(x); for (const s of strokes as Stroke[]) ink(x, s) }, [strokes])
  return <canvas ref={c} className="g-paper" width={W * SCALE} height={H * SCALE} style={{ background: PAPER }} />
}
function Tiers({ rows, items }: Shows<'rows' | 'items'>) {
  return <div className="g-tiers">{(rows as { id: string; name: string; hue: number }[]).map(r => <div key={r.id}><b style={{ '--h': r.hue } as CSSProperties}>{r.name}</b><span>{(items as { title: string; src: string; row: string }[]).filter(i => i.row === r.id).map((i, n) => <figure key={n} title={i.title}><img src={i.src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => e.currentTarget.remove()} /><figcaption>{i.title}</figcaption></figure>)}</span></div>)}</div>
}
function Content({ b }: { b: GuestBlock }) {
  const s = b.shows as any
  if (!s) return <div className="g-closed"><DoorClosed size={24} /><p>Not open to guests</p></div>
  switch (b.type) {
    case 'note': return <Note {...s} />
    case 'gallery': return <div className="g-wall">{s.pics.map((p: GuestPic) => <Shot key={p.src} p={p} />)}</div>
    case 'frame': return s.pics[0] ? <div className="g-frame"><Shot p={s.pics[0]} whole /></div> : null
    case 'checklist': return <div className="g-note"><h3>{s.name}</h3>{s.items.map((i: { text: string; done: boolean }, n: number) => <p key={n} className={`li todo ${i.done ? 'done' : ''}`}><i>{i.done && <Check size={12} strokeWidth={3} />}</i>{i.text}</p>)}</div>
    case 'countdown': return <Counting {...s} />
    case 'clock': return <Clocks {...s} />
    case 'draw': return <Paper {...s} />
    case 'tiers': return <Tiers {...s} />
    case 'palette': return <div className="g-shades">{s.shades.map((h: string) => <i key={h} style={{ background: h }}><span>{h}</span></i>)}</div>
    case 'video': { const v = s.url ? parseVideo(s.url) : null; return !v ? null : v.kind === 'file' ? <video src={v.src} controls /> : <iframe src={v.src} title={v.label} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen loading="lazy" /> }
  }
  return null
}

const phone = matchMedia('(max-width: 720px)')
/** Where everything is on the screen. Written to the page directly, like the camera of a real board. */
function useCamera(blocks: GuestBlock[]) {
  const view = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null), cam = useRef({ x: 0, y: 0, s: 1 }), had = useRef(false)
  const paint = () => { const { x, y, s } = cam.current; if (world.current) world.current.style.transform = `translate(${x}px, ${y}px) scale(${s})` }
  const zoom = (f: number, px = innerWidth / 2, py = innerHeight / 2) => { const c = cam.current, s = Math.min(3, Math.max(0.1, c.s * f)), k = s / c.s; cam.current = { s, x: px - (px - c.x) * k, y: py - (py - c.y) * k }; paint() }
  const fit = () => {
    if (!blocks.length) return
    const x = Math.min(...blocks.map(b => b.x)), y = Math.min(...blocks.map(b => b.y)), w = Math.max(...blocks.map(b => b.x + b.w)) - x, h = Math.max(...blocks.map(b => b.y + b.h)) - y
    const s = Math.min(1.1, (innerWidth - 48) / w, (innerHeight - 150) / h)
    cam.current = { s, x: (innerWidth - w * s) / 2 - x * s, y: 78 + (innerHeight - 150 - h * s) / 2 - y * s }; paint()
  }
  useEffect(() => { if (!had.current && blocks.length) { had.current = true; fit() } }, [blocks.length])
  useEffect(() => {
    const el = view.current!, fingers = new Map<number, { x: number; y: number }>()
    const wheel = (e: WheelEvent) => {
      if (phone.matches) return
      // What can scroll inside a block does so first.
      if (!e.ctrlKey) for (let n = e.target as HTMLElement | null; n && n !== el; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return
      e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY)
    }
    const down = (e: PointerEvent) => { if (phone.matches || (e.target as Element).closest('a, button, video, iframe, .bar') || (e.pointerType === 'mouse' && (e.target as Element).closest('.g-body') && e.button === 0)) return; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId); el.classList.add('panning') }
    const move = (e: PointerEvent) => {
      const p = fingers.get(e.pointerId)
      if (!p) return
      const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1]
      if (other) { const was = Math.hypot(p.x - other.x, p.y - other.y), is = Math.hypot(e.clientX - other.x, e.clientY - other.y); if (was > 0) zoom(is / was, (e.clientX + other.x) / 2, (e.clientY + other.y) / 2) }
      cam.current.x += (e.clientX - p.x) / fingers.size; cam.current.y += (e.clientY - p.y) / fingers.size; p.x = e.clientX; p.y = e.clientY; paint()
    }
    const up = (e: PointerEvent) => { fingers.delete(e.pointerId); if (!fingers.size) el.classList.remove('panning') }
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }
  }, [])
  return { view, world, zoom, fit }
}
export function Guest() {
  const { view: v, over, lost } = useView(), blocks = v?.blocks ?? [], cam = useCamera(blocks)
  useEffect(() => { document.title = v ? `${v.name}, VoidSync` : 'VoidSync' }, [v?.name])
  const order = [...blocks].sort((a, b) => Number(b.type === 'group') - Number(a.type === 'group') || Math.round(a.y / 200) - Math.round(b.y / 200) || a.x - b.x), hours = v ? Math.max(1, Math.ceil((v.until - Date.now()) / 3_600_000)) : 0
  return (
    <main className="guest">
      <div className="g-view" ref={cam.view}><div className="g-world" ref={cam.world}>{!over && order.map(b => {
        const Icon = registry[b.type as keyof typeof registry]?.icon, place = { translate: `${b.x}px ${b.y}px`, width: b.w, height: b.h, ...(b.accent && { '--hue': hueOf(b.accent) }) } as CSSProperties
        return b.type === 'group' ? <section key={b.id} className="mat" style={place}><header className="mat-head"><h2>{b.title || 'Group'}</h2></header></section>
          : <article key={b.id} className={`g-block ${b.shows ? '' : 'closed'}`} style={{ ...place, zIndex: 1 + b.z }}><header>{Icon && <Icon size={16} />}<h2>{b.title || meta[b.type]?.name}</h2></header><div className="g-body scroll"><Content b={b} /></div></article>
      })}</div></div>
      {over ? <div className="g-over"><DoorClosed size={34} /><h1>The door is closed</h1><p>{over}</p><a className="btn primary" href="/">Go to VoidSync</a></div> : v && <>
        <header className="bar g-top"><b>{v.name}</b><span>Shown by {v.by}, open for {hours === 1 ? 'an hour' : `${hours} hours`} more</span>{lost && <em>Connecting…</em>}</header>
        <nav className="bar g-zoom" aria-label="Zoom"><IconButton label="Zoom out" onClick={() => cam.zoom(1 / 1.25)}><Minus size={17} /></IconButton><IconButton label="Show everything" onClick={cam.fit}><Maximize size={16} /></IconButton><IconButton label="Zoom in" onClick={() => cam.zoom(1.25)}><Plus size={17} /></IconButton></nav>
        {!blocks.length && <div className="g-over"><p>This board is empty right now.</p></div>}</>}
    </main>
  )
}
