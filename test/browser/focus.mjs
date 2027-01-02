/** The Focus block, what friends see of it, that nothing is said meanwhile, and statuses with an end. */
import { api, ok, pal, run } from './lib.mjs'

await run(async ({ mk, inApp, shot, db }) => {
  const block = [{ type: 'focus', config: {}, w: 360, h: 500 }], a = await mk('mira', block), b = await mk('zoe'); await pal(a, b); await a.reload(); await a.waitForSelector('.focus-time .start')
  await shot(a, 'start')
  await a.fill('.focus-time input', 'Maths'); await a.click('.focus-time >> text=Ask friends along'); await a.click('.focus-time .ask .person'); await a.click('.focus-time >> text=Start and ask 1')
  await a.waitForSelector('.focus-time [role=timer]'); ok('it counts down', /^2[45]:\d\d$/.test(await a.textContent('.focus-time [role=timer]')))
  await b.waitForSelector('.toast >> text=mira asks you to focus along'); ok('the friend is asked at once', true)
  await a.waitForSelector('.focus-time .waits >> text=zoe'); ok('who was asked is in the block', true)
  await api(b, 'GET', '/social').then(async s => { await b.click('.to-chats-button'); ok('there’s a chat for it', s.conversations.length === 1) })
  await b.locator('.block-chat >> text=mira').first().click(); await b.waitForSelector('.shared.invite .btn:text-is("Join")'); await b.waitForTimeout(500); await shot(b, 'chat')
  ok('the top of the chat says so', /^Focusing until \d\d:\d\d$/.test(await b.locator('.thread > header .at-focus').textContent()))
  // Someone focusing hears nothing, and sees no message pop up.
  const dm = (await api(b, 'POST', '/conversations', { type: 'dm', userId: a.uid })).id; await api(b, 'POST', `/conversations/${dm}/messages`, { body: '@mira hey' }); await a.waitForSelector('.bell-button[data-new]'); await a.waitForTimeout(700)
  ok('a ping only waits under the bell', !await a.locator('.toast').count())
  await b.click('[aria-label^="What you missed"]'); await b.waitForSelector('.bell li'); await b.waitForTimeout(500); await shot(b, 'bell'); await b.click('.bell .btn:text-is("Focus along")')
  await b.waitForSelector('.focus-time [role=timer]'); ok('joining puts the block on their board', (await api(b, 'GET', '/board')).some(x => x.type === 'focus'))
  await a.waitForSelector('.focus-time .crew .person >> text=zoe'); await a.waitForFunction(() => !document.querySelector('.focus-time .waits')); ok('they’re shown as focusing with you', true); await shot(a, 'together')
  ok('the purple mark is on your own picture', await b.locator('.me .avatar > i.focus').count() === 1)
  await inApp(b); await b.click('.app-side >> text=mira'); await b.waitForSelector('.avatar > i.focus'); ok('friends read the text', await b.locator('text=Focusing: Maths').count() > 0); await b.waitForTimeout(500); await shot(b, 'app')
  db().prepare('UPDATE users SET focus_until = ? WHERE id = ?').run(Date.now(), a.uid)
  await a.waitForSelector('.toast >> text=Your focus time is over. 1 new under your bell'); await a.waitForSelector('.focus-time .start'); ok('it ends by itself', !await a.locator('.me .avatar > i.focus').count())
  await a.waitForSelector('.focus-time >> text=Focusing now')

  await a.click('[aria-label="Your profile"]'); await a.fill('[aria-label="Status text"]', 'Gaming'); await a.selectOption('.status-ends select', '60'); await a.waitForTimeout(600); await shot(a, 'status')
  const me = await api(a, 'GET', '/me'); ok('the status has an end', me.status === 'Gaming' && Math.abs(me.statusUntil - Date.now() - 3600_000) < 10_000, me.statusUntil)
  await a.selectOption('.status-ends select', 'own'); await a.fill('[aria-label="When your status ends"]', '2099-05-01T22:00'); await a.click('.side >> text="Set"'); await a.waitForTimeout(300)
  ok('at any time', new Date((await api(a, 'GET', '/me')).statusUntil).getFullYear() === 2099)
  db().prepare('UPDATE users SET status_until = 1 WHERE id = ?').run(a.uid); await a.waitForFunction(() => document.querySelector('[aria-label="Status text"]').value === ''); ok('and then it’s gone', true)

  // Something this page doesn't know, as from a newer server.
  db().prepare("UPDATE messages SET attachment = ? WHERE id = (SELECT max(id) FROM messages WHERE attachment LIKE '%focus%')").run(JSON.stringify({ kind: 'later', title: 'From the future' })); await b.reload(); await b.click('.app-side >> text=mira')
  await b.waitForSelector('.shared.invite >> text=From the future'); ok('something unknown doesn’t stop the chat', !await b.locator('text=This block stopped working').count())

  const c = await mk('pia', block, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await pal(a, c); await c.waitForSelector('.focus-time .start'); await c.waitForTimeout(500); await shot(c, 'phone')
  ok('nothing sticks out on a phone', await c.evaluate(() => { const f = document.querySelector('.focus-time'); return f.scrollWidth <= f.clientWidth + 1 }))
})
