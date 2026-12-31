/**
 * Hands the frames of the one encoder to everyone's connection, away from the page, so a busy one doesn't make the picture stutter.
 * Each connection also has an encoder of its own. While it shares, that one only gets a tiny black picture, whose frames are thrown
 * away here. What it's still good for: when a viewer lost too much, the browser asks it for a whole picture, and that's passed on.
 */
interface Frame { type: 'key' | 'delta' | 'empty'; timestamp: number; getMetadata: () => { width?: number } }
interface Line { out: WritableStreamDefaultWriter<Frame>; want: boolean; on: boolean; whole: boolean; since: number }
export type Said = { t: 'whole' } | { t: 'now'; id: string; shared: boolean }

const page = self as unknown as Worker, lines = new Map<string, Line>(), say = (s: Said) => page.postMessage(s)
const TINY = 64, black = new Uint8Array(TINY * 36 * 1.5).fill(128).fill(16, 0, TINY * 36)
let tiny: WritableStreamDefaultWriter<VideoFrame> | null = null, fed = 0, main = 0
const Copy = (self as any).RTCEncodedVideoFrame as new (f: Frame) => Frame

function shared(f: Frame) {
  const now = performance.now()
  let any = false
  for (const [id, l] of lines) {
    // Can only begin with a whole picture.
    if (l.want && !l.on && f.type === 'key') { l.on = l.whole = true; l.since = now; say({ t: 'now', id, shared: true }) }
    if (!l.on) continue
    any = true
    if (f.type === 'key') l.whole = true
    if (l.whole) l.out.write(new Copy(f)).catch(() => {})
  }
  if (any && tiny && now - fed > 90) { fed = now; void tiny.write(new VideoFrame(black, { format: 'I420', codedWidth: TINY, codedHeight: 36, timestamp: now * 1000 })).catch(() => {}) }
}
function own(id: string, f: Frame) {
  const l = lines.get(id)
  if (!l) return
  const real = (f.getMetadata().width ?? 0) > TINY, now = performance.now()
  if (l.on && !l.want && real && f.type === 'key') { l.on = false; say({ t: 'now', id, shared: false }) }
  if (!l.on) return void (real && l.out.write(f).catch(() => {}))
  // The first one is only from changing over.
  if (f.type === 'key' && !real && now - l.since > 1000) { l.whole = false; say({ t: 'whole' }) }
}
const read = (s: ReadableStream<Frame>, f: (f: Frame) => void) => void s.pipeTo(new WritableStream({ write: f })).catch(() => {})

page.onmessage = ({ data: m }) => {
  if (m.t === 'tiny') tiny = m.writable.getWriter()
  if (m.t === 'main') { const mine = ++main; read(m.readable, f => { if (mine === main) shared(f) }) }
  if (m.t === 'line') { lines.set(m.id, { out: m.writable.getWriter(), want: false, on: false, whole: false, since: 0 }); read(m.readable, f => own(m.id, f)) }
  if (m.t === 'want') { const l = lines.get(m.id); if (l) l.want = m.shared }
  if (m.t === 'gone') lines.delete(m.id)
}
