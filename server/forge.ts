/**
 * Stable Diffusion blocks: the server talks to the owner's Forge, one picture at a time, and everyone on the board sees the same.
 * Only admins can place one. On a shared board others watch, and make pictures too once an admin allows it (`open`).
 * What it knows of presets, of tags and chants, and of the Image Edit tab is in `forge/`.
 * Browsers never hear Forge's address or where its files lie, and only names it lists itself are passed on to it.
 */
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { readFile as readUpload, rename, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { join } from 'node:path'
import { Router, type Request } from 'express'
import { z } from 'zod'
import { HEAD, sniff } from '../shared/media.ts'
import type { Block, Forge, ForgeEdit, ForgeJob, ForgePic, ForgeSet, ForgeSource, ForgeStock } from '../shared/types.ts'
import { bares, refused, isExplicit, resolved } from '../shared/forge.ts'
import type { DB } from './db.ts'
import type { files } from './files.ts'
import { editors, FRESH, outcome, settings as editing, START as EDIT, settingsIn, tabIn, valuesFor, type Tab } from './forge/edit.ts'
import { base as fileOf, presets, type Presets } from './forge/presets.ts'
import { Broken, hasChants, hasTags, wordOptions, words } from './forge/words.ts'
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
  sampler: name, scheduler: name, steps: z.number().int().min(1).max(150), cfg: z.number().min(1).max(30), w: eight, h: eight, count: z.number().int().min(1).max(4), seed: z.number().int().min(-1).max(4294967295),
  hires: z.boolean(), upscaler: name, scale: z.number().min(1.1).max(2.5), hiresSteps: z.number().int().min(0).max(150), denoise: z.number().min(0.05).max(1), explicit: z.boolean(),
  preset: name, guide: z.number().min(0).max(24).nullable(), hiresCfg: z.number().min(1).max(30).nullable(), hiresGuide: z.number().min(0).max(24).nullable(),
})
export const START: ForgeSet = { prompt: '', negative: '', styles: [], model: '', modules: null, sampler: '', scheduler: '', steps: 26, cfg: 5.5, w: 1024, h: 1024, count: 1, seed: -1, hires: false, upscaler: '', scale: 1.5, hiresSteps: 12, denoise: 0.35, explicit: false, preset: '', guide: null, hiresCfg: null, hiresGuide: null }

const SLOTS = ['source', 'second', 'third', 'mask'] as const
type Slot = (typeof SLOTS)[number]
type Kept = { set: ForgeSet; edit: ForgeEdit; open: boolean; pics: (ForgePic & { set?: ForgeSet; edit?: ForgeEdit })[] }
interface Place { key: string; desk: number | null; block: string; owner: number }
interface Job { view: ForgeJob; place: Place; set: ForgeSet; /** From the Image Edit tab. */ edit?: ForgeEdit; count: number; title: string; done?: boolean; /** Forge is at it. */ active?: boolean; /** How many were whole when it was stopped. */ finished?: number; shot?: Buffer; at?: number }
interface Stock { shown: ForgeStock; models: Map<string, string>; modules: Map<string, string>; paths: Map<string, string>; at: number; presets: Presets; options: Record<string, any>; tab: Tab | null }
interface Fresh { buf: Buffer; seed: number | string }

class Unwell extends Error {}
export function forge(db: DB, hub: Hub, uploads: Pick<ReturnType<typeof files>, 'put' | 'drop' | 'more' | 'save' | 'pathOf'>, url: string, covers: string) {
  /** Not `fetch`, which gives up after five minutes without an answer. A big picture can take longer. */
  const load = (method: string, path: string, body?: unknown, ms = 15_000, type = 'application/json') => new Promise<{ status: number; body: Buffer; stamp: string }>((ok, no) => {
    if (!url) return no(new Unwell('This is a demo, so there’s no Stable Diffusion here.'))
    const said = body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body), away = () => no(new Unwell('Stable Diffusion doesn’t answer. Is Forge running?'))
    const req = request(url + path, { method, headers: { Accept: 'application/json', ...(said && { 'Content-Type': type, 'Content-Length': Buffer.byteLength(said) }) } }, res => {
      const parts: Buffer[] = []
      let size = 0
      res.on('data', (d: Buffer) => { size += d.length; if (size > MOST) req.destroy(new Error('Too much.')); else parts.push(d) })
      res.on('end', () => { clearTimeout(timer); ok({ status: res.statusCode ?? 0, body: Buffer.concat(parts), stamp: `${res.headers.etag ?? ''} ${res.headers['last-modified'] ?? ''} ${res.headers['content-length'] ?? ''}`.trim() }) })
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

  /** Out of Forge's own folder, which it hands out to its page the same way. */
  const fileAt = (path: string) => `/file=${path.split(/[\\/]/).map(encodeURIComponent).join('/')}`
  async function readFile(path: string): Promise<Buffer | null> {
    if (/\.\.|:\/\//.test(path)) return null
    const got = await load('GET', fileAt(path), undefined, 60_000)
    return got.status === 200 ? got.body : null
  }
  const lexicon = words(readFile, async path => { const got = await load('HEAD', fileAt(path)).catch(() => null); return got?.status === 200 ? got.stamp : '' })
  interface Page { /** Or why it can't be used. */ tab: Tab | string; settings: Record<string, unknown> }
  let page: (Page & { at: number }) | null = null
  /** The page is some megabytes, so it's only looked at now and then. */
  async function pageNow(): Promise<Page> {
    if (page && Date.now() - page.at < (typeof page.tab === 'string' ? 1 : 10) * 60_000) return page
    const no = (tab: string): Page => ({ tab, settings: {} })
    async function open(): Promise<Page> {
      let status = 0, it: any = null
      const got = await load('GET', '/config', undefined, 60_000)
      status = got.status
      if (status === 401) return no('Forge’s page asks for a password (--gradio-auth), so Image Edit, presets, tags and chants can’t be reached. Start Forge without it.')
      if (status === 200) try { it = JSON.parse(got.body.toString()) } catch { /* the page itself has it too */ }
      if (!it?.components) {
        const html = await load('GET', '/', undefined, 60_000), text = html.body.toString(), from = text.indexOf('window.gradio_config = ')
        status = html.status
        if (from >= 0) try { it = JSON.parse(text.slice(from + 23, text.indexOf(';</script>', from))) } catch { /* said below */ }
      }
      if (!it?.components) return no(`Forge’s page couldn’t be read (answer ${status}). With --nowebui there’s no Image Edit.`)
      return { tab: tabIn(it) ?? 'Forge’s page has no Image Edit tab right now. If the extension is new or was just updated, close Forge completely and start it again, Reload UI isn’t enough.', settings: settingsIn(it) }
    }
    const now = await open().catch(() => no('Forge’s page took too long to answer. It’s tried again in a minute.'))
    // Why it can't be used is for whoever looks after it.
    if (typeof now.tab === 'string') console.warn('Stable Diffusion:', now.tab)
    page = { at: Date.now(), ...now }
    return page
  }

  // What it has to offer. Whatever a version doesn't know stays empty.
  let stock: Stock | null = null, getting: Promise<Stock> | null = null
  const list = async (path: string) => { try { const x = await ask('GET', path); return Array.isArray(x) ? x : [] } catch { return [] } }
  const names = (all: any[], key = 'name') => [...new Set(all.map(x => x?.[key]).filter((x): x is string => typeof x === 'string' && !!x))]
  async function look(): Promise<Stock> {
    // Says why, if it doesn't answer at all.
    const options = (await ask('GET', 'options')) ?? {}
    // While it paints, these would wait until it's done.
    if (!queue.length) await Promise.all(['refresh-checkpoints', 'refresh-vae', 'refresh-embeddings', 'refresh-loras'].map(p => ask('POST', p, undefined, 5000).catch(() => {})))
    const [models, modules, vaes, samplers, schedulers, upscalers, latent, styles, loras, known] = await Promise.all([...['sd-models', 'sd-modules', 'sd-vae', 'samplers', 'schedulers', 'upscalers', 'latent-upscale-modes', 'prompt-styles', 'loras'].map(list), ask('GET', 'embeddings').catch(() => null)])
    const byName = new Map(names(models, 'model_name').map(n => [n, models.find((m: any) => m.model_name === n)])), extra = [...modules, ...vaes], paths = new Map<string, string>(), now = String(options?.sd_model_checkpoint ?? '')
    for (const [n, m] of byName) if (typeof m.filename === 'string') paths.set(`model:${n}`, m.filename)
    for (const l of loras) if (typeof l?.path === 'string') paths.set(`lora:${l.name}`, l.path)
    const text = (x: unknown) => (typeof x === 'string' ? x : '')
    const [flags, { tab, settings }] = await Promise.all([ask('GET', 'cmd-flags').catch(() => null), pageNow()]), about = await wordOptions(readFile, options, settings), bare = (t: string) => fileOf(t).replace(/ \[\w+\]$/, ''), shortly = names(extra, 'model_name')
    const ready = await presets(readFile, options, flags ?? {}, {
      model: saved => (typeof saved === 'string' && saved ? [...byName].find(([n, m]) => m.title === saved || n === saved)?.[0] ?? [...byName].find(([n, m]) => bare(saved) === fileOf(m.filename) || bare(saved) === n)?.[0] ?? '' : ''),
      module: saved => shortly.find(n => n === fileOf(saved)) ?? null,
      scheduler: label => schedulers.find((s: any) => s.label === label || s.name === label)?.name ?? '',
    })
    const edit = editors([...byName].map(([n, m]) => ({ name: n, file: text(m.filename) || n })), shortly, arch => ready.all.filter(p => p.arch === arch).flatMap(p => p.modules))
    return {
      at: Date.now(), paths, options: about, tab: typeof tab === 'string' ? null : tab, presets: ready, models: new Map([...byName].map(([n, m]) => [n, text(m.title) || n])), modules: new Map(names(extra, 'model_name').map(n => [n, text(extra.find((m: any) => m.model_name === n).filename) || n])),
      shown: {
        models: [...byName.keys()].sort((a, b) => a.localeCompare(b)), model: [...byName].find(([n, m]) => m.title === now || n === now || now.startsWith(`${n}.`))?.[0] ?? '', modules: names(extra, 'model_name'),
        samplers: names(samplers), schedulers: names(schedulers).map(n => ({ name: n, label: text(schedulers.find((s: any) => s.name === n).label) || n })), upscalers: [...names(upscalers).filter(n => n !== 'None'), ...names(latent)],
        styles: names(styles).map(n => { const s = styles.find((x: any) => x.name === n); return { name: n, prompt: text(s.prompt), negative: text(s.negative_prompt) } }).filter(s => s.prompt || s.negative), loras: names(loras).sort((a, b) => a.localeCompare(b)), embeddings: Object.keys(known?.loaded ?? {}),
        presets: ready.all, preset: ready.now, tags: hasTags(about), chants: hasChants(about),
        edit: typeof tab === 'string' ? tab : edit.length ? edit : 'Image Edit goes by file names, and none of Forge’s checkpoints fits. It takes ones with “qwen” and “2.1” in the name, “fibo”, “edit” and “turbo”, or “fibo” and “dev”.',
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
  const read = (key: string): Kept | null => { const row = db.prepare('SELECT data FROM forges WHERE place = ?').get(key) as any; if (!row) return null; const k = JSON.parse(row.data) as Kept; return { ...k, set: { ...START, ...k.set }, edit: { ...EDIT, ...k.edit } } }
  const kept = (p: Place): Kept => read(p.key) ?? { set: START, edit: EDIT, open: false, pics: [] }
  const write = (p: Place, k: Kept) => void db.prepare('INSERT INTO forges (place, data) VALUES (?, ?) ON CONFLICT DO UPDATE SET data = excluded.data, gone = NULL').run(p.key, JSON.stringify(k))
  function mayUse(req: Request, p: Place) { if (!req.user.admin && !kept(p).open) throw new HttpError(403, 'Only admins make pictures here.') }
  uploads.more.made = (id, me) => (db.prepare('SELECT place FROM forges WHERE instr(data, ?)').all(`"${id}"`) as any[]).some(r => sees(toPlace(r.place), me))

  const bare = (pics: Kept['pics']): ForgePic[] => pics.map(({ set: _, edit: __, ...p }) => p)
  const queue: Job[] = [], errors = new Map<string, string>()
  const jobsOf = (p: Place) => queue.flatMap((j, i) => (j.place.key === p.key ? [{ ...j.view, ahead: i }] : []))
  const tellAll = (p: Place, now: Partial<Forge>) => hub.send(peopleOf(p), { t: 'forge', desk: p.desk, block: p.block, now })
  const tellJobs = () => { for (const p of new Map(queue.map(j => [j.place.key, j.place])).values()) tellAll(p, { jobs: jobsOf(p) }) }
  const view = (p: Place): Forge => { const k = kept(p); return { set: k.set, edit: k.edit, open: k.open, pics: bare(k.pics), jobs: jobsOf(p), error: errors.get(p.key) ?? null } }

  async function make(j: Job) {
    if (j.edit) return edited(j, j.edit)
    const s = j.set, has = await offer(10 * 60_000), known = (x: string, all: string[]) => (all.includes(x) ? x : undefined)
    const up = known(s.upscaler, has.shown.upscalers) ?? has.shown.upscalers.find(u => /esrgan.*anime/i.test(u)) ?? has.shown.upscalers.find(u => /esrgan|dat|ultrasharp/i.test(u)) ?? has.shown.upscalers[0]
    if (j.done) return
    j.at = Date.now()
    const id = `task(voidsync-${j.view.id})`, sampler = known(s.sampler, has.shown.samplers), scheduler = known(s.scheduler, has.shown.schedulers.map(x => x.name)), modules = s.modules?.flatMap(m => has.modules.get(m) ?? []), preset = has.shown.presets.find(p => p.name === s.preset), dtype = preset && has.presets.dtypes.get(preset.name)
    const again = preset && { sampler: known(preset.hires.sampler, has.shown.samplers), scheduler: known(preset.hires.scheduler, has.shown.schedulers.map(x => x.name)) }
    const answer = ask('POST', 'txt2img', {
      prompt: s.prompt, negative_prompt: s.negative, styles: s.styles.filter(n => has.shown.styles.some(x => x.name === n)), ...(sampler && { sampler_name: sampler }), ...(scheduler && { scheduler }),
      steps: s.steps, cfg_scale: s.cfg, width: s.w, height: s.h, seed: s.seed, batch_size: 1, n_iter: s.count,
      // Forge leaves the second pass without guidance, or fails, unless it's told both.
      ...(s.hires && up && { enable_hr: true, hr_upscaler: up, hr_scale: s.scale, hr_second_pass_steps: s.hiresSteps, denoising_strength: s.denoise, hr_cfg: s.hiresCfg ?? s.cfg, hr_additional_modules: ['Use same choices'], ...((s.hiresGuide ?? s.guide) !== null && { hr_distilled_cfg: s.hiresGuide ?? s.guide }), ...(again?.sampler && { hr_sampler_name: again.sampler }), ...(again?.scheduler && { hr_scheduler: again.scheduler }) }),
      // Kept afterwards, as loading a model again for each picture takes longer than making it.
      override_settings: { ...(has.models.has(s.model) && { sd_model_checkpoint: has.models.get(s.model) }), ...(modules && { forge_additional_modules: modules }), ...(dtype && { forge_unet_storage_dtype: dtype }) }, override_settings_restore_afterwards: false,
      ...(s.guide !== null && { distilled_cfg_scale: s.guide }), send_images: true, save_images: true, do_not_save_grid: true, force_task_id: id,
    }, 45 * 60_000)
    const made = await follow(j, id, answer)
    let info: any = {}
    try { info = JSON.parse(made?.info) } catch { /* no seeds then */ }
    // The first can be an overview of all of them. Of what was stopped only finished ones stay.
    const from = Number(info.index_of_first_image) || 0, images: string[] = (Array.isArray(made?.images) ? made.images : []).slice(from, from + (j.view.stopping ? j.finished ?? 0 : s.count))
    if (!images.length && !j.view.stopping) throw new Unwell('Forge sent no picture back.')
    await finish(j, images.map((raw, i) => ({ buf: Buffer.from(raw.replace(/^data:[^,]*,/, ''), 'base64'), seed: Number(info.all_seeds?.[i] ?? info.seed ?? s.seed) })))
  }
  /** Tells everyone how far it is, until the answer is there. */
  async function follow<T>(j: Job, id: string, answer: Promise<T>): Promise<T> {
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
    try { return await answer } finally { over = true; await watch }
  }
  async function finish(j: Job, all: Fresh[]) {
    // The block went in the meantime.
    if (!there(j.place)) return
    const fresh: Kept['pics'] = [], from = j.edit
    for (const { buf, seed } of all) {
      const [w, h] = sizeOf(buf) ?? [j.view.w, j.view.h], file = await uploads.put(buf, { user: j.view.by, w, h, name: `${j.title || 'Picture'} ${seed}` })
      fresh.unshift({ id: file, w, h, seed, by: j.view.by, at: Date.now(), title: j.title, explicit: j.view.explicit, ...(from ? { edited: true, ...([from.source, from.second, from.third].some(x => x?.outside) && { outside: true }), edit: { ...from, seed: String(seed) } } : { set: { ...j.set, seed: Number(seed) } }) })
    }
    const k = kept(j.place), pics = [...fresh, ...k.pics]
    write(j.place, { ...k, pics: pics.slice(0, KEPT) })
    lose(j.place, pics.slice(KEPT))
    tellAll(j.place, { pics: bare(pics.slice(0, KEPT)) })
  }
  async function edited(j: Job, e: ForgeEdit) {
    const has = await offer(60_000), how = Array.isArray(has.shown.edit) ? resolved(e, has.shown.edit) : null
    if (typeof has.shown.edit === 'string') throw new Unwell(has.shown.edit)
    if (!how || !has.tab || !e.source) throw new Unwell('Image Edit has nothing to work on.')
    if (!how.encoder || !how.vae) throw new Unwell(`${how.model.name} needs a text encoder and a VAE. Pick them in the Image edit tab.`)
    if (j.done) return
    j.at = Date.now()
    const bytes = (p: ForgeSource) => readUpload(uploads.pathOf(p.id)).catch(() => { throw new Unwell('One of the pictures is gone. Pick it again.') }), url = async (p: ForgeSource) => { const b = await bytes(p); return `data:${sniff(b.subarray(0, HEAD))};base64,${b.toString('base64')}` }
    const prefix = has.tab.path.replace(/\/call\/.*$/, '')
    const lend = async (p: ForgeSource | null) => {
      if (!p) return null
      const b = await bytes(p), type = sniff(b.subarray(0, HEAD)) ?? 'image/png', called = `reference.${type.split('/')[1]}`, line = `voidsync${randomUUID()}`
      const got = await load('POST', `${prefix}/upload`, Buffer.concat([Buffer.from(`--${line}\r\nContent-Disposition: form-data; name="files"; filename="${called}"\r\nContent-Type: ${type}\r\n\r\n`), b, Buffer.from(`\r\n--${line}--\r\n`)]), 120_000, `multipart/form-data; boundary=${line}`)
      const path = got.status === 200 ? JSON.parse(got.body.toString())?.[0] : null
      if (typeof path !== 'string') throw new Unwell('Forge didn’t take one of the pictures.')
      return { path, orig_name: called, mime_type: type, size: b.length, meta: { _type: 'gradio.FileData' } }
    }
    const id = `task(voidsync-${j.view.id})`, arch = how.model.kind === 'qwen' ? 'qwen21' : 'fibo2', preset = has.shown.presets.find(p => p.arch === arch)
    const row = valuesFor(has.tab, e, how, s => has.shown.schedulers.find(x => x.name === s)?.label ?? s, {
      task: id, source: await url(e.source), mask: e.mask && await url(e.mask), second: await lend(e.second), third: await lend(e.third), checkpoint: has.models.get(how.model.name)!, dtype: (preset && has.presets.dtypes.get(preset.name)) || 'Automatic',
    })
    if (!row) throw new Unwell('This version of Image Edit works differently from the one VoidSync knows.')
    const asked = await load('POST', has.tab.path, { data: row }, 120_000), event = asked.status === 200 ? JSON.parse(asked.body.toString())?.event_id : null
    if (typeof event !== 'string') throw new Unwell(asked.status === 401 ? 'Forge asks for a password. Start it without --gradio-auth.' : 'Forge didn’t take this edit.')
    const { files, said, broke } = outcome((await follow(j, id, load('GET', `${has.tab.path}/${encodeURIComponent(event)}`, undefined, 90 * 60_000))).body.toString(), has.tab), done: Fresh[] = []
    for (const f of files) { const got = await load('GET', `${prefix}/file=${f.path.split(/[\\/]/).map(encodeURIComponent).join('/')}`, undefined, 120_000); if (got.status === 200) done.push({ buf: got.body, seed: f.seed }) }
    if (done.length) await finish(j, done)
    // Some may have worked out before one didn't.
    if (!j.view.stopping && (broke || !done.length)) throw new Unwell(/memory/i.test(said) ? 'The graphics card ran out of memory. Try a lower resolution.' : said ? `Image Edit says: ${said}` : 'Image Edit stopped with an error it doesn’t name. The reason is in Forge’s console window.')
  }
  const drop = (id: string) => void uploads.drop(id).catch(e => console.error('Deleting a picture failed:', e))
  /** Unless the block still needs one of them, such as to edit it. */
  function lose(p: Place, all: ({ id: string } | null | undefined)[]) {
    const left = (db.prepare('SELECT data FROM forges WHERE place = ?').get(p.key) as any)?.data as string | undefined
    for (const x of all) if (x && !left?.includes(`"${x.id}"`) && !queue.some(j => j.edit && SLOTS.some(s => j.edit![s]?.id === x.id))) drop(x.id)
  }
  const allIn = (k: Partial<Kept>): string[] => [...(k.pics ?? []).flatMap(p => [p, p.edit]), k.edit].flatMap(x => (!x ? [] : 'at' in x ? [x.id] : SLOTS.flatMap(s => (x as ForgeEdit)[s]?.id ?? [])))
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
      if (from) { write(p, { set: { ...START, ...JSON.parse(from.data).set }, edit: EDIT, open: false, pics: [] }); tellAll(p, view(p)) }
    }
    res.json(view(p))
  })
  r.get(`${base}/stock`, async (req, res) => {
    const p = at(req)
    mayUse(req, p)
    try { res.json((await offer()).shown) } catch (e) { throw e instanceof Unwell ? new HttpError(502, e.message) : e }
  })
  r.patch(base, (req, res) => {
    const p = at(req), k = kept(p), body = parse(z.object({ set: settings.partial().optional(), edit: editing.partial().optional(), open: z.boolean().optional() }), req.body)
    typing(String(req.user.id)); mayUse(req, p)
    if (body.open !== undefined && !req.user.admin) throw new HttpError(403, 'Only admins decide who makes pictures here.')
    const now = { ...k, set: { ...k.set, ...body.set }, edit: { ...k.edit, ...body.edit }, open: body.open ?? k.open }
    write(p, now)
    tellAll(p, { set: now.set, edit: now.edit, open: now.open })
    res.json({ set: now.set, edit: now.edit })
  })
  /** What's typed, finished with the tags and chants Forge's own page would offer. */
  r.get(`${base}/words`, async (req, res) => {
    mayUse(req, at(req))
    const { q, kind, negative } = parse(z.object({ q: z.string().max(300), kind: z.enum(['tag', 'chant']), negative: z.string().optional() }), req.query)
    try { const { options } = await offer(); res.json(kind === 'tag' ? await lexicon.find(q, options, !!negative) : await lexicon.chants(q, options, 60, !!negative)) } catch (e) { throw e instanceof Unwell || e instanceof Broken ? new HttpError(502, e.message) : e }
  })
  const slot = z.enum(SLOTS)
  function place(p: Place, which: Slot, pic: ForgeSource | null): ForgeEdit {
    const k = kept(p), old = which === 'source' ? [k.edit.source, k.edit.mask] : [k.edit[which]]
    const edit: ForgeEdit = { ...k.edit, [which]: pic, ...(which === 'source' && { ...FRESH, ...(pic && { outW: Math.min(4096, Math.max(32, Math.round(pic.w * Math.min(1, 4096 / Math.max(pic.w, pic.h))))), outH: Math.min(4096, Math.max(32, Math.round(pic.h * Math.min(1, 4096 / Math.max(pic.w, pic.h))))) }) }) }
    write(p, { ...k, edit }); lose(p, old); tellAll(p, { edit })
    return edit
  }
  /** A picture to edit, or what's painted over it. */
  r.put(`${base}/edit/:slot`, async (req, res) => {
    const p = at(req), which = parse(slot, req.params.slot)
    mayUse(req, p)
    const { w, h, explicit } = parse(z.object({ w: z.coerce.number().int().min(16).max(8192), h: z.coerce.number().int().min(16).max(8192), explicit: z.string().optional() }), req.query), source = kept(p).edit.source
    if (which === 'mask' && (!source || source.w !== w || source.h !== h)) throw new HttpError(409, 'Someone picked another picture in the meantime. Paint it again.')
    const id = await uploads.save(req, { conversation: null, role: 'made', max: 40 * 1048576, type: which === 'mask' ? /^image\/png$/ : /^image\/(png|jpeg|webp)$/, w, h, wrong: 'Pick a PNG, JPG or WebP picture.' })
    res.json(place(p, which, { id, w, h, outside: which !== 'mask', ...(explicit && { explicit: true }) }))
  })
  /** One that was made here. */
  r.post(`${base}/edit/:slot/:pic`, (req, res) => {
    const p = at(req), which = parse(z.enum(['source', 'second', 'third']), req.params.slot), pic = kept(p).pics.find(x => x.id === req.params.pic)
    mayUse(req, p)
    if (!pic) throw new HttpError(404, 'That picture is gone.')
    res.json(place(p, which, { id: pic.id, w: pic.w, h: pic.h, outside: !!pic.outside, ...(pic.explicit && { explicit: true }) }))
  })
  r.delete(`${base}/edit/:slot`, (req, res) => { const p = at(req); mayUse(req, p); res.json(place(p, parse(slot, req.params.slot), null)) })
  r.post(`${base}/jobs`, async (req, res) => {
    const p = at(req), me = req.user.id
    mayUse(req, p)
    const { set, edit } = kept(p), { tab } = parse(z.object({ tab: z.enum(['make', 'edit']).default('make') }), req.body ?? {}), e = tab === 'edit' ? edit : undefined
    if (e && !e.source) throw new HttpError(400, 'Pick a picture to edit first.')
    if (e ? !e.prompt.trim() && !(e.canvas && (e.left || e.right || e.top || e.bottom || e.size !== 'off')) : !set.prompt.trim() && !set.styles.length) throw new HttpError(400, e ? 'Write what should change first.' : 'Write what you want to see first.')
    if (queue.filter(j => j.view.by === me).length >= EACH) throw new HttpError(429, `You can have ${EACH} waiting. Let one finish first.`)
    if (queue.length >= WAITING) throw new HttpError(429, 'A lot of pictures are waiting already. Try again in a moment.')
    limit(String(me))
    const words = e ? `${e.prompt}, ${e.describe}` : [set.prompt, ...(stock?.shown.styles ?? []).filter(s => set.styles.includes(s.name)).map(s => s.prompt)].join(', '), used = e ? [e.source, e.second, e.third] : [], explicit = e ? used.some(x => x?.explicit) || isExplicit(words) : set.explicit || isExplicit(words)
    // Could be a photo of someone.
    if (e && bares(words) && used.some(x => x?.outside)) throw new HttpError(400, 'Pictures from elsewhere aren’t undressed or made explicit here.')
    if (refused(words, explicit)) throw new HttpError(400, 'VoidSync doesn’t make sexual pictures of minors. Change the prompt.')
    const title = (e ? e.prompt : set.prompt).replace(/<[^>]*>/g, '').replace(/[()[\]{}]|:\d[\d.]*/g, '').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '').slice(0, 80)
    errors.delete(p.key)
    queue.push({ place: p, set, edit: e, count: (e ?? set).count, title, view: { id: randomUUID(), by: me, ahead: 0, part: null, left: null, shot: 0, w: e?.source?.w ?? set.w, h: e?.source?.h ?? set.h, explicit } })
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
    // What it was made of may be gone by now.
    const now = { set: pic.set ? { ...START, ...pic.set } : k.set, edit: pic.edit ? { ...EDIT, ...pic.edit } : k.edit }
    write(p, { ...k, ...now }); lose(p, SLOTS.map(s => k.edit[s])); tellAll(p, now)
    res.json(now)
  })
  r.delete(`${base}/pics/:id`, (req, res) => {
    const p = at(req), k = kept(p), pic = k.pics.find(x => x.id === req.params.id)
    if (pic && !req.user.admin && pic.by !== req.user.id) throw new HttpError(403, 'Only admins and whoever made it can remove this picture.')
    if (pic) { const pics = k.pics.filter(x => x !== pic); write(p, { ...k, pics }); lose(p, [pic, ...SLOTS.map(s => pic.edit?.[s])]); tellAll(p, { pics: bare(pics) }) }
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
      else if (row.gone < Date.now() - DAY) { db.prepare('DELETE FROM forges WHERE place = ?').run(row.place); for (const id of new Set(allIn(JSON.parse(row.data)))) drop(id) }
    }
    // Made, but the server stopped before they were on a list.
    for (const f of db.prepare("SELECT id FROM files WHERE role = 'made' AND created < ? AND NOT EXISTS (SELECT 1 FROM forges WHERE instr(data, files.id))").all(Date.now() - DAY) as any[]) drop(f.id)
  }
  tidy()
  const timer = setInterval(tidy, DAY / 4).unref()
  return { router: r, stop: () => clearInterval(timer) }
}
