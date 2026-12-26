/** Placing a new profile picture in its circle, or a group's in its square. */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { FlipVertical2, Minus, Plus, RotateCw } from 'lucide-react'
import { errorText } from '../lib/api.ts'
import { drawCut, fitCut, MAX_ZOOM, whole, zoomCut, type Cut } from '../lib/crop.ts'
import { bitmapOf, cutAvatar, MAX_AVATAR, upload } from '../lib/upload.ts'
import { IconButton, Toggle } from './ui.tsx'
import './avatar.css'

/** Without `onUse` it becomes the profile picture. */
export function AvatarCrop({ file, onDone, onUse, title = 'Your new picture', square }: { file: File; onDone: () => void; onUse?: (picture: Blob) => void; title?: string; square?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<ImageBitmap | null>(null)
  const [cut, setCut] = useState<Cut>(whole)
  const moving = file.type === 'image/gif' && file.size < MAX_AVATAR
  const [keep, setKeep] = useState(moving)
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const change = (f: (c: Cut) => Cut) => setCut(c => (img ? fitCut(img.width, img.height, f(c)) : c))

  useEffect(() => { dialog.current!.showModal() }, [])
  useEffect(() => {
    let here = true, mine: ImageBitmap | undefined
    bitmapOf(file).then(i => { mine = i; if (here) setImg(i); else i.close() }, () => { if (here) setError('This file isn’t an image your browser can read.') })
    return () => { here = false; mine?.close() }
  }, [file])
  const shown = keep ? whole : cut
  useEffect(() => { if (img) drawCut(canvas.current!, img, shown, 560) }, [img, shown])
  // React's own wheel handler can't stop the page from zooming.
  useEffect(() => {
    const el = canvas.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault(); e.stopPropagation()
      const r = el.getBoundingClientRect(), x = (e.clientX - r.x) / r.width - 0.5, y = (e.clientY - r.y) / r.height - 0.5
      if (!keep) change(c => zoomCut(c, c.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0016)), x, y))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })
  function move(e: PointerEvent) {
    const all = fingers.current, old = all.get(e.pointerId)
    if (!old || keep) return
    const r = canvas.current!.getBoundingClientRect(), before = [...all.values()]
    all.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const after = [...all.values()], n = after.length
    const mid = (p: typeof after) => ({ x: p.reduce((s, q) => s + q.x, 0) / n, y: p.reduce((s, q) => s + q.y, 0) / n })
    const gap = (p: typeof after) => (n > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 1)
    const a = mid(before), b = mid(after), k = gap(after) / (gap(before) || 1)
    change(c => zoomCut({ ...c, x: c.x + (b.x - a.x) / r.width, y: c.y + (b.y - a.y) / r.height }, c.zoom * k, (b.x - r.x) / r.width - 0.5, (b.y - r.y) / r.height - 0.5))
  }
  function keys(e: KeyboardEvent) {
    const d = ({ ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] } as Record<string, number[]>)[e.key]
    if (keep || (!d && !['+', '-', '='].includes(e.key))) return
    e.preventDefault()
    change(c => (d ? { ...c, x: c.x + d[0], y: c.y + d[1] } : zoomCut(c, c.zoom * (e.key === '-' ? 0.9 : 1.1))))
  }
  // Turning also turns where the picture sits. A mirrored picture turns the other way.
  const turn = () => change(c => ({ ...c, turn: (c.turn + (c.flip ? 3 : 1)) % 4, x: -c.y, y: c.x }))
  async function save() {
    setBusy(true); setError('')
    try { const b = keep ? file : await cutAvatar(img!, cut); if (onUse) onUse(b); else await upload('PUT', '/me/avatar', b); onDone() } catch (e) { setError(errorText(e)); setBusy(false) }
  }
  const up = (e: PointerEvent) => { fingers.current.delete(e.pointerId) }
  return (
    <dialog ref={dialog} className="crop" aria-labelledby="crop" onCancel={e => { e.preventDefault(); if (!busy) onDone() }} onKeyDown={e => e.stopPropagation()}>
      <h2 id="crop">{title}</h2>
      <div className={`cutter ${keep ? 'fixed' : ''} ${square ? 'square' : ''}`}>
        <canvas ref={canvas} tabIndex={0} role="img" aria-label="The picture. Drag or use the arrow keys to move it, plus and minus to zoom." onKeyDown={keys}
          onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }) }} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        <i aria-hidden />
      </div>
      {!keep && <div className="row tune">
        <IconButton label="Zoom out" onClick={() => change(c => zoomCut(c, c.zoom / 1.2))}><Minus size={17} /></IconButton>
        <input type="range" min={0} max={1} step={0.001} aria-label="Zoom" value={Math.log(cut.zoom) / Math.log(MAX_ZOOM)} onChange={e => change(c => zoomCut(c, MAX_ZOOM ** +e.target.value))} />
        <IconButton label="Zoom in" onClick={() => change(c => zoomCut(c, c.zoom * 1.2))}><Plus size={17} /></IconButton>
        <IconButton label="Turn" onClick={turn}><RotateCw size={17} /></IconButton>
        <IconButton label="Mirror" onClick={() => change(c => ({ ...c, flip: !c.flip, x: -c.x }))}><FlipVertical2 size={17} /></IconButton>
      </div>}
      {moving && <Toggle label="Keep it animated" hint="Moving pictures are used as they are. Turn this off to crop a still one." on={keep} onChange={setKeep} />}
      {error && <p className="error" role="alert">{error}</p>}
      <footer><button type="button" className="btn ghost" disabled={busy} onClick={onDone}>Cancel</button><button type="button" className="btn primary" disabled={busy || !img} onClick={() => void save()}>{busy ? 'Saving…' : 'Use this picture'}</button></footer>
    </dialog>
  )
}
