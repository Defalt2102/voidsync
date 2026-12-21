import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import express, { type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import { auth } from './auth.ts'
import { board } from './board.ts'
import { openDb } from './db.ts'
import { csrfGuard, HttpError } from './http.ts'
import { Hub } from './hub.ts'
import { social } from './social.ts'
import { createFeeds } from './sources/index.ts'
import { sources } from './sources/routes.ts'
import { Watcher } from './watcher.ts'

export function createApp(o: { dbPath: string; demo?: boolean; trustProxy?: boolean }) {
  const db = openDb(o.dbPath)
  const feeds = createFeeds(!!o.demo)
  const watcher = new Watcher(feeds)
  const hub = new Hub(db, watcher)
  const app = express()
  if (o.trustProxy) app.set('trust proxy', 1)

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        mediaSrc: ["'self'", 'https:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        frameSrc: ['https://www.youtube-nocookie.com', 'https://player.twitch.tv', 'https://clips.twitch.tv', 'https://player.vimeo.com', 'https://embed.nicovideo.jp', 'https://syndication.twitter.com', 'https://platform.twitter.com'],
        objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"],
      },
    },
    // YouTube's player refuses to run without a referrer.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false,
    strictTransportSecurity: false,
  }))

  const { router, requireUser } = auth(db, {
    signOut: hash => hub.dropSession(hash),
    change: me => hub.send([me.id], { t: 'me', me }),
  })
  const api = express.Router()
  api.use(csrfGuard, express.json({ limit: '300kb' }), router)
  api.use(requireUser, board(db, hub), social(db, hub), sources(feeds, !!o.demo))
  api.use(() => { throw new HttpError(404, 'There’s nothing at this address.') })
  app.use('/api', api)

  const dist = join(import.meta.dirname, '../dist')
  if (existsSync(dist)) {
    app.use('/assets', express.static(join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }))
    app.use(express.static(dist))
    app.get('/{*path}', (_req, res) => { res.sendFile(join(dist, 'index.html')) })
  }

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err)
    const status = err.status >= 400 && err.status < 600 ? err.status : 500
    if (status === 500) console.error(err)
    res.status(status).json({ error: err instanceof HttpError ? err.message : status === 413 ? 'That’s too large to save.' : 'Something broke on our side. Try again.' })
  })

  const server = createServer(app)
  hub.attach(server)
  return { server, db }
}
