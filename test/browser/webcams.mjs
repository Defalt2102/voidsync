/** A webcam is seen alone before it goes live. Which one a stream opens: never one that another program holds or that stays black while there's a better one, and any that's picked, virtual ones too */
import { board, ok, pal, run } from './lib.mjs'

await run(async ({ mk, shot }) => {
  const a = await mk('mira'), b = await mk('zoe'), watched = { type: 'stream', w: 720, h: 520 }
  // Four webcams: one OBS holds, one that opens but stays black, one black only in the size it's asked for, and the virtual one.
  await a.context().addInitScript(() => {
    const cams = { held: 'Held Cam', black: 'Black Cam', obs: 'OBS Virtual Camera', picky: 'Picky Cam' }, m = navigator.mediaDevices
    window.asked = []; window.on = new Set()
    m.enumerateDevices = async () => Object.entries(cams).map(([deviceId, label]) => ({ kind: 'videoinput', deviceId, label, groupId: '' }))
    m.getUserMedia = async ({ video }) => {
      const id = video.deviceId?.exact ?? 'held', c = document.createElement('canvas'), g = c.getContext('2d')
      window.asked.push(id)
      if (id === 'held') throw new DOMException('', 'NotReadableError')
      c.width = 640; c.height = 360
      const lit = id === 'obs' || (id === 'picky' && !video.width), t = setInterval(() => { g.fillStyle = lit ? `hsl(${Date.now() / 20 % 360} 80% 60%)` : '#000'; g.fillRect(0, 0, 640, 360) }, 40)
      const s = c.captureStream(25), [v] = s.getVideoTracks(), stop = v.stop.bind(v); window.on.add(v)
      v.stop = () => { clearInterval(t); window.on.delete(v); stop() }; Object.defineProperty(v, 'label', { value: cams[id] }); v.getSettings = () => ({ deviceId: id, width: 640, height: 360 })
      return s
    }
  })
  await pal(a, b)
  for (const p of [a, b]) { await board(p, [watched]); await p.waitForSelector('.live-empty') }
  const light = (p, at) => p.waitForFunction(at => { const v = document.querySelector(at); if (!v?.videoWidth) return false; const g = document.createElement('canvas').getContext('2d'); g.drawImage(v, 0, 0, 8, 8); return g.getImageData(0, 0, 8, 8).data.some((x, i) => i % 4 < 3 && x > 60) }, at).then(() => true, () => false)
  const list = async () => { await a.click('[aria-label="Which webcam"]'); await a.waitForSelector('[role=menuitem]'); return (await a.locator('[role=menuitem]').allInnerTexts()).map(t => t.trim()) }

  const mirror = '.live-mirror video', off = () => a.waitForFunction(() => window.on.size === 0).then(() => true, () => false)
  await a.click('.live-empty .row >> text=Webcam'); ok('one’s own picture comes first', await light(a, mirror)); await a.waitForTimeout(600); await shot(a, 'preview'); const flipped = at => a.evaluate(at => getComputedStyle(document.querySelector(at)).scale === '-1 1', at)
  ok('what a program sends isn’t mirrored', !await flipped(mirror))
  ok('nobody else knows of it yet', await b.locator('.live-empty').count() === 1 && await a.evaluate(() => fetch('/api/streams').then(r => r.json()).then(l => l.length)) === 0)
  ok('the open one is chosen', await a.locator('.live-form select[aria-label=Webcam]').inputValue() === 'obs')
  await a.click('.live-form >> text=Back'); ok('back turns it off', await off()); await a.waitForSelector('.live-empty')
  // By way of the options, with a title, which survives a look at them.
  await a.click('.live-empty .as-link'); await a.click('.live-form >> text=Webcam >> nth=0'); await a.fill('.live-form [aria-label=Title]', 'Hello'); await a.click('text=See your webcam first'); await light(a, mirror)
  await a.click('.live-form .as-link'); ok('the title is kept', await a.inputValue('.live-form [aria-label=Title]') === 'Hello' && await off()); await a.click('text=See your webcam first'); await light(a, mirror)
  await a.click('.live-form >> text=Go live'); await a.waitForSelector('.live-tile')
  ok('exactly what was seen goes out', await a.evaluate(() => window.on.size === 1 && window.on.has(document.querySelector('.live-tile > video').srcObject.getVideoTracks()[0])))
  ok('one that’s held or black is passed over', await light(a, '.live-tile > video'), await a.evaluate(() => window.asked))
  await b.click('.live-tile .watch'); ok('viewers see it', await light(b, '.live-tile > video')); ok('with its title', (await b.locator('.live-title').textContent()) === 'Hello'); await shot(b, 'viewer')
  ok('nor while it’s live', !await flipped('.live-tile > video'))
  const names = await list(); ok('all of them can be picked, and the open one is marked', names.join() === 'Held Cam,Black Cam,OBS Virtual Camera (now),Picky Cam', names); await shot(a, 'list')
  await a.click('[role=menuitem] >> text=Picky Cam'); await a.waitForFunction(() => document.querySelector('.live-tile > video')?.srcObject?.getVideoTracks()[0].getSettings().deviceId === 'picky')
  ok('one’s face is mirrored, for oneself only', await flipped('.live-tile > video') && await b.evaluate(() => getComputedStyle(document.querySelector('.live-tile > video')).scale) === 'none')
  ok('one that’s black in a size gets its own', await light(a, '.live-tile > video')); ok('it’s remembered', (await list())[3] === 'Picky Cam (now)')
  await a.click('[role=menuitem] >> text=Held Cam'); await a.waitForSelector('text=“Held Cam” is in use by another program.')
  ok('a picked one is never swapped for another', await a.evaluate(() => window.asked.at(-1)) === 'held'); ok('and the stream goes on', await light(b, '.live-tile > video'))
  await list(); await a.click('[role=menuitem] >> text=Black Cam'); await a.waitForSelector('text=“Black Cam” only sends a black picture'); ok('a black one says so', true); await shot(a, 'black')
  // Beforehand: one that can't be opened, and another one instead.
  await a.waitForTimeout(6000); await a.click('.live-share.on button >> nth=0'); await a.waitForSelector('.live-empty'); await a.evaluate(() => { const p = JSON.parse(localStorage.getItem('voidsync-stream-devices')); p.cam = { id: 'held', name: 'Held Cam' }; localStorage.setItem('voidsync-stream-devices', JSON.stringify(p)) }); await a.reload(); await a.waitForSelector('.live-empty')
  await a.click('.live-empty .row >> text=Webcam'); await a.waitForSelector('.live-mirror >> text=“Held Cam” is in use by another program.'); ok('without a picture there’s no going live', await a.locator('.live-form >> text=Go live').isDisabled()); await shot(a, 'held')
  await a.selectOption('.live-form select[aria-label=Webcam]', 'obs'); ok('another one takes its place', await light(a, mirror))
}, undefined, ['--autoplay-policy=no-user-gesture-required'])
