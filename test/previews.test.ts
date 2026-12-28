import assert from 'node:assert/strict'
import { mkdtempSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import sharp from 'sharp'
import { dropPreviews, preview } from '../server/previews.ts'

const dir = mkdtempSync(join(tmpdir(), 'previews-')), noise = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: '#446', noise: { type: 'gaussian', mean: 120, sigma: 40 } } })
test('large pictures get a small copy, once, and the original stays', async () => {
  const path = join(dir, 'big'); await noise(2400, 1600).png().toFile(path)
  const before = statSync(path).size, [a, b] = await Promise.all([preview(path, 'image/png', 640), preview(path, 'image/png', 640)])
  assert.equal(a, `${path}.640`); assert.equal(b, a); assert.equal(statSync(path).size, before)
  const { width, height, format } = await sharp(a).metadata()
  assert.deepEqual([width, height, format], [640, 427, 'webp']); assert.ok(statSync(a).size < before / 10)
  await dropPreviews(path); assert.throws(() => statSync(a))
})
test('what’s small, moves or is broken is served as it is', async () => {
  const small = join(dir, 'small'); await noise(60, 60).png().toFile(small)
  assert.equal(await preview(small, 'image/png', 640), small)
  const moving = join(dir, 'moving'); await noise(700, 1400).webp({ quality: 100, effort: 0 }).toFile(`${moving}-1`)
  await sharp(await noise(700, 1400).raw().toBuffer(), { raw: { width: 700, height: 1400, channels: 3, pageHeight: 700 } }).webp({ loop: 0, delay: [100, 100] }).toFile(moving)
  assert.equal((await sharp(moving).metadata()).pages, 2); assert.equal(await preview(moving, 'image/webp', 640), moving)
  const bad = join(dir, 'bad'); writeFileSync(bad, Buffer.alloc(200_000, 7))
  assert.equal(await preview(bad, 'image/png', 640), bad); assert.equal(await preview(moving, 'image/gif', 640), moving)
})
