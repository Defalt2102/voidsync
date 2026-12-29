/**
 * Stable Diffusion blocks: the server talks to the owner's Forge, one picture at a time, and everyone on the board sees the same.
 * Only admins can place one. On a shared board others watch, and make pictures too once an admin allows it (`open`).
 * Browsers never hear Forge's address or where its files lie, and only names it lists itself are passed on to it.
 */
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { join } from 'node:path'
import { Router, type Request } from 'express'
import { z } from 'zod'
import { HEAD, sniff } from '../shared/media.ts'
import type { Block, Forge, ForgeJob, ForgePic, ForgeSet, ForgeStock } from '../shared/types.ts'
import { refused, isExplicit } from '../shared/forge.ts'
import type { DB } from './db.ts'
import type { files } from './files.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { preview } from './previews.ts'

/** The one address this ever asks. It has no HTTPS, so browsers couldn't load it from a page that has. */
export const FORGE = 'http://nuggetguild.com:7860'
/** Pictures a block keeps. Forge keeps all of them in its own folder. */
const KEPT = 24, WAITING = 12, EACH = 3, BEAT = 700, MOST = 256 * 1048576, DAY = 86_400_000

const name = z.string().max(300), eight = z.number().int().min(256).max(2048).multipleOf(8)
const settings = z.object({
  prompt: z.string().max(6000, 'This prompt is too long.'), negative: z.string().max(6000, 'This prompt is too long.'), styles: z.array(name).max(20), model: name, modules: z.array(name).max(6).nullable(),
  sampler: name, scheduler: name, steps: z.number().int().min(1).max(100), cfg: z.number().min(1).max(20), w: eight, h: eight, count: z.number().int().min(1).max(4), seed: z.number().int().min(-1).max(4294967295),
  hires: z.boolean(), upscaler: name, scale: z.number().min(1.1).max(2.5), hiresSteps: z.number().int().min(0).max(60), denoise: z.number().min(0.05).max(1), explicit: z.boolean(),
})
export const START: ForgeSet = { prompt: '', negative: '', styles: [], model: '', modules: null, sampler: '', scheduler: '', steps: 26, cfg: 5.5, w: 1024, h: 1024, count: 1, seed: -1, hires: false, upscaler: '', scale: 1.5, hiresSteps: 12, denoise: 0.35, explicit: false }

type Kept = { set: ForgeSet; open: boolean; pics: (ForgePic & { set: ForgeSet })[] }
interface Place { key: string; desk: number | null; block: string; owner: number }
interface Job { view: ForgeJob; place: Place; set: ForgeSet; count: number; title: string; done?: boolean; /** Forge is at it. */ active?: boolean; /** How many were whole when it was stopped. */ finished?: number; shot?: Buffer; at?: number }
interface Stock { shown: ForgeStock; models: Map<string, string>; modules: Map<string, string>; paths: Map<string, string>; at: number }

class Unwell extends Error {}
export function forge(db: DB, hub: Hub, uploads: Pick<ReturnType<typeof files>, 'put' | 'drop' | 'more'>, url: string, covers: string) {
  /** Not `fetch`, which gives up after five minutes without an answer. A big picture can take longer. */
  const load = (method: string, path: string, body?: unknown, ms = 15_000) => new Promise<{ status: number; body: Buffer }>((ok, no) => {
    if (!url) return no(new Unwell('This is a demo, so there’s no Stable Diffusion here.'))
    const said = body === undefined ? undefined : JSON.stringify(body), away = () => no(new Unwell('Stable Diffusion doesn’t answer. Is Forge running?'))
    const req = request(url + path, { method, headers: { Accept: 'application/json', ...(said && { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(said) }) } }, res => {
      const parts: Buffer[] = []
      let size = 0
      res.on('data', (d: Buffer) => { size += d.length; if (size > MOST) req.destroy(new Error('Too much.')); else parts.push(d) })
      res.on('end', () => { clearTimeout(timer); ok({ status: res.statusCode ?? 0, body: Buffer.concat(parts) }) })
      res.on('error', () => { clearTimeout(timer); away() })
    })
    const timer = setTimeout(() => req.destroy(new Error('Too slow.')), ms)
    req.on('error', () => { clearTimeout(timer); away() })
    req.end(said)
  })
  async function ask(method: string, path: string, body?: unknown, ms?: number): Promise<any> {
    const r = await load(method, `/sdapi/v1/${path}`, body, ms)
    if (r.status === 404) throw new Unwell('Forge is running, but without its API. Start it with --api.')
    if (r.status === 401) throw new Unwell('Forge asks for a password. Start it without --api-auth.')
    let out: any = null
    try { out = JSON.parse(r.body.toString()) } catch { /* said below */ }
    if (r.status >= 400) throw new Unwell(tell(out))
    return out
  }
  /** Forge's own words, if they're worth showing. */
  function tell(o: any) {
    const s = [o?.errors, o?.detail, o?.error].find(x => typeof x === 'string' && x.trim() && !/[\\/]/.test(x)) as string | undefined
    return /memory/i.test(`${o?.error} ${o?.errors}`) ? 'The graphics card ran out of memory. Try a smaller picture.' : s ? `Forge says: ${s.trim().slice(0, 200)}` : 'Forge couldn’t make this picture.'
  }

  // What it has to offer. Whatever a version doesn't know stays empty.
  let stock: Stock | null = null, getting: Promise<Stock> | null = null
  const list = async (path: string) => { try { const x = await ask('GET', path); return Array.isArray(x) ? x : [] } catch { return [] } }
  const names = (all: any[], key = 'name') => [...new Set(all.map(x => x?.[key]).filter((x): x is string => typeof x === 'string' && !!x))]
  async function look(): Promise<Stock> {
    // Says why, if it doesn't answer at all.
    const options = await ask('GET', 'options')
    // While it paints, these would wait until it's done.
    if (!queue.length) await Promise.all(['refresh-checkpoints', 'refresh-vae', 'refresh-embeddings', 'refresh-loras'].map(p => ask('POST', p, undefined, 5000).catch(() => {})))
    const [models, modules, vaes, samplers, schedulers, upscalers, latent, styles, loras, words] = await Promise.all([...['sd-models', 'sd-modules', 'sd-vae', 'samplers', 'schedulers', 'upscalers', 'latent-upscale-modes', 'prompt-styles', 'loras'].map(list), ask('GET', 'embeddings').catch(() => null)])
    const byName = new Map(names(models, 'model_name').map(n => [n, models.find((m: any) => m.model_name === n)])), extra = [...modules, ...vaes], paths = new Map<string, string>(), now = String(options?.sd_model_checkpoint ?? '')
    for (const [n, m] of byName) if (typeof m.filename === 'string') paths.set(`model:${n}`, m.filename)
    for (const l of loras) if (typeof l?.path === 'string') paths.set(`lora:${l.name}`, l.path)
    const text = (x: unknown) => (typeof x === 'string' ? x : '')
    return {
      at: Date.now(), paths, models: new Map([...byName].map(([n, m]) => [n, text(m.title) || n])), modules: new Map(names(extra, 'model_name').map(n => [n, text(extra.find((m: any) => m.model_name === n).filename) || n])),
      shown: {
        models: [...byName.keys()].sort((a, b) => a.localeCompare(b)), model: [...byName].find(([n, m]) => m.title === now || n === now || now.startsWith(`${n}.`))?.[0] ?? '', modules: names(extra, 'model_name'),
        samplers: names(samplers), schedulers: names(schedulers).map(n => ({ name: n, label: text(schedulers.find((s: any) => s.name === n).label) || n })), upscalers: [...names(upscalers).filter(n => n !== 'None'), ...names(latent)],
        styles: names(styles).map(n => { const s = styles.find((x: any) => x.name === n); return { name: n, prompt: text(s.prompt), negative: text(s.negative_prompt) } }).filter(s => s.prompt || s.negative), loras: names(loras).sort((a, b) => a.localeCompare(b)), embeddings: Object.keys(words?.loaded ?? {}),
      },
    }
  }
  /** Looked at again after a minute, so what was just put into Forge's folders shows up. */
  function offer(fresh = 60_000): Promise<Stock> {
    if (stock && Date.now() - stock.at < fresh) return Promise.resolve(stock)
    return getting ??= look().then(s => (stock = s)).finally(() => { getting = null })
  }

  // Which block it is, and who's there.
  const isAdmin = (id: number) => !!(db.prepare('SELECT admin FROM users WHERE id = ?').get(id) as any)?.admin
  const peopleOf = (p: Place) => (p.desk ? (db.prepare('SELECT user_id FROM desk_members WHERE desk_id = ?').all(p.desk) as any[]).map(m => m.user_id as number) : [p.owner])
  const toPlace = (key: string): Place => { const [, kind, id, block] = key.match(/^([ud])(\d+)\/(.+)$/)!; return { key, desk: kind === 'd' ? +id : null, block, owner: kind === 'u' ? +id : 0 } }
  const there = (p: Place) => {
    const row = (p.desk ? db.prepare('SELECT data FROM desk_blocks WHERE desk_id = ? AND id = ?').get(p.desk, p.block) : db.prepare('SELECT data FROM blocks WHERE user_id = ? AND id = ?').get(p.owner, p.block)) as any
    return !!row && (JSON.parse(row.data) as Block).type === 'diffusion'
  }
  /** On a shared board, as long as an admin is on it. */
  const sees = (p: Place, me: number) => { const on = peopleOf(p); return on.includes(me) && on.some(isAdmin) && there(p) }
  function at(req: Request): Place {
    const desk = Number(req.params.desk), me = req.user.id, p = toPlace(`${desk ? `d${desk}` : `u${me}`}/${parse(z.string().min(1).max(40), req.params.block)}`)
    if (!Number.isInteger(desk) || desk < 0 || !sees(p, me)) throw new HttpError(404, 'This block isn’t there anymore.')
    return p
  }
  const read = (key: string): Kept | null => { const row = db.prepare('SELECT data FROM forges WHERE place = ?').get(key) as any; return row ? JSON.parse(row.data) : null }
  const kept = (p: Place): Kept => read(p.key) ?? { set: START, open: false, pics: [] }
  const write = (p: Place, k: Kept) => void db.prepare('INSERT INTO forges (place, data) VALUES (?, ?) ON CONFLICT DO UPDATE SET data = excluded.data, gone = NULL').run(p.key, JSON.stringify(k))
  function mayUse(req: Request, p: Place) { if (!req.user.admin && !kept(p).open) throw new HttpError(403, 'Only admins make pictures here.') }
  uploads.more.made = (id, me) => (db.prepare('SELECT place FROM forges WHERE instr(data, ?)').all(`"${id}"`) as any[]).some(r => sees(toPlace(r.place), me))

  const bare = (pics: Kept['pics']): ForgePic[] => pics.map(({ set: _, ...p }) => p)
  const queue: Job[] = [], errors = new Map<string, string>()
  const jobsOf = (p: Place) => queue.flatMap((j, i) => (j.place.key === p.key ? [{ ...j.view, ahead: i }] : []))
  const tellAll = (p: Place, now: Partial<Forge>) => hub.send(peopleOf(p), { t: 'forge', desk: p.desk, block: p.block, now })
  const tellJobs = () => { for (const p of new Map(queue.map(j => [j.place.key, j.place])).values()) tellAll(p, { jobs: jobsOf(p) }) }
  const view = (p: Place): Forge => { const k = kept(p); return { set: k.set, open: k.open, pics: bare(k.pics), jobs: jobsOf(p), error: errors.get(p.key) ?? null } }

  async function make(j: Job) {
    const s = j.set, has = await offer(10 * 60_000), known = (x: string, all: string[]) => (all.includes(x) ? x : undefined)
    const up = known(s.upscaler, has.shown.upscalers) ?? has.shown.upscalers.find(u => /esrgan.*anime/i.test(u)) ?? has.shown.upscalers.find(u => /esrgan|dat|ultrasharp/i.test(u)) ?? has.shown.upscalers[0]
    if (j.done) return
    j.at = Date.now()
    const id = `task(voidsync-${j.view.id})`, sampler = known(s.sampler, has.shown.samplers), scheduler = known(s.scheduler, has.shown.schedulers.map(x => x.name)), modules = s.modules?.flatMap(m => has.modules.get(m) ?? [])
    const answer = ask('POST', 'txt2img', {
      prompt: s.prompt, negative_prompt: s.negative, styles: s.styles.filter(n => has.shown.styles.some(x => x.name === n)), ...(sampler && { sampler_name: sampler }), ...(scheduler && { scheduler }),
      steps: s.steps, cfg_scale: s.cfg, width: s.w, height: s.h, seed: s.seed, batch_size: 1, n_iter: s.count,
      // Forge leaves the second pass without guidance, or fails, unless it's told both.
      ...(s.hires && up && { enable_hr: true, hr_upscaler: up, hr_scale: s.scale, hr_second_pass_steps: s.hiresSteps, denoising_strength: s.denoise, hr_cfg: s.cfg, hr_additional_modules: ['Use same choices'] }),
      // Kept afterwards, as loading a model again for each picture takes longer than making it.
      override_settings: { ...(has.models.has(s.model) && { sd_model_checkpoint: has.models.get(s.model) }), ...(modules && { forge_additional_modules: modules }) }, override_settings_restore_afterwards: false,
      send_images: true, save_images: true, do_not_save_grid: true, force_task_id: id,
    }, 45 * 60_000)
    let over = false
    const watch = (async () => {
      let last = -1
      while (!over) {
        await new Promise(r => setTimeout(r, BEAT))
        if (over) break
        // Asks about this one alone, as someone else may be using Forge itself. Theirs is neither shown nor stopped here.
        const got = await load('POST', '/internal/progress', { id_task: id, id_live_preview: last, live_preview: true }).catch(() => null)
        let p: any = null
        try { if (got?.status === 200) p = JSON.parse(got.body.toString()) } catch { /* the next time */ }
        if (over || !p?.active) continue
        j.active = true
        if (typeof p.live_preview === 'string') { j.shot = Buffer.from(p.live_preview.replace(/^data:[^,]*,/, ''), 'base64'); j.view.shot++; last = Number(p.id_live_preview) }
        const part = Number(p.progress) || 0
        if (part > 0) j.view.part = Math.min(1, part)
        j.view.left = part > 0 && p.eta > 0 ? Math.round(p.eta) : null
        tellAll(j.place, { jobs: jobsOf(j.place) })
      }
    })()
    let made: any
    try { made = await answer } finally { over = true; await watch }
    let info: any = {}
    try { info = JSON.parse(made?.info) } catch { /* no seeds then */ }
    // The first can be an overview of all of them. Of what was stopped only finished ones stay.
    const from = Number(info.index_of_first_image) || 0, images: string[] = (Array.isArray(made?.images) ? made.images : []).slice(from, from + (j.view.stopping ? j.finished ?? 0 : s.count))
    if (!images.length && !j.view.stopping) throw new Unwell('Forge sent no picture back.')
    // The block went in the meantime.
    if (!there(j.place)) return
    const fresh: Kept['pics'] = []
    for (const [i, raw] of images.entries()) {
      const buf = Buffer.from(raw.replace(/^data:[^,]*,/, ''), 'base64'), [w, h] = sizeOf(buf) ?? [s.w, s.h], seed = Number(info.all_seeds?.[i] ?? info.seed ?? s.seed)
      const file = await uploads.put(buf, { user: j.view.by, w, h, name: `${j.title || 'Picture'} ${seed}` })
      fresh.unshift({ id: file, w, h, seed, by: j.view.by, at: Date.now(), title: j.title, explicit: j.view.explicit, set: { ...s, seed } })
    }
    const k = kept(j.place), all = [...fresh, ...k.pics]
    write(j.place, { ...k, pics: all.slice(0, KEPT) })
    for (const p of all.slice(KEPT)) lose(p.id)
    tellAll(j.place, { pics: bare(all.slice(0, KEPT)) })
  }
  const lose = (id: string) => void uploads.drop(id).catch(e => console.error('Deleting a picture failed:', e))
  const sizeOf = (b: Buffer): [number, number] | null => (sniff(b.subarray(0, HEAD)) === 'image/png' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null)

  let running = false
  async function work() {
    if (running) return
    running = true
    try {
      for (let j = queue[0]; j; j = queue[0]) {
        const { place } = j
        try { await make(j) } catch (e) {
          if (!(e instanceof Unwell)) console.error('Stable Diffusion:', e)
          if (!j.view.stopping && !j.done) { errors.set(place.key, e instanceof Unwell ? e.message : 'Something broke on our side. Try again.'); tellAll(place, { error: errors.get(place.key)! }) }
        }
        const i = queue.indexOf(j)
        if (i >= 0) queue.splice(i, 1)
        tellAll(place, { jobs: jobsOf(place) }); tellJobs()
      }
    } finally { running = false }
  }

  const r = Router(), limit = rateLimiter(60, 10 * 60_000, 'That’s a lot of pictures. Wait a few minutes and try again.'), typing = rateLimiter(600, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')
  const base = '/forge/:desk/:block'
  r.get(base, (req, res) => {
    const p = at(req), me = req.user.id
    // Moved here from another board: what it was set to comes along, its pictures don't.
    if (req.user.admin && !read(p.key)) {
      const from = (db.prepare("SELECT place, data FROM forges WHERE substr(place, instr(place, '/') + 1) = ?").all(p.block) as any[]).find(x => peopleOf(toPlace(x.place)).includes(me))
      if (from) { write(p, { set: JSON.parse(from.data).set, open: false, pics: [] }); tellAll(p, view(p)) }
    }
    res.json(view(p))
  })
  r.get(`${base}/stock`, async (req, res) => {
    const p = at(req)
    mayUse(req, p)
    try { res.json((await offer()).shown) } catch (e) { throw e instanceof Unwell ? new HttpError(502, e.message) : e }
  })
  r.patch(base, (req, res) => {
    const p = at(req), k = kept(p), body = parse(z.object({ set: settings.partial().optional(), open: z.boolean().optional() }), req.body)
    typing(String(req.user.id)); mayUse(req, p)
    if (body.open !== undefined && !req.user.admin) throw new HttpError(403, 'Only admins decide who makes pictures here.')
    const now = { ...k, set: { ...k.set, ...body.set }, open: body.open ?? k.open }
    write(p, now)
    tellAll(p, { set: now.set, open: now.open })
    res.json(now.set)
  })
  r.post(`${base}/jobs`, async (req, res) => {
    const p = at(req), me = req.user.id
    mayUse(req, p)
    const { set } = kept(p)
    if (!set.prompt.trim() && !set.styles.length) throw new HttpError(400, 'Write what you want to see first.')
    if (queue.filter(j => j.view.by === me).length >= EACH) throw new HttpError(429, `You can have ${EACH} waiting. Let one finish first.`)
    if (queue.length >= WAITING) throw new HttpError(429, 'A lot of pictures are waiting already. Try again in a moment.')
    limit(String(me))
    const words = [set.prompt, ...(stock?.shown.styles ?? []).filter(s => set.styles.includes(s.name)).map(s => s.prompt)].join(', '), explicit = set.explicit || isExplicit(words)
    if (refused(words, explicit)) throw new HttpError(400, 'VoidSync doesn’t make sexual pictures of minors. Change the prompt.')
    const title = set.prompt.replace(/<[^>]*>/g, '').replace(/[()[\]{}]|:\d[\d.]*/g, '').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '').slice(0, 80)
    errors.delete(p.key)
    queue.push({ place: p, set, count: set.count, title, view: { id: randomUUID(), by: me, ahead: 0, part: null, left: null, shot: 0, w: set.w, h: set.h, explicit } })
    tellAll(p, { jobs: jobsOf(p), error: null })
    void work()
    res.status(204).end()
  })
  r.delete(`${base}/jobs/:id`, async (req, res) => {
    const p = at(req), j = queue.find(x => x.view.id === req.params.id && x.place.key === p.key)
    if (!j) return void res.status(204).end()
    if (!req.user.admin && j.view.by !== req.user.id) throw new HttpError(403, 'Someone else is making this one.')
    if (j !== queue[0] || !j.at) { j.done = true; if (j !== queue[0]) queue.splice(queue.indexOf(j), 1); else j.view.stopping = true } else {
      // Before its first step it may still be waiting behind someone else's, which must not be stopped.
      if (!j.active) throw new HttpError(409, 'It’s only getting ready. Try again in a moment.')
      j.view.stopping = true
      const { job_no: no, job_count: of } = (await ask('GET', 'progress?skip_current_image=true').catch(() => null))?.state ?? {}
      if (of > 0) j.finished = Math.floor(no / Math.max(1, of / j.count))
      try { await ask('POST', 'interrupt') } catch (e) { j.view.stopping = false; throw e instanceof Unwell ? new HttpError(502, e.message) : e }
    }
    tellAll(p, { jobs: jobsOf(p) }); tellJobs()
    res.status(204).end()
  })
  r.get(`${base}/preview/:job/:shot`, (req, res) => {
    const p = at(req), j = queue.find(x => x.view.id === req.params.job && x.place.key === p.key), type = j?.shot && sniff(j.shot.subarray(0, HEAD))
    if (!type?.startsWith('image/')) throw new HttpError(404, 'That preview is gone.')
    res.set({ 'Content-Type': type, 'Cache-Control': 'private, no-store' }).end(j!.shot)
  })
  /** What a picture was made with, once more. */
  r.post(`${base}/pics/:id/again`, (req, res) => {
    const p = at(req), k = kept(p), pic = k.pics.find(x => x.id === req.params.id)
    mayUse(req, p)
    if (!pic) throw new HttpError(404, 'That picture is gone.')
    write(p, { ...k, set: pic.set }); tellAll(p, { set: pic.set })
    res.json(pic.set)
  })
  r.delete(`${base}/pics/:id`, (req, res) => {
    const p = at(req), k = kept(p), pic = k.pics.find(x => x.id === req.params.id)
    if (pic && !req.user.admin && pic.by !== req.user.id) throw new HttpError(403, 'Only admins and whoever made it can remove this picture.')
    if (pic) { const pics = k.pics.filter(x => x !== pic); write(p, { ...k, pics }); lose(pic.id); tellAll(p, { pics: bare(pics) }) }
    res.status(204).end()
  })

  // The pictures people put next to their models and LoRAs, made small once and kept.
  const none = new Map<string, number>(), finding = new Map<string, Promise<string | null>>()
  async function cover(what: string): Promise<string | null> {
    const path = stock?.paths.get(what), file = join(covers, createHash('sha256').update(path ?? '').digest('hex').slice(0, 32))
    if (!path || Date.now() - (none.get(what) ?? 0) < DAY / 24) return null
    if (existsSync(file)) return file
    const stem = path.replace(/\.\w+$/, '')
    for (const end of ['.preview.png', '.png', '.jpg', '.jpeg', '.webp', '.preview.jpg', '.preview.webp']) {
      const got = await load('GET', `/sd_extra_networks/thumb?filename=${encodeURIComponent(stem + end)}`)
      if (got.status !== 200 || !sniff(got.body.subarray(0, HEAD))?.startsWith('image/')) continue
      mkdirSync(covers, { recursive: true })
      await writeFile(`${file}.part`, got.body); await rename(`${file}.part`, file)
      return file
    }
    none.set(what, Date.now())
    return null
  }
  let looking = 0
  const turns: (() => void)[] = []
  r.get(`${base}/cover/:kind/:name`, async (req, res) => {
    mayUse(req, at(req))
    const what = `${req.params.kind}:${req.params.name}`
    let job = finding.get(what)
    if (!job) {
      // A few at a time: there can be hundreds, and Forge has something better to do.
      job = (async () => { if (looking >= 4) await new Promise<void>(go => turns.push(go)); else looking++; try { return await cover(what) } catch { return null } finally { const next = turns.shift(); if (next) next(); else looking-- } })().finally(() => finding.delete(what))
      finding.set(what, job)
    }
    const file = await job
    if (!file) throw new HttpError(404, 'There’s no picture of it.')
    res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=86400' })
    const small = await preview(file, 'image/png', 240)
    if (small === file) res.removeHeader('Content-Type')
    res.sendFile(small, { cacheControl: false, dotfiles: 'allow', headers: small === file ? { 'Content-Type': 'image/png' } : {} }, () => {})
  })

  /** What belongs to a block that's gone goes a day later, so that bringing it back brings everything. */
  function tidy() {
    for (const row of db.prepare('SELECT place, data, gone FROM forges').all() as any[]) {
      if (there(toPlace(row.place))) { if (row.gone) db.prepare('UPDATE forges SET gone = NULL WHERE place = ?').run(row.place) }
      else if (!row.gone) db.prepare('UPDATE forges SET gone = ? WHERE place = ?').run(Date.now(), row.place)
      else if (row.gone < Date.now() - DAY) { db.prepare('DELETE FROM forges WHERE place = ?').run(row.place); for (const p of (JSON.parse(row.data) as Kept).pics) lose(p.id) }
    }
    // Made, but the server stopped before they were on a list.
    for (const f of db.prepare("SELECT id FROM files WHERE role = 'made' AND created < ? AND NOT EXISTS (SELECT 1 FROM forges WHERE instr(data, files.id))").all(Date.now() - DAY) as any[]) lose(f.id)
  }
  tidy()
  const timer = setInterval(tidy, DAY / 4).unref()
  return { router: r, stop: () => clearInterval(timer) }
}
