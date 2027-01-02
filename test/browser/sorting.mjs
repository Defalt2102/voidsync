/** Folders that fill themselves, and sorting the unsorted one at a time, with keys and with a finger. */
import { api, ART, ok, run } from './lib.mjs'

const art = (n, tags, explicit = false) => ({ key: `danbooru:${n}`, source: 'danbooru', title: `Art ${n}`, artist: n % 2 ? 'Mika Rin' : 'Sol', artistKey: 'x', tags, thumb: `/api/demo/art/${n}-300x400.svg`, full: `/api/demo/art/${n}-600x800.svg`, url: 'https://danbooru.donmai.us/', w: 600, h: 800, createdAt: '2026-01-01', explicit })

run(async ({ mk, shot }) => {
  const a = await mk('mira', [{ type: 'saved', w: 520, h: 640, config: { size: 'm' } }])
  const skies = await api(a, 'POST', '/folders', { name: 'Skies' }), rest = await api(a, 'POST', '/folders', { name: 'Rest' })
  for (const n of [1, 2, 3, 4]) await api(a, 'PUT', '/saves', art(n, n < 3 ? ['night_sky'] : ['cat']))
  const places = async () => (await api(a, 'GET', '/folders')).places
  const block = a.locator('.block-saved'), count = name => block.locator('.folder', { hasText: name }).locator('small').innerText()

  await block.locator('.folder', { hasText: 'Skies' }).click(); await block.locator('.folder', { hasText: 'Fill itself' }).click()
  await block.locator('.rules input').fill('night sky'); await a.keyboard.press('Enter'); await a.waitForSelector('.rules .pick'); await shot(a, 'rules')
  await a.waitForFunction(() => [...document.querySelectorAll('.folder')].some(f => /Skies\s*2/.test(f.innerText)))
  ok('what fits moves in', (await places())['danbooru:1'] === skies.id && (await places())['danbooru:2'] === skies.id, await places())
  await api(a, 'PUT', '/saves', art(5, ['night_sky'])); ok('new stars go in by themselves', (await places())['danbooru:5'] === skies.id)
  await api(a, 'PATCH', `/folders/${rest.id}`, { auto: [{ kind: 'artist', value: 'mika rin' }] }); ok('nothing leaves another folder', (await places())['danbooru:1'] === skies.id && (await places())['danbooru:3'] === rest.id, await places())
  await api(a, 'PATCH', `/folders/${rest.id}`, { sfw: true }); await api(a, 'PUT', '/saves', art(7, [], true)); ok('SFW folders stay SFW', !(await places())['danbooru:7'])

  await api(a, 'PUT', `/saves/${encodeURIComponent('danbooru:3')}/folder`, { folder: null }); await api(a, 'DELETE', '/saves/danbooru%3A7')
  await block.locator('.rules >> text=Done').click(); await block.locator('.folder', { hasText: 'Unsorted' }).click()
  await a.waitForTimeout(300); ok('two unsorted', await count('Unsorted') === '2', await count('Unsorted'))
  await block.locator('.folder', { hasText: 'One at a time' }).click(); await a.waitForSelector('.sorter[open] .card img'); await shot(a, 'sorter')
  const said = () => a.locator('.sorter header span').innerText()
  await a.keyboard.press('ArrowRight'); ok('arrow moves on', await said() === '2 of 2', await said()); await a.keyboard.press('ArrowLeft'); ok('and back', await said() === '1 of 2')
  const first = await a.locator('.sorter .card img').getAttribute('alt')
  await a.keyboard.press('1'); await a.waitForTimeout(400); ok('a number files it', (await places())[`danbooru:${first.slice(4)}`] === skies.id && await said() === '2 of 2', [first, await places()])
  await a.locator('.sorter .into >> text=Rest').click(); await a.waitForSelector('.sorter .end'); ok('all done', await said() === '2 of 2 sorted', await said())
  await a.locator('.sorter .end >> text=Done').click(); ok('closed', await a.locator('.sorter').count() === 0)

  const p = await mk('zoe', [], { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true })
  await api(p, 'POST', '/folders', { name: 'A folder' }); for (const n of [11, 12, 13]) await api(p, 'PUT', '/saves', art(n, ['cat']))
  await api(p, 'PATCH', '/board', { upsert: [{ id: 'b0', type: 'saved', x: 20, y: 80, w: 480, h: 600, z: 1, config: { folder: 'none', size: 'm' } }], remove: [] }); await p.reload(); await p.locator('.folder', { hasText: 'One at a time' }).tap(); await p.waitForSelector('.sorter[open] .card img'); await p.waitForTimeout(400); await shot(p, 'phone')
  const cdp = await p.context().newCDPSession(p), touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: 330 }] })
  const swipe = async (from, to) => { await touch('touchStart', from); for (let i = 1; i <= 6; i++) { await p.waitForTimeout(30); await touch('touchMove', from + (to - from) * i / 6) } await p.waitForTimeout(200); await touch('touchMove', to); await touch('touchEnd'); await p.waitForTimeout(300) }
  const on = () => p.locator('.sorter header span').innerText()
  await swipe(300, 60); ok('swipe left skips', await on() === '2 of 3', await on()); await swipe(60, 300); ok('swipe right goes back', await on() === '1 of 3', await on())
  await p.waitForTimeout(600); await p.locator('.sorter .into >> text=A folder').tap(); await p.waitForTimeout(600); const filed = (await api(p, 'GET', '/folders')).places; ok('a tap files it', Object.keys(filed).length === 1 && await on() === '2 of 3', [filed, await on()])
  await p.locator('.sorter header .icon-btn').tap(); ok('closes', await p.locator('.sorter').count() === 0)
})
