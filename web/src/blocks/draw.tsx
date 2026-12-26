/** A sheet several people draw on at once. Everyone sees each line while it's being drawn. */
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Brush, Download, Eraser, PencilLine, Trash2, Undo2 } from 'lucide-react'
import type { Drawing, Stroke } from '../../../shared/types.ts'
import { Head, Manage, Share, Start, type Kit } from '../components/Joint.tsx'
import { IconButton } from '../components/ui.tsx'
import { api, errorText, get } from '../lib/api.ts'
import { context, H, ink, PAPER, SCALE, W, wipe } from '../lib/ink.ts'
import { onLive, onReconnect, sendLive } from '../lib/live.ts'
import { copyItem, offer, shareItem } from '../lib/menu.ts'
import { save } from '../lib/save.ts'
import { drawings } from '../state/joints.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import { mustDraw } from '../lib/honest.ts'
import { toast } from '../state/ui.ts'
import type { BlockProps } from './registry.ts'
import './draw.css'

const kit: Kit<Drawing> = { noun: 'drawing board', path: 'drawings', example: 'Doodles, plans…', icon: PencilLine, detail: d => (d.members.length > 1 ? `${d.members.length} people` : ''), create: drawings.create, join: drawings.join, outgoing: drawing => ({ drawing }) }
const COLORS = ['#1b1330', '#7c3aed', '#2563eb', '#0d9488', '#65a30d', '#f59e0b', '#ea580c', '#dc2626', '#ec4899', '#8b5e3c', '#9ca3af']

export function View({ config, setConfig }: BlockProps) {
  const it = drawings.use(s => s.all[config.id]), all = drawings.use(s => s.all), loaded = drawings.use(s => s.loaded)
  useEffect(drawings.need, [])
  if (!loaded) return null
  if (it) return <Sheet key={it.id} it={it} config={config} setConfig={setConfig} />
  return <div className="scroll pad"><Start kit={kit} mine={all} gone={!!config.id} onPick={id => setConfig({ id })} /></div>
}
export function Settings({ config, setConfig }: BlockProps) { const all = drawings.use(s => s.all); return <Manage kit={kit} mine={all} id={config.id} onPick={id => setConfig({ id })} /> }

function Sheet({ it, config, setConfig }: { it: Drawing } & Pick<BlockProps, 'config' | 'setConfig'>) {
  const me = useSession(s => s.me)!, [share, setShare] = useState(false), [sure, setSure] = useState(false), [erase, setErase] = useState(false), [mine, setMine] = useState(0)
  const color: string = config.color ?? COLORS[0], size: number = config.size ?? 6
  const done = useRef<HTMLCanvasElement>(null), top = useRef<HTMLCanvasElement>(null), cursor = useRef<HTMLElement>(null), tags = useRef<HTMLDivElement>(null)
  /** Finished strokes, and those being drawn right now, by id. */
  const strokes = useRef<Stroke[]>([]), growing = useRef(new Map<string, { s: Stroke; t: number }>()), raf = useRef(0), dirty = useRef(false)

  function paint() {
    raf.current = 0
    const a = context(done.current!), b = context(top.current!)
    if (dirty.current) { dirty.current = false; wipe(a); for (const s of strokes.current) ink(a, s) }
    wipe(b)
    for (const { s } of growing.current.values()) if (!s.erase) ink(b, s)
  }
  const soon = (whole = false) => { dirty.current ||= whole; raf.current ||= requestAnimationFrame(paint) }
  const count = () => setMine(strokes.current.filter(s => s.by === me.id).length)
  function put(s: Stroke) {
    if (strokes.current.some(x => x.id === s.id)) return
    strokes.current.push(s)
    growing.current.delete(s.id)
    // An eraser already took its part away while it was moving.
    ink(context(done.current!), s)
    soon(); count()
  }
  const drop = (id: string | null) => { strokes.current = id ? strokes.current.filter(s => s.id !== id) : []; if (id) growing.current.delete(id); else growing.current.clear(); soon(true); count() }

  useEffect(() => {
    let here = true
    const load = () => get<Stroke[]>(`/drawings/${it.id}/strokes`).then(list => {
      if (!here) return
      // What was drawn while this was on its way is kept.
      const known = new Set(list.map(s => s.id))
      strokes.current = [...list, ...strokes.current.filter(s => !known.has(s.id) && sending.current.has(s.id))]
      soon(true); count()
    }, e => toast(errorText(e)))
    void load()
    const name = (s: Stroke) => {
      let t = tags.current?.querySelector<HTMLElement>(`[data-by="${s.by}"]`)
      const who = it.members.find(m => m.id === s.by)
      if (!t && who && tags.current) { t = document.createElement('span'); t.dataset.by = String(s.by); t.textContent = called(who); t.style.setProperty('--h', String(who.hue)); tags.current.append(t) }
      if (!t) return
      t.style.left = `${(s.points.at(-3)! / W) * 100}%`; t.style.top = `${(s.points.at(-2)! / H) * 100}%`
      t.getAnimations().forEach(a => a.cancel()); t.animate([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 1600, fill: 'forwards' })
    }
    const off = onLive(e => {
      if (e.t === 'stroke' && e.drawing === it.id) { if (e.stroke) put(e.stroke); else drop(e.id) }
      if (e.t !== 'ink' || e.drawing !== it.id || strokes.current.some(s => s.id === e.stroke.id)) return
      const g = growing.current.get(e.stroke.id)
      if (!g) growing.current.set(e.stroke.id, { s: e.stroke, t: Date.now() }); else { g.s.points.push(...e.stroke.points); g.t = Date.now() }
      const s = growing.current.get(e.stroke.id)!.s
      if (s.erase) ink(context(done.current!), s, g ? s.points.length / 3 - e.stroke.points.length / 3 : 0)
      soon(); name(e.stroke)
    })
    // Lines of people who lost their connection don't stay.
    const tidy = setInterval(() => { for (const [id, g] of growing.current) if (g.s.by !== me.id && Date.now() - g.t > 15_000) { growing.current.delete(id); soon(true) } }, 5000)
    const back = onReconnect(() => void load())
    return () => { here = false; off?.(); back?.(); clearInterval(tidy); cancelAnimationFrame(raf.current); raf.current = 0 }
  }, [it.id])

  const sending = useRef(new Set<string>())
  async function send(s: Stroke) {
    sending.current.add(s.id)
    try { await api('POST', `/drawings/${it.id}/strokes`, { id: s.id, color: s.color, size: s.size, erase: s.erase, points: s.points }) } catch (e) { toast(errorText(e)); drop(s.id) } finally { sending.current.delete(s.id) }
  }
  const at = (e: { clientX: number; clientY: number; pressure: number; pointerType: string }) => {
    const r = done.current!.getBoundingClientRect(), n = (v: number) => Math.max(-500, Math.min(2500, Math.round(v)))
    return [n(((e.clientX - r.x) / r.width) * W), n(((e.clientY - r.y) / r.height) * H), e.pointerType === 'pen' ? Math.max(8, Math.round(e.pressure * 140)) : 100]
  }
  function down(e: PointerEvent) {
    if (e.button || !e.isPrimary) return
    e.preventDefault(); e.stopPropagation()
    const el = e.currentTarget as HTMLElement, begin = (points: number[]): Stroke => ({ id: Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(16).padStart(2, '0')).join(''), by: me.id, color, size: erase ? size * 3 : size, erase, points })
    el.focus({ preventScroll: true })
    el.setPointerCapture(e.pointerId)
    let s = begin(at(e)), told = 0, last = 0
    growing.current.set(s.id, { s, t: 0 })
    if (s.erase) ink(context(done.current!), s)
    soon()
    // Only what's new, about 20 times a second.
    const tell = () => { if (told < s.points.length) { const { by: _, ...rest } = s; sendLive({ t: 'ink', drawing: it.id, stroke: { ...rest, points: s.points.slice(told) } }); told = s.points.length; last = performance.now() } }
    tell()
    const move = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      const list = ev.getCoalescedEvents?.() ?? [], from = s.points.length / 3
      for (const c of list.length ? list : [ev]) { const p = at(c), q = s.points; if (Math.hypot(p[0] - q.at(-3)!, p[1] - q.at(-2)!) >= 2) q.push(...p) }
      if (s.erase && s.points.length / 3 > from) ink(context(done.current!), s, from)
      if (performance.now() - last > 45) tell()
      soon()
      // Very long lines go on as a new one.
      if (s.points.length > 6000) { const end = s.points.slice(-3); finish(); s = begin(end); told = 0; growing.current.set(s.id, { s, t: 0 }) }
    }
    const finish = () => { tell(); put(s); void send(s) }
    const up = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up)
      finish()
    }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  }
  function back() {
    const s = strokes.current.findLast(s => s.by === me.id)
    if (!s) return
    drop(s.id)
    api('DELETE', `/drawings/${it.id}/strokes/${s.id}`).catch(e => toast(errorText(e)))
  }
  function picture() {
    try { mustDraw() } catch (e) { return toast(errorText(e)) }
    const c = document.createElement('canvas'); c.width = W * SCALE; c.height = H * SCALE
    const x = c.getContext('2d')!; x.fillStyle = PAPER; x.fillRect(0, 0, c.width, c.height); x.drawImage(done.current!, 0, 0)
    c.toBlob(b => b && save(b, `${it.name}.png`))
  }
  const owner = !it.ownerId || it.ownerId === me.id, wide = erase ? size * 3 : size
  return (
    <div className="joint draw" onContextMenu={e => offer(e, [{ label: 'Save as a picture', icon: Download, run: picture }, shareItem({ attachment: { drawing: it.id } }), copyItem('Copy code', it.code)])}>
      <Head kit={kit} it={it} share={share} onShare={setShare} />
      {share && <Share kit={kit} it={it} />}
      <div className="desk">
        <div className="sheet" tabIndex={0} aria-label="Sheet to draw on" onPointerDown={down} style={{ '--paper': PAPER } as any}
          onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); back() } }}
          onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(), z = r.width / e.currentTarget.clientWidth; Object.assign(cursor.current!.style, { left: `${(e.clientX - r.x) / z}px`, top: `${(e.clientY - r.y) / z}px`, width: `${(wide / W) * e.currentTarget.clientWidth}px`, opacity: 1 }) }} onPointerLeave={() => { cursor.current!.style.opacity = '0' }}>
          <canvas ref={done} width={W * SCALE} height={H * SCALE} /><canvas ref={top} width={W * SCALE} height={H * SCALE} />
          <div className="tags" ref={tags} /><i ref={cursor} />
        </div>
      </div>
      <div className="tools">
        <div className="paints" role="radiogroup" aria-label="Colour">
          {COLORS.map(c => <button key={c} type="button" role="radio" aria-checked={!erase && c === color} aria-label={`Colour ${c}`} style={{ background: c }} onClick={() => { setErase(false); setConfig({ color: c }) }} />)}
          <label className={!erase && !COLORS.includes(color) ? 'own' : ''} title="Any other colour" style={{ '--c': COLORS.includes(color) ? undefined : color } as any}><input type="color" aria-label="Any other colour" value={color} onChange={e => { setErase(false); setConfig({ color: e.target.value }) }} /></label>
        </div>
        <input type="range" min={2} max={40} value={size} aria-label="Width of the line" title="Width of the line" onChange={e => setConfig({ size: +e.target.value })} />
        <IconButton label={erase ? 'Draw' : 'Erase'} aria-pressed={erase} onClick={() => setErase(!erase)}>{erase ? <Brush size={17} /> : <Eraser size={17} />}</IconButton>
        <IconButton label="Take back my last line" disabled={!mine} onClick={back}><Undo2 size={17} /></IconButton>
        <IconButton label="Save as a picture" onClick={picture}><Download size={17} /></IconButton>
        {owner && (sure ? <><button type="button" className="btn danger" onClick={() => { setSure(false); void drawings.call('DELETE', `${it.id}/strokes`) }}>Clear all</button><button type="button" className="btn" onClick={() => setSure(false)}>Keep</button></>
          : <IconButton label="Clear the sheet" onClick={() => setSure(true)}><Trash2 size={17} /></IconButton>)}
      </div>
    </div>
  )
}
