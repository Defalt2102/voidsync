/** Curtains of light unroll across the sky, ripple, and are drawn aside again. In between, one faint curtain stays. */
import { ease, many, part, TAU, type Show } from '../stage.ts'

const SKY = many(56, 21), SNOW = many(34, 22)
/** From the back to the front: where the hem hangs, how tall, how bright, and from which side it unrolls. */
const CURTAINS = [[.32, .32, .55, 1], [.48, .42, .78, -1], [.69, .54, 1, 1]] as const

export const aurora: Show = { long: 6200, draw({ c, w, h, u, light, glow, ray, haze }, p, t, rest) {
  const come = part(p, 0, .42), go = part(p, .66, 1), on = p > 0 && p < 1 ? ease(part(p, 0, .3)) * (1 - ease(part(p, .74, 1))) : 0
  c.fillStyle = light
  for (const [a, b, d, e] of SKY) { const r = (.8 + d * 1.3) * u; c.globalAlpha = (.05 + on * .3) * (1 + Math.sin(t * (.5 + e) + d * 9)) + .02; c.beginPath(); c.arc(a * w, b * h * .8, r, 0, TAU); c.fill() }
  haze(() => { for (const [k, [hem, tall, bright, way]] of CURTAINS.entries()) {
    const quiet = k === 1 ? rest * .17 : 0; if (!on && !quiet) continue
    const n = Math.round(Math.min(120, Math.max(46, w / 6)))
    for (let i = 0; i < n; i++) {
      const s = i / (n - 1), from = way > 0 ? s : 1 - s
      // The edge that runs ahead is the brightest, like a hem being pulled.
      const front = come * 1.5 - from, open = ease(front / .5) * (1 - ease((go * 1.5 - from) / .5)), lead = on * Math.exp(-(((front - .12) / .09) ** 2)) * (come < 1 ? .5 : 0), a = Math.max(quiet, open * on)
      if (a < .01) continue
      // It folds over itself: where the rays come close together it gets brighter by itself, so each gives a little less there.
      const x = w * (-.14 + 1.28 * s + .06 * Math.sin(s * 10.5 + t * .42 + k * 2.1) + .022 * Math.sin(s * 25 - t * .7 + k * 4)), y = h * (hem + .055 * Math.sin(s * 5.2 + t * .36 + k * 2.6) + .022 * Math.sin(s * 14 - t * .6 + k))
      const apart = Math.min(1, .1 + .62 * Math.abs(1.28 + .63 * Math.cos(s * 10.5 + t * .42 + k * 2.1) + .55 * Math.cos(s * 25 - t * .7 + k * 4)))
      const wave = .5 + .5 * Math.sin(s * 29 + t * 1.1 + 2 * Math.sin(s * 7 + k - t * .2)), fine = .5 + .5 * Math.sin(s * 83 - t * 1.9 + k * 5), surge = Math.exp(-(((((s * way - t * .24 + k * .37) % 1 + 1) % 1 - .5) / .13) ** 2))
      ray(x, y, w / n * 5, h * tall * (.5 + .36 * wave + .2 * surge) * (.4 + .6 * Math.max(open, quiet * 4)), bright * apart * (a * (.12 + .33 * wave + .14 * fine + .17 * surge) + lead * .22))
    }
  } })
  if (!on) return
  glow(w / 2, h * .36, w * .7, on * .13)
  // Glitter sinks out of the hems.
  c.fillStyle = light
  for (const [a, b, d, e] of SNOW) { const q = (t * (.1 + d * .1) + e) % 1; c.globalAlpha = on * Math.sin(q * Math.PI) * (.25 + .5 * b); c.beginPath(); c.arc(w * (a + .03 * Math.sin(t * .8 + e * 9)), h * (.38 + b * .2 + q * .38), (.7 + d * 1.4) * u, 0, TAU); c.fill() }
} }
