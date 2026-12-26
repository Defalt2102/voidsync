/**
 * Radio stations for people who can't reach them: blocked where they are, or by their network. Browsers ask here only after the
 * direct way failed, see web/src/lib/stations.ts.
 *
 * What's fetched is never just what someone typed. A station has to be one that was on in a radio of theirs and stands in the
 * public directory, only sound is passed on, and nothing inside the server's own network can be reached: every address is
 * looked at after its name was resolved, also after each redirect.
 */
import { lookup as resolve } from 'node:dns'
import { Router } from 'express'
import type { IncomingMessage } from 'node:http'
import { get as httpsGet, type RequestOptions } from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import { cached, getJson, UA } from '../sources/upstream.ts'
import type { RoomVideo } from '../shared/types.ts'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { idOf, jointFor } from './joint.ts'
import { stationsOf } from './radio.ts'

const inner = new BlockList()
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) inner.addSubnet(net, bits, 'ipv4')
// These carry an IPv4 address inside, or are only for examples.
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) inner.addSubnet(net, bits, 'ipv6')
const outer = new BlockList()
outer.addSubnet('2000::', 3, 'ipv6')
/** Whether an address belongs to the open internet, and not to a home, a company or this computer. */
export const isPublic = (ip: string) => (isIP(ip) === 4 ? !inner.check(ip, 'ipv4') : isIP(ip) === 6 && outer.check(ip, 'ipv6') && !inner.check(ip, 'ipv6'))
/** Finds a name's addresses and lets only public ones through. The connection then goes to exactly these. */
export const publicOnly = (find: typeof resolve = resolve): LookupFunction => (host, options, done) => {
  find(host, { ...options, all: true }, (e, all) => {
    const good = e ? [] : all.filter(a => isPublic(a.address))
    if (!good.length) return done(e ?? Object.assign(new Error(`${host} isn’t on the open internet`), { code: 'EACCES' }), '', 4)
    if (options.all) done(null, good); else done(null, good[0].address, good[0].family)
  })
}
type Get = (url: URL, o: RequestOptions, on: (res: IncomingMessage) => void) => ReturnType<typeof httpsGet>
/** For tests. */
export interface Outside { get?: Get; directory?: string }

const SOUND = /^(audio\/(mpeg|mp3|aac|aacp|x-aac|mp4|ogg|opus|webm|flac|x-mpeg)|application\/ogg)$/, HOPS = 4, SILENCE = 30_000
const down = () => new HttpError(502, 'This station can’t be reached from the server either.')
/** Opens a station and follows where it leads, checking each step. */
export async function tuneIn(address: string, get: Get = httpsGet): Promise<{ type: string; sound: IncomingMessage }> {
  let at = address
  for (let hop = 0; hop <= HOPS; hop++) {
    const url = URL.canParse(at) ? new URL(at) : null
    // A bare number is never looked up, so it would slip past `publicOnly`.
    if (!url || url.protocol !== 'https:' || url.username || isIP(url.hostname.replace(/^\[|\]$/g, ''))) throw down()
    const res = await new Promise<IncomingMessage>((ok, no) => {
      // No shared connections and no proxy: the check has to be about the address that's really used.
      const q = get(url, { agent: false, lookup: publicOnly(), headers: { 'User-Agent': UA, Accept: 'audio/*' }, timeout: SILENCE }, res => { clearTimeout(slow); ok(res) })
      const slow = setTimeout(() => q.destroy(new Error('no answer')), 10_000)
      q.on('timeout', () => q.destroy(new Error('silent')))
      q.on('error', e => { clearTimeout(slow); no(e) })
    }).catch(() => { throw down() })
    res.on('error', () => {})
    const status = res.statusCode ?? 0, type = (res.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
    if (status === 200 && SOUND.test(type)) return { type, sound: res }
    res.destroy()
    if (![301, 302, 303, 307, 308].includes(status) || !res.headers.location || !URL.canParse(res.headers.location, url)) throw down()
    at = new URL(res.headers.location, url).href
  }
  throw down()
}

const HOMES = ['https://de1.api.radio-browser.info', 'https://fi1.api.radio-browser.info']
/** What may be asked of the directory. */
const PATHS = /^stations\/(byuuid|search)$/, QUERY = new Set(['uuids', 'name', 'tag', 'hidebroken', 'is_https', 'order', 'reverse', 'limit'])
const MINE = 3, ALL = 100

export function stations(db: DB, on: boolean, o: Outside = {}) {
  const r = Router(), limit = rateLimiter(60, 60_000, 'That’s a lot at once. Wait a moment and try again.')
  const running = new Map<number, number>()
  const directory = (path: string, query: URLSearchParams): Promise<any[]> => cached(`stations:${path}?${query}`, 10 * 60_000, async () => {
    let last: unknown
    for (const home of o.directory ? [o.directory] : HOMES) try { const rows = await getJson('The list of stations', `${home}/json/${path}?${query}`); if (Array.isArray(rows)) return rows } catch (e) { last = e }
    throw last ?? new HttpError(502, 'The list of stations can’t be reached right now.')
  })
  /** The address the directory has for it. Those saved before 1.79 don't know their entry, so it's looked for by name. */
  async function listed(s: RoomVideo): Promise<string | null> {
    if (s.entry) return (await directory('stations/byuuid', new URLSearchParams({ uuids: s.entry })))[0]?.url_resolved || null
    const rows = await directory('stations/search', new URLSearchParams({ name: s.title ?? '', limit: '100', hidebroken: 'true' }))
    return rows.some(x => x?.url_resolved === s.url) ? s.url : null
  }
  const allowed = (user: number) => { if (!on) throw new HttpError(404, 'This server doesn’t pass on other sites.'); limit(String(user)) }

  r.get('/stations/directory', async (req, res) => {
    allowed(req.user.id)
    const { path, q } = parse(z.object({ path: z.string().regex(PATHS), q: z.string().max(1000) }), req.query), query = new URLSearchParams(q)
    for (const k of [...query.keys()]) if (!QUERY.has(k)) query.delete(k)
    if (!(Number(query.get('limit')) <= 100)) query.set('limit', '100')
    res.json(await directory(path, query))
  })
  r.get('/rooms/:id/stations/:station/sound', async (req, res) => {
    allowed(req.user.id)
    const me = req.user.id, row = jointFor(db, 'room', idOf(req.params.id), me), it = stationsOf(row).find(s => s.id === req.params.station)
    if (!row.radio || !it) throw new HttpError(404, 'This station isn’t on here anymore.')
    if ((running.get(me) ?? 0) >= MINE || [...running.values()].reduce((a, b) => a + b, 0) >= ALL) throw new HttpError(429, 'Too many stations run through the server right now.')
    running.set(me, (running.get(me) ?? 0) + 1)
    let sound: IncomingMessage | undefined
    try {
      const address = await listed(it)
      if (!address) throw new HttpError(404, 'This station isn’t in the public directory, so the server doesn’t load it.')
      const found = await tuneIn(address, o.get)
      sound = found.sound
      if (res.destroyed || req.method === 'HEAD') return void res.end()
      // It never ends, so nothing on the way may wait for the end.
      res.set({ 'Content-Type': found.type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' })
      res.flushHeaders()
      await pipeline(sound, res).catch(() => {})
    } finally {
      sound?.destroy()
      const n = running.get(me)! - 1
      if (n) running.set(me, n); else running.delete(me)
    }
  })
  return r
}
