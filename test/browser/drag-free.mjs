/** Application mode: pictures dragged out of a gallery's free layout into other blocks */
import { api, ART, mid, ok, pal, run } from './lib.mjs'

run(async ({ mk, inApp, shot }) => {
  const a = await mk('mira', [ART, { type: 'gallery', x: 520, config: { layout: 'free' } }, { type: 'frame', x: 1040 }, { type: 'saved', x: 1500 }, { type: 'note', x: 2000 }, { type: 'gallery', x: 2500 }]), b = await mk('zoe'); await pal(a, b)
  await api(a, 'POST', '/conversations', { type: 'dm', userId: b.uid }); await inApp(a)
  const row = i => a.locator(`[data-seat=b${i}] .row-btn`)
  const hold = async (from, to, ms = 1300) => { await a.mouse.move(...from); await a.mouse.down(); await a.mouse.move(from[0] + 12, from[1] + 12, { steps: 4 }); const t = await mid(to); await a.mouse.move(...t, { steps: 6 }); for (let i = 0; i < ms / 100; i++) { await a.waitForTimeout(100); await a.mouse.move(t[0] + (i % 2), t[1]) } }
  const main = async (y = 400) => { await a.mouse.move(700, y, { steps: 5 }); await a.waitForTimeout(500); await a.mouse.move(705, y, { steps: 3 }); await a.waitForTimeout(150); await a.mouse.up(); await a.waitForTimeout(900) }
  await row(0).click(); await a.waitForSelector('.pane.is-open .tile img'); await a.waitForTimeout(500)
  await hold(await mid(a.locator('.pane.is-open .tile').first()), row(1)); await main(); await a.waitForSelector('.pane.is-open .pinboard [data-pic] img'); await a.waitForTimeout(700)
  const pic = () => mid(a.locator('.pane.is-open .pinboard [data-pic]').first())
  await hold(await pic(), row(5)); ok('second gallery opened', await row(5).getAttribute('aria-current') === 'true'); await main(); ok('free into gallery', await a.locator('.pane.is-open .gallery li img').count() === 1)
  await row(1).click(); await a.waitForTimeout(500); await hold(await pic(), row(2)); await main(430); await a.waitForSelector('.pane.is-open .frame .media img'); ok('free into frame', true)
  await row(1).click(); await a.waitForTimeout(500); await hold(await pic(), a.locator('.row-btn.dm').first()); await main(); await a.waitForSelector('.compose img'); ok('free into chat', true)
  // collection takes art, then Escape while holding opens nothing
  await row(0).click(); await a.waitForTimeout(500); await hold(await mid(a.locator('.pane.is-open .tile').nth(1)), row(3)); await main(); ok('art into collection', (await api(a, 'GET', '/saves')).length !== 0)
  await a.click('.app-rail .home').catch(() => {}); ok('nothing stuck', await a.locator('.carried, [data-opening]').count() === 0)
})
