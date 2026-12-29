/** Painting over what Image Edit should change. Kept as a picture of its own, see-through where nothing is painted. */
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Brush, Eraser, Trash2, Undo2 } from 'lucide-react'
import type { ForgeSource } from '../../../../shared/types.ts'
import { Segmented } from '../../components/ui.tsx'
import { errorText } from '../../lib/api.ts'
import { canDraw } from '../../lib/honest.ts'

interface Line { size: number; erase: boolean; points: [number, number][] }
export function Paint({ source, mask, onSave, onClose }: { source: ForgeSource; mask: ForgeSource | null; onSave: (b: Blob | null) => Promise<void>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null), under = useRef<HTMLImageElement | null>(null), lines = useRef<Line[]>([]), drawing = useRef<Line | null>(null)
  const [size, setSize] = useState(8), [tool, setTool] = useState<'paint' | 'erase'>('paint'), [n, setN] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState(''), ready = !mask || under.current !== null || n < 0
  useEffect(() => { dialog.current!.showModal() }, [])
  useEffect(() => {
    if (!mask) return
    const i = new Image()
    i.onload = () => { under.current = i; all(); setN(0) }
    i.onerror = () => setError('What was painted before couldn’t be loaded. Close this and try again.')
    i.src = `/api/files/${mask.id}`
  }, [mask?.id])
  function line(g: CanvasRenderingContext2D, l: Line, from = 0) {
    g.globalCompositeOperation = l.erase ? 'destination-out' : 'source-over'
    g.strokeStyle = g.fillStyle = '#a855f7'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = l.size
    const p = l.points.slice(Math.max(0, from - 1))
    g.beginPath()
    if (p.length === 1) { g.arc(p[0][0], p[0][1], l.size / 2, 0, 7); return g.fill() }
    p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke()
  }
  function all() {
    const g = canvas.current?.getContext('2d')
    if (!g) return
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, source.w, source.h)
    if (under.current) g.drawImage(under.current, 0, 0, source.w, source.h)
    for (const l of lines.current) line(g, l)
  }
  const spot = (e: { clientX: number; clientY: number }): [number, number] => { const r = canvas.current!.getBoundingClientRect(); return [(e.clientX - r.x) / r.width * source.w, (e.clientY - r.y) / r.height * source.h] }
  function down(e: PointerEvent) {
    if (e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drawing.current = { size: Math.max(source.w, source.h) * size / 100, erase: tool === 'erase' || e.shiftKey, points: [spot(e)] }
    line(canvas.current!.getContext('2d')!, drawing.current)
  }
  function move(e: PointerEvent) {
    const l = drawing.current
    if (!l) return
    const had = l.points.length
    l.points.push(...(e.nativeEvent.getCoalescedEvents?.() ?? []).map(spot)); if (l.points.length === had) l.points.push(spot(e))
    line(canvas.current!.getContext('2d')!, l, had)
  }
  function up() { if (drawing.current) { lines.current.push(drawing.current); drawing.current = null; setN(lines.current.length) } }
  const undo = () => { lines.current.pop(); all(); setN(lines.current.length) }
  const clear = () => { under.current = null; lines.current = []; all(); setN(-1) }
  async function save() {
    setBusy(true); setError('')
    try {
      if (!canDraw()) throw new Error('This browser changes what’s drawn, so painting doesn’t work in it. Allow canvas access for VoidSync.')
      const data = canvas.current!.getContext('2d')!.getImageData(0, 0, source.w, source.h).data
      let any = false
      for (let i = 3; i < data.length && !any; i += 4) any = data[i] > 0
      await onSave(any ? await new Promise<Blob>((ok, no) => canvas.current!.toBlob(b => (b ? ok(b) : no(new Error('This couldn’t be saved. Try again.'))), 'image/png')) : null); onClose()
    } catch (e) { setError(errorText(e)); setBusy(false) }
  }
  return (
    <dialog ref={dialog} className="sd-paint" aria-labelledby="sd-paint" onKeyDown={e => { e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo() } }} onCancel={e => { e.preventDefault(); if (!busy) onClose() }}>
      <h2 id="sd-paint">Paint over what should change</h2>
      <div className="sd-easel" style={{ aspectRatio: `${source.w} / ${source.h}`, ['--shape' as string]: source.w / source.h }}><img src={`/api/files/${source.id}`} alt="" draggable={false} />
        <canvas ref={canvas} width={source.w} height={source.h} aria-label="The picture. Drag to paint, hold Shift to erase." onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} /></div>
      <div className="sd-tools">
        <Segmented label="Tool" value={tool} onChange={setTool} options={[['paint', <><Brush size={15} />Paint</>], ['erase', <><Eraser size={15} />Erase</>]]} />
        <label>Brush<input type="range" min={1} max={30} value={size} aria-label="Brush size" onChange={e => setSize(+e.target.value)} /></label>
        <button type="button" className="icon-btn" aria-label="Undo" title="Undo" disabled={n < 1} onClick={undo}><Undo2 size={17} /></button>
        <button type="button" className="icon-btn" aria-label="Clear" title="Clear" onClick={clear}><Trash2 size={17} /></button></div>
      {error && <p className="error" role="alert">{error}</p>}
      <footer><button type="button" className="btn ghost" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="btn primary" disabled={busy || !ready} onClick={() => void save()}>{busy ? 'Saving…' : 'Use it'}</button></footer>
    </dialog>
  )
}
