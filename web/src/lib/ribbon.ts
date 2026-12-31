/** Text and other things falling into a black hole or coming out of it. All of it moves the same way around the middle: closer, faster and further around it, so text is drawn out into a ribbon. */
interface Place { x: number; y: number }
/** How far around the hole things get on their way. */
const TURN = 2.6
const clamp = (n: number) => Math.min(1, Math.max(0, n))
/** What's left of the way to the middle, 1 to 0. Falling starts gently and speeds up, coming out slows down softly. */
const left = (u: number, out: boolean) => (out ? 1 - (1 - u) ** 3.6 : (1 - u ** 2.2) ** .85)
/** Straight there at first, and around the hole only close to it. Both ways lead around it in the same direction, as the dots do. */
const bend = (k: number, out: boolean) => (out ? -1 : 1) * TURN * (1 - k) ** 4
function at(x: number, y: number, c: Place, k: number, out: boolean): Place {
  const dx = x - c.x, dy = y - c.y, r = Math.hypot(dx, dy) * k, a = Math.atan2(dy, dx) + bend(k, out)
  return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r }
}

/** Something that isn't text falls in as a whole. */
export function fall(el: Element, hole: DOMRect, delay: number, ms: number) {
  const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, c = { x: hole.left + hole.width / 2, y: hole.top + hole.height / 2 }
  // Many small steps, as the way is a curve.
  el.animate(Array.from({ length: 31 }, (_, i) => { const k = left(i / 30, false), p = at(x, y, c, k, false); return { translate: `${p.x - x}px ${p.y - y}px`, rotate: `${bend(k, false)}rad`, scale: k, opacity: clamp(k * 5) } }), { duration: ms, delay, fill: 'both' })
}

/** Strips of text this wide move on their own. */
const STRIP = 1
interface Piece { ink: HTMLCanvasElement; x: number; y: number; w: number; h: number }
/**
 * Lines of text falling in together, or coming `out`. They're drawn on `canvas`, which lies exactly over `box`, and are invisible themselves meanwhile.
 * What comes out is shown at the end, what fell in stays away. Gives a way to stop.
 */
export function ribbon(canvas: HTMLCanvasElement, box: HTMLElement, hole: HTMLElement, lines: HTMLElement[], ms: number, out = false) {
  const g = canvas.getContext('2d')!, dpr = Math.min(2, devicePixelRatio), w = box.offsetWidth, h = box.offsetHeight, R = hole.offsetWidth / 2, c = { x: hole.offsetLeft + R, y: hole.offsetTop + R }
  // The window may still be growing while it opens.
  const o = box.getBoundingClientRect(), grown = o.width / w || 1, accent = getComputedStyle(hole).getPropertyValue('--accent')
  canvas.width = w * dpr; canvas.height = h * dpr
  // Drawn larger than needed, as strips are stretched.
  const fine = Math.max(2, dpr), pieces = lines.map((el): Piece => {
    const css = getComputedStyle(el), b = el.getBoundingClientRect(), pad = 4, x = (b.left - o.left) / grown - pad, y = (b.top - o.top) / grown - pad, w = b.width / grown + pad * 2, h = b.height / grown + pad * 2
    const ink = document.createElement('canvas'), t = ink.getContext('2d')!, range = document.createRange(), text = el.firstChild as Text
    ink.width = Math.ceil(w * fine); ink.height = Math.ceil(h * fine); t.scale(fine, fine); t.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`; t.fillStyle = css.color
    const up = t.measureText('0').fontBoundingBoxAscent
    // Letter by letter, exactly where the page has them.
    for (let i = 0; i < text.length; i++) { range.setStart(text, i); range.setEnd(text, i + 1); const r = range.getBoundingClientRect(); t.fillText(text.data[i], (r.left - o.left) / grown - x, (r.top - o.top) / grown - y + up) }
    return { ink, x, y, w, h }
  })
  for (const l of lines) l.style.opacity = '0'
  const far = (p: Piece, x: number) => Math.hypot(p.x + x - c.x, p.y + p.h / 2 - c.y), ends = pieces.flatMap(p => [far(p, 0), far(p, p.w)]), near = Math.min(...ends), span = Math.max(...ends) - near || 1
  // Closer to the hole it takes on its light, and at the edge it's gone.
  const ring = (from: number, to: number, a: string, b: string) => { const f = g.createRadialGradient(c.x, c.y, from, c.x, c.y, Math.max(to, from + 1)); f.addColorStop(0, a); f.addColorStop(1, b); return f }
  const heat = ring(R * 1.2, near, accent, accent.replace(')', ' / 0)')), edge = ring(R * .97, R * 1.25, 'transparent', '#000')
  /** The part of the time by which the far end is behind. */
  const SPREAD = .42, born = performance.now()
  let raf = 0
  function draw(now: number) {
    const t = clamp((now - born) / ms)
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height)
    if (t >= 1) { if (out) for (const l of lines) l.style.opacity = ''; return }
    for (const p of pieces) {
      // Falling in, the end next to the hole goes first. The far end leads on the way out.
      const k = (x: number) => { const d = clamp((far(p, x) - near) / span); return left(clamp((t - (out ? 1 - d : d) * SPREAD) / (1 - SPREAD)), out) }, mid = p.y + p.h / 2
      for (let x = 0; x < p.w; x += STRIP) {
        const k0 = k(x), k1 = k(x + STRIP), r = far(p, x) * k0
        if (r < R * .9) continue
        const a = at(p.x + x, mid, c, k0, out), b = at(p.x + x + STRIP, mid, c, k1, out), top = at(p.x + x, p.y, c, k0, out), end = at(p.x + x, p.y + p.h, c, k0, out)
        g.setTransform(dpr * (b.x - a.x) / STRIP, dpr * (b.y - a.y) / STRIP, dpr * (end.x - top.x) / p.h, dpr * (end.y - top.y) / p.h, dpr * top.x, dpr * top.y)
        // A little wider than it is, so there are no gaps between them.
        const wide = Math.min(STRIP + 1.5, p.w - x)
        g.drawImage(p.ink, x * fine, 0, wide * fine, p.h * fine, 0, 0, wide, p.h)
      }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    for (const [how, paint] of [['source-atop', heat], ['destination-in', edge]] as const) { g.globalCompositeOperation = how; g.fillStyle = paint; g.fillRect(0, 0, w, h) }
    g.globalCompositeOperation = 'source-over'
    raf = requestAnimationFrame(draw)
  }
  draw(born)
  return () => cancelAnimationFrame(raf)
}
