/** The ready board templates: their small pictures, and that each opens with all its blocks. */
import { api, ok, run } from './lib.mjs'

run(async ({ mk, shot }) => {
  const a = await mk('mira'), cards = a.locator('.templates .scroll > ul').first().locator('.ready')
  const open = () => a.locator('.boards').getByRole('button', { name: 'Templates' }).click()
  await open(); await cards.first().waitFor(); const n = await cards.count(); ok('there are eight', n === 8, n)
  const tiny = await a.locator('.templates .mini i:not(.area)').evaluateAll(all => all.filter(i => { const r = i.getBoundingClientRect(), s = i.querySelector('svg')?.getBoundingClientRect(); return !s || r.width < s.width + 2 || r.height < s.height + 2 }).length)
  const out = await a.locator('.templates .mini').evaluateAll(all => all.filter(m => { const r = m.getBoundingClientRect(), c = m.firstElementChild.getBoundingClientRect(); return c.top < r.top + 10 || c.bottom > r.bottom - 10 || c.left < r.left + 10 || c.right > r.right - 10 }).length)
  ok('every layout fits into its picture', !out, out)
  ok('every block’s icon fits into its picture', !tiny, tiny); await shot(a, 'dialog')
  for (let i = 0; i < n; i++) {
    if (i) await open()
    const card = cards.nth(i), name = await card.locator('b').textContent(), want = await card.locator('.mini i').count()
    await card.click(); await a.waitForFunction(k => document.querySelectorAll('[data-block], [data-mat]').length === k, want).catch(() => {})
    await a.waitForTimeout(900); const got = await a.locator('[data-block], [data-mat]').count(); ok(`${name} opens with all its blocks`, got === want, [got, want]); await shot(a, `board-${i}`)
  }
  const blocks = await api(a, 'GET', '/board'), mat = blocks.find(b => b.type === 'group')
  ok('blocks lie on the copy of their group', mat?.title === 'Today' && blocks.filter(b => b.group === mat.id).length === 4)
})
