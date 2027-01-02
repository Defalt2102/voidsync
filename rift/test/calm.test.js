/** What saves work: few pictures of Discord, an edge that holds still, Discord's endless animations only once, and a page that goes while the window is out of sight. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { pause, until } from '../../desktop/test/drive.js'
import { HOME, seen, setUp } from './rift.test.js'

test('Rift leaves the computer alone where it can', { timeout: 150_000, skip: !process.env.REST }, async () => {
  const { app, discord, button, again, end } = await setUp({ more: ['--rest=60000', '--doze=2000'] }), there = async () => (await app.targets()).some(t => t.url.startsWith(HOME))
  const said = what => app.said().split('\n').filter(l => l.startsWith('RIFT') && l.trim().endsWith(` ${what}`)).length
  try {
    await until('room for the button', () => button.run(() => document.body.dataset.come > 0 && innerHeight < 80)); await pause(6000)
    const looks = said('look'); assert.ok(looks > 0); await pause(6000); assert.ok(said('look') - looks <= 1, `${said('look') - looks} pictures of Discord while nothing happened`)
    const before = said('look'); await discord.run(() => { history.pushState({}, '', '/channels/1/2') }); await pause(2000); const after = said('look') - before; assert.ok(after >= 1 && after <= 4, `${after} pictures after going to another channel`)

    await discord.run(() => {
      document.head.append(Object.assign(document.createElement('style'), { textContent: '@keyframes t-turn { to { rotate: 1turn } } @keyframes t-come { from { opacity: 0 } } .t-ever { animation: t-turn .4s linear infinite } .t-once { animation: t-come .3s both }' }))
      document.body.append(Object.assign(document.createElement('i'), { className: 't-ever', style: 'position:fixed;right:0;bottom:0;width:9px;height:9px' }))
    })
    const turning = () => discord.run(() => document.querySelector('.t-ever').getAnimations().some(a => a.playState === 'running'))
    assert.equal(await turning(), true)
    await button.click('button'); let page = await app.page(HOME); await until('VoidSync', () => seen(page))
    await until('Discord’s endless animation ends', async () => !await turning())
    await discord.run(() => { document.body.append(Object.assign(document.createElement('b'), { className: 't-once' })) }); await until('what opens with one still opens', () => discord.run(() => getComputedStyle(document.querySelector('.t-once')).opacity === '1'))

    // The edge: a little after opening, then only under the mouse.
    const edge = await app.page('edge.html'), steps = () => edge.run(() => globalThis.steps ?? 0); await pause(4500)
    const some = await steps(); await pause(1500); assert.equal(await steps(), some, 'the edge holds still'); assert.ok(some < 40, `${some} steps`)
    if (some > 0) { await edge.run(() => { document.body.dispatchEvent(new PointerEvent('pointermove', { bubbles: true })) }); await pause(1000); assert.ok(await steps() > some, 'it moves under the mouse'); await edge.run(() => { document.dispatchEvent(new PointerEvent('pointerleave')) }); await pause(2500); const rest = await steps(); await pause(800); assert.equal(await steps(), rest, 'and no longer after that') }

    // Out of sight, the page goes. It's back with the window, still open.
    const bar = await app.page('bar.html'); await bar.click('[data-do=close]'); await pause(800)
    console.log('FRAMES of Discord in a hidden window', await discord.run(() => new Promise(done => { let n = 0; const f = () => { n++; requestAnimationFrame(f) }; requestAnimationFrame(f); setTimeout(() => done(n), 1000) })))
    await until('the page is gone', async () => !await there(), 20_000); assert.equal(said('dozes'), 1)
    again([]); page = await app.page(HOME); await until('VoidSync again', () => seen(page)); assert.equal(await button.run(() => document.querySelector('button').getAttribute('aria-pressed')), 'true')
    await button.click('button'); await until('closed', async () => !await seen(page)); await until('Discord’s animation again', turning)
  } catch (e) { console.error(app.said().slice(-3000)); throw e } finally { await end() }
})
