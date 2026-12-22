import assert from 'node:assert/strict'
import { createServer, get } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { passOn } from '../server/image.ts'

/** A picture that starts, then hangs until its time is up. */
const slow = () => {
  const end = AbortSignal.timeout(250)
  return new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(10)); end.addEventListener('abort', () => { try { c.error(end.reason) } catch { /* let go already */ } }) } })
}
for (const [when, wait] of [['before the picture arrives', 100], ['while it loads', 0]] as const) test(`someone leaving ${when} doesn’t take the server down`, async () => {
  const crashed: unknown[] = [], heard = (e: unknown) => crashed.push(e)
  process.on('uncaughtException', heard)
  const server = createServer(async (_req, res) => { await new Promise(r => setTimeout(r, wait)); await passOn(slow(), res) }).listen(0)
  const req = get({ port: (server.address() as AddressInfo).port }); req.on('error', () => {})
  setTimeout(() => req.destroy(), 50)
  await new Promise(r => setTimeout(r, 500))
  process.off('uncaughtException', heard); server.close()
  assert.deepEqual(crashed, [])
})
test('a picture that stops halfway ends the answer', async () => {
  const server = createServer((_req, res) => void passOn(slow(), res)).listen(0)
  const how = await new Promise(r => get({ port: (server.address() as AddressInfo).port }, res => { res.resume(); res.on('error', () => r('cut off')); res.on('end', () => r('whole')) }))
  server.close(); assert.equal(how, 'cut off')
})
