// Decorations, effects, frames and name styles: picked beside one's own profile, seen by everyone at once.
import { FLAIR, SLOTS } from '../../shared/flair.ts'
import { api, board, ok, pal, run } from './lib.mjs'

/** Decorations that something around them cuts off. Those scrolled half out of view don't count: only first ones, at the top of their list. */
const cut = p => p.evaluate(() => [...document.querySelectorAll('.deco')].flatMap(d => {
  const r = d.getBoundingClientRect(), far = r.width * .02, out = []
  if (!r.width || r.bottom < 0 || r.top > innerHeight) return []
  for (let e = d.parentElement; e; e = e.parentElement) {
    const s = getComputedStyle(e), b = e.getBoundingClientRect(); if (s.overflowX === 'visible' && s.overflowY === 'visible' && s.clipPath === 'none' && !s.contain.includes('paint')) continue
    const by = [b.left - r.left, r.right - b.right, b.top - r.top, r.bottom - b.bottom].map(n => Math.round(n)); if (by.some(n => n > far)) out.push(`${e.className || e.tagName}: ${by}`)
  }
  return out
}))

await run(async ({ mk, inApp, shot, db }) => {
  const a = await mk('mira'), b = await mk('noel'); await pal(a, b)
  const { id } = await api(a, 'POST', '/conversations', { type: 'dm', userId: b.uid }); await api(a, 'POST', `/conversations/${id}/messages`, { body: 'hello' })
  await inApp(a); await inApp(b); await b.click('.row-btn.dm:has-text("mira")')
  await a.click('.app-user .who, [aria-label*="Change your status"]'); await a.click('text=Your full profile'); await a.click('text=Edit profile')
  await a.waitForTimeout(500)
  const box = async s => a.locator(s).boundingBox(), panel = await box('.flair-picker'), room = await box('.profile-room')
  ok('the panel stands left of the profile, as high as it', panel.x + panel.width < room.x && Math.abs(panel.height - room.height) < 2 && panel.x >= 0, { panel, room })
  const pick = async (tab, kind) => { await a.click(`.flair-picker [role=tab]:has-text("${tab}")`); ok(`${tab}: all of them and none`, await a.locator('.flair-picker [role=radio]').count() === Object.keys(FLAIR[SLOTS[['Picture', 'Effect', 'Frame', 'Name'].indexOf(tab)]]).length + 1); await a.click(`.flair-picker [data-kind=${kind}]`) }
  // Those that are drawn in full, at the size of the profile and of the panel. What goes all around is left out of the measuring: turned, its box is larger than what's drawn.
  for (const kind of ['bloom', 'seraph', 'astrolabe', 'tide']) {
    await pick('Picture', kind); await a.waitForSelector(`.profile-room .d-${kind}`); await b.waitForSelector(`.profile-side .d-${kind}`)
    const far = await a.evaluate(k => { const d = document.querySelector(`.profile-room .d-${k}`), r = d.getBoundingClientRect(); let far = 0; for (const t of [0, 1200, 2400, 3600, 4800]) { for (const m of d.getAnimations({ subtree: true })) m.currentTime = t; for (const e of d.querySelectorAll('path, circle, ellipse')) { const b = e.getBoundingClientRect(); if (b.width < r.width * .9) far = Math.max(far, r.left - b.left, b.right - r.right, r.top - b.top, b.bottom - r.bottom) } } return far / r.width }, kind)
    ok(`${kind} moves and stays within its room`, far < .04 && await a.locator(`.profile-room .d-${kind}`).evaluate(d => d.getAnimations({ subtree: true }).length > 3), far); await shot(a, kind)
  }
  await pick('Picture', 'voidling'); await a.waitForSelector('.profile-room .d-voidling')
  await b.waitForSelector('.profile-side .d-voidling'); ok('others see it without doing anything', true)
  await pick('Effect', 'rift'); await pick('Frame', 'constellation'); await pick('Name', 'nebula')
  await b.waitForSelector('.app-right > .effect'); await b.waitForSelector('.names .nm-nebula'); await b.waitForSelector('.msg .by .nm-nebula'); ok('the name has its style in the chat too', true)
  await a.waitForSelector('.profile-room > .effect[data-now=plays]')
  // Timed in the page: from out here, the start is noticed late when the computer is busy.
  const rested = await a.evaluate(() => new Promise((ok, no) => {
    const e = document.querySelector('.profile-room > .effect'); let from = 0
    setTimeout(() => no(new Error('It never rested and played again.')), 20000)
    new MutationObserver((_, o) => { if (e.dataset.now === 'rests') from ||= performance.now(); else if (from) { o.disconnect(); ok(performance.now() - from) } }).observe(e, { attributes: true, attributeFilter: ['data-now'] })
  })); ok('the effect rests five seconds and plays again', rested > 4500 && rested < 5900, rested)
  ok('the frame sticks out of the window', await a.evaluate(() => { const f = document.querySelector('.profile-room > .pframe').getBoundingClientRect(), w = document.querySelector('.profile-room').getBoundingClientRect(); return f.left < w.left && f.bottom > w.bottom }))
  // The drawn frames go all the way around, and only a little way in.
  await a.click('.flair-picker [role=tab]:has-text("Frame")')
  for (const kind of ['silk', 'ouroboros', 'astrolabe', 'nightbloom']) {
    await a.click(`.flair-picker [data-kind=${kind}]`); await a.waitForSelector(`.profile-room > .fr-${kind} > svg path`)
    const art = await a.evaluate(() => { const room = document.querySelector('.profile-room').getBoundingClientRect(), all = [...document.querySelectorAll('.profile-room > .pframe svg *')].filter(e => e.getBBox && !e.closest('radialGradient')).map(e => e.getBoundingClientRect()).filter(r => r.width || r.height); return [Math.min(...all.map(r => r.left)) - room.left, Math.min(...all.map(r => r.top)) - room.top, room.right - Math.max(...all.map(r => r.right)), room.bottom - Math.max(...all.map(r => r.bottom)), document.querySelectorAll('.profile-room > .pframe path[d*=NaN]').length].map(Math.round) })
    ok(`${kind} surrounds the profile`, art.slice(0, 4).every(n => n < 0 && n > -60) && !art[4], art); await shot(a, kind)
  }
  await a.click('.flair-picker [data-kind=constellation]'); await a.click('.flair-picker [role=tab]:has-text("Name")')
  // The colour picker sends one change after another, only the last counts.
  for (const c of ['#ff0000', '#00ff00', '#12ab34']) await a.locator('.flair-picker input[type=color]').fill(c)
  const kept = () => db().prepare('SELECT flair FROM users WHERE id = ?').get(a.uid).flair
  for (let i = 0; i < 40 && !kept().endsWith('12ab34'); i++) await a.waitForTimeout(50)
  ok('any colour, only for the name', kept() === 'deco:voidling:a06cff,effect:rift:a06cff,frame:constellation:a06cff,name:nebula:12ab34', kept())
  await a.click('text=Use it for everything'); await a.waitForTimeout(600); ok('or for everything', kept().match(/12ab34/g).length === 4, kept())
  await shot(a, 'profile')
  await a.click('.flair-picker [data-kind=none]'); await b.waitForSelector('.names .nm', { state: 'detached' }); ok('and off again', !kept().includes('name:'), kept())
  ok('nonsense is dropped', (await api(a, 'PATCH', '/me', { flair: 'deco:voidling:zzzzzz,frame:nope:112233,effect:warp:112233,x' })).flair === 'effect:warp:112233')
  // Whole wherever they're shown: big, in the card, in chats, lists and on the canvas.
  await api(a, 'PATCH', '/me', { flair: 'deco:horizon:a06cff' }); await a.waitForSelector('.profile-room .d-horizon'); await b.waitForSelector('.profile-side .d-horizon')
  ok('none is cut off in the profile and its panel', !(await cut(a)).length, await cut(a)); await shot(a, 'horizon')
  await a.keyboard.press('Escape'); await a.waitForSelector('.full-profile', { state: 'detached' })
  await b.click('.msg .face-btn'); await b.waitForSelector('.card .d-horizon'); await b.waitForTimeout(500); ok('nor in a chat, beside it and on the card', !(await cut(b)).length, await cut(b)); await shot(b, 'chat')
  await b.keyboard.press('Escape'); await b.click('.row-btn:has-text("Friends")'); await b.waitForSelector('.app-friends .d-horizon'); ok('nor among friends', !(await cut(b)).length, await cut(b)); await shot(b, 'friends')
  await api(b, 'PATCH', '/me', { view: 'canvas' }); await board(b, [{ type: 'chat' }]); await b.waitForSelector('.block-chat .d-horizon'); ok('nor in a block', !(await cut(b)).length, await cut(b)); await shot(b, 'block')
  await b.click('.block-chat .person:has-text("mira")'); await b.waitForSelector('.block-chat .thread .d-horizon'); ok('nor in its chat', !(await cut(b)).length, await cut(b)); await shot(b, 'block-chat')
  // Whoever comes from an older version sees it on themselves, once.
  await api(b, 'PATCH', '/me', { seen: '1.92.2' }); await b.reload(); await b.waitForSelector('.debut .db-card .d-horizon'); await b.waitForTimeout(900)
  ok('the popup shows one’s own name', (await b.textContent('.debut .db-name')) === 'noel'); ok('and nothing is cut off in it', !(await cut(b)).length, await cut(b)); await shot(b, 'popup')
  await b.click('.debut .db-looks button:has-text("Prism")'); await b.click('.debut [aria-label="Colour #3fd8e0"]'); await b.click('text=Wear this look'); await b.waitForSelector('.full-profile .flair-picker')
  const worn = () => db().prepare('SELECT flair, seen_version seen FROM users WHERE id = ?').get(b.uid); for (let i = 0; i < 40 && !worn().flair; i++) await b.waitForTimeout(50)
  ok('one click wears it', worn().flair === 'deco:shards:3fd8e0,effect:warp:3fd8e0,frame:crystal:3fd8e0,name:nebula:3fd8e0', worn())
  await b.reload(); await b.waitForSelector('.block-chat'); await b.waitForTimeout(500); ok('and it doesn’t come back', worn().seen !== '1.92.2' && !await b.locator('.debut, .whats-new[open]').count(), worn())
})
