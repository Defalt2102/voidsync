/** Birthdays entered by hand: adding, changing, removing, live in another tab. And how names from Discord look in a chat */
import { api, ok, pal, run } from './lib.mjs'

run(async ({ mk, db, shot }) => {
  const a = await mk('mira', [{ type: 'birthdays', w: 360, h: 640 }, { type: 'chat', x: 420, w: 420, h: 640 }]), b = await mk('zoe', [{ type: 'birthdays' }]); await pal(a, b)
  const tab = await a.context().newPage(); await tab.goto(a.url()); await tab.waitForSelector('.birthdays .add-one')
  const names = p => p.locator('.birthdays article b').allInnerTexts(), add = async (name, m, d) => { await a.click('.add-one'); await a.fill('.entry input', name); await a.selectOption('.entry [aria-label=Month]', String(m)); await a.selectOption('.entry [aria-label=Day]', String(d)); await a.click('.entry >> text=Save'); await a.waitForSelector('.entry', { state: 'detached' }) }
  const at = n => { const x = new Date(Date.now() + n * 86400000); return [x.getMonth() + 1, x.getDate()] }
  await add('Grandma', ...at(20)); await add('Uncle Ben', ...at(5)); await tab.waitForFunction(() => document.querySelectorAll('.birthdays article').length === 2)
  ok('next one first, live in another tab', String(await names(tab)) === 'Uncle Ben,Grandma', await names(tab)); ok('nobody else sees them', (await api(b, 'GET', '/birthdays')).length === 0)
  await a.click('[aria-label="Edit Grandma"]'); await shot(a, 'edit'); await a.fill('.entry input', 'Granny'); await a.keyboard.press('Enter'); await a.waitForSelector('text=Granny'); ok('changed', String(await names(a)) === 'Uncle Ben,Granny', await names(a))
  await a.click('[aria-label="Edit Uncle Ben"]'); await a.click('.entry >> text=Remove'); await a.waitForFunction(() => document.querySelectorAll('.birthdays article').length === 1 && !document.querySelector('.entry')); ok('removed', String(await names(a)) === 'Granny')
  await add('Someone today', ...at(0)); await a.waitForSelector('.party >> text=Someone today'); ok('celebrates today', await a.locator('.party button').count() === 1); await a.click('.party button'); await a.waitForSelector('.entry >> text=Remove'); await a.click('.entry >> text=Cancel')
  // Written on Discord: by someone without an account here, and by Zoe with hers.
  const { id } = await api(a, 'POST', '/conversations', { type: 'group', name: 'Night owls', members: [b.uid] }); const base = db()
  base.prepare("INSERT INTO users (username, display_name, hue, pass, created) VALUES (':discord', 'Discord', 275, '', 0)").run()
  const other = base.prepare("SELECT id FROM users WHERE username = ':discord'").get().id, put = base.prepare('INSERT INTO messages (conversation_id, user_id, body, created, outside) VALUES (?, ?, ?, ?, ?)')
  put.run(id, other, 'Hi from over there', Date.now() - 5000, JSON.stringify({ name: 'Nova', avatar: null })); put.run(id, b.uid, 'Me too', Date.now() - 4000, JSON.stringify({ name: 'zoe on her phone', avatar: null })); put.run(id, a.uid, 'And me', Date.now() - 3000, JSON.stringify({ name: 'Mira!', avatar: null }))
  await a.reload(); await a.click('.chat-row >> text=Night owls'); await a.waitForSelector('.msg'); const by = await a.locator('.msg .by b').allInnerTexts()
  ok('names from Discord', String(by) === 'Discord - Nova,Discord - zoe on her phone,Discord - Mira!', by); await shot(a, 'both')
  // What a reply answers: in full where the group is linked, in one line elsewhere.
  const first = base.prepare("SELECT id FROM messages WHERE body = 'Hi from over there'").get().id; base.prepare('UPDATE messages SET body = ? WHERE id = ?').run('A long one that goes on and on. '.repeat(12), first)
  await api(b, 'POST', `/conversations/${id}/messages`, { body: 'So true', replyTo: first }); const tall = async () => { await a.reload(); await a.waitForSelector('.chat-row, .quote'); if (!await a.locator('.quote').count()) await a.click('.chat-row >> text=Night owls'); await a.waitForSelector('.quote span'); return (await a.locator('.quote span').boundingBox()).height }
  const one = await tall(); base.prepare("INSERT INTO discord_links VALUES (?, '1', 'general', '2', 'Void', '3', 'x', 0, NULL, NULL)").run(id); const all = await tall(); ok('replies in linked groups show all of it', one < 25 && all > 80, [one, all]); await shot(a, 'reply')
})
