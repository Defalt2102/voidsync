/** Downloads are called what the file was called when it was uploaded, in chats and galleries */
import { api, ok, pal, picture, run } from './lib.mjs'

run(async ({ mk }) => {
  const chat = { type: 'chat', w: 420, h: 640 }, a = await mk('mira', [chat, { type: 'gallery', x: 520 }]), b = await mk('zoe', [chat]); await pal(a, b)
  await api(a, 'POST', '/conversations', { type: 'dm', userId: b.uid })
  // What the page asks for. Where the system's language isn't set, Chromium itself drops names with umlauts.
  for (const p of [a, b]) await p.addInitScript(() => { const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.saved = this.download; click.call(this) } })
  const save = async (p, what) => { await p.locator(what).first().click({ button: 'right' }); await Promise.all([p.waitForEvent('download'), p.click('text=Download picture')]); return p.evaluate(() => window.saved) }
  await a.reload(); await a.click('.chat-row'); await a.setInputFiles('.composer input[type=file]', { ...picture(1), name: 'Mond über Köln (2).png' }); await a.waitForSelector('.pending img'); await a.waitForTimeout(500); await a.press('.composer textarea', 'Enter'); await a.waitForSelector('.msg .shared img')
  await b.reload(); await b.click('.chat-row'); await b.waitForSelector('.msg .shared img'); let n = await save(b, '.msg .shared img'); ok('from a chat', n === 'Mond über Köln (2).png', n)
  await a.setInputFiles('.block-gallery input[type=file]', { ...picture(2), name: 'Sketch 04.png' }); await a.waitForSelector('.gallery li img'); await a.waitForTimeout(700); n = await save(a, '.gallery li img'); ok('from a gallery', n === 'Sketch 04.png', n)
})
