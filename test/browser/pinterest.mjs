/** The Pinterest block: from a name to a wall of pins, choosing boards, links, and what a pin offers. */
import { api, board, ok, run } from './lib.mjs'

run(async ({ mk, shot }) => {
  const a = await mk('mira', [{ type: 'pinterest', config: { from: [], size: 'm' }, w: 456, h: 576 }, { type: 'pinterest', config: { from: [], size: 'm' }, x: 520, w: 456, h: 576 }]), one = a.locator('.block-pinterest').first(), two = a.locator('.block-pinterest').nth(1), name = one.getByLabel('Name or link on Pinterest')
  await name.fill('two words'); await name.press('Enter'); ok('says when it’s no name', await one.locator('[role=alert]').count() === 1); await shot(a, 'start')
  await name.fill('someone'); await name.press('Enter'); await one.locator('.pin-boards button').nth(4).waitFor()
  const pressed = () => one.locator('.pin-boards [aria-pressed=true] b').allTextContents()
  ok('everything is chosen at first', (await pressed()).join() === 'Everything from Someone', await pressed())
  await one.getByRole('button', { name: 'Quiet rooms' }).click(); await one.getByRole('button', { name: 'Night skies' }).click()
  ok('boards take its place', (await pressed()).join() === 'Quiet rooms,Night skies', await pressed()); await shot(a, 'boards')
  await one.getByRole('button', { name: 'Show them' }).click(); await one.locator('.tile img.in').first().waitFor()
  ok('each board has a tab', (await one.getByRole('tab').allTextContents()).join() === 'All,Quiet rooms,Night skies')
  await one.getByRole('tab', { name: 'Night skies' }).click(); await one.locator('.tile img.in').first().waitFor(); ok('a tab shows one', await one.getByRole('tab', { name: 'Night skies' }).getAttribute('aria-selected') === 'true')

  // Pasting is all it takes.
  await two.getByLabel('Name or link on Pinterest').focus()
  await two.getByLabel('Name or link on Pinterest').evaluate(el => { const d = new DataTransfer(); d.setData('text', 'https://www.pinterest.com/someone/garden-plans/'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) })
  await two.locator('.tile img.in').first().waitFor(); ok('a pasted board is there at once, without tabs', await two.getByRole('tab').count() === 0); await shot(a, 'wall')

  await two.locator('.tile').first().hover(); await two.locator('.tile .save').first().click(); await a.waitForTimeout(500)
  const saves = JSON.stringify(await api(a, 'GET', '/saves')); ok('a pin goes into the collection', saves.includes('"source":"pinterest"'), saves.slice(0, 300))
  await two.locator('.tile > button').first().click(); await a.waitForSelector('.details h2'); ok('large, it leads to Pinterest and offers nobody to follow', await a.locator('.details >> text=Open on Pinterest').count() === 1 && await a.locator('.details >> text=/Follow/').count() === 0); await shot(a, 'large'); await a.keyboard.press('Escape')

  await a.reload(); await a.locator('.block-pinterest').nth(1).locator('.tile img.in').first().waitFor(); ok('it’s all kept', await a.locator('.block-pinterest [role=tab]').count() === 3)
  const phone = await a.context().newPage(); await phone.setViewportSize({ width: 390, height: 780 }); await phone.goto(a.url()); await phone.locator('.block-pinterest .tile img.in').first().waitFor()
  ok('it fits a phone', await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await phone.close()
})
