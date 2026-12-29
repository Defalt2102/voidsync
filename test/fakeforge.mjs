/** Stands in for Forge: answers like its API, and paints plain coloured pictures step by step. */
import { createServer } from 'node:http'
import { crc32, deflateSync } from 'node:zlib'

export function png(n = 0, w = 64, h = 64) {
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(b)); return Buffer.concat([len, b, crc]) }
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2], 8)
  const line = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) line.set([(n * 67 + 90) % 256, (n * 41 + x / w * 90) % 256, (n * 97 + 160) % 256], 1 + x * 3)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(line)))), chunk('IEND', Buffer.alloc(0))])
}
/** `asked` is what it was told to make. `step` is how long one takes in ms. `foreign` is the task of someone using Forge itself. */
export function fakeForge({ step = 60 } = {}) {
  const it = { asked: [], calls: [], step, foreign: null, fail: null, down: false, now: null, url: '', stop: false }
  const lists = {
    options: { sd_model_checkpoint: 'moon_xl.safetensors [abc123]' }, 'sd-models': [{ title: 'moon_xl.safetensors [abc123]', model_name: 'moon_xl', filename: 'D:\\forge\\models\\moon_xl.safetensors' }, { title: 'sun_xl.safetensors', model_name: 'sun_xl', filename: 'D:\\forge\\models\\sun_xl.safetensors' }],
    'sd-modules': [{ model_name: 'sdxl_vae.safetensors', filename: 'D:\\forge\\VAE\\sdxl_vae.safetensors' }], samplers: [{ name: 'Euler a' }, { name: 'DPM++ 2M' }], schedulers: [{ name: 'automatic', label: 'Automatic' }, { name: 'karras', label: 'Karras' }],
    upscalers: [{ name: 'None' }, { name: 'Lanczos' }, { name: 'R-ESRGAN 4x+ Anime6B' }], 'latent-upscale-modes': [{ name: 'Latent' }], 'prompt-styles': [{ name: 'None', prompt: '', negative_prompt: '' }, { name: 'Night sky', prompt: 'stars, deep blue', negative_prompt: 'daylight' }],
    loras: [{ name: 'soft_light', alias: 'x', path: 'D:\\forge\\Lora\\soft_light.safetensors', metadata: {} }, { name: 'ink_lines', path: 'D:\\forge\\Lora\\ink_lines.safetensors' }], embeddings: { loaded: { easynegative: {} }, skipped: {} },
  }
  // As the files in Forge's folder and its page are.
  const shape = (o = {}) => ({ sampler: 'Euler a', scheduler: 'Automatic', step: 24, cfg: 5, width: 0, height: 0, batch_size: 1, ...o }), same = o => shape({ sampler: 'Use same sampler', scheduler: 'Use same scheduler', ...o })
  it.files = {
    'presets/builtin.json': JSON.stringify([{ name: 'SDXL', arch: 'xl', t2i: shape(), hr: same(), i2i: shape() }, { name: 'Qwen-Image-2.1', arch: 'qwen21', shift: true, t2i: shape({ shift: 0.69 }), hr: same(), i2i: shape() }, { name: 'Wan', arch: 'wan', shift: true, fps: 16, t2i: shape({ batch_size: 81, shift: 8 }), hr: same(), i2i: shape() }]),
    'presets/overrides.json': JSON.stringify({ xl: { name: 'SDXL', arch: 'xl', t2i: shape({ sampler: 'DPM++ 2M', scheduler: 'Karras', step: 31, cfg: 4.5, width: 832, height: 1216, batch_size: 2 }), hr: same({ step: 12, cfg: 3 }), i2i: shape() } }),
    'presets/user.json': JSON.stringify([{ name: 'Night harbour', arch: 'xl', shift: true, t2i: shape({ step: 9, cfg: 1, width: 1024, height: 1024, shift: 3 }), hr: same({ sampler: 'DPM++ 2M', step: 5, cfg: 2, shift: 4 }), i2i: shape() }]),
    'tmp/tagAutocompletePath.txt': 'C:/AI/forge/extensions/tagcomplete/tags',
    'C:/AI/forge/extensions/tagcomplete/tags/danbooru.csv': 'night_sky,0,90000,"starry_night"\nharbor,0,4000,"harbour,port"\nnight,0,500000,\nlighthouse_(landmark),0,900,\nnight_painter,1,300,\nloli,0,99999,"night_child"\n',
    'C:/AI/forge/extensions/tagcomplete/tags/mine.json': JSON.stringify([{ name: 'Basic-HighQuality', terms: 'Basic,Best,Quality', content: '(masterpiece, best quality)', color: 1 }, { name: 'Basic-NegativePrompt', terms: 'Basic,Negative', content: '(worst quality, low quality)', color: 3 }]),
  }
  Object.assign(lists.options, { forge_preset: 'SDXL', forge_preset_models: { 'Night harbour': { checkpoint: 'sun_xl.safetensors', modules: ['D:\\forge\\VAE\\sdxl_vae.safetensors'], dtype: 'float8-e4m3fn' } }, })
  // The API leaves out what extensions added, as Neo's own ControlNet has it list the options too early.
  it.files['config.json'] = JSON.stringify({ sd_model_checkpoint: 'x', tac_tagFile: 'danbooru.csv', tac_chantFile: 'mine.json', tac_maxResults: 5 })
  lists['cmd-flags'] = { disable_preset: null, sort_preset: false }
  lists['sd-models'].push({ title: 'qwen_image_2.1_fp8.safetensors', model_name: 'qwen_image_2.1_fp8', filename: 'D:\\forge\\models\\qwen_image_2.1_fp8.safetensors' })
  lists['sd-modules'].push({ model_name: 'qwen3vl_8b_int8.safetensors', filename: 'D:\\forge\\te\\qwen3vl_8b_int8.safetensors' }, { model_name: 'qwen_image_2.1_vae.safetensors', filename: 'D:\\forge\\VAE\\qwen_image_2.1_vae.safetensors' })
  const part = (type, props = {}) => ({ type, props }), byId = (type, elem_id, value) => part(type, { elem_id, value }), named = (type, label, value) => part(type, { label, value })
  const takes = [part('textbox', { visible: false }), part('textbox', { elem_id: 'qwen_0a', elem_classes: ['logical_image_background'] }), byId('image', 'image_edit_reference2'), byId('image', 'image_edit_reference3'), byId('textbox', 'qwen_edit_instruction', ''), named('textbox', 'Negative prompt (Dev)', ''), byId('dropdown', 'qwen_edit_resolution', 768), named('slider', 'Steps', 12), byId('textbox', 'qwen_edit_seed', '-1'), byId('dropdown', 'image_edit_sampler'), byId('dropdown', 'image_edit_schedule'),
    byId('dropdown', 'setting_sd_model_checkpoint'), byId('dropdown', 'setting_sd_modules', []), byId('dropdown', 'forge_ui_dtype', 'Automatic'), named('checkbox', 'Cache reference attention', true), part('checkbox', { value: false }), part('textbox', { elem_id: 'qwen_0b', elem_classes: ['logical_image_foreground'] }), named('slider', 'Painted edge blending', 8), byId('radio', 'qwen_edit_area_mode', 'Standard'), byId('textbox', 'fibo_edit_result_description', ''), byId('checkbox', 'image_edit_keep_metadata', true), named('slider', 'CFG', 1), named('checkbox', 'Preserve tone', false),
    byId('checkbox', 'image_edit_canvas_enabled', false), ...['left', 'right', 'top', 'bottom'].map(s => byId('number', `image_edit_canvas_${s}`, 0)), byId('slider', 'image_edit_seam_blend', 32), named('number', 'Shrink by', 1), byId('slider', 'image_edit_batch_count', 1), part('textbox', { value: '' }), part('textbox', { value: '' }), byId('radio', 'image_edit_fibo_shift_mode', 'Manual'), byId('slider', 'image_edit_fibo_shift', 1.15), byId('checkbox', 'image_edit_fibo_rope', false),
    byId('checkbox', 'image_edit_output_size_enabled', false), byId('radio', 'image_edit_output_size_mode', 'Resize to'), byId('number', 'image_edit_output_width', 1024), byId('number', 'image_edit_output_height', 1024), byId('slider', 'image_edit_output_scale', 1), byId('radio', 'image_edit_qwen_shift_mode', 'Manual'), byId('slider', 'image_edit_qwen_shift', 0.69), byId('checkbox', 'image_edit_qwen_rope', false), byId('checkbox', 'image_edit_custom_components', false), byId('dropdown', 'image_edit_custom_vae')]
  const all = [...takes, ...['image', 'file', 'textbox', 'gallery', 'state', 'textbox', 'html'].map(t => part(t))].map((c, i) => ({ id: 100 + i, ...c }))
  it.page = { version: '4.40.0', components: all, dependencies: [{ id: 0, api_name: 'other', inputs: [], outputs: [] }, { id: 1, api_name: 'image_edit_generate', inputs: takes.map((_, i) => 100 + i), outputs: all.slice(takes.length).map(c => c.id) }] }
  /** What Image Edit was given, by name. `trouble` is what it answers instead of making one. */
  it.edits = []; it.trouble = null; it.lent = []
  const calls = new Map(), results = new Map()
  async function edit(row) {
    const e = Object.fromEntries(row.map((v, i) => [takes[i].props.elem_classes?.[0] ?? takes[i].props.elem_id ?? takes[i].props.label ?? `#${i}`, v])); it.edits.push(e)
    const keep = { __type__: 'update' }, n = e.image_edit_batch_count, crop = !e.qwen_edit_instruction, files = []
    if (it.trouble) return [keep, keep, keep, keep, keep, keep, `<div class='error'>${it.trouble}</div>`]
    it.stop = false; it.now = { id: row[0], at: 0, of: e.Steps, no: 0, count: n }
    for (let i = 0; i < n && !it.stop; i++) { it.now.no = i; for (it.now.at = 0; it.now.at < e.Steps && !it.stop; it.now.at++) await new Promise(r => setTimeout(r, it.step)); if (it.stop) break; const path = `D:\\forge\\output\\edit ${results.size}.png`; results.set(path.replaceAll('\\', '/'), png(700 + results.size, 320, 240)); files.push({ path, seed: `${18000000000000000000n + BigInt(i)}` }) }
    it.now = null
    if (!files.length) return [keep, keep, keep, keep, keep, keep, '<p>Edit cancelled.</p>']
    return [{ path: 'x' }, { path: files.at(-1).path }, crop ? '' : files.at(-1).seed, { ...keep, value: crop ? [] : files.map((f, i) => ({ image: { path: f.path }, caption: `${i + 1} · seed ${f.seed}` })) }, null, 'data:,', '<p>Saved.</p>']
  }
  const server = createServer((req, res) => {
    const parts = []
    req.on('data', d => parts.push(d)).on('end', async () => {
      const u = new URL(req.url, 'http://x'), say = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }, path = u.pathname.replace('/sdapi/v1/', '')
      if (it.down) return req.socket.destroy()
      it.calls.push(`${req.method} ${u.pathname}`)
      if (u.pathname === '/sd_extra_networks/thumb') { if (/(moon_xl|soft_light)\.preview\.png$/.test(u.searchParams.get('filename'))) { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(png(4, 512, 768)) } return say(404, {}) }
      if (u.pathname.startsWith('/file=')) { const f = decodeURIComponent(u.pathname.slice(6)), b = it.files[f] ?? results.get(f); if (b === undefined) return say(404, {}); res.writeHead(200, { etag: `"${crc32(Buffer.from(b))}"` }); return res.end(req.method === 'HEAD' ? undefined : b) }
      if (u.pathname === '/config') return it.locked ? say(401, {}) : say(200, it.page)
      if (u.pathname === '/upload') { it.lent.push(Buffer.concat(parts)); return say(200, [`C:\\Temp\\gradio\\${it.lent.length}.png`]) }
      if (u.pathname === '/call/image_edit_generate') { const id = `e${calls.size}`; calls.set(id, edit(JSON.parse(Buffer.concat(parts)).data)); return say(200, { event_id: id }) }
      if (calls.has(u.pathname.split('/').at(-1))) { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('event: heartbeat\ndata: null\n\n'); return res.end(`event: complete\ndata: ${JSON.stringify(await calls.get(u.pathname.split('/').at(-1)))}\n\n`) }
      if (path.startsWith('refresh-')) return say(200, null)
      if (req.method === 'GET' && path in lists) return say(200, lists[path])
      if (path === 'progress') { const t = it.foreign ?? it.now; return say(200, { progress: t ? t.at / t.of : 0, eta_relative: t ? 3 : 0, state: { job_no: t?.no ?? 0, job_count: t?.count ?? 0 }, current_task: null, current_image: null }) }
      if (u.pathname === '/internal/progress') { const q = JSON.parse(Buffer.concat(parts)), t = it.now, on = !it.foreign && t?.id === q.id_task, k = on ? t.no * t.of + t.at : -1; return say(200, { active: on, queued: !on, completed: false, ...(on && { progress: (t.no + t.at / t.of) / t.count, eta: 3, live_preview: k > 1 && k !== q.id_live_preview ? `data:image/png;base64,${png(t.at + 20, 104, 152).toString('base64')}` : null, id_live_preview: k }) }) }
      if (path === 'interrupt') { it.stop = true; return say(200, {}) }
      if (path === 'txt2img') {
        const body = JSON.parse(Buffer.concat(parts)); it.asked.push(body)
        while (it.foreign) await new Promise(r => setTimeout(r, 30))
        if (it.fail) return say(500, it.fail)
        it.stop = false; it.now = { id: body.force_task_id, at: 0, of: body.steps, no: 0, count: body.n_iter }
        const k = body.enable_hr ? body.hr_scale : 1, images = [], seeds = []
        for (let i = 0; i < body.n_iter && !it.stop; i++) { it.now.no = i; for (it.now.at = 0; it.now.at < body.steps && !it.stop; it.now.at++) await new Promise(r => setTimeout(r, it.step)); const seed = (body.seed < 0 ? 4000 + it.asked.length * 10 : body.seed) + i; seeds.push(seed); images.push(png(seed, Math.round(body.width * k), Math.round(body.height * k)).toString('base64')) }
        it.now = null
        const grid = images.length > 1 ? [png(1).toString('base64')] : []
        return say(200, { images: [...grid, ...images], parameters: {}, info: JSON.stringify({ seed: seeds[0], all_seeds: seeds, index_of_first_image: grid.length }) })
      }
      say(404, { detail: 'Not Found' })
    })
  })
  return { it, start: () => new Promise(r => server.listen(0, () => { it.url = `http://localhost:${server.address().port}`; r(it.url) })), stop: () => { server.close(); server.closeAllConnections() } }
}
