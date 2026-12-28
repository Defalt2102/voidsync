/** Everything travels compressed: the files of the build have ready-made copies beside them (scripts/squeeze.ts), long answers are packed on the way. */
import { existsSync } from 'node:fs'
import { extname, join } from 'node:path'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import express, { type NextFunction, type Request, type Response, type RequestHandler } from 'express'

const pack = promisify(gzip), WORTH = 2500
const KINDS: Record<string, string> = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.wav': 'audio/wav' }

/** Files that never change. Browsers offer Brotli on https and localhost, and gzip everywhere. */
export function assets(dir: string): RequestHandler[] {
  const plain = express.static(dir, { immutable: true, maxAge: '1y', fallthrough: false })
  const ready = express.static(dir, { immutable: true, maxAge: '1y', index: false, setHeaders: (res, path) => { const end = extname(path); res.set({ 'Content-Type': KINDS[extname(path.slice(0, -end.length))], 'Content-Encoding': end === '.br' ? 'br' : 'gzip' }) } })
  /** Whether there's a copy. Names carry what's in them, so the answer stays true. */
  const known = new Map<string, boolean>(), has = (name: string) => { let is = known.get(name); if (is === undefined) { is = existsSync(join(dir, name)); if (is) known.set(name, is) } return is }
  return [(req, res, next) => {
    const name = req.path.slice(1), from = req.url
    if (!/^[\w.-]+$/.test(name) || !KINDS[extname(name)]) return next()
    res.vary('Accept-Encoding')
    // Browsers name gzip first, though Brotli is smaller.
    const end = req.acceptsEncodings('br') && has(`${name}.br`) ? '.br' : req.acceptsEncodings('gzip') && has(`${name}.gz`) ? '.gz' : ''
    if (!end || req.headers.range) return next()
    req.url = `/${name}${end}`
    ready(req, res, e => { req.url = from; next(e) })
  }, plain]
}
/** Long answers of the API. Short ones wouldn't get smaller by enough to be worth it. */
export function answers(req: Request, res: Response, next: NextFunction) {
  const plain = res.json.bind(res)
  res.json = body => {
    const text = JSON.stringify(body)
    if (text === undefined || text.length < WORTH || req.acceptsEncodings('gzip') !== 'gzip') return plain(body)
    void pack(text, { level: 3 }).then(data => {
      if (res.headersSent || res.destroyed) return
      res.vary('Accept-Encoding').set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip' }).send(data)
    }, next)
    return res
  }
  next()
}
