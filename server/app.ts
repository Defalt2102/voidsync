import { existsSync, mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import express, { type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import { admin } from './admin.ts'
import { auth } from './auth.ts'
import { board } from './board.ts'
import { countdowns } from './countdowns.ts'
import { desks } from './desks.ts'
import { suggestions } from './suggestions.ts'
import { wires } from './wires.ts'
import { templates } from './templates.ts'
import { drawings } from './drawings.ts'
import { galleries } from './galleries.ts'
import { games } from './games.ts'
import { openDb } from './db.ts'
import { discord } from './discord.ts'
import { discordBots } from './discordbot.ts'
import { emotes } from './emotes.ts'
import { bridge } from './bridge.ts'
import { discordRoom } from './discordroom.ts'
import { discordMenu } from './discordmenu.ts'
import { gateway } from './gateway.ts'
import { files } from './files.ts'
import { FORGE, forge } from './forge.ts'
import { captures } from './captures.ts'
import { couriers } from './couriers.ts'
import { finance } from './finance.ts'
import { focus } from './focus.ts'
import { guests } from './guests.ts'
import { calendars } from './ical.ts'
import { issues } from './issues.ts'
import { outside } from './outside.ts'
import { gifs } from './gifs.ts'
import { csrfGuard, HttpError } from './http.ts'
import { Hub } from './hub.ts'
import { lists } from './lists.ts'
import { seeing } from './seeing.ts'
import { roomChat } from './roomchat.ts'
import { notices } from './notices.ts'
import { answers, assets } from './packed.ts'
import { pitch } from './pitch.ts'
import { release } from './release.ts'
import { push } from './push.ts'
import { rooms } from './rooms.ts'
import { activity, entriesOf } from './activity.ts'
import { circles } from './circles.ts'
import { profiles } from './profiles.ts'
import { albums } from './albums.ts'
import { people } from './people.ts'
import { social } from './social.ts'
import { stickers } from './stickers.ts'
import { streams } from './stream.ts'
import { themes } from './themes.ts'
import { tiers } from './tiers.ts'
import { tours } from './tours.ts'
import { mal } from './mal.ts'
import { monitor } from './monitor.ts'
import { watchlist } from './watchlist.ts'
import { samples } from './demo.ts'
import { relay } from './relay.ts'
import { pinterest } from './pinterest.ts'
import { feedRoutes, relaying } from './feeds.ts'
import { createFeeds } from '../sources/index.ts'
import { keys } from '../sources/keys.ts'
import { contactIds, findUser, toUser } from './users.ts'
import { songs } from './songs.ts'
import { page } from './page.ts'
import { stations, type Outside } from './stations.ts'
import { desktop } from './desktop.ts'
import { Watcher } from '../sources/watcher.ts'
import type { Me } from '../shared/types.ts'

export function createApp(o: { dbPath: string; demo?: boolean; /** Stands in for Stable Diffusion. */ forge?: string; trustProxy?: boolean; serverFeeds?: boolean; discordGateway?: string; discordApi?: string; /** How long changes for the card of “/watch” gather, in ms. */ discordSoon?: number; /** Tests bring a bot, and answer for Discord's files. */ discordToken?: string; discordFiles?: typeof fetch; githubApi?: string; /** Tests answer for Google, Apple and Outlook. */ calendarFetch?: typeof fetch; /** For MyAnimeList. */ malFetch?: typeof fetch; /** Stands in for Voidlink, see monitor.ts. */ voidlink?: string; /** And for radio stations. */ stations?: Outside; /** How long a song has to play before arrows write it down, see wires.ts. */ listened?: number; youtubeApi?: string; pushService?: RegExp; /** What the build left behind, see release.ts. */ release?: string }) {
  const db = openDb(o.dbPath)
  // Browsers load feeds themselves, unless this server was told to.
  const feeds = o.demo ? createFeeds(samples) : o.serverFeeds ? createFeeds() : null
  if (o.serverFeeds) {
    const e = process.env
    Object.assign(keys, { danbooruLogin: e.DANBOORU_LOGIN, danbooruKey: e.DANBOORU_API_KEY, pixivSession: e.PIXIV_SESSION, holodex: e.HOLODEX_API_KEY, xToken: e.X_BEARER_TOKEN, xRss: e.X_RSS_TEMPLATE })
  }
  const watcher = new Watcher(feeds ?? (() => null))
  const hub = new Hub(db, watcher)
  const app = express()
  if (o.trustProxy) app.set('trust proxy', 1)

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        // Spotify's player for linked accounts, which only runs as a script of theirs.
        scriptSrc: ["'self'", 'https://sdk.scdn.co'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        mediaSrc: ["'self'", 'blob:', 'https:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", 'ws:', 'wss:', 'https://api.klipy.com', /* Internet radio stations. */ 'https://*.api.radio-browser.info', 'https://danbooru.donmai.us', /* Videos, see web/public/sw.js. */ 'https://cdn.donmai.us', 'https://*.gelbooru.com', 'https://graphql.anilist.co', /* Which anime a screenshot is from. */ 'https://api.trace.moe', /* Public boards, see sources/pinterest.ts. */ 'https://widgets.pinterest.com', /* Free games and events in games, see web/src/lib/games.ts. */ 'https://www.gamerpower.com', /* Banners of channels on Twitch, see web/src/lib/streamers.ts. */ 'https://api.ivr.fi', 'https://api.ennead.cc', /* Titles of videos in a playlist. */ 'https://www.youtube-nocookie.com', 'https://accounts.spotify.com', 'https://api.spotify.com', 'https://open.spotify.com'],
        frameSrc: ['https://www.youtube-nocookie.com', 'https://player.twitch.tv', 'https://clips.twitch.tv', 'https://player.kick.com', 'https://player.vimeo.com', 'https://player.bilibili.com', 'https://embed.nicovideo.jp', 'https://syndication.twitter.com', 'https://platform.twitter.com', 'https://x.com', 'https://w.soundcloud.com', 'https://open.spotify.com', 'https://sdk.scdn.co'],
        objectSrc: ["'none'"], baseUri: ["'self'"], /* The form that makes the app for suggestions, see issues.ts. */ formAction: ["'self'", 'https://github.com', /* Looking for a picture's source, see SourceFinder.tsx. */ 'https://saucenao.com', 'https://iqdb.org'], frameAncestors: ["'none'"],
      },
    },
    // YouTube's player refuses to run without a referrer.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity: false,
  }))

  /** A new name, picture or banner shows up at once for everyone who knows this person. */
  const changed = (me: Me) => { hub.send([me.id], { t: 'me', me }); hub.send([me.id, ...contactIds(db, me.id)], { t: 'social', user: toUser(findUser(db, me.id)) }) }
  const data = o.dbPath === ':memory:' ? mkdtempSync(join(tmpdir(), 'voidsync-')) : resolve(dirname(o.dbPath))
  const uploads = files(db, o.dbPath === ':memory:' ? data : join(data, 'files'), changed)
  const boss = admin(db, hub)
  const { router, requireUser, enter } = auth(db, {
    signOut: hash => hub.dropSession(hash),
    change: (me, seen) => {
      if (seen === 'look') return changed(me)
      hub.send([me.id], { t: 'me', me })
      if (seen) hub.send([me.id, ...contactIds(db, me.id)], { t: 'social' })
    },
    joined: boss.changed, closed: boss.closed,
  })
  const finder = songs(db, boss.youtube, o.youtubeApi)
  boss.hooks.works = finder.works
  const program = desktop(db, hub, of => join(data, of), boss.changed, o.githubApi)
  boss.hooks.desktop = program.view
  const tracker = issues(db, boss.changed, o.githubApi)
  boss.hooks.issues = tracker.view
  const anime = mal(db, hub, boss.changed, o.malFetch)
  const line = gateway(o.discordToken, { url: o.discordGateway, api: o.discordApi }), emoji = emotes(hub, line)
  const bridges = bridge(db, hub, line, uploads, o.discordFiles), menu = discordMenu(db, hub, line, uploads, o.discordFiles, o.discordSoon)
  bridges.more.open = menu.open
  wires(db, hub, o.listened)
  const bots = discordBots(db, hub, { token: process.env.DISCORD_BOT_TOKEN, demo: o.demo, api: o.discordApi })
  const pushes = push(db, { service: o.pushService }), bell = notices(db, hub, pushes), focused = focus(db, hub, changed)
  const guides = tours(db, hub)
  const fresh = release(db, hub, o.release ?? join(import.meta.dirname, '../dist/release.json'))
  const watch = monitor(db, hub, { release: fresh.info, programs: program.newest, closed: boss.closed, changed: boss.changed, voidlink: o.voidlink })
  boss.hooks.monitor = watch.path
  const api = express.Router()
  const linking = discord(db, hub, changed, boss.discordFriends), inside = discordRoom(db, hub, line, { enter, store: linking.store, closed: boss.closed, joined: boss.changed })
  const painter = forge(db, hub, uploads, o.forge ?? (o.demo ? '' : FORGE), join(data, 'covers'))
  const visitors = guests(db, hub, uploads.give)
  const carriers = couriers(db, hub, uploads.router)
  // Before the guard: what has a key of its own comes from an extension, not from a page.
  api.use(answers, express.json({ limit: '300kb' }), carriers.door, watch.door, csrfGuard, boss.gate, router, inside.door, visitors.open)
  seeing(db, hub)
  api.use(requireUser, boss.router, anime.router, visitors.router, program.router, tracker.router, watch.router, fresh.router, pitch(db, hub, anime.on), bots.router, bridges.router, pushes.router, bell.router, focused.router, board(db, hub, uploads), uploads.router, painter.router, social(db, hub, uploads, boss.discordFriends), gifs(db, hub), captures(db, hub), carriers.router, finance(db, hub), calendars(o.calendarFetch), outside(), pinterest(), lists(db, hub), rooms(db, hub, uploads), stations(db, !!o.stations || (!o.demo && process.env.RELAY !== '0'), o.stations), finder.router, roomChat(db, hub, uploads), albums(db, hub), drawings(db, hub), countdowns(db, hub), games(db, hub), galleries(db, hub, uploads), desks(db, hub), templates(db, hub), themes(db, hub), stickers(db, hub, uploads), guides.router, streams(db, hub), tiers(db, hub), watchlist(db, hub), suggestions(db, hub, join(data, 'suggestions.jsonl'), tracker), activity(db, hub), circles(db, hub, entriesOf(db)), profiles(db, hub, entriesOf(db), changed), people(db, hub), emoji.router, linking.router, inside.router, feedRoutes(feeds, !!o.demo, () => boss.closed() !== null, boss.spotify, () => !!boss.youtube(), boss.discordFriends, menu.app, anime.on), ...(relaying(feeds) ? [relay()] : []))
  // For what happens for everyone at once, such as slideshows on shared boards.
  api.get('/clock', (_req, res) => { res.json({ now: Date.now() }) })
  api.use(() => { throw new HttpError(404, 'There’s nothing at this address.') })
  app.use('/api', api)

  // Claude looks here for a sign-in before it asks monitor.ts, which has none. The page itself would confuse it.
  app.get(/^\/\.well-known\/(oauth|openid)/, (_req, res) => { res.status(404).end() })
  const dist = join(import.meta.dirname, '../dist')
  if (existsSync(dist)) {
    app.use('/assets', ...assets(join(dist, 'assets')))
    app.use(express.static(dist, { index: false }))
    // Android's "Share" is taken by web/public/sw.js. This is for when that isn't there yet.
    app.post('/share', (_req, res) => { res.redirect(303, '/?share') })
    app.get('/{*path}', page(join(dist, 'index.html')))
  }

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err)
    const status = err.status >= 400 && err.status < 600 ? err.status : 500
    if (status === 500) console.error(err)
    res.status(status).json({ maintenance: status === 503 && boss.closed() !== null || undefined, error: err instanceof HttpError ? err.message : status === 413 ? 'That’s too large to save.' : 'Something broke on our side. Try again.' })
  })

  const server = createServer(app)
  // Browsers and proxies keep connections for about a minute. Opening one anew takes longer than most answers.
  server.keepAliveTimeout = 75_000
  hub.attach(server)
  server.on('close', () => { line.stop(); menu.stop(); bots.stop(); boss.stop(); bell.stop(); focused.stop(); painter.stop(); fresh.stop(); guides.stop(); program.stop(); tracker.stop(); watch.stop() })
  return { server, db, bell, focused, program }
}
