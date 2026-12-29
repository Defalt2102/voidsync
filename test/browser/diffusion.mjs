/** Stable Diffusion: an admin makes a picture on a shared board, someone else sees it come up and drags it out. */
import { fakeForge } from '../fakeforge.mjs'
import { api, desk, mid, ok, pal, run } from './lib.mjs'

const forge = fakeForge({ step: 160 })
await forge.start()
run(async ({ mk, db, shot }) => {
  const a = await mk('ann'), b = await mk('bob'); await pal(a, b)
  await b.click('#void'); await b.locator('.void-menu b >> text=Palette').waitFor({ state: 'attached' }); ok('others aren’t offered it', await b.locator('text=Stable Diffusion').count() === 0); await b.keyboard.press('Escape'); await b.locator('.void-menu').waitFor({ state: 'detached' })
  db().prepare('UPDATE users SET admin = 1 WHERE id = ?').run(a.uid); await a.reload(); await a.waitForSelector('.canvas, .empty')
  const d = await desk(a, b, [{ type: 'diffusion', w: 816, h: 740, y: 80 }, { type: 'frame', x: 860, y: 80, w: 336, h: 336 }]), at = `/forge/${d.id}/s0`
  const A = a.locator('.block-diffusion'), B = b.locator('.block-diffusion')
  await A.locator('.sd-model b >> text=moon xl').waitFor(); ok('others only watch', await B.locator('.sd-none').count() === 1 && await B.locator('textarea, footer .btn').count() === 0)
  await A.locator('textarea').first().fill('a quiet harbour at night'); await B.locator('.sd-told >> text=a quiet harbour').waitFor(); ok('they see the prompt being written', true); await A.locator('textarea').first().press('Escape')
  await A.locator('text=LoRAs').click(); await A.locator('.sd-pick >> text=soft light').click(); await A.locator('.sd-face img').first().waitFor(); await shot(a, 'loras'); await A.locator('text=Done').click()
  ok('LoRA is in the prompt', (await A.locator('textarea').first().inputValue()).endsWith('<lora:soft_light:0.8>')); await A.getByRole('slider', { name: 'soft light' }).fill('1.2'); ok('its slider writes there', (await A.locator('textarea').first().inputValue()).endsWith(':1.2>'))
  await A.locator('.btn >> text=Styles').click(); await A.locator('.sd-pick >> text=Night sky').click(); await A.locator('text=Done').click()
  await A.locator('.sd-model').first().click(); await A.locator('.sd-pick >> text=sun xl').click(); await A.locator('.sd-shapes >> text=Portrait').click()
  await A.getByRole('slider', { name: 'Steps', exact: true }).fill('14'); await A.locator('.toggle >> text=High resolution').click(); await shot(a, 'controls')
  await A.locator('footer .primary').click()
  await B.locator('.sd-live').waitFor(); await A.locator('.sd-live').waitFor(); ok('both see it come up', /\d %/.test(await B.locator('.sd-progress').textContent())); await shot(b, 'live')
  await B.locator('.sd-made').waitFor(); await A.locator('.sd-made').waitFor(); await b.waitForFunction(() => document.querySelector('.sd-made')?.naturalWidth > 0)
  const sent = forge.it.asked[0]; ok('Forge was asked for just that', sent.width === 832 && sent.steps === 14 && sent.enable_hr && sent.styles[0] === 'Night sky' && sent.override_settings.sd_model_checkpoint === 'sun_xl.safetensors' && sent.prompt.includes('soft_light:1.2'), sent)
  // Out of the block, into a frame, by the one who only watches.
  const [x, y] = await mid(B.locator('.sd-made')), [fx, fy] = await mid(b.locator('.block-frame .first')); await b.mouse.move(x, y); await b.mouse.down(); await b.mouse.move(x + 30, y + 10, { steps: 4 }); await b.mouse.move(fx, fy, { steps: 8 }); for (let i = 0; i < 5; i++) { await b.mouse.move(fx + i % 2, fy); await b.waitForTimeout(80) } await b.mouse.up()
  await b.locator('.block-frame .media img').waitFor(); await a.locator('.block-frame .media img').waitFor(); ok('dragged into a frame', true); await shot(a, 'made')
  // Stopping, and trouble.
  await A.getByRole('slider', { name: 'Steps', exact: true }).fill('60'); await A.locator('footer .primary').click(); await A.locator('.sd-live').waitFor(); await A.locator('footer >> text=Stop').click(); await A.locator('.sd-progress').waitFor({ state: 'detached' }); ok('stopped, nothing new', await A.locator('.sd-roll li').count() === 0)
  await A.locator('.sd-made').click(); await a.waitForSelector('.lightbox[open]'); ok('opens large', true); await a.keyboard.press('Escape')
  await api(a, 'PATCH', at, { open: true }); await B.locator('footer .primary').waitFor(); ok('everyone, once an admin says so', true)
  await api(a, 'PATCH', at, { open: false }); await B.locator('footer .primary').waitFor({ state: 'detached' })
  await api(a, 'PATCH', at, { set: { explicit: true, steps: 3 } }); await api(a, 'POST', `${at}/jobs`); await B.locator('.sd-cover').waitFor(); ok('explicit ones are covered', await B.locator('.sd-made, .sd-live').count() === 0)
  const fits = await A.locator('.sd-form').evaluate(e => e.scrollWidth <= e.clientWidth + 1); ok('nothing sticks out sideways', fits)
  await A.evaluate(() => {}); await api(a, 'PATCH', `/desks/${d.id}/blocks`, { add: [], remove: [], change: [{ id: 's0', top: { w: 336 }, config: {} }] }); await a.waitForTimeout(500); ok('nor when it’s narrow', await A.locator('.sd-form').evaluate(e => e.scrollWidth <= e.clientWidth + 1)); await shot(a, 'narrow')
}, { DEMO: '1', TEST_FORGE: forge.it.url })
