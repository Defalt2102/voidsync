/** A file dropped into a watchroom, the order of what's up next and of a playlist, answers in the room's chat, and a search that stays */
import { api, ART, board, ok, pal, run } from './lib.mjs'

/** Two minutes of nothing, as a WAV file, so that none ends during the check. */
const song = () => { const n = 960000, b = Buffer.alloc(44 + n); b.write('RIFF'); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); b.fill(128, 44); return b }
const film = p => p.evaluate(async () => {
  const c = Object.assign(document.createElement('canvas'), { width: 160, height: 90 }), g = c.getContext('2d'), rec = new MediaRecorder(c.captureStream(20), { mimeType: 'video/webm' }), parts = []
  rec.ondataavailable = e => parts.push(e.data); const done = new Promise(r => { rec.onstop = r }), t = setInterval(() => { g.fillStyle = `hsl(${Date.now() / 5 % 360} 60% 50%)`; g.fillRect(0, 0, 160, 90) }, 40)
  rec.start(); await new Promise(r => setTimeout(r, 900)); rec.stop(); await done; clearInterval(t)
  return [...new Uint8Array(await new Blob(parts).arrayBuffer())]
}).then(Buffer.from)

await run(async ({ mk, shot }) => {
  const [a, b] = await Promise.all([mk('mira'), mk('zoe')]); await pal(a, b)
  const room = await api(a, 'POST', '/rooms', { name: 'Movie night' }), radio = await api(a, 'POST', '/rooms', { name: 'Tunes', radio: true }); await api(b, 'POST', '/rooms/join', { code: room.code })
  await Promise.all([board(a, [{ type: 'room', w: 900, h: 780, config: { room: room.id } }, { type: 'radio', x: 940, w: 420, h: 700, config: { room: radio.id } }]), board(b, [{ type: 'room', w: 900, h: 780, config: { room: room.id } }, { ...ART, x: 940, w: 460, h: 600 }])])
  await Promise.all([a.waitForSelector('.link-bar'), b.waitForSelector('.link-bar')])
  // Dropped on the picture: over the whole room, "drop it here" appears first.
  const bytes = (await film(a)).toString('base64')
  await a.evaluate(b64 => {
    const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'My_film.webm', { type: 'video/webm' })); window.dropped = d
    document.querySelector('.picture').dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer: d }))
  }, bytes)
  await a.waitForSelector('.land'); await a.evaluate(() => document.querySelector('.land').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.dropped })))
  await b.waitForSelector('.picture video'); await b.waitForFunction(() => document.querySelector('.picture video').readyState > 1)
  ok('the file plays for the other one', await b.locator('.wr-now b').textContent() === 'My film', await b.locator('.wr-now').textContent())
  await a.setInputFiles('.link-bar input[type=file]', { name: 'Long.wav', mimeType: 'audio/wav', buffer: song() }); await b.waitForFunction(() => document.querySelector('.wr-now b').textContent === 'Long'); ok('what’s next starts once it’s over', true)
  await a.setInputFiles('.link-bar input[type=file]', ['One', 'Two', 'Three'].map(n => ({ name: `${n}.wav`, mimeType: 'audio/wav', buffer: song() })))
  await b.waitForFunction(() => document.querySelectorAll('.next-up li').length === 3); await a.waitForTimeout(300)
  await a.setInputFiles('.link-bar input[type=file]', { name: 'letter.txt', mimeType: 'text/plain', buffer: Buffer.from('Hello') }); ok('something else is refused', /isn’t a video or sound file/.test(await a.locator('.wr-media > .error').textContent()))
  // The order, by hand and from the menu.
  const next = p => p.locator('.next-up li b').allTextContents(); ok('they wait in the order they were chosen', (await next(b)).join() === 'One,Two,Three', await next(b))
  const cards = a.locator('.next-up li'); await cards.nth(2).dragTo(cards.nth(0), { targetPosition: { x: 8, y: 20 } }); await b.waitForTimeout(500); ok('dragging changes it for everyone', (await next(b)).join() === 'Three,One,Two', await next(b))
  await b.locator('.next-up li').nth(0).click({ button: 'right' }); await b.click('.menu >> text=Move down'); await b.waitForTimeout(500); ok('so does the menu', (await next(a)).join() === 'One,Three,Two', await next(a))
  await a.click('.up-next header >> text=Clear'); await a.click('.toast >> text=Undo'); await b.waitForTimeout(500); ok('emptying the list can be undone, files included', (await next(b)).join() === 'One,Three,Two', await next(b))
  const other = await api(b, 'POST', '/rooms', { name: 'Elsewhere' }), url = (await api(a, 'GET', '/rooms')).find(r => r.id === room.id).queue[0].url; ok('another room can’t take them', !!(await api(b, 'POST', `/rooms/${other.id}/list`, { videos: [{ url }], later: true })).error)
  // Answers in the chat.
  for (const p of [a, b]) if (!await p.locator('.talk').count()) await p.click('.chat-room')
  await a.fill('.talk textarea', 'What a start'); await a.keyboard.press('Enter'); await b.waitForSelector('.wr-note'); await b.hover('.wr-note'); await b.click('.wr-note [aria-label=Reply]'); await b.waitForSelector('.talk .replying'); await b.keyboard.type('Right?'); await b.keyboard.press('Enter')
  await a.waitForSelector('.wr-note .quote'); ok('an answer shows what it’s about', /You\s*What a start/.test(await a.locator('.wr-note .quote').textContent()), await a.locator('.wr-note .quote').textContent()); await a.waitForTimeout(400); await a.hover('.next-up li'); await shot(a, 'room')
  await a.click('.wr-note:not(:has(.quote))', { button: 'right' }); await a.click('.menu >> text=Delete message'); await a.waitForTimeout(300); await b.reload(); await b.waitForSelector('.wr-note, .chat-room'); if (!await b.locator('.talk').count()) await b.click('.chat-room'); await b.waitForSelector('.wr-note'); ok('it stays when that message is gone', await b.locator('.wr-note').count() === 1 && !await b.locator('.wr-note .quote').count())
  // A playlist.
  await a.setInputFiles('.radio input[type=file]', ['Uno', 'Dos', 'Tres'].map(n => ({ name: `${n}.wav`, mimeType: 'audio/wav', buffer: song() }))); await a.waitForFunction(() => document.querySelectorAll('.songs li').length === 3); await a.waitForTimeout(400)
  const songs = a.locator('.radio .songs li'); await songs.nth(0).dragTo(songs.nth(2), { targetPosition: { x: 120, y: 27 } }); await a.waitForTimeout(500); const list = (await a.locator('.radio .songs li b').allTextContents()).join(); ok('the playlist can be put in order', list === 'Dos,Tres,Uno', list); await songs.nth(1).hover(); ok('its rows are single lines', (await a.locator('.radio .songs li > button').first().boundingBox()).width > 250 && (await songs.first().boundingBox()).height < 48); await shot(a, 'radio')
  // The search.
  const field = b.locator('.tag-search input'), tags = async () => { await b.waitForTimeout(500); return (await api(b, 'GET', '/board')).find(x => x.id === 'b1').config.tags.join() }
  await field.fill('moon'); await b.keyboard.press('Enter'); ok('a search stays in its field', await tags() === 'star,moon' && await field.inputValue() === 'moon', await tags())
  await b.keyboard.press('End'); await b.keyboard.type('light'); await b.keyboard.press('Enter'); ok('changing it changes the tag', await tags() === 'star,moonlight', await tags())
  await b.keyboard.type('sky'); await b.keyboard.press('Enter'); ok('typing over it adds another', await tags() === 'star,moonlight,sky', await tags()); await shot(b, 'search')
  await b.click('.tag-search .clear'); ok('it can be emptied', await field.inputValue() === '' && await tags() === 'star,moonlight,sky')
})
