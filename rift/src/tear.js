/**
 * Draws the edge of a small window: a rift that opened just this far. A hair of light runs along the tear, strong where it
 * began and nearly gone elsewhere, a faint glow lies outside, and inside the page sinks into the void. It's drawn once for
 * a size and then lies still, so it takes nothing from the computer. Put into the page by scripts/prepare.js.
 */
function tear(canvas, W, H, k) {
  canvas.width = Math.round(W * k); canvas.height = Math.round(H * k)
  const g = canvas.getContext('2d'), IN = 15, R = 16
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
  // Taken from the place itself, so the end meets the beginning and no side is like another.
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), m = (p, q, t) => p + (q - p) * t; return m(m(hash(i, j), hash(i + 1, j), u), m(hash(i, j + 1), hash(i + 1, j + 1), u), v) * 2 - 1 }
  const pts = [], add = (x, y, nx, ny) => {
    const d = noise(x / 130 + 3, y / 130) * 3.6 + noise(x / 46, y / 46 + 9) * 1.7
    pts.push({ x: x + nx * d, y: y + ny * d, nx, ny })
  }
  const w = W - 2 * IN, h = H - 2 * IN, step = 2.5
  for (let a = R; a < w - R; a += step) add(IN + a, IN, 0, -1)
  for (let a = 0; a < 1; a += .1) { const t = -Math.PI / 2 + a * Math.PI / 2; add(W - IN - R + Math.cos(t) * R, IN + R + Math.sin(t) * R, Math.cos(t), Math.sin(t)) }
  for (let a = R; a < h - R; a += step) add(W - IN, IN + a, 1, 0)
  for (let a = 0; a < 1; a += .1) { const t = a * Math.PI / 2; add(W - IN - R + Math.cos(t) * R, H - IN - R + Math.sin(t) * R, Math.cos(t), Math.sin(t)) }
  for (let a = R; a < w - R; a += step) add(W - IN - a, H - IN, 0, 1)
  for (let a = 0; a < 1; a += .1) { const t = Math.PI / 2 + a * Math.PI / 2; add(IN + R + Math.cos(t) * R, H - IN - R + Math.sin(t) * R, Math.cos(t), Math.sin(t)) }
  for (let a = R; a < h - R; a += step) add(IN, H - IN - a, -1, 0)
  for (let a = 0; a < 1; a += .1) { const t = Math.PI + a * Math.PI / 2; add(IN + R + Math.cos(t) * R, IN + R + Math.sin(t) * R, Math.cos(t), Math.sin(t)) }
  const line = new Path2D(); pts.forEach((p, i) => (i ? line.lineTo(p.x, p.y) : line.moveTo(p.x, p.y))); line.closePath()
  const outside = new Path2D(); outside.rect(0, 0, W, H); outside.addPath(line)
  /** How bright it is there: two places where it tore first, a little everywhere else. */
  const from = (p, x, y, far) => Math.exp(-(((p.x - x) ** 2 + (p.y - y) ** 2) / far ** 2)), span = Math.max(150, Math.min(W, H) * .55)
  const lit = p => Math.min(1, .13 + .87 * Math.max(from(p, W * .1, IN, span), .85 * from(p, W * .93, H - IN, span * .9)) + noise(p.x / 60 + 20, p.y / 60) * .1)
  const along = (width, colour, much) => {
    g.lineWidth = width; g.lineCap = 'butt'; g.lineJoin = 'round'
    for (let i = 0; i < pts.length; i += 6) { g.strokeStyle = `rgb(${colour} / ${Math.max(0, much * lit(pts[i])).toFixed(3)})`; g.beginPath(); for (let j = 0; j <= 6 && i + j <= pts.length; j++) { const p = pts[(i + j) % pts.length]; if (j) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y) } g.stroke() }
  }
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H)
  // The glow, only outside and thinner the farther it gets.
  g.save(); g.clip(outside, 'evenodd')
  for (let r = 13; r > 0; r -= 1) along(r * 2, '116 58 237', .02 + .04 * (1 - r / 13) ** 2)
  g.restore()
  // Inside, the page sinks into the void before it ends.
  g.save(); g.clip(line)
  const frame = new Path2D(); frame.rect(0, 0, W, H); frame.roundRect(IN + 3, IN + 3, w - 6, h - 6, R - 3)
  g.fillStyle = '#0a0613'; g.fill(frame, 'evenodd')
  for (let r = 22; r > 0; r -= 1) { g.strokeStyle = `rgb(10 6 19 / ${(.1 * (1 - r / 23)).toFixed(3)})`; g.lineWidth = r * 2; g.stroke(line) }
  for (let r = 9; r > 0; r -= 1) along(r * 2, '91 33 182', .045)
  g.restore()
  along(2.6, '139 92 246', .5); along(1.1, '221 206 255', .95)
}
