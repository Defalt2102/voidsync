/** A group's Media page: loading older ones, live changes, large view, going to a message, in both modes */
import { api, ok, pal, run } from './lib.mjs'

run(async ({ mk, inApp, db, shot }) => {
  const a = await mk('mira', [{ type: 'chat', w: 420, h: 640 }, { type: 'gallery', x: 520 }]), b = await mk('zoe'); await pal(a, b);
  const g = (await api(a, 'POST', '/conversations', { type: 'group', name: 'ALPHA Testers', members: [b.uid] })).id
  const base = db()
  const put = p => p.evaluate(async ([g, n]) => { const one = async i => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'), f = x.createLinearGradient(0, 0, 400, 300); f.addColorStop(0, `hsl(${i * 47} 70% 55%)`); f.addColorStop(1, `hsl(${i * 47 + 90} 70% 25%)`); x.fillStyle = f; x.fillRect(0, 0, 400, 300); const bl = await new Promise(r => c.toBlob(r)); return (await (await fetch(`/api/conversations/${g}/files?w=400&h=300`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: bl })).json()).id }
    const send = attachment => fetch(`/api/conversations/${g}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ attachment }) }).then(r => r.json())
    for (let i = 0; i < n; i++) { if (i === 2) await send({ stack: [{ file: await one(i) }, { file: await one(i + 20), explicit: true }] }); else await send({ file: await one(i) }) } }, [g, 7])
  await put(b); await put(a); 
  // Lots of older ones, over several pages and a month back.
  const row = base.prepare("SELECT * FROM messages WHERE attachment LIKE '%image%' LIMIT 1").get()
  base.exec('UPDATE messages SET id = id + 1000'); for (let i = 1; i <= 95; i++) base.prepare('INSERT INTO messages (id, conversation_id, user_id, body, attachment, created) VALUES (?, ?, ?, ?, ?, ?)').run(i, g, b.uid, i % 2 ? '' : 'words', i % 2 ? row.attachment : null, Date.now() - 40 * 864e5 + i * 1000)
  await a.reload(); await a.waitForSelector('.chat'); await a.click('.chat-row >> text=ALPHA'); await a.waitForSelector('.to-media'); await a.waitForTimeout(500);
  await a.click('.to-media'); await a.waitForSelector('.shared-media .piece img'); await a.waitForTimeout(600);
  const n = () => a.locator('.shared-media .one').count(), months = () => a.locator('.shared-media h4').allInnerTexts()
  ok('on the canvas', await n() > 0); await shot(a, 'canvas')
  // A watchroom brings its own styles for a chat. The one here has to stay as tall as its block.
  const full = () => a.evaluate(() => { const t = document.querySelector('.block-chat .thread').getBoundingClientRect(), h = e => document.querySelector('.block-chat ' + e)?.getBoundingClientRect(); return Math.abs(t.bottom - (h('.shared-media') ?? h('.foot')).bottom) < 2 })
  const room = await api(a, 'POST', '/rooms', { name: 'Cinema' }); await api(a, 'PATCH', '/board', { upsert: [{ id: 'r', type: 'room', x: 1040, y: 80, w: 380, h: 600, z: 9, config: { room: room.id } }], remove: [] }); await a.reload(); await a.waitForSelector('.block-room .room'); await a.waitForSelector('.block-chat .to-media, .chat-row'); if (!await a.locator('.block-chat .to-media').count()) await a.click('.chat-row >> text=ALPHA')
  await a.waitForSelector('.to-media'); await a.waitForTimeout(500); ok('chat fills its block beside a watchroom', await full()); await a.click('.to-media'); await a.waitForSelector('.shared-media .piece img'); ok('and so does its Media page', await full()); await shot(a, 'beside'); await inApp(a); await a.click('.app-rail button:has(.group-face)'); await a.waitForSelector('.to-media'); await a.waitForTimeout(500); await a.click('.to-media'); await a.waitForSelector('.shared-media .piece img'); await a.waitForTimeout(500)
  await a.locator('.shared-media .one').nth(2).hover(); await a.waitForTimeout(300); await shot(a, 'app');
  ok('covered', await a.locator('.shared-media .covered').count() === 1); const before = await n()
  for (let i = 0; i < 12; i++) { await a.evaluate(() => { const e = document.querySelector('.shared-media .scroll'); e.scrollTop = e.scrollHeight }); await a.waitForTimeout(120) } ok('all of them', await n() === 16 + 48, [before, await n(), await months()]); ok('two months', (await months()).length === 2, await months())
  const id = await b.evaluate(async g => { const m = (await (await fetch(`/api/conversations/${g}/find?what=pictures`)).json()).find(m => m.attachment.kind === 'image'); return m.id }, g)
  await put(b); await a.waitForTimeout(500); ok('new ones live', await n() === 64 + 8, await n()); await api(a, 'DELETE', `/conversations/${g}/messages/${id}`); await a.waitForTimeout(300); ok('deleted ones go', await n() === 71, await n())
  await a.evaluate(() => { document.querySelector('.shared-media .scroll').scrollTop = 0 }); await a.locator('.shared-media .piece:not(.covered) .open').first().click(); await a.waitForSelector('dialog[open] img'); ok('opens large', true); await a.keyboard.press('Escape'); await a.waitForTimeout(400); ok('page is still there', await a.locator('.shared-media').count() === 1)
  await a.click('.shared-media >> text=Videos'); await a.waitForSelector('text=No videos yet.'); await a.click('.shared-media >> text=Pictures'); await a.waitForSelector('.shared-media .piece img')
  const last = a.locator('.shared-media .one').last(); await last.scrollIntoViewIfNeeded(); await last.hover(); await last.locator('.by-whom').click(); await a.waitForSelector('.msg.found'); ok('goes to an old message', await a.locator('.shared-media').count() === 0)
  await a.click('.to-media'); await a.waitForSelector('.shared-media .piece img'); await a.locator('.shared-media .one').first().click({ button: 'right' }); ok('menu', await a.locator('text=Go to message').count() === 1); await a.keyboard.press('Escape'); await a.click('.app-side >> text=Chat'); await a.waitForTimeout(200); ok('Chat leads back', await a.locator('.shared-media').count() === 0);
})
