/** Popups that come by themselves: one at a time, the others as a stack behind it, and what a new person sees first */
import { api, ok, run } from './lib.mjs'

const open = p => p.evaluate(() => [...document.querySelectorAll('dialog')].filter(d => d.open || d.matches(':popover-open')).map(d => d.className.split(' ').find(c => c !== 'pitch') ?? 'pitch'))
await run(async ({ mk, db, shot }) => {
  const a = await mk('mira'), b = await mk('jonas')
  // Everything at once: an update, Application mode, and no companion.
  db().exec("UPDATE users SET created = created - 5000, admin = username = 'mira', seen_version = CASE username WHEN 'jonas' THEN '1.92.0' ELSE seen_version END")
  await b.context().addInitScript(() => localStorage.removeItem('voidsync-guide-later')); await a.reload(); await a.waitForSelector('.empty'); await api(a, 'POST', '/admin/pitch')
  await b.reload(); await b.waitForSelector('dialog[data-behind="2"]'); await b.waitForTimeout(800); await shot(b, 'stack')
  const order = []
  for (let i = 0; i < 3; i++) {
    const now = await open(b); order.push(now[0]); ok(`one at a time (${now})`, now.length === 1, now)
    const left = 2 - i; ok(`${left} behind it`, left ? (await b.locator('.in-line').textContent()).startsWith(left === 1 ? 'One more' : '2 more') : await b.locator('.in-line').count() === 0)
    await b.keyboard.press('Escape'); await b.waitForTimeout(700)
  }
  ok('each of them once', new Set(order).size === 3, order); ok('and then none', !(await open(b)).length, await open(b))
  await b.reload(); await b.waitForSelector('.empty'); await b.waitForTimeout(1200); ok('what was closed stays away', !(await open(b)).some(d => d !== 'guide'))
  // A new version, as an admin sees it before asking everyone.
  await a.click('[aria-label="Admin"]'); await a.locator('.admin-part', { has: a.locator('h3:text-is("New version")') }).locator('text=See the popup').click(); const popup = a.locator('.renew[open]'); await popup.waitFor()
  ok('it names the version', /^VoidSync [\d.]+ is here$/.test(await popup.locator('h2').getAttribute('aria-label'))); ok('and what’s in it', await popup.locator('li').count() > 1)
  await a.waitForTimeout(2900); await shot(a, 'renew'); ok('the old number is gone', await popup.locator('.was').evaluate(w => getComputedStyle(w).opacity === '0')); ok('and the new one is there', await popup.locator('.now').evaluate(n => getComputedStyle(n).opacity === '1'))
  await a.evaluate(() => { window.stayed = true }); await popup.locator('text=Reload now').click(); await popup.waitFor({ state: 'detached' }); ok('a preview reloads nothing', await a.evaluate(() => window.stayed)); await a.keyboard.press('Escape'); await a.waitForSelector('.side', { state: 'detached' })
  // Asked for, it comes at once.
  await a.click('[aria-label="Your profile"]'); await a.click('.side footer button'); await a.click('.about >> text=What’s new'); await a.waitForSelector('.whats-new[open]'); await a.waitForTimeout(300); await shot(a, 'notes'); await a.click('.whats-new >> text=Got it')
  // The first steps.
  await a.click('.about >> text=first steps'); await a.waitForSelector('.choose-look'); await a.click('text=Use the canvas'); await a.waitForSelector('.showcase .hello'); await a.click('text=Show me')
  ok('basics, then your profile', JSON.stringify(await a.locator('.showcase nav h3').allTextContents()) === '["The basics","Your profile"]'); ok('and few of them', await a.locator('.showcase nav button').count() <= 9)
  for (const n of ['Open it', 'Picture and name', 'Dress it up']) { await a.click(`.showcase nav >> text="${n}"`); await a.waitForTimeout(3300); await shot(a, n.toLowerCase().replaceAll(' ', '-')) }
  await a.click('.showcase nav button:last-child'); await a.click('text=More tips'); await a.waitForSelector('text=The tricks that are easy to miss.'); await a.keyboard.press('Escape'); await a.waitForSelector('.showcase', { state: 'detached' })
  await a.click('.me'); ok('nothing is left over', !(await open(a)).length)
}, {})
