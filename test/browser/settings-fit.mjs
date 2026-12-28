/** The settings in the side panel: nothing sticks out of it, also with large text and long names. */
import { api, ok, pal, run } from './lib.mjs'

await run(async ({ mk, shot }) => {
  const a = await mk('mira'), b = await mk('zoe'), me = await api(a, 'GET', '/me'); await pal(a, b)
  await api(a, 'POST', '/circles', { name: 'Close friends_and_a_ratherlong' }); await api(a, 'PATCH', '/me', { look: { ...me.look, text: 1.25 } })
  await a.reload(); await a.waitForSelector('.empty'); await a.click('[aria-label="Your profile"]'); await a.waitForSelector('.side'); await a.waitForTimeout(700)
  await a.locator('.side button', { hasText: 'Settings' }).first().click(); await a.waitForTimeout(400)
  for (const name of ['Connections', 'Notifications', 'Privacy and content', 'Account']) {
    await a.locator('.side button', { hasText: name }).last().click(); await a.waitForFunction(n => document.querySelector('.side header h2').textContent === n, name); await a.waitForTimeout(500)
    if (name[0] === 'P') { await a.waitForSelector('.accounts.circles li'); await shot(a, 'circles') }
    const out = await a.evaluate(() => { const s = [...document.querySelectorAll('.side .scroll')].at(-1), right = s.getBoundingClientRect().right - 6; return [...s.querySelectorAll('*')].filter(e => e.offsetWidth && e.getBoundingClientRect().right > right).map(e => `${e.tagName}.${e.className}`) })
    ok(`${name} fits`, !out.length, out); await a.click('.side header [aria-label=Back]'); await a.waitForTimeout(500)
  }
})
