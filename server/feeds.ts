/** Feeds, lookups and images, for demo data or when SERVER_FEEDS is on. Normally browsers load these themselves. */
import { Router } from 'express'
import { z } from 'zod'
import { discordReady } from './discord.ts'
import { maxUpload } from './files.ts'
import { HttpError, parse } from './http.ts'
import { autocomplete, otherNames } from '../sources/danbooru.ts'
import { looks } from '../sources/looks.ts'
import { autocomplete as onGelbooru } from '../sources/gelbooru.ts'
import { danbooruImage, gelbooruImage, pinterestImage, pixivImage, passOn } from './image.ts'
import * as demo from './demo.ts'
import type { Features } from '../shared/types.ts'
import type { Feeds } from '../sources/index.ts'
import * as pinterest from '../sources/pinterest.ts'
import { PLACE } from '../shared/pinterest.ts'
import * as pixiv from '../sources/pixiv.ts'
import { resolveChannel } from '../sources/streams.ts'

/** Whether people a site is blocked for can load it through here. */
export const relaying = (feeds: Feeds | null) => !feeds && process.env.RELAY !== '0'

export function feedRoutes(feeds: Feeds | null, isDemo: boolean, closed: () => boolean, spotify: () => string | null, songs: () => boolean, discordFriends: () => boolean, discordApp: () => string | null, mal: () => boolean) {
  const r = Router()
  r.get('/features', (_req, res) => { res.json({
    demo: isDemo, serverFeeds: !!feeds && !isDemo, holodex: !!process.env.HOLODEX_API_KEY, discord: discordReady(), klipyKey: process.env.KLIPY_API_KEY || null, maxUpload: maxUpload(), relay: relaying(feeds), stations: !isDemo && process.env.RELAY !== '0', maintenance: closed(), spotify: spotify(), songs: songs(), discordFriends: discordFriends(), discordApp: discordApp(), mal: mal(),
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

  r.get('/danbooru/names', async (req, res) => { const tag = parse(z.string().trim().min(1).max(200), req.query.tag); res.json(isDemo ? [] : await otherNames(tag)) })
  // For guessing characters.
  r.get('/danbooru/looks', async (req, res) => {
    const text = z.string().trim().max(300), many = z.preprocess(v => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(text).max(8))
    const who = parse(z.object({ name: text.min(1), first: text.optional(), others: many, series: many }), req.query)
    res.json(isDemo ? demo.looks(who.name) : await looks(who))
  })
  r.get('/pixiv/artist/:id', async (req, res) => {
    const id = parse(z.string().regex(/^\d{1,12}$/, 'Paste a Pixiv profile link or its numeric ID.'), req.params.id)
    res.json({ id, name: isDemo ? `Artist ${id}` : await pixiv.artistName(id) })
  })
  for (const [path, load] of [['/pixiv/image', pixivImage], ['/danbooru/image', danbooruImage], ['/gelbooru/image', gelbooruImage], ['/pinterest/image', pinterestImage]] as const) r.get(path, async (req, res) => {
    const img = await load(parse(z.string().max(500), req.query.u), req.headers.range)
    res.status(img.status ?? 200).set({ ...img.headers, 'Content-Type': img.type, 'Cache-Control': 'private, max-age=604800, immutable' })
    await passOn(img.body, res)
  })

  r.get('/pinterest/find', async (req, res) => { const place = parse(z.string().regex(PLACE, 'That isn’t a board or profile on Pinterest.'), req.query.place); res.json(isDemo ? demo.pinboard(place) : await pinterest.find(place)) })
  r.get('/pinterest/pin/:id', async (req, res) => { const id = parse(z.string().regex(/^\d{6,25}$/), req.params.id); res.json({ place: isDemo ? 'demo/quiet-rooms' : await pinterest.boardOf(id) }) })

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
