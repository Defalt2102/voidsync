/** Stable Diffusion, the rest: presets from Forge, finished tags, chants, and the Image edit tab. */
import { fakeForge, png } from '../fakeforge.mjs'
import { api, desk, mid, ok, pal, run } from './lib.mjs'

const forge = fakeForge({ step: 110 })
await forge.start()
run(async ({ mk, db, shot }) => {
  const a = await mk('ann'), b = await mk('bob'); await pal(a, b)
  db().prepare('UPDATE users SET admin = 1 WHERE id = ?').run(a.uid); await a.reload(); await a.waitForSelector('.canvas, .empty')
  const d = await desk(a, b, [{ type: 'diffusion', w: 816, h: 740, y: 80 }]), at = `/forge/${d.id}/s0`, A = a.locator('.block-diffusion'), B = b.locator('.block-diffusion')
  // Presets, finished tags, chants.
  await A.locator('.sd-presets >> text=Night harbour').click(); await A.locator('.sd-model b >> text=sun xl').waitFor()
  ok('a preset sets everything', await A.getByRole('slider', { name: 'Steps', exact: true }).inputValue() === '9' && await A.getByRole('slider', { name: 'Shift', exact: true }).inputValue() === '3')
  const P = A.getByRole('combobox', { name: 'Prompt', exact: true }); await P.fill(''); await P.pressSequentially('fox, starry'); await A.locator('.sd-hits >> text=night sky').waitFor(); await A.locator('.sd-presets').first().scrollIntoViewIfNeeded(); await shot(a, 'tags'); await P.press('Enter'); ok('Danbooru tags finish what’s typed', await P.inputValue() === 'fox, night sky, ', await P.inputValue())
  await P.press('Control+z'); ok('undo takes it back', await P.inputValue() === 'fox, starry', await P.inputValue()); await P.press('Control+y')
  await P.pressSequentially('<bas'); await A.locator('.sd-hits >> text=Basic-HighQuality').click(); ok('chants after <', (await P.inputValue()).endsWith('night sky, (masterpiece, best quality), '), await P.inputValue())
  await A.locator('.btn >> text=Chants').click(); await A.locator('.sd-pick >> text=NegativePrompt').waitFor(); await shot(a, 'chants'); await A.getByRole('button', { name: 'Negative', exact: true }).or(A.getByRole('radio', { name: 'Negative' })).first().click(); await A.locator('.sd-pick >> text=NegativePrompt').click(); await A.locator('text=Done').click(); ok('and from their list', (await A.getByRole('combobox', { name: 'Negative prompt' }).inputValue()).includes('(worst quality, low quality)'))
  // The Image edit tab.
  await A.locator('.sd-tabs >> text=Image edit').click(); await A.locator('.sd-drop.is-source input').setInputFiles({ name: 'house.png', mimeType: 'image/png', buffer: png(2, 640, 400) }); await A.locator('.sd-drop.is-source img').waitFor()
  await A.locator('text=Paint over an area').click(); const easel = a.locator('.sd-easel canvas'); await a.waitForTimeout(300); const [ex, ey] = await mid(easel); await a.mouse.move(ex - 60, ey); await a.mouse.down(); await a.mouse.move(ex + 60, ey + 20, { steps: 6 }); await a.mouse.up(); await shot(a, 'paint'); await a.locator('.sd-paint >> text=Use it').click(); await A.locator('.sd-over').waitFor(); ok('painted over', true)
  await A.locator('label:has-text("What should change") textarea').fill('a red door'); await A.locator('footer .primary').click(); await B.locator('.sd-live').waitFor(); await B.locator('.sd-made').waitFor(); await A.locator('.sd-made').waitFor()
  const e = forge.it.edits[0]; ok('Forge got the edit', e.qwen_edit_instruction === 'a red door' && e.logical_image_foreground?.startsWith('data:image/png') && e.qwen_edit_area_mode === 'Replace / remove')
  await A.locator('.toggle >> text=Crop or extend').click(); await A.getByRole('slider', { name: 'Right' }).fill('256'); await A.locator('.sd-extras summary').click(); await A.locator('text=Ends up at 896 × 400').first().waitFor(); await A.locator('.sd-drop.is-source').scrollIntoViewIfNeeded(); await shot(a, 'edit'); await A.locator('.sd-extras').scrollIntoViewIfNeeded(); await shot(a, 'extras')
  // One that was made here, dragged onto it.
  await A.locator('.sd-drop.is-source').scrollIntoViewIfNeeded(); const [mx, my] = await mid(A.locator('.sd-made')), [sx, sy] = await mid(A.locator('.sd-drop.is-source')); await a.mouse.move(mx, my); await a.mouse.down(); await a.mouse.move(mx + 20, my + 10, { steps: 4 }); await a.mouse.move(sx, sy, { steps: 8 }); for (let i = 0; i < 4; i++) { await a.mouse.move(sx + i % 2, sy); await a.waitForTimeout(60) } await a.mouse.up()
  await A.locator('.sd-over').waitFor({ state: 'detached' }); const now = await api(a, 'GET', at); ok('a made one can be edited on', (now.body ?? now).edit.source.id === (now.body ?? now).pics[0].id, now)
}, { DEMO: '1', TEST_FORGE: forge.it.url })
