/** VoidSync's page isn't loaded until it's wanted, goes when it isn't used, and messages arrive all the same. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { pause, until } from '../../desktop/test/drive.js'
import { HOME, memory, seen, setUp } from './rift.test.js'

test('VoidSync’s page only stays while it’s of use', { timeout: 150_000, skip: !process.env.REST }, async () => {
  const { app, discord, button, prof, end } = await setUp({ more: ['--rest=2500'] }), there = async () => (await app.targets()).some(t => t.url.startsWith(HOME))
  try {
    await until('room for the button', () => button.run(() => document.body.dataset.come > 0 && innerHeight < 80)); await pause(1500)
    assert.equal(await there(), false, 'nothing is loaded that nobody asked for'); await memory('started', prof)
    await button.click('button')
    let page = await app.page(HOME)
    await until('VoidSync', () => seen(page)); await page.see('[name=username]')
    await page.run(() => localStorage.setItem('voidsync-welcome', 'done'))
    await page.fill('[name=username]', 'sleeper'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary'); await page.see('.empty')
    await page.api('PATCH', '/board', { upsert: [{ id: 'art', type: 'danbooru', x: 24, y: 84, w: 760, h: 380, z: 1, config: { mode: 'tags', tags: ['virtual_youtuber'], hide: [], size: 's' } }], remove: [] })
    await page.run(() => { location.reload() }); await page.see('.block-danbooru [draggable=true]'); await pause(3500)
    await until('it begins where Discord’s column ends', async () => Math.abs(await discord.run(() => innerWidth) - 340 - await page.run(() => innerWidth)) <= 1)
    await memory('VoidSync open', prof)
    // A sound that's in no block can't move out, so it goes on here. What happens with blocks is in float.test.js.
    await page.run(() => { const c = globalThis.mine = new AudioContext(), o = c.createOscillator(); o.connect(c.destination); o.start() })
    await button.click('button'); await pause(9000); assert.equal(await there(), true, 'the sound goes on'); await page.run(() => globalThis.mine.close())
    await until('the page is gone', async () => !await there(), 30_000); await memory('VoidSync closed for a while', prof)

    // Someone else asks to be friends: the number appears without the page.
    const post = (path, body, cookie = '') => fetch(`${HOME}/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: HOME, cookie }, body: JSON.stringify(body) })
    const r = await post('/auth/register', { username: 'friendly', password: 'correct horse' }); assert.ok(r.ok, `${r.status}`)
    const asked = await post('/friends', { username: 'sleeper' }, r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')); assert.ok(asked.ok, `${asked.status} ${await asked.text()}`)
    await until('the number', () => button.run(() => document.querySelector('b').textContent === '1' && !document.querySelector('b').hidden))

    // And back, as if it had never been away.
    const began = Date.now(); await button.click('button'); page = await app.page(HOME)
    await until('VoidSync', () => seen(page)); await page.see('.block-danbooru [draggable=true]'); console.log('BACK', Date.now() - began, 'ms')

    // The card of “/watch” in Discord leads to a watchroom. That opens here, not in the browser.
    await button.click('button'); await until('Discord', async () => !await there(), 30_000)
    const room = await post('/rooms', { name: 'Movies' }, r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')).then(r => r.json())
    await discord.run(to => { window.open(to, '_blank', 'noopener') }, `${HOME}/?go=room:${room.code}`)
    page = await app.page(HOME); await until('VoidSync', () => seen(page)); await page.see('.board, .canvas, .empty, .block')
    // The server in this folder may be older than such links.
    if (process.env.SERVER) { await page.see('.block-room .link-bar'); assert.equal(await page.run(() => document.querySelector('.block-room .name').value), 'Movies') }
  } catch (e) { console.error(app.said().slice(-3000)); throw e } finally { await end() }
})
