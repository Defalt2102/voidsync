/** The button “Join” on a card of “/watch” in Discord: the link leads into the watchroom, also after signing in. */
import { api, board, ok, run } from './lib.mjs'

await run(async ({ mk, B, shot }) => {
  const a = await mk('mira'), b = await mk('theo')
  const room = await api(a, 'POST', '/rooms', { name: 'movies on Discord' }); await board(b, [{ type: 'checklist' }])
  await b.goto(`${B}/?go=room:${room.code}`); await b.waitForSelector('.block-room .link-bar')
  ok('it opens the watchroom, with a block for it', await b.locator('.block-room .name').inputValue() === 'movies on Discord' && await b.locator('.block-room').count() === 1)
  ok('and leaves the address as it was', !b.url().includes('go='), b.url())
  await b.goto(`${B}/?go=room:${room.code}`); await b.waitForSelector('.block-room .link-bar'); await b.waitForTimeout(800); await shot(b, 'joined')
  ok('a second time it goes to the same block', await b.locator('.block-room').count() === 1)
  await b.goto(`${B}/?go=room:AAAA-AAAA`); await b.waitForSelector('text=No watchroom has this code'); ok('a wrong code says so', true)
  // Titles come from the player, and everyone gets them.
  await api(a, 'POST', `/rooms/${room.id}/videos`, { url: 'https://example.org/moon.mp4', later: false }); await b.waitForSelector('.block-room .wr-now')
  const { video } = (await api(a, 'GET', '/rooms'))[0].state; await api(a, 'PATCH', `/rooms/${room.id}/videos/${video.id}`, { title: 'The moon' })
  await b.waitForSelector('.block-room .wr-now b:has-text("The moon")'); ok('a title one browser found shows for all', true)
  const again = await b.context().newPage(); await again.context().clearCookies()
  await again.goto(`${B}/?go=room:${room.code}`); await again.click('text=Sign in').catch(() => {}); await again.fill('[name=username]', 'theo'); await again.fill('[name=password]', 'correct horse'); await again.click('.auth-card .primary')
  await again.waitForSelector('.block-room .link-bar'); ok('signing in first leads there too', true)
})
