/** The way through the black hole between the canvas and Application mode, as arithmetic. dive.ts shows it. */
export const part = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (v - from) / (to - from)))
export const soft = (v: number) => v * v * (3 - 2 * v)
/** Where everything is at one moment, from 0 to 1. `near` is how large the new page is: the hole always just fits around it. */
export function moment(at: number, way: number, small: number, swirl: number) {
  const OPEN = .27, open = 1 - (1 - part(at, 0, OPEN)) ** 3, fall = 1 - (1 - part(at, OPEN * .8, 1) ** 1.9) ** 2.6
  // Growing by the same factor again and again is what coming closer at an even speed looks like.
  const near = fall ? open * small ** (1 - fall) : open * small, turn = way * swirl
  // The old page never shows its corners: whenever it's turned, it's large enough.
  return {
    near,
    old: { scale: (1 + .05 * soft(open)) * small ** (-.34 * fall), turn: turn * (-.004 * soft(open) + .05 * fall), opacity: 1 - soft(part(fall, .12, .72)) },
    sky: { turn: turn * (.22 * open + .62 * fall), opacity: soft(part(at, 0, .12)) * (1 - soft(part(fall, .82, 1))) },
    hole: { turn: turn * (.3 * open + .35 * fall), opacity: soft(part(at, 0, .06)) },
    fresh: { turn: turn * -.045 * (1 - fall), opacity: soft(part(fall, .1, .5)) },
  }
}
