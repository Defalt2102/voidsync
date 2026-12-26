/**
 * Takes the pictures of VoidSync that new people choose between (web/public/looks/*.webp), from a real one with demo data.
 * Run it after bigger changes to how things look: npm run build && node scripts/looks.mjs
 * Needs Playwright and ImageMagick or Python with Pillow, neither of which is part of the project.
 */
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { chromium } = createRequire(import.meta.url)('playwright')
const PORT = 3580, URL = `http://localhost:${PORT}`, out = new globalThis.URL('../web/public/looks/', import.meta.url).pathname, tmp = mkdtempSync(join(tmpdir(), 'looks-'))
mkdirSync(out, { recursive: true })
const server = spawn('node', ['server/index.ts'], { env: { ...process.env, PORT, DATA_DIR: join(tmp, 'data'), DEMO: '1' }, stdio: 'ignore' })
const api = (p, method, path, body) => p.evaluate(([m, u, b]) => fetch('/api' + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) }).then(async r => { const t = await r.text(); if (!r.ok) throw new Error(`${m} ${u}: ${t}`); return t && JSON.parse(t) }), [method, path, body])
const art = (p, tag) => p.evaluate(async t => (await (await fetch('/api/feed/danbooru?q=' + encodeURIComponent(JSON.stringify([t])))).json()).items, tag)
const face = (p, n) => p.evaluate(async n => { const { items } = await (await fetch('/api/feed/danbooru?q=' + encodeURIComponent(JSON.stringify(['face'])))).json(), i = new Image(); i.src = items[n].thumb; await i.decode()
  const c = document.createElement('canvas'), s = Math.min(i.naturalWidth || 400, i.naturalHeight || 400); c.width = c.height = 256; c.getContext('2d').drawImage(i, 0, 0, s, s, 0, 0, 256, 256)
  const b = await new Promise(r => c.toBlob(r, 'image/png')), res = await fetch('/api/me/avatar', { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: b }); if (!res.ok) throw new Error(await res.text()) }, n)

try {
  for (let i = 0; i < 60; i++) { try { await fetch(URL); break } catch { await new Promise(r => setTimeout(r, 100)) } }
  const browser = await chromium.launch()
  const person = async (name, hue, bio, status) => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 }), p = await c.newPage()
    await c.addInitScript(() => { localStorage.setItem('voidsync-welcome', 'done'); localStorage.setItem('voidsync-guide-later', '9999999999999') })
    await p.goto(URL); await p.fill('[name=username]', name.toLowerCase()); await p.fill('[name=password]', 'correct horse'); await p.click('.auth-card .primary'); await p.waitForSelector('.empty')
    p.uid = (await api(p, 'GET', '/me')).id; await api(p, 'PATCH', '/me', { displayName: name, hue, bio, status }); return p
  }
  const [mira, jonas, leonie, sam] = await Promise.all([person('Mira', 285, 'Paints planets, collects teapots.', ''), person('Jonas', 210, 'Tea, trains and long books.', 'Reading'), person('Leonie', 330, '', 'Drawing'), person('Sam', 150, '', '')])
  await Promise.all([[mira, 2], [jonas, 5], [leonie, 8], [sam, 11]].map(([p, n]) => face(p, n)))
  for (const p of [jonas, leonie, sam]) { await api(mira, 'POST', '/friends', { username: (await api(p, 'GET', '/me')).username }); await api(p, 'POST', `/friends/${mira.uid}/accept`) }
  const group = await api(mira, 'POST', '/conversations', { type: 'group', name: 'Movie night', members: [jonas.uid, leonie.uid, sam.uid] })
  await api(mira, 'POST', '/conversations', { type: 'group', name: 'Study group', members: [jonas.uid] })
  const dm = await api(mira, 'POST', '/conversations', { type: 'dm', members: [jonas.uid], userId: jonas.uid }); await api(mira, 'POST', '/conversations', { type: 'dm', members: [leonie.uid], userId: leonie.uid })
  const say = (p, chat, body) => api(p, 'POST', `/conversations/${chat.id}/messages`, { body })
  for (const [p, t] of [[mira, 'Are we still on for Friday?'], [jonas, 'Yes! I made a list 📝'], [jonas, 'Three films, one short, and a break for pizza'], [leonie, 'I’m in 🍕'], [sam, 'Same. Can we start with the short one?'], [mira, 'Good idea. The list is right next to the chat, add what you want to see'], [leonie, 'Done! Added two'], [sam, 'See you Friday 🌙']]) await say(p, group, t)
  for (const [p, t] of [[jonas, 'Your new planet looks great!'], [mira, 'Thank you! Took me all weekend 😅']]) await say(p, dm, t)
  const arts = await art(mira, 'star'); for (const a of arts.slice(0, 14)) await api(mira, 'PUT', '/saves', a)
  const theirs = await art(jonas, 'moon'); for (const a of theirs.slice(0, 4)) await api(jonas, 'PUT', '/saves', a)
  await api(jonas, 'PUT', '/me/widgets', { widgets: [{ id: 'w-art', kind: 'art', title: 'Favourite artworks', arts: theirs.slice(0, 4) }, { id: 'w-watching', kind: 'watching' }, { id: 'w-text', kind: 'text', title: 'Say hi', text: 'Always happy about book tips. I answer in the evening.' }] })
  for (const [id, title, total, episode] of [[1, 'Voyage of the Quiet Star', 12, 5], [2, 'Lanterns of Harbour Street', 24, 17]]) for (const p of [mira, jonas]) await api(p, 'PUT', `/watchlist/${id}`, { title, cover: arts[id].thumb.startsWith('http') ? arts[id].thumb : '', total, state: 'watching', episode })
  const list = await api(mira, 'POST', '/lists', { name: 'Weekend' }); for (const [i, text] of ['Water the plants', 'Bake bread', 'Finish the drawing', 'Call grandma'].entries()) { await api(mira, 'POST', `/lists/${list.id}/items`, { id: `item-${i}-abc`, text, pos: i }); if (i < 2) await api(mira, 'PATCH', `/lists/${list.id}/items/item-${i}-abc`, { done: true }) }
  const day = await api(mira, 'POST', '/countdowns', { name: 'Trip to the sea' }); await api(mira, 'PUT', `/countdowns/${day.id}/when`, { at: Date.now() + 23.4 * 864e5, yearly: false })
  const seat = (id, type, x, y, w, h, config) => ({ id, type, x, y, w, h, z: 1, config })
  await api(mira, 'PATCH', '/board', { remove: [], upsert: [
    seat('art', 'danbooru', 24, 84, 504, 576, { mode: 'tags', tags: ['planet'], hide: [], size: 'm' }), seat('note', 'note', 552, 84, 408, 264, { text: '# Ideas\n\n- Paint the **ringed planet** again, larger\n- Teapots for the shelf\n- Films for Friday' }), seat('list', 'checklist', 552, 372, 408, 288, { list: list.id }),
    seat('day', 'countdown', 984, 84, 432, 264, { id: day.id, countdown: day.id }), seat('saved', 'saved', 984, 372, 432, 288, { size: 's' }),
    seat('wall', 'danbooru', 2024, 84, 384, 600, { mode: 'tags', tags: ['moon'], hide: [], size: 'm' }), seat('chat', 'chat', 2432, 84, 576, 600, {}), seat('gal', 'saved', 3032, 84, 384, 600, { size: 'm' }) ] })
  const shot = async (p, name) => { await p.addStyleTag({ content: '.bar .tag, .brand em { visibility: hidden } .app-tags { display: none } .toasts { display: none }' }); await p.mouse.move(720, 899); await p.waitForTimeout(1300); const f = join(tmp, name + '.png'); await p.screenshot({ path: f }); execFileSync('python3', ['-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").resize((1600, 1000), Image.LANCZOS).save(sys.argv[2], quality=80, method=6)', f, join(out, name + '.webp')]) }
  const p = mira; p.setDefaultTimeout(8000)
  await p.reload(); await p.waitForSelector('.block'); await p.waitForTimeout(600); await shot(p, 'canvas')
  await p.evaluate(() => {}); await p.keyboard.press('Control+k'); await p.keyboard.type('Chat'); await p.waitForTimeout(400); await p.keyboard.press('Enter'); await p.waitForTimeout(900); await p.click('.block-chat >> text=Movie night'); await p.keyboard.press('Escape'); await shot(p, 'canvas-chat')
  await api(p, 'PATCH', '/me', { view: 'app' }); await p.waitForSelector('.app-mode'); await p.click('.app-side >> text=Danbooru'); await shot(p, 'app-block')
  await p.click('.app-rail [aria-label^="Movie night"]'); await p.waitForSelector('.thread.flat')
  const board = await api(p, 'POST', `/conversations/${group.id}/board`), films = await api(p, 'POST', '/lists', { name: 'Films' })
  await api(p, 'PATCH', `/desks/${board.id}/blocks`, { change: [], remove: [], add: [seat('g1', 'room', 0, 0, 900, 600, { room: null }), seat('g2', 'radio', 960, 0, 456, 528, { room: null }), seat('g3', 'checklist', 0, 700, 336, 432, { list: films.id }), seat('g4', 'gallery', 400, 700, 456, 432, {})] })
  await p.waitForSelector('.app-side >> text=Watchroom'); await shot(p, 'app-group')
  await p.click('.app-rail .home'); await p.click('.app-side .dm >> text=Jonas'); await p.click('.app-right footer .btn'); await p.waitForSelector('.full-profile .arts img'); await shot(p, 'app-profile')
  await browser.close(); console.log('Done:', out)
} finally { server.kill() }
