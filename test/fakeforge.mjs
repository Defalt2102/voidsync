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
  const server = createServer((req, res) => {
    const parts = []
    req.on('data', d => parts.push(d)).on('end', async () => {
      const u = new URL(req.url, 'http://x'), say = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }, path = u.pathname.replace('/sdapi/v1/', '')
      if (it.down) return req.socket.destroy()
      it.calls.push(`${req.method} ${u.pathname}`)
      if (u.pathname === '/sd_extra_networks/thumb') { if (/(moon_xl|soft_light)\.preview\.png$/.test(u.searchParams.get('filename'))) { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(png(4, 512, 768)) } return say(404, {}) }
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
