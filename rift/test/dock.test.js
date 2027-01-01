/** The button arrives without moving Discord, the dock below it, and one block beside Discord. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { pause, until } from '../../desktop/test/drive.js'
import { HOME, seen, setUp, shot } from './rift.test.js'

test('the button, the dock and a block beside Discord', { timeout: 240_000, skip: !process.env.REST }, async () => {
  const { app, button, discord, prof, restart, end } = await setUp({ more: ['--rest=1500'], /* Wide enough that VoidSync has no room beside it on any screen here. */ config: { paneShare: .36 } })
  const homes = async () => (await app.targets()).filter(t => t.type === 'page' && t.url.startsWith(HOME)).map(t => new URL(t.url).search.replace('&beside', '')).sort().join()
  const kept = () => JSON.parse(readFileSync(join(prof, 'voidsync.json'), 'utf8')), wide = () => discord.run(() => innerWidth)
  const ids = (b = button) => b.run(() => [...document.querySelectorAll('nav [data-id]')].map(x => x.dataset.id).join())
  try {
    // Again from the start, with every width Discord has on the way: it never gets narrower for a bar.
    const all = await wide()
    const arrived = n => until(`${n} arrivals`, () => app.said().split('arrives inside').length > n)
    await arrived(1); await pause(1500)
    await button.run(() => { const c = document.querySelector('canvas'); window.played = false; new MutationObserver(() => { if (!c.hidden) window.played = true }).observe(c, { attributes: true }) })
    // The old page is still there for a moment.
    await discord.run(() => { window.old = true; setTimeout(() => location.reload()) })
    await until('the new page', () => discord.run(() => { if (window.old || !document.querySelector('.tree')) return false; window.widths = new Set([innerWidth]); addEventListener('resize', () => widths.add(innerWidth)); return true }))
    await arrived(2)
    // Without animations it's just there.
    if (!await button.run(() => matchMedia('(prefers-reduced-motion: reduce)').matches)) await until('the black hole', () => button.run(() => window.played))
    shot('60-arriving')
    await until('it has arrived', () => button.run(() => !document.body.classList.contains('coming') && innerHeight < 80))
    assert.deepEqual(await discord.run(() => [...widths]), [all]); assert.ok(!app.said().includes('arrives beside'), 'never beside Discord')
    assert.equal(await button.run(() => document.querySelector('nav').hidden), true, 'signed out, there’s no dock')
    assert.match(await discord.run(() => getComputedStyle(document.querySelector('.tree'), '::before').backgroundImage), /svg/)

    await button.click('.main button')
    let page = await app.page(HOME); await until('VoidSync', () => seen(page)); await page.see('[name=username]')
    await page.run(() => localStorage.setItem('voidsync-welcome', 'done'))
    await page.fill('[name=username]', 'docker'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary'); await page.see('.empty')
    const at = (id, type, x, more) => ({ id, type, x, y: 84, w: 300, h: 380, z: 1, config: {}, ...more })
    await page.api('PATCH', '/board', { upsert: [at('memo', 'note', 24, { title: 'Shopping', config: { text: 'milk' } }), at('shows', 'watchlist', 340, { config: { sort: 'popular', kind: 'all' } }), at('notes', 'delivery', 660), at('mat', 'group', 980), at('talk', 'chat', 1300)], remove: [] })
    await page.run(() => { location.reload() }); await page.see('.block-delivery')
    await button.click('.main button')
    await until('the usual ones are in the dock', async () => await ids() === 'notes,shows,talk')
    await until('nothing of VoidSync is left', async () => await homes() === '', 20_000)
    await until('room for them', () => discord.run(() => parseFloat(getComputedStyle(document.querySelector('.tree')).paddingTop) === 52 + 150))
    await pause(600); shot('61-dock')

    // One of them beside Discord: only that block is loaded, and Discord is narrower, not covered.
    await button.click('[data-id=notes]')
    await until('only this block', async () => await homes() === '?widget=notes'); const notes = await app.page('widget=notes'); await notes.see('.block-delivery')
    await until('it’s there', () => seen(notes)); assert.ok(Math.abs(await wide() + await notes.run(() => innerWidth) + 2 - all) <= 1)
    assert.equal(await notes.run(() => !!document.getElementById('rift-edge')), false); assert.equal(await button.run(() => document.querySelector('[data-id=notes]').ariaPressed), 'true')
    await until('the bar above it', async () => (await app.page('bar.html')).run(() => document.body.classList.contains('void')))
    await pause(700); shot('62-beside')

    // Another one takes its place.
    await button.click('[data-id=shows]'); await until('the other block', async () => await homes() === '?widget=shows'); await pause(1500); shot('63-other')

    // A picture out of it can go to Discord.
    const shows = await app.page('widget=shows'), drop = await app.page('drop.html'); assert.equal(await seen(drop), false)
    await shows.run(() => { const d = new DataTransfer(); d.setData('application/x-voidsync-picture', '{}'); document.querySelector('#root article').dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: d })) })
    await until('the zone for it', () => seen(drop)); assert.ok(await drop.run(() => innerWidth) <= await wide() - 72)
    await shows.run(() => { dispatchEvent(new DragEvent('dragend')) }); await until('it’s gone', async () => !await seen(drop))

    // VoidSync would be as narrow as on a phone beside it here, so the block goes back to its board until VoidSync closes.
    await button.click('.main button'); await until('only the whole page', async () => { const all = (await app.targets()).filter(t => t.url.startsWith(HOME)); return all.length === 1 && !all[0].url.includes('widget') })
    page = await app.page(HOME); await until('VoidSync', () => seen(page)); await page.see('.block-watchlist'); assert.ok(await page.run(() => innerWidth) >= all - 340); await pause(2500); shot('64-with-voidsync')
    await button.click('.main button'); await until('only the block again', async () => await homes() === '?widget=shows', 20_000); await pause(1500)

    // What plays goes on out of sight when another takes its place, and comes back as it was.
    const loud = await app.page('widget=shows'); await loud.run(() => { const a = window.tone = new AudioContext(), o = a.createOscillator(); o.connect(a.destination); o.start() })
    await until('its dot', () => button.run(() => document.querySelector('[data-id=shows]').classList.contains('plays')))
    await button.click('[data-id=notes]'); await until('both are loaded', async () => await homes() === '?widget=notes,?widget=shows'); assert.equal(await seen(loud), false)
    await button.click('[data-id=shows]'); await until('the one that plays', async () => await homes() === '?widget=shows' && seen(loud)); assert.equal(await loud.run(() => window.tone.state), 'running'); await loud.run(() => window.tone.close())

    // Choosing.
    await button.click('nav .more'); const choice = await app.page('dock.html'); await choice.see('li button')
    assert.deepEqual(await choice.run(() => [...document.querySelectorAll('li b')].map(b => b.textContent)), ['Anime Watchlist', 'Chat', 'Note Delivery', 'Shopping'])
    await pause(500); shot('65-choosing')
    await choice.click('[data-id=talk]'); await choice.click('[data-id=memo]'); await until('the new ones', async () => await ids() === 'notes,shows,memo'); assert.deepEqual(kept().dock, ['notes', 'shows', 'memo'])
    await choice.run(() => { setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))) })
    await until('it closes', async () => !(await app.targets()).some(t => t.url.includes('pages/dock.html')))

    // Its own X puts it away.
    await loud.run(() => { setTimeout(() => document.querySelector('[aria-label="Back onto the board"]').click()) })
    await until('Discord has all of it', async () => await homes() === '' && await wide() === all); assert.equal(kept().pane, '')

    // What was pinned comes back with the program.
    await button.click('[data-id=memo]'); await until('the note', async () => await homes() === '?widget=memo'); await pause(1500)
    const next = await restart(); await until('the note again', async () => (await next.app.targets()).some(t => t.url.includes('widget=memo')), 30_000)
    assert.equal(await ids(next.button), 'notes,shows,memo'); await pause(2500); shot('66-again')
  } catch (e) { shot('failed-dock'); console.error(app.said().slice(-3000)); throw e } finally { console.log(app.said().split('\n').filter(l => /^RIFT/.test(l)).slice(0, 20).join('\n')); await end() }
})
