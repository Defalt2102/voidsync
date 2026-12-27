/** What happens in a chat while it's still being opened shows up all the same */
import { api, ok, pal, run } from './lib.mjs'

run(async ({ mk }) => {
  const a = await mk('mira', [{ type: 'chat', w: 420, h: 640 }]), b = await mk('zoe'); await pal(a, b)
  const { id } = await api(b, 'POST', '/conversations', { type: 'dm', userId: a.uid }), say = body => api(b, 'POST', `/conversations/${id}/messages`, { body })
  const wrong = await say('This one goes'), typo = await say('Tpyo'); let once = true
  await a.reload(); await a.waitForSelector('.chat-row')
  // The answer is ready, and only gets here once more has happened.
  await a.route(`**/conversations/${id}/messages?*`, async r => {
    if (!once) return r.continue()
    once = false; const res = await r.fetch()
    await say('Just in time'); await api(b, 'DELETE', `/conversations/${id}/messages/${wrong.id}`); await api(b, 'PATCH', `/conversations/${id}/messages/${typo.id}`, { body: 'Typo' }); await b.waitForTimeout(300); await r.fulfill({ response: res })
  })
  await a.click('.chat-row'); await a.waitForSelector('text=Typo >> visible=true').catch(() => {}); await a.waitForTimeout(300)
  const said = await a.locator('.msg p').allInnerTexts(); ok('new, changed and deleted', String(said) === 'Typoedited,Just in time', said)
})
