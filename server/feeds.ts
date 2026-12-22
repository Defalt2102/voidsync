/** Feeds, lookups and images, for demo data or when SERVER_FEEDS is on. Normally browsers load these themselves. */
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Router } from 'express'
import { z } from 'zod'
import { discordReady } from './discord.ts'
import { maxUpload } from './files.ts'
import { HttpError, parse } from './http.ts'
import { autocomplete } from '../sources/danbooru.ts'
import { autocomplete as onGelbooru } from '../sources/gelbooru.ts'
import { danbooruImage, gelbooruImage, pixivImage } from './image.ts'
import * as demo from './demo.ts'
import type { Features } from '../shared/types.ts'
import type { Feeds } from '../sources/index.ts'
import * as pixiv from '../sources/pixiv.ts'
import { resolveChannel } from '../sources/streams.ts'

/** Whether people a site is blocked for can load it through here. */
export const relaying = (feeds: Feeds | null) => !feeds && process.env.RELAY !== '0'

export function feedRoutes(feeds: Feeds | null, isDemo: boolean, closed: () => boolean) {
  const r = Router()
  r.get('/features', (_req, res) => { res.json({
    demo: isDemo, serverFeeds: !!feeds && !isDemo, holodex: !!process.env.HOLODEX_API_KEY, discord: discordReady(), klipyKey: process.env.KLIPY_API_KEY || null, maxUpload: maxUpload(), relay: relaying(feeds), maintenance: closed(),
  } satisfies Features) })
  if (!feeds) return r

  r.get('/feed/:kind', async (req, res) => {
    const feed = feeds(`${req.params.kind}${req.url.slice(req.path.length)}`)
    if (!feed) throw new HttpError(404, 'There’s no feed with that name.')
    res.json(await feed.load())
  })

  for (const [path, find] of [['/danbooru/tags', autocomplete], ['/gelbooru/tags', onGelbooru]] as const) r.get(path, async (req, res) => {
    const q = parse(z.string().trim().min(1).max(80), req.query.q).toLowerCase().replace(/ /g, '_')
    res.json(isDemo ? demo.tagHits(q) : await find(q))
  })

  r.get('/pixiv/artist/:id', async (req, res) => {
    const id = parse(z.string().regex(/^\d{1,12}$/, 'Paste a Pixiv profile link or its numeric ID.'), req.params.id)
    res.json({ id, name: isDemo ? `Artist ${id}` : await pixiv.artistName(id) })
  })
  for (const [path, load] of [['/pixiv/image', pixivImage], ['/danbooru/image', danbooruImage], ['/gelbooru/image', gelbooruImage]] as const) r.get(path, async (req, res) => {
    const img = await load(parse(z.string().max(500), req.query.u))
    res.set({ 'Content-Type': img.type, 'Cache-Control': 'private, max-age=604800, immutable' })
    // A closed tab mid-download is not an error worth reporting.
    await pipeline(Readable.fromWeb(img.body as any), res).catch(() => {})
  })

  r.get('/youtube/channel/:handle', async (req, res) => {
    const handle = parse(z.string().regex(/^[\p{L}\p{N}._-]{2,40}$/u, 'Paste a YouTube channel link or @handle.'), req.params.handle)
    res.json(isDemo ? { id: 'UC1DCedRgGHBdm81E1llLhOQ', name: handle } : await resolveChannel(handle))
  })

  if (isDemo) r.get('/demo/art/:file', (req, res) => {
    const m = req.params.file.match(/^(\d+)-(\d{2,4})x(\d{2,4})\.svg$/)
    if (!m) return void res.status(404).end()
    res.type('image/svg+xml').set('Cache-Control', 'private, max-age=86400').send(demo.svg(m[1], +m[2], +m[3]))
  })
  return r
}
