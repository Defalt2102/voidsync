/** The search and the buttons above many chats: no box behind them on see-through blocks, nothing cut off, and they stay while the list scrolls */
import { api, board, ok, pal, run } from './lib.mjs'

await run(async ({ mk, shot }) => {
  const a = await mk('mira'), b = await mk('zoe'), me = await api(a, 'GET', '/me')
  await pal(a, b)
  for (let i = 0; i < 12; i++) await api(a, 'POST', '/conversations', { type: 'group', name: `Group ${i}`, members: [b.uid] })
  await api(a, 'PATCH', '/me', { look: { ...me.look, clear: 40, back: 'nebula', text: 1.12 } })
  for (const w of [240, 480, 760]) {
    await board(a, [{ type: 'chat', w, h: 460 }]); await a.waitForSelector('.kinds-of-chat'); await a.waitForTimeout(400)
    const s = await a.evaluate(() => { const n = document.querySelector('.narrow'), p = n.closest('.people'), r = p.getBoundingClientRect(), list = p.querySelector('.scroll'); list.scrollTop = 200; const t = n.getBoundingClientRect()
      return { bare: getComputedStyle(n).backgroundColor === 'rgba(0, 0, 0, 0)', inside: [...n.querySelectorAll('button, input')].every(b => { const x = b.getBoundingClientRect(); return x.left >= r.left && x.right <= r.right }), above: t.bottom <= list.getBoundingClientRect().top + 1, scrolled: list.scrollTop > 100 } })
    ok(`${w} wide`, Object.values(s).every(Boolean), s); await shot(a, String(w))
  }
})
