/** Stable Diffusion blocks: who gets in, what Forge is asked, and what comes back. */
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'
import { csv } from '../server/forge/words.ts'
import { bares, endSize, isExplicit, refused, withPreset } from '../shared/forge.ts'
import { lorasIn, toggleWord, typing, withLora } from '../web/src/lib/prompt.ts'
// @ts-expect-error Plain JavaScript, as the browser checks use it too.
import { fakeForge, png } from './fakeforge.mjs'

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
  const raw2 = (method: string, path: string, body: Buffer) => fetch(base + path, { method, headers: { 'Content-Type': 'application/octet-stream', cookie, 'x-forwarded-for': ip }, body: new Uint8Array(body) })
  const call = async (method: string, path: string, body?: unknown) => { const r = await raw(method, path, body), t = await r.text(); let b: any = t; try { b = t && JSON.parse(t) } catch { /* a picture */ } return { status: r.status, body: b } }
  const r = await raw('POST', '/auth/register', { username, password: 'correct horse' }); cookie = r.headers.getSetCookie()[0]?.split(';')[0] ?? ''
  const id = (await call('GET', '/me')).body.id as number
  app.db.prepare('UPDATE users SET admin = ? WHERE id = ?').run(Number(admin), id)
  return { id, call, raw, raw2 }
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
  await a.call('PATCH', at, { set: { prompt: 'something else', seed: -1 } }); assert.equal((await a.call('POST', `${at}/pics/${pics[1].id}/again`)).body.set.seed, 7); assert.equal((await b.call('GET', at)).body.set.prompt, QUICK.prompt)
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

const own = async (name: string) => { const a = await signUp(name, true); await a.call('PATCH', '/board', { upsert: [block('e')], remove: [] }); return { ...a, at: '/forge/0/e' } }

test('presets are the ones saved in Forge, with what was changed there', async () => {
  const { call, at } = await own('fp_a'), { presets, preset } = (await call('GET', `${at}/stock`)).body
  assert.deepEqual(presets.map((p: any) => p.name), ['SDXL', 'Qwen-Image-2.1', 'Wan', 'Night harbour']); assert.equal(preset, 'SDXL')
  assert.deepEqual(presets[0].make, { sampler: 'DPM++ 2M', scheduler: 'karras', steps: 31, cfg: 4.5, w: 832, h: 1216, guide: null, count: 2 }); assert.equal(presets[2].make.count, 1, 'a film’s length isn’t a number of pictures')
  assert.deepEqual([presets[3].model, presets[3].modules, presets[3].label], ['sun_xl', ['sdxl_vae.safetensors'], 'Shift'])
  const { set } = (await call('GET', at)).body, now = withPreset(set, presets[3]); assert.equal((await call('PATCH', at, { set: { ...now, prompt: 'a harbour', w: 256, h: 256, hires: true } })).status, 200)
  // One without a size or model leaves them.
  assert.deepEqual([withPreset({ ...set, w: 640, model: 'moon_xl' }, presets[1]).w, withPreset(set, presets[1]).model], [undefined, undefined])
  await call('POST', `${at}/jobs`); await until(async () => (await call('GET', at)).body.pics.length)
  const sent = it.asked.at(-1); assert.deepEqual([sent.steps, sent.cfg_scale, sent.distilled_cfg_scale, sent.hr_cfg, sent.hr_distilled_cfg, sent.hr_sampler_name, sent.hr_scheduler, sent.hr_second_pass_steps], [9, 1, 3, 2, 4, 'DPM++ 2M', undefined, 5])
  assert.equal(sent.override_settings.forge_unet_storage_dtype, 'float8-e4m3fn')
})

test('tags and chants come from the files in Forge, written the way it’s set there', async () => {
  const { call, at } = await own('fw_a'), b = await signUp('fw_b'), ask = async (q: string, kind = 'tag') => (await call('GET', `${at}/words?kind=${kind}&q=${encodeURIComponent(q)}`)).body
  assert.equal((await b.call('GET', `${at}/words?kind=tag&q=ni`)).status, 404)
  const night = await ask('nig'); assert.deepEqual(night.words.map((w: any) => w.text), ['night', 'night sky', 'night painter']); assert.equal(night.end, ', ')
  assert.deepEqual((await ask('a quiet harbour')), { words: [{ kind: 'tag', text: 'harbor', name: 'harbor', detail: 'harbour', group: 0, count: 4000 }], used: 'harbour', end: ', ' })
  assert.equal((await ask('lighthouse')).words[0].text, 'lighthouse \\(landmark\\)'); assert.equal((await ask('loli')).words.length, 0); assert.equal((await ask('zzz')).words.length, 0)
  assert.deepEqual((await ask('basic', 'chant')).words.length, 2); assert.equal((await ask('best qual', 'chant')).words[0].text, '(masterpiece, best quality)')
  assert.deepEqual(csv('a_b,1,20,"c,d ""e"""\nx,0,3,'), [['a_b', '1', '20', 'c,d "e"'], ['x', '0', '3', '']])
  assert.deepEqual([typing('a fox, night s'), typing('a fox, '), typing('<c:ba'), typing('(fox:1.2'), typing('(red fo'), typing('<lora:x:1> gre')], [{ kind: 'tag', text: 'night s' }, null, { kind: 'more', text: '<c:ba' }, null, { kind: 'tag', text: 'red fo' }, { kind: 'tag', text: 'gre' }])
})

test('Image Edit gets what its own page would send', async () => {
  const { call, at } = await own('fi_a'), row = () => it.edits.at(-1)
  const { edit: models } = (await call('GET', `${at}/stock`)).body; assert.deepEqual([models.length, models[0].kind, models[0].encoder, models[0].vae], [1, 'qwen', 'qwen3vl_8b_int8.safetensors', 'qwen_image_2.1_vae.safetensors'])
  assert.equal((await call('POST', `${at}/jobs`, { tab: 'edit' })).status, 400)
  await call('PATCH', at, { set: { ...QUICK, seed: 5 } }); await call('POST', `${at}/jobs`); await until(async () => (await call('GET', at)).body.pics.length)
  const made = (await call('GET', at)).body.pics[0]; assert.equal((await call('POST', `${at}/edit/source/${made.id}`)).body.source.outside, false); await call('POST', `${at}/edit/second/${made.id}`)
  await call('PATCH', at, { edit: { prompt: 'make it night', count: 2, steps: 5, canvas: true, right: 128, size: 'to', outW: 300 } }); assert.equal((await call('POST', `${at}/jobs`, { tab: 'edit' })).status, 204)
  await until(async () => (await call('GET', at)).body.pics.length === 3)
  const e = row(), { pics } = (await call('GET', at)).body
  assert.ok(e.logical_image_background.startsWith('data:image/png;base64,')); assert.equal(e.logical_image_foreground, null); assert.match(e['#0'], /^task\(voidsync-/); assert.equal(e.image_edit_reference2.meta._type, 'gradio.FileData'); assert.equal(e.image_edit_reference3, null); assert.ok(it.lent.at(-1).includes(png(5, 256, 256)))
  assert.deepEqual([e.qwen_edit_instruction, e.Steps, e.CFG, e.image_edit_sampler, e.image_edit_schedule, e.setting_sd_model_checkpoint, e.setting_sd_modules, e['Shrink by'], e.image_edit_canvas_right, e.image_edit_output_width, e.image_edit_output_height], ['make it night', 5, 1, 'Res Multistep', 'CyberZit Quality', 'qwen_image_2.1_fp8.safetensors', ['qwen3vl_8b_int8.safetensors', 'qwen_image_2.1_vae.safetensors'], 1, 128, 300, 200])
  // Longer than a number holds.
  assert.deepEqual(pics.slice(0, 2).map((p: any) => [p.seed, p.edited, p.w, p.h, p.outside]), [['18000000000000000001', true, 320, 240, undefined], ['18000000000000000000', true, 320, 240, undefined]])
  // Deleting a picture that's being edited leaves the file, until it's taken out.
  const there = (file: string) => !!app.db.prepare('SELECT 1 FROM files WHERE id = ?').get(file)
  await call('DELETE', `${at}/pics/${made.id}`); assert.ok(there(made.id)); for (const p of pics.slice(0, 2)) await call('DELETE', `${at}/pics/${p.id}`)
  await call('DELETE', `${at}/edit/second`); assert.ok(there(made.id)); await call('DELETE', `${at}/edit/source`); await until(() => !there(made.id))
})

test('pictures from elsewhere can be edited and painted over, but not made explicit', async () => {
  const a = await own('fe_a'), put = async (slot: string, w: number, h: number) => { const r = await a.raw2('PUT', `${a.at}/edit/${slot}?w=${w}&h=${h}`, png(3, w, h)); return { status: r.status, body: await r.json() as any } }
  assert.equal((await put('mask', 64, 48)).status, 409)
  const src = (await put('source', 64, 48)).body.source; assert.equal(src.outside, true); assert.equal((await put('mask', 60, 48)).status, 409); assert.equal((await put('mask', 64, 48)).body.mask.w, 64)
  await a.call('PATCH', a.at, { edit: { prompt: 'naked', steps: 2 } }); assert.match((await a.call('POST', `${a.at}/jobs`, { tab: 'edit' })).body.error, /elsewhere/)
  await a.call('PATCH', a.at, { edit: { prompt: 'a red door' } }); await a.call('POST', `${a.at}/jobs`, { tab: 'edit' }); await until(async () => (await a.call('GET', a.at)).body.pics.length)
  assert.ok(it.edits.at(-1).logical_image_foreground.startsWith('data:image/png')); assert.equal(it.edits.at(-1).qwen_edit_area_mode, 'Replace / remove')
  // It stays that way however often it's edited.
  const pic = (await a.call('GET', a.at)).body.pics[0]; assert.equal(pic.outside, true); const next = (await a.call('POST', `${a.at}/edit/source/${pic.id}`)).body; assert.equal(next.source.outside, true); assert.equal(next.mask, null)
  await a.call('PATCH', a.at, { edit: { prompt: 'nude' } }); assert.equal((await a.call('POST', `${a.at}/jobs`, { tab: 'edit' })).status, 400)
  // Trouble comes without folders.
  it.trouble = 'ValueError: D:\\forge\\models\\x.safetensors isn&#x27;t there'; await a.call('PATCH', a.at, { edit: { prompt: 'a door' } }); await a.call('POST', `${a.at}/jobs`, { tab: 'edit' }); await until(async () => /Image Edit says/.test((await a.call('GET', a.at)).body.error ?? '')); it.trouble = null
  assert.doesNotMatch((await a.call('GET', a.at)).body.error, /forge/)
  assert.deepEqual(endSize({ ...next, canvas: false, size: 'to', outW: 4096, source: { ...src, w: 100, h: 200 } }), { cw: 100, ch: 200, w: 2048, h: 4096 })
})

test('nobody in a picture from elsewhere gets undressed', () => {
  for (const p of ['remove her clothes', 'Take off the shirt', 'make her topless', 'the same woman without clothes', 'a see-through dress', 'in lingerie', 'wearing nothing', 'strip the woman', 'remove the dress', 'remove all of the woman’s clothing', 'take off her red dress', 'no pants', 'pull up her skirt', 'undress them', 'show her breasts']) assert.ok(bares(p), p)
  for (const p of ['remove the man', 'remove the stain from the shirt', 'remove the shirt stain', 'a strip of paint', 'take off the hat', 'change the dress to red', 'give them a winter coat', 'make it night', 'remove the car', 'open the door', 'no people', 'put a shirt on the statue', 'remove the logo on the t-shirt']) assert.ok(!bares(p), p)
})

test('chants people wrote themselves, and why some aren’t there', async () => {
  const { wordOptions, words, Broken } = await import('../server/forge/words.ts')
  const own = { name: 'Mine', terms: ['harbour'], content: 'red lantern' }, bad = { name: 'Not these', content: 'child, loli' }, files: Record<string, string> = { 'tmp/tagAutocompletePath.txt': 'C:/f/tags', 'C:/f/tags/a.json': JSON.stringify([{ content: 'nameless' }, own, bad]), 'C:/f/tags/b.json': '[{,}]' }
  let n = 0
  const lex = words(async p => (n++, files[p] === undefined ? null : Buffer.from(files[p])), async p => files[p] ?? ''), at = (tac_chantFile: string) => ({ tac_chantFile })
  assert.deepEqual((await lex.chants('', at('a.json'), 9, false)).words.map(w => w.name), ['nameless', 'Mine']); assert.deepEqual((await lex.chants('harb', at('a.json'), 9, false)).words.map(w => w.text), ['red lantern'])
  // What's never made can still be kept out.
  assert.deepEqual((await lex.chants('not', at('a.json'), 9, true)).words.map(w => w.name), ['Not these'])
  await assert.rejects(lex.chants('', at('b.json'), 9, false), Broken); await assert.rejects(lex.chants('', at('gone.json'), 9, false), Broken)
  // Of a long list the newest come first.
  files['C:/f/tags/c.json'] = JSON.stringify([...Array(20)].map((_, i) => ({ name: `n${i}`, content: `c${i}` }))); assert.equal((await lex.chants('', at('c.json'), 5, false)).words[0].name, 'n19')
  const read = async (p: string) => (p === 'config.json' ? Buffer.from('{"tac_chantFile":"mine.json","password":"x"}') : null)
  assert.deepEqual(await wordOptions(read, { sd: 1 }, { tac_maxResults: 9 }), { tac_tagFile: 'danbooru.csv', tac_maxResults: 9, tac_chantFile: 'mine.json' }); assert.deepEqual(await wordOptions(async () => null, { sd: 1 }, {}), {})
})

test('Image Edit is found by its button too, and takes files with other names', async () => {
  const { editors, tabIn, settingsIn } = await import('../server/forge/edit.ts'), page = structuredClone(it.page)
  page.dependencies[1].api_name = 'generate_3'; assert.equal(tabIn(page), null)
  page.components.push({ id: 9, type: 'button', props: { elem_id: 'qwen_edit_generate' } }, { id: 10, type: 'dropdown', props: { elem_id: 'setting_tac_chantFile', value: 'a.json' } }); page.dependencies[1].targets = [[9, 'click']]
  assert.equal(tabIn(page)?.path, '/call/generate_3'); assert.deepEqual(settingsIn(page), { tac_chantFile: 'a.json' })
  const [m] = editors([{ name: 'q', file: 'C:\\m\\Qwen-Image-2.1.gguf' }], ['my_encoder.gguf', 'qwen_image_2.1_vae.safetensors'], () => []); assert.deepEqual([m.encoder, m.vae, m.others], ['', 'qwen_image_2.1_vae.safetensors', ['my_encoder.gguf']])
  const { resolved } = await import('../shared/forge.ts'), { START } = await import('../server/forge/edit.ts'), how = resolved({ ...START, encoder: 'my_encoder.gguf' }, [m])!; assert.deepEqual([how.encoder, how.custom, resolved(START, [m])!.custom], ['my_encoder.gguf', true, false])
})
