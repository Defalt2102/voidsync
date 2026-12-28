// "Drop here" goes away again, wherever something dragged out of a block ends up.
import { ART, board, mid, ok, run } from './lib.mjs'

await run(async ({ mk, shot }) => {
  const a = await mk('mira', [ART]); await a.waitForSelector('.tile img')
  for (let i = 0; i < 4; i++) { await a.hover(`.tile >> nth=${i}`); await a.click(`.tile >> nth=${i} >> .save`) }
  await board(a, [{ type: 'saved', w: 340, h: 640, config: { folder: 'all', size: 's' } }, { type: 'gallery', x: 380, w: 320, h: 300 }, { type: 'note', x: 720, w: 320, h: 300 }, { type: 'saved', x: 1060, w: 340, h: 620, config: { folder: 'all', size: 's' } }, { type: 'frame', x: 380, y: 420, w: 300, h: 260 }])
  await a.waitForSelector('[data-block=b0] .tile img'); await a.waitForTimeout(500)
  // A quick hand: the pointer is noticed over the block before the block knows that the artwork is its own.
  await a.evaluate(() => addEventListener('dragstart', e => setTimeout(() => { const dataTransfer = new DataTransfer(); dataTransfer.setData('application/x-voidsync-art', '{}'); e.target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer })) }), true))
  const shown = () => a.locator('.drop-here, .notepad.over, .first.over, .gallery.over, .folder.over').count()
  const lift = async () => { const [x, y] = await mid(a.locator('[data-block=b0] .tile').first()); await a.mouse.move(x, y); await a.mouse.down(); await a.mouse.move(x + 8, y + 30, { steps: 5 }); await a.waitForTimeout(100) }
  const pull = async (what, to, end = () => a.mouse.up()) => { await lift(); await a.mouse.move(...to, { steps: 4 }); await a.waitForTimeout(80); await end(); await a.waitForTimeout(150); await a.mouse.move(to[0] + 5, to[1] + 5, { steps: 3 }); await a.waitForTimeout(200); ok(`${what}: nothing stays`, !await shown(), await shown()) }
  await pull('into a gallery', await mid(a.locator('.block-gallery'))); await pull('into a note', await mid(a.locator('.block-note'))); await pull('into a frame', await mid(a.locator('.block-frame')))
  await pull('back onto itself', [180, 600]); await pull('onto the canvas', [720, 740]); await pull('given up with Escape', [540, 220], async () => { await a.keyboard.press('Escape'); await a.mouse.up() })
  const other = a.locator('[data-block=b3] .drop-here')
  await lift(); for (const n of [0, 4, 8]) await a.mouse.move(1230 + n, 600 + n, { steps: 3 }); await a.waitForTimeout(150); ok('another block still says that it takes it', await other.count() === 1); await shot(a, 'over')
  // Browsers don't always say that something was left.
  await a.evaluate(() => addEventListener('dragleave', e => e.stopImmediatePropagation(), true)); await a.mouse.move(540, 220, { steps: 4 }); await a.waitForTimeout(150)
  ok('and stops without being told that it was left', !await other.count()); await a.mouse.up(); await a.waitForTimeout(300); ok('nothing stays after that either', !await shown())
})
