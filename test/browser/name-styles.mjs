// Every name style: in the picker, and in a chat for someone else, in both modes. Long names and emoji included.
import { FLAIR } from '../../shared/flair.ts'
import { api, ok, pal, run } from './lib.mjs'

await run(async ({ mk, inApp, shot }) => {
  const kinds = Object.keys(FLAIR.name), a = await mk('mira'), b = await mk('noel'); await pal(a, b)
  const { id } = await api(a, 'POST', '/conversations', { type: 'dm', userId: b.uid }); await api(a, 'POST', `/conversations/${id}/messages`, { body: 'hello' })
  await api(a, 'PATCH', '/me', { displayName: 'Mira 🌙 Jay' })
  const files = new Map(); b.on('response', r => { const n = r.url().match(/brush[^/]*\.webp/)?.[0]; if (n) files.set(n, r.status()) })
  await inApp(a); await inApp(b); await b.click('.row-btn.dm:has-text("Mira")')
  await a.click('.app-user .who, [aria-label*="Change your status"]'); await a.click('text=Your full profile'); await a.click('text=Edit profile'); await a.click('.flair-picker [role=tab]:has-text("Name")')
  for (const k of kinds) {
    await a.click(`.flair-picker [data-kind=${k}]`); await b.waitForSelector(`.msg .by .nm-${k}`)
    // Either coloured letters or a picture clipped to them, never letters without either.
    const s = await b.evaluate(k => { const e = document.querySelector(`.msg .by .nm-${k}`), c = getComputedStyle(e); return { text: e.parentElement.textContent, bare: c.webkitTextFillColor === 'rgba(0, 0, 0, 0)' && (c.backgroundImage === 'none' || c.backgroundClip !== 'text') } }, k)
    ok(`${k}: the name is whole and has a colour`, s.text === 'Mira 🌙 Jay' && !s.bare, s); await shot(b, k)
  }
  ok('the brush’s paint is there', [...files.values()].every(n => n < 400) && files.size === 1, [...files])
  ok('around the name once, not once per piece', await a.locator('.flair-picker .nm.on-orbit').count() === 1 && await a.locator('.flair-picker .nm-orbit').count() === 2)
  await a.hover('.flair-picker [data-kind=orbit]'); await shot(a, 'picker')
  await a.evaluate(() => { document.documentElement.dataset.theme = 'light' }); await b.evaluate(() => { document.documentElement.dataset.theme = 'light' }); await a.waitForTimeout(400); await shot(a, 'picker-light'); await shot(b, 'light')
})
