/** The painted backgrounds: each is chosen, painted in both themes, follows the accent, and rests when nobody looks */
import { api, ok, run } from './lib.mjs'

const SCENES = ['galaxy', 'moonrise', 'jellyfish', 'blossom']
run(async ({ mk, shot }) => {
  const a = await mk('scenea', [{ type: 'note', x: 120, y: 110, w: 320, h: 240, config: { text: 'A note' } }])
  /** How much of the last layer is painted, and a sum that changes with its colours. */
  const painted = () => a.evaluate(() => [...document.querySelectorAll('.scenery canvas')].map(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, s = 0; for (let i = 0; i < d.length; i += 404) if (d[i - i % 4 + 3]) { n++; s += d[i - i % 4] - d[i - i % 4 + 2] } return { n, s } }))
  await a.click('.me'); await a.click('.side footer button'); await a.click('.categories >> text=Appearance')
  await a.locator('.fold > summary', { hasText: 'Background' }).click()
  for (const name of SCENES) {
    await a.locator('[aria-label=Scenes] button', { hasText: new RegExp(name, 'i') }).click(); await a.waitForSelector(`.scenery.is-${name} canvas`); await a.waitForTimeout(900)
    const dark = await painted(); ok(`${name}: every layer is painted`, dark.length > 2 && dark.every(l => l.n), dark)
    ok(`${name}: saved`, (await api(a, 'GET', '/me')).look.back === name)
    await a.evaluate(() => { document.documentElement.dataset.theme = 'light' }); await a.waitForTimeout(1200)
    const light = await painted(); ok(`${name}: painted anew in light`, light.every((l, i) => l.n && l.s !== dark[i].s), [dark, light])
    await a.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
  }
  const before = await painted(); await a.locator('[aria-label="Any accent colour"]').fill('150'); await a.waitForTimeout(900)
  ok('follows the accent', (await painted()).some((l, i) => l.s !== before[i].s))
  await a.keyboard.press('Escape'); await a.keyboard.press('Escape'); await a.reload(); await a.waitForSelector('.scenery.is-blossom canvas'); ok('there after a reload', true)
  await a.evaluate(() => document.documentElement.toggleAttribute('data-rest', true)); ok('rests', await a.evaluate(() => document.querySelector('.scenery').getAnimations({ subtree: true }).filter(x => x.effect.getTiming().iterations === Infinity).every(x => x.playState === 'paused')))
  await shot(a, 'blossom')
})
