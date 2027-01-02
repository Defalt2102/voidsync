/** The black hole and the painted backgrounds go by the slow clock, and in Rift the hole only turns under the mouse, for something dragged, and just after opening */
import { api, ok, run } from './lib.mjs'

run(async ({ mk }) => {
  const note = [{ type: 'note', x: 120, y: 110, w: 320, h: 240, config: { text: 'A note' } }]
  const a = await mk('resta', note), b = await mk('restb', note)
  /** How far the time of everything endless in there gets in half a second, and how much of it the browser moves by itself. */
  const later = (p, css) => p.evaluate(async css => {
    const all = () => document.querySelector(css).getAnimations({ subtree: true }).filter(x => x.effect.getTiming().iterations === Infinity), from = all().map(x => x.currentTime)
    await new Promise(r => setTimeout(r, 500))
    return { by: all().map((x, i) => x.currentTime - from[i]), own: all().filter(x => x.playState === 'running').length }
  }, css)
  // On a busy computer the clock falls behind, as it never skips far ahead.
  const moves = l => l.by.length > 0 && l.by.every(t => t > 50 && t < 900), still = l => l.by.length > 0 && l.by.every(t => !t)

  for (const back of ['nebula', 'aurora', 'retro']) {
    await api(a, 'PATCH', '/me', { look: { ...(await api(a, 'GET', '/me')).look, back } }); await a.reload(); await a.waitForSelector(`.backdrop.slow.is-${back}`); await a.mouse.move(700, 60); await a.waitForTimeout(400)
    const l = await later(a, '.backdrop'); ok(`${back}: moves by the slow clock`, moves(l) && !l.own, l)
  }
  await a.waitForTimeout(3200); await a.mouse.move(720, 60)
  const site = await later(a, '#void'); ok('on the website the hole turns on', site.by.length === 3 && moves(site) && !site.own, site)
  await a.evaluate(() => document.documentElement.toggleAttribute('data-quiet', true)); await a.waitForTimeout(1200)
  ok('everything holds still while something is streamed', still(await later(a, '#void')) && still(await later(a, '.backdrop')))
  await a.evaluate(() => document.documentElement.toggleAttribute('data-quiet', false)); await a.mouse.move(700, 80); await a.waitForTimeout(1200); await a.mouse.move(720, 60)
  ok('and goes on afterwards', moves(await later(a, '#void')) && moves(await later(a, '.backdrop')))

  await b.addInitScript(() => { window.voidsyncProgram = { name: 'rift', version: '0.10.0' } }); await b.reload(); await b.waitForSelector('#void'); await b.mouse.move(700, 60); await b.waitForTimeout(300)
  ok('Rift: it turns just after opening', moves(await later(b, '#void')))
  await b.waitForTimeout(3200); await b.mouse.move(720, 60); ok('Rift: then it holds still, also while the mouse moves', still(await later(b, '#void')))
  await b.hover('#void'); await b.waitForTimeout(100); ok('Rift: it turns under the mouse', moves(await later(b, '#void')))
  await b.mouse.move(700, 60); await b.waitForTimeout(100); ok('Rift: and no longer after that', still(await later(b, '#void')))
  const rests = name => b.evaluate(n => document.documentElement.hasAttribute(n), name)
  ok('Rift: nothing else rests yet', !await rests('data-rest')); await b.waitForTimeout(6200)
  ok('Rift: decoration rests after 5 seconds, backgrounds don’t', await rests('data-rest') && !await rests('data-rest-back'))

  // A screen that shows a new picture every 7 ms. Only the canvas of the dots is cleared as a whole here.
  const c = await mk('restc'); await c.addInitScript(() => {
    window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 7); window.cancelAnimationFrame = clearTimeout; window.times = []
    const clear = CanvasRenderingContext2D.prototype.clearRect; CanvasRenderingContext2D.prototype.clearRect = function (...a) { if (this.canvas.matches('.dots')) times.push(performance.now()); return clear.apply(this, a) }
  }); await c.reload(); await c.waitForSelector('canvas.dots'); await c.waitForTimeout(800)
  await c.evaluate(() => { times = [] }); for (let i = 0; i < 60; i++) await c.mouse.move(500 + i * 4, 300)
  const gaps = await c.evaluate(() => times.slice(1).map((t, i) => t - times[i])); ok('fast screens: the dots follow the mouse, but not with every picture', gaps.length > 5 && gaps.every(g => g > 8), gaps)
})
