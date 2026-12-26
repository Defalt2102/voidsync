/** The dev suite: changing elements, values, names, rules, export, undo */
import { readFileSync } from 'node:fs'
import { api, ART, ok, run } from './lib.mjs'

run(async ({ mk, db, B }) => {
  const base = db()
  const a = await mk('mira', [ART, { type: 'note', x: 520, config: { text: 'Following' } }]), b = await mk('jonas')
  const bad = []; a.on('pageerror', e => bad.push(e.message)); a.on('console', m => m.type() === 'error' && bad.push(m.text()))
  base.exec("UPDATE users SET admin = 1 WHERE username = 'mira'"); await a.reload(); await a.waitForSelector('.block')
  await a.click('[aria-label=Admin]'); await a.waitForTimeout(400); await a.click('text=Open the dev suite'); await a.waitForSelector('aside.devsuite')
  const D = a.locator('aside.devsuite'), css = (s, p) => a.evaluate(([s, p]) => getComputedStyle(document.querySelector(s))[p], [s, p])
  await D.locator('text=Pick something').first().click(); await a.hover('.bar button:has-text("Following")'); await a.waitForTimeout(80); await a.click('.bar button:has-text("Following")')
  ok('click swallowed', await a.locator('.side').count() === 0)
  const sel = '.bar button:nth-of-type(2)'
  await D.locator('.ds-field select').first().selectOption({ index: (await D.locator('.ds-field select').first().locator('option').count()) - 1 })
  await D.locator('[aria-label="Background: Accent"]').click(); await D.locator('textarea').first().fill('Liked'); await D.locator('summary:text-is("Edge")').click(); await D.locator('input[type=number][aria-label="Corners"]').fill('3'); await a.waitForTimeout(150)
  const look = () => a.evaluate(() => { const b = [...document.querySelectorAll('.bar button')].find(b => /Liked|Following/.test(b.textContent)), s = getComputedStyle(b); return { t: b.textContent, r: s.borderTopLeftRadius, bg: s.backgroundColor } }); let l = await look(); ok('changed live', l.t === 'Liked' && l.r === '3px' && l.bg !== 'rgba(0, 0, 0, 0)', l); ok('own words stay', (await a.locator('.notepad').innerText()).includes('Following'))
 
  await D.locator('text=Show the original').click(); l = await look(); ok('original', l.t === 'Following' && l.r !== '3px', l); await D.locator('text=Show my changes').click()
  // drag to resize
  const g = await a.locator('.devsuite-frame .se').boundingBox(); await a.mouse.move(g.x + 5, g.y + 5); await a.mouse.down(); await a.mouse.move(g.x + 65, g.y + 5, { steps: 5 }); await a.mouse.up(); ok('resized', (await a.evaluate(() => (x => x.width && x.height)(JSON.parse(localStorage['voidsync-suite'])[0].set))), await a.evaluate(() => localStorage['voidsync-suite']))
  // values
  await D.locator('nav >> text=Values').click(); await D.locator('input[type=number][aria-label="Space between pictures"]').fill('30'); await a.waitForTimeout(700); ok('wall gap', await a.evaluate(() => { const x = [...document.querySelectorAll('.wall .tile')].map(t => +/translate\((\d+)/.exec(t.style.transform)[1]); return Math.min(...x) === 30 }))
 
  // blocks
  await D.locator('nav >> text=Blocks').click(); await D.locator('.ds-page select').first().selectOption('note'); await D.locator('.ds-page input').first().fill('Scribble'); await a.waitForTimeout(200); ok('block name', (await a.locator('.block-note h2').innerText()) === 'Scribble')
  // rules: key + click + button
  await D.locator('nav >> text=Rules').click(); await D.locator('.ds-pick select').first().selectOption('key'); await D.locator('[aria-label=Keys]').click(); await a.keyboard.press('Alt+KeyJ'); await D.locator('.ds-pick select').nth(1).selectOption('say'); await D.locator('.ds-field input').fill('Hello void'); await D.locator('text=Add the rule').click(); await a.locator('.block-note .block-head').click(); await a.keyboard.press('Alt+KeyJ'); await a.waitForSelector('.toast:has-text("Hello void")'); ok('key rule', true)
  await D.locator('text=A new button').click(); await D.locator('.ds-page .btn.wide').first().click(); await a.locator('.block-note .block-head').click({ position: { x: 200, y: 8 } }); await D.locator('.ds-field input').first().fill('To the radio'); await D.locator('.ds-pick select').first().selectOption('search'); await D.locator('text=Add the button').click(); await a.waitForSelector('[data-dev-add]'); await a.click('[data-dev-add]'); await a.waitForSelector('dialog.quick[open], dialog.quick:popover-open'); ok('new button', true); ok('suite usable over a dialog', await D.isVisible()); await a.waitForTimeout(200); await D.locator('nav >> text=Changes').click(); await a.keyboard.press('Escape'); await a.waitForTimeout(150); if (await a.locator('dialog.quick:popover-open').count()) { await a.evaluate(() => 0); await a.mouse.click(300, 850) }
  await D.locator('textarea').first().fill('Show how many are waiting'); await D.locator('text=Add the wish').click()
  const [dl] = await Promise.all([a.waitForEvent('download'), D.locator('text=Export').click()]); const f = JSON.parse(readFileSync(await dl.path())); ok('export', f.changes.length === 7, f.changes.map(c => c.kind))
  // reload keeps, dev=off pauses, others see nothing
  await a.reload(); await a.waitForSelector('.block'); await a.waitForTimeout(900); l = await look(); ok('kept', l.t === 'Liked' && l.r === '3px', l)
  await a.goto(B + '/?dev=off'); await a.waitForSelector('.block'); await a.waitForTimeout(900); l = await look(); ok('escape hatch', l.t === 'Following', l); ok('no errors', !bad.length, bad.slice(0, 4)); ok('others don’t load it', await b.evaluate(() => !performance.getEntriesByType('resource').some(r => /Suite/.test(r.name))))
  await a.goto(B); await a.waitForSelector('.block'); await a.waitForTimeout(700); await a.click('[aria-label=Admin]'); await a.click('text=Open the dev suite'); await D.locator('nav >> text=Changes').click(); await D.locator('text=Start over').click(); await D.locator('text=Delete all of them').click(); await a.waitForTimeout(300); l = await look(); ok('all undone', l.t === 'Following' && await a.locator('[data-dev-add]').count() === 0 && (await a.locator('.block-note h2').innerText()) === 'Note', l); await D.locator('[aria-label=Undo]').click(); await a.waitForTimeout(200); ok('undo', (await look()).t === 'Liked')
})
