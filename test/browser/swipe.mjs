/** On a phone, a message pulled to the right is answered. */
import { api, ok, pal, run } from './lib.mjs'

await run(async ({ mk, shot }) => {
  const phone = { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }
  const a = await mk('mira', [], phone), b = await mk('zoe')
  await pal(a, b)
  const chat = await api(b, 'POST', '/conversations', { type: 'group', name: 'Swipes', members: [a.uid] })
  await api(b, 'POST', `/conversations/${chat.id}/messages`, { body: 'Are you there?' })
  await a.reload(); await a.click('.phone-nav button >> nth=1'); await a.click('.phone-sheet >> text=Swipes'); await a.waitForSelector('.msg p'); await a.waitForTimeout(600)
  const cdp = await a.context().newCDPSession(a)
  const pull = async (dx, dy, hold) => {
    const r = await a.locator('.msg p').first().boundingBox(), x = r.x + 10, y = r.y + r.height / 2, touch = (type, i) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: i === undefined ? [] : [{ x: x + dx * i / 10, y: y + dy * i / 10 }] })
    await touch('touchStart', 0); for (let i = 1; i <= 10; i++) { await touch('touchMove', i); await a.waitForTimeout(16) }
    const seen = await a.locator('.msg.answers > .pull').isVisible()
    if (hold) await shot(a, 'pulled')
    await touch('touchEnd'); await a.waitForTimeout(500)
    return seen
  }
  const replying = () => a.locator('.replying').count(), still = () => a.locator('.msg').first().evaluate(m => !m.style.translate && !m.classList.contains('swiping'))
  await pull(30, 0); ok('a short pull answers nothing', !await replying() && await still())
  await pull(0, -120); ok('scrolling answers nothing', !await replying())
  await pull(-120, 0); ok('nor does pulling left', !await replying())
  ok('the arrow shows', await pull(120, 4, true))
  ok('and letting go answers', await replying() === 1 && await still()); await shot(a, 'replying')
})
