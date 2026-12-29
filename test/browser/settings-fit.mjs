/** The settings, in the side panel and in the window of Application mode: found where they should be, searchable, and nothing sticks out, also with large text and long names. */
import { api, ok, pal, run } from './lib.mjs'

const NAMES = ['Useful Settings', 'Appearance', 'Notifications', 'Privacy', 'Connections', 'VoidSync as an app']
const outside = (p, box) => p.evaluate(b => { const s = [...document.querySelectorAll(b)].at(-1), right = s.getBoundingClientRect().right - 6; return [...s.querySelectorAll('*')].filter(e => e.offsetWidth && !e.closest('.segmented') && e.getBoundingClientRect().right > right).map(e => `${e.tagName}.${e.className}`) }, box)
await run(async ({ mk, inApp, shot }) => {
  const a = await mk('mira'), b = await mk('zoe'), me = await api(a, 'GET', '/me'); await pal(a, b)
  await api(a, 'POST', '/circles', { name: 'Close friends_and_a_ratherlong' }); await api(a, 'PATCH', '/me', { look: { ...me.look, text: 1.25 } })
  await a.reload(); await a.waitForSelector('.empty'); await a.click('[aria-label="Your profile"]'); await a.waitForSelector('.side'); await a.waitForTimeout(700); await shot(a, 'profile')
  const top = l => l.first().evaluate(e => e.getBoundingClientRect().top); ok('status, then the name, then the looks', await top(a.locator('.side [aria-label="Your status"]')) < await top(a.locator('.side >> text=Display name')) && await top(a.locator('.side >> text=Display name')) < await top(a.locator('.side h3 >> text=Appearance')))
  ok('your profile fits', !(await outside(a, '.side .scroll')).length, await outside(a, '.side .scroll'))
  await a.locator('.side footer button', { hasText: 'Settings' }).click(); await a.waitForTimeout(500); await shot(a, 'list')
  ok('the pages in their order', JSON.stringify(await a.locator('.categories b').allTextContents()) === JSON.stringify(NAMES))
  await a.fill('[aria-label="Search settings"]', 'password'); ok('found by what’s on it', await a.locator('.categories b').allTextContents().then(t => t.join() === 'Useful Settings')); await a.fill('[aria-label="Search settings"]', '')
  for (const name of NAMES) {
    await a.locator('.categories button', { has: a.locator(`b:text-is("${name}")`) }).last().click(); await a.waitForFunction(n => document.querySelector('.side header h2').textContent === n, name); await a.waitForTimeout(450)
    if (name === 'Useful Settings') { await a.waitForSelector('.accounts.circles li'); for (const t of ['Explicit pictures', 'Discord', 'Circles of friends', 'Password']) ok(`${t} is there`, await a.locator('.side h3', { hasText: t }).count() === 1); await shot(a, 'useful') }
    if (name === 'Appearance') { for (const f of await a.locator('.side .fold > summary').all()) await f.click(); ok('light mode is under speed and motion', await a.locator('.side .fold >> text=Light mode').first().isVisible()) }
    const out = await outside(a, '.side .scroll'); ok(`${name} fits`, !out.length, out); await a.click('.side header [aria-label=Back]'); await a.waitForTimeout(450)
  }
  await inApp(b); await b.click('.app-you [aria-label=Settings]'); await b.waitForSelector('.app-settings'); ok('the same pages in Application mode', JSON.stringify(await b.locator('.app-settings nav li span').allTextContents()) === JSON.stringify(['My profile', ...NAMES])); await b.waitForTimeout(400); await shot(b, 'app-me')
  await b.click('.app-settings nav >> text=Useful Settings'); await b.waitForSelector('.app-settings .circles'); await b.waitForTimeout(300); await shot(b, 'app-useful'); ok('it fits the window', !(await outside(b, '.app-settings section .scroll')).length)
})
