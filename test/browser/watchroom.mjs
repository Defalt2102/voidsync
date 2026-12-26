// The watchroom on the canvas keeps its shape, and leaves that of other parts alone. All CSS ends up in one file, so names clash.
import { board, ok, run } from './lib.mjs'

await run(async ({ mk, shot }) => {
  const a = await mk('mira'); await board(a, [{ type: 'room', w: 900, h: 760 }, { type: 'radio', x: 940, w: 400, h: 760 }])
  await a.fill('.block-room form input >> nth=0', 'Test'); await a.keyboard.press('Enter'); await a.waitForSelector('.block-room .link-bar')
  const box = async s => a.locator(s).first().boundingBox()
  const shape = async what => {
    const media = await box('.wr-media'), hint = await box('.wr-media > .hint'), stage = await box('.wr-stage')
    ok(`${what}: the line below the links is one plain line`, hint.height < 30 && hint.width > media.width * .9, { hint, media }); ok(`${what}: the picture takes the room there is`, stage.width > media.width * .9 && stage.height > media.height * .6, { stage, media })
  }
  await shape('empty'); await shot(a, 'empty')
  await a.fill('.block-room .link-bar input', 'https://example.org/moon.mp4'); await a.click('.block-room .link-bar .primary'); await a.waitForSelector('.block-room .wr-now')
  if (!await a.locator('.block-room .talk').count()) await a.click('.block-room .chat-room'); await a.waitForSelector('.block-room .talk'); await a.waitForTimeout(600)
  await shape('with a video and the chat'); await shot(a, 'video')
  const bar = await box('.wr-bar'), time = await box('.wr-bar .wr-seek'); ok('the time bar has the same space on both sides', Math.abs((time.x - bar.x) - (bar.x + bar.width - time.x - time.width)) < 2, { bar, time })
  await a.keyboard.press('Control+k'); await a.keyboard.type('full profile'); await a.waitForTimeout(300); await a.keyboard.press('Enter'); await a.click('.full-profile >> text=Edit profile')
  ok('the buttons for a profile picture stay a row beside it', await a.locator('.full-profile .row.picture').evaluate(e => getComputedStyle(e).flexDirection) === 'row')
})
