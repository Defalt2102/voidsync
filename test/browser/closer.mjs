/** Zooming into a picture once it's open: where it was clicked, dragging, the wheel, and back. In a gallery and in a chat, with a mouse and a finger */
import { api, ok, pal, picture, run } from './lib.mjs'

run(async ({ mk, shot }) => {
  const a = await mk('mira', [{ type: 'gallery', w: 420, h: 500 }, { type: 'chat', x: 520, w: 420, h: 640 }]), b = await mk('zoe', [], { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true }); await pal(a, b)
  await api(a, 'POST', '/conversations', { type: 'dm', userId: b.uid })
  const at = (p, s) => p.evaluate(s => { const i = document.querySelector(s), r = i?.getBoundingClientRect(); return i && { z: +(i.style.scale || 1), in: i.classList.contains('closer'), x: r.x, y: r.y, w: r.width, h: r.height } }, s), rest = p => p.waitForTimeout(700)
  await a.setInputFiles('.block-gallery input[type=file]', picture(2)); await a.waitForSelector('.gallery li img'); await rest(a)
  await a.locator('.gallery li img').first().click(); const big = '.gallery-show[open] .stage img'; await a.waitForSelector(big); await rest(a)
  const flat = await at(a, big); await a.mouse.move(flat.x + flat.w / 2, flat.y + flat.h / 2); await a.mouse.wheel(0, -400); await rest(a); ok('the wheel alone does nothing', (await at(a, big)).z === 1)
  const p = { x: flat.x + flat.w * 0.4, y: flat.y + flat.h * 0.4 }; await a.mouse.click(p.x, p.y); await rest(a); const near = await at(a, big), share = (r, q) => [(q.x - r.x) / r.w, (q.y - r.y) / r.h].map(n => +n.toFixed(2))
  ok('a click goes in, right there', near.in && near.z >= 2 && String(share(near, p)) === '0.4,0.4', [near, share(near, p)]); await shot(a, 'in')
  await a.mouse.down(); await a.mouse.move(p.x + 30, p.y + 20, { steps: 4 }); await a.mouse.up(); await rest(a); const moved = await at(a, big); ok('dragging moves it, and isn’t a click', moved.in && Math.abs(moved.x - near.x - 30) < 2 && Math.abs(moved.y - near.y - 20) < 2, [near, moved])
  await a.mouse.down(); await a.mouse.move(p.x + 3000, p.y + 3000, { steps: 4 }); await a.mouse.up(); await rest(a); const edge = await at(a, big), stage = await a.locator('.gallery-show .stage').boundingBox(); ok('not out of sight', edge.x <= stage.x + 1 && edge.y <= stage.y + 1, [edge, stage])
  await a.mouse.move(p.x, p.y); await a.mouse.wheel(0, -300); await rest(a); ok('the wheel goes further', (await at(a, big)).z > near.z); await a.mouse.click(p.x, p.y); await rest(a); const back = await at(a, big); ok('a click goes back', !back.in && Math.abs(back.w - flat.w) < 1 && Math.abs(back.x - flat.x) < 1, [flat, back])
  await a.mouse.click(p.x, p.y); await rest(a); await a.keyboard.press('Escape'); await rest(a); ok('Escape goes back first', (await at(a, big))?.in === false); await a.keyboard.press('Escape'); await a.waitForSelector(big, { state: 'detached' }); ok('and then closes it', true)
  // In a chat, on a phone.
  await a.reload(); await a.click('.chat-row'); await a.setInputFiles('.composer input[type=file]', picture(1)); await a.waitForSelector('.pending img'); await a.waitForTimeout(500); await a.press('.composer textarea', 'Enter')
  await b.reload(); await b.click('[aria-label^=Chats]'); await b.click('.chat-row'); await b.locator('.msg .shared img').first().tap(); const whole = '.viewer .sheet img'; await b.waitForSelector(whole); await rest(b)
  const c = await at(b, whole); await b.touchscreen.tap(c.x + c.w / 2, c.y + c.h / 2); await rest(b); ok('a tap goes in', (await at(b, whole)).in); ok('nothing to scroll', await b.evaluate(() => getComputedStyle(document.querySelector('.viewer')).overflowY === 'hidden'))
  const cdp = await b.context().newCDPSession(b), touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }), before = (await at(b, whole)).z
  await touch('touchStart', [180, 400], [230, 400]); for (const d of [20, 40, 60]) await touch('touchMove', [180 - d, 400], [230 + d, 400]); await touch('touchEnd'); await rest(b); const pinched = await at(b, whole); ok('two fingers go further', pinched.in && pinched.z > before * 1.5, [before, pinched]); await shot(b, 'phone')
  await b.touchscreen.tap(206, 400); await rest(b); ok('and a tap back', !(await at(b, whole)).in)
})
