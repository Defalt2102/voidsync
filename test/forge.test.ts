/** Stable Diffusion blocks: who gets in, what Forge is asked, and what comes back. */
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'
import { isExplicit, refused } from '../shared/forge.ts'
import { lorasIn, toggleWord, withLora } from '../web/src/lib/prompt.ts'
// @ts-expect-error Plain JavaScript, as the browser checks use it too.
import { fakeForge } from './fakeforge.mjs'

const fake = fakeForge({ step: 45 }), it = fake.it
let app: ReturnType<typeof createApp>, base = '', n = 0
before(async () => {
  app = createApp({ dbPath: ':memory:', demo: true, trustProxy: true, forge: await fake.start() })
  await new Promise<void>(r => app.server.listen(0, r)); base = `http://localhost:${(app.server.address() as AddressInfo).port}/api`
})
after(() => { fake.stop(); app.server.close(); app.server.closeAllConnections() })
async function signUp(username: string, admin = false) {
  let cookie = ''
  const ip = `10.9.0.${++n}`, raw = (method: string, path: string, body?: unknown) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', cookie, 'x-forwarded-for': ip }, body: body === undefined ? undefined : JSON.stringify(body) })
  const call = async (method: string, path: string, body?: unknown) => { const r = await raw(method, path, body), t = await r.text(); let b: any = t; try { b = t && JSON.parse(t) } catch { /* a picture */ } return { status: r.status, body: b } }
  const r = await raw('POST', '/auth/register', { username, password: 'correct horse' }); cookie = r.headers.getSetCookie()[0]?.split(';')[0] ?? ''
  const id = (await call('GET', '/me')).body.id as number
  app.db.prepare('UPDATE users SET admin = ? WHERE id = ?').run(Number(admin), id)
  return { id, call, raw }
}
const until = async (f: () => unknown) => { for (let i = 0; i < 200; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 25)) } assert.fail('It never happened.') }
const block = (id: string) => ({ id, type: 'diffusion', x: 0, y: 0, w: 816, h: 720, z: 1, config: {} })
const QUICK = { prompt: 'a red fox, forest', steps: 4, w: 256, h: 256 }

test('only admins have it on their own boards, and only they add it to shared ones', async () => {
  const a = await signUp('fo_a', true), b = await signUp('fo_b')
  assert.equal((await b.call('PATCH', '/board', { upsert: [block('x')], remove: [] })).status, 403)
  assert.equal((await a.call('PATCH', '/board', { upsert: [block('x')], remove: [] })).status, 204)
  assert.equal((await a.call('GET', '/forge/0/x')).status, 200); assert.equal((await b.call('GET', '/forge/0/x')).status, 404); assert.equal((await a.call('GET', '/forge/0/nope')).status, 404)
  const d = (await b.call('POST', '/desks', { name: 'Ours' })).body, add = { add: [block('y')], change: [], remove: [] }
  assert.equal((await b.call('PATCH', `/desks/${d.id}/blocks`, add)).status, 403)
  await a.call('POST', '/desks/join', { code: d.code }); assert.equal((await a.call('PATCH', `/desks/${d.id}/blocks`, add)).status, 204)
  assert.equal((await b.call('GET', `/forge/${d.id}/y`)).status, 200)
  // Nobody but an admin keeps it going.
  await a.call('DELETE', `/desks/${d.id}/members/${a.id}`); assert.equal((await b.call('GET', `/forge/${d.id}/y`)).status, 404)
})

test('a shared one: others watch, and make pictures once they may', async () => {
  const a = await signUp('fs_a', true), b = await signUp('fs_b'), c = await signUp('fs_c'), d = (await a.call('POST', '/desks', { name: 'Ours' })).body, at = `/forge/${d.id}/s`
  await b.call('POST', '/desks/join', { code: d.code }); await a.call('PATCH', `/desks/${d.id}/blocks`, { add: [block('s')], change: [], remove: [] })
  assert.equal((await c.call('GET', at)).status, 404)
  for (const [m, p, body] of [['PATCH', '', { set: QUICK }], ['PATCH', '', { open: true }], ['GET', '/stock'], ['POST', '/jobs'], ['GET', '/cover/model/moon_xl']] as const) assert.equal((await b.call(m, at + p, body)).status, 403, p)
  assert.equal((await a.call('PATCH', at, { set: { ...QUICK, steps: 30, model: 'sun_xl', modules: ['sdxl_vae.safetensors', 'C:\\secret'], sampler: 'Euler a', scheduler: 'karras', styles: ['Night sky', 'gone'], hires: true, count: 2, seed: 7 } })).status, 200)
  const stock = await a.call('GET', `${at}/stock`); assert.equal(stock.body.model, 'moon_xl'); assert.deepEqual(stock.body.styles.map((s: any) => s.name), ['Night sky']); assert.ok(!/forge\\\\/.test(JSON.stringify(stock.body)), 'no folders')
  assert.equal((await a.call('POST', `${at}/jobs`)).status, 204)
  await until(async () => (await b.call('GET', at)).body.jobs[0]?.shot > 0)
  const job = (await b.call('GET', at)).body.jobs[0], shot = await b.raw('GET', `${at}/preview/${job.id}/${job.shot}`); assert.equal(shot.headers.get('content-type'), 'image/png'); await shot.arrayBuffer()
  assert.equal((await c.call('GET', `${at}/preview/${job.id}/1`)).status, 404); assert.equal((await b.call('DELETE', `${at}/jobs/${job.id}`)).status, 403)
  await until(async () => (await b.call('GET', at)).body.pics.length)
  const { pics } = (await b.call('GET', at)).body, sent = it.asked.at(-1)
  // The overview isn't one of them, and every picture has its own seed.
  assert.deepEqual(pics.map((p: any) => [p.w, p.h, p.seed]), [[384, 384, 8], [384, 384, 7]]); assert.equal(pics[0].set, undefined)
  assert.deepEqual(sent.override_settings, { sd_model_checkpoint: 'sun_xl.safetensors', forge_additional_modules: ['D:\\forge\\VAE\\sdxl_vae.safetensors'] }); assert.deepEqual([sent.styles, sent.sampler_name, sent.scheduler, sent.hr_upscaler, sent.hr_cfg], [['Night sky'], 'Euler a', 'karras', 'R-ESRGAN 4x+ Anime6B', 5.5])
  const file = async (x: any) => { const r = await x.raw('GET', `/files/${pics[0].id}`); await r.arrayBuffer(); return r.status }; assert.deepEqual([await file(a), await file(b), await file(c)], [200, 200, 404])
  // What someone keeps is a copy of their own.
  const art = { key: `own:${pics[0].id}`, source: 'own', title: 'Fox', artist: '', artistKey: '', tags: [], thumb: `/api/files/${pics[0].id}`, full: `/api/files/${pics[0].id}`, url: '', w: 384, h: 384, createdAt: '', explicit: false }
  assert.ok((await b.call('PUT', '/saves', art)).status < 300)
  assert.equal((await b.call('DELETE', `${at}/pics/${pics[0].id}`)).status, 403)
  await a.call('PATCH', at, { set: { prompt: 'something else', seed: -1 } }); assert.equal((await a.call('POST', `${at}/pics/${pics[1].id}/again`)).body.seed, 7); assert.equal((await b.call('GET', at)).body.set.prompt, QUICK.prompt)
  await a.call('PATCH', at, { open: true }); assert.equal((await b.call('PATCH', at, { set: { steps: 5 } })).status, 200); assert.equal((await b.call('PATCH', at, { open: false })).status, 403)
  const cover = await b.raw('GET', `${at}/cover/model/moon_xl`); assert.equal(cover.status, 200); assert.ok((await cover.arrayBuffer()).byteLength > 50); assert.equal((await b.call('GET', `${at}/cover/model/sun_xl`)).status, 404)
  assert.equal((await a.call('DELETE', `${at}/pics/${pics[0].id}`)).status, 204); await until(async () => await file(a) === 404)
})

test('stopping, waiting behind someone who uses Forge itself, and trouble', async () => {
  const a = await signUp('ft_a', true), at = '/forge/0/t', state = async () => (await a.call('GET', at)).body
  await a.call('PATCH', '/board', { upsert: [block('t')], remove: [] }); assert.equal((await a.call('POST', `${at}/jobs`)).status, 400)
  await a.call('PATCH', at, { set: { ...QUICK, steps: 60 } }); it.foreign = { id: 'task(someone)', at: 5, of: 10, no: 0, count: 1 }
  await a.call('POST', `${at}/jobs`); await until(() => it.asked.at(-1).steps === 60); await new Promise(r => setTimeout(r, 900))
  let s = await state(); assert.deepEqual([s.jobs[0].part, s.jobs[0].shot], [null, 0]); assert.equal((await a.call('DELETE', `${at}/jobs/${s.jobs[0].id}`)).status, 409); assert.ok(!it.calls.includes('POST /sdapi/v1/interrupt'))
  it.foreign = null; await until(async () => (await state()).jobs[0].part > 0)
  await a.call('POST', `${at}/jobs`); s = await state(); assert.deepEqual(s.jobs.map((j: any) => j.ahead), [0, 1])
  await a.call('DELETE', `${at}/jobs/${s.jobs[1].id}`); assert.equal((await state()).jobs.length, 1)
  assert.equal((await a.call('DELETE', `${at}/jobs/${s.jobs[0].id}`)).status, 204); await until(async () => !(await state()).jobs.length)
  s = await state(); assert.deepEqual([s.pics, s.error], [[], null])
  it.fail = { error: 'OutOfMemoryError', errors: 'CUDA out of memory in C:\\x' }; await a.call('PATCH', at, { set: { steps: 4 } }); await a.call('POST', `${at}/jobs`); await until(async () => (await state()).error); assert.match((await state()).error, /ran out of memory/)
  it.fail = null; await a.call('PATCH', at, { set: { w: 300 } }).then(r => assert.equal(r.status, 400))
  await a.call('PATCH', at, { set: { prompt: 'loli' } }); assert.equal((await a.call('POST', `${at}/jobs`)).status, 400)
})

test('what a prompt is about', () => {
  assert.ok(isExplicit('1girl, nude') && !isExplicit('a red fox, forest'))
  assert.ok(refused('shota, park', false) && refused('nude, high school girl', true) && refused('nsfw, 15 years old', true) && refused('(l\\oli:1.2)', false))
  assert.ok(!refused('children playing on a beach', false) && !refused('nude, 100 years old', true))
})
test('LoRAs and words in a prompt', () => {
  const p = withLora('a fox', 'ink', 0.8); assert.equal(p, 'a fox, <lora:ink:0.8>'); assert.deepEqual(lorasIn(p), [{ name: 'ink', weight: 0.8 }])
  assert.equal(withLora(p, 'ink', 0.55), 'a fox, <lora:ink:0.55>'); assert.equal(withLora('<lora:ink:1>, a fox', 'ink', null), 'a fox')
  assert.equal(toggleWord('a, b', 'c'), 'a, b, c'); assert.equal(toggleWord('a, b, c', 'b'), 'a, c')
})
