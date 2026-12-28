/** Closing the page right after a change loses nothing: words in a shared note, and a block just moved */
import { api, desk, mid, ok, pal, run } from './lib.mjs'

run(async ({ mk }) => {
  const a = await mk('ann'), b = await mk('bob'), c = await mk('cleo', [{ type: 'countdown', x: 20, y: 100, w: 300, h: 300 }]); await pal(a, b)
  const d = await desk(a, b, [{ type: 'note', config: { text: 'first line' } }]); await a.waitForSelector('.block-note .ln')
  // Several times, as it's a race that's sometimes won by luck.
  const words = [], moves = [], x = async () => (await api(c, 'GET', '/board'))[0].x
  for (let i = 0; i < 6; i++) await Promise.all([(async () => {
    await a.waitForTimeout(400); await a.click('.block-note .ln'); await a.keyboard.press('Control+End'); await a.keyboard.type(` word${i}`); await a.waitForTimeout(60); await a.reload(); await a.waitForSelector('.block-note .ln'); await a.waitForTimeout(300)
    if (!JSON.stringify(await api(a, 'GET', `/desks/${d.id}/blocks`)).includes(`word${i}`)) words.push(i)
  })(), (async () => {
    const was = await x(), [px, py] = await mid(c.locator('.block-countdown .block-head h2')); await c.mouse.move(px, py); await c.mouse.down(); await c.mouse.move(px + 90, py + 10, { steps: 5 }); await c.mouse.up(); await c.waitForTimeout(40); await c.reload(); await c.waitForSelector('.block-countdown'); await c.waitForTimeout(300)
    if (await x() <= was) moves.push(i)
  })()])
  ok('the last words are kept', !words.length, words); ok('the last move is kept', !moves.length, moves)
})
