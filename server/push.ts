/**
 * Notifications that arrive while VoidSync is closed (Web Push). Every browser brings its maker's service for that: the server
 * sends it a message only that browser can read (RFC 8291), signed with a key it made for itself (RFC 8292). Nothing to set up.
 */
import { createCipheriv, createECDH, createHash, createHmac, createPrivateKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse } from './http.ts'

export interface PushMessage { title: string; body: string; /** A newer one with the same tag takes its place. */ tag: string; /** Where a click leads: web/src/lib/go.ts. */ go: string; icon?: string }
const MAX = 10
/** Only these are ever contacted, as the address comes from the browser. */
const SERVICES = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.push\.services\.mozilla\.com|[\w-]+(\.[\w-]+)?\.notify\.windows\.com|web\.push\.apple\.com|[\w-]+\.push\.apple\.com)\//

const b64 = (b: Buffer) => b.toString('base64url'), un64 = (s: string) => Buffer.from(s, 'base64url')
const hmac = (key: Buffer, ...data: (Buffer | string)[]) => { const h = createHmac('sha256', key); for (const d of data) h.update(d); return h.digest() }
/** `fixed` is only there to check it against the standard's example. */
export function seal(text: string, p256dh: string, auth: string, fixed?: { key: Buffer; salt: Buffer }): Buffer {
  const mine = createECDH('prime256v1'), theirs = un64(p256dh), salt = fixed?.salt ?? randomBytes(16)
  if (fixed) mine.setPrivateKey(fixed.key); else mine.generateKeys()
  const pub = mine.getPublicKey(), secret = hmac(hmac(un64(auth), mine.computeSecret(theirs)), 'WebPush: info\0', theirs, pub, '\x01')
  const base = hmac(salt, secret), key = hmac(base, 'Content-Encoding: aes128gcm\0\x01').subarray(0, 16), nonce = hmac(base, 'Content-Encoding: nonce\0\x01').subarray(0, 12)
  const c = createCipheriv('aes-128-gcm', key, nonce), size = Buffer.alloc(4)
  size.writeUInt32BE(4096)
  return Buffer.concat([salt, size, Buffer.from([pub.length]), pub, c.update(text), c.update('\x02'), c.final(), c.getAuthTag()])
}

export function push(db: DB, o: { /** Tests bring a service of their own. */ service?: RegExp } = {}) {
  const r = Router(), allowed = o.service ?? SERVICES
  const kept = db.prepare("SELECT value FROM settings WHERE key = 'push'").get() as any
  const own = kept ? JSON.parse(kept.value) : generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' })
  if (!kept) db.prepare("INSERT INTO settings VALUES ('push', ?)").run(JSON.stringify(own))
  const key = createPrivateKey({ key: own, format: 'jwk' }), pub = b64(Buffer.concat([Buffer.from([4]), un64(own.x), un64(own.y)]))
  /** Says who's sending, as the services want to know. It's the address of this VoidSync, nothing about its people. */
  function signed(to: string, from: string) {
    const part = (v: unknown) => b64(Buffer.from(JSON.stringify(v)))
    const head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(to).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: from.startsWith('https:') ? from : 'mailto:voidsync@localhost' })}`
    return `vapid t=${head}.${b64(sign('sha256', Buffer.from(head), { key, dsaEncoding: 'ieee-p1363' }))}, k=${pub}`
  }
  const forget = db.prepare('DELETE FROM push_subs WHERE endpoint = ?')
  async function send(s: any, m: PushMessage) {
    const res = await fetch(s.endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000), body: new Uint8Array(seal(JSON.stringify(m), s.p256dh, s.auth)),
      headers: { Authorization: signed(s.endpoint, s.origin), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high', Topic: createHash('sha256').update(m.tag).digest('base64url').slice(0, 32) },
    })
    void res.body?.cancel()
    // Turned off in the browser, or made for another key.
    if ([403, 404, 410].includes(res.status)) forget.run(s.endpoint)
  }

  r.get('/push', (_req, res) => { res.json({ key: pub }) })
  r.put('/push', (req, res) => {
    const s = parse(z.object({ endpoint: z.string().max(1000), p256dh: z.string().regex(/^[\w-]{87}$/), auth: z.string().regex(/^[\w-]{22}$/), /** Its companion shows reminders already. */ companion: z.boolean() }), req.body)
    if (!allowed.test(s.endpoint)) throw new HttpError(400, 'This browser’s notifications go through a service VoidSync doesn’t know.')
    // A browser belongs to whoever is signed in there now, and for as long as they are.
    db.prepare(`INSERT INTO push_subs VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, session = excluded.session, p256dh = excluded.p256dh, auth = excluded.auth, origin = excluded.origin, companion = excluded.companion, created = excluded.created`)
      .run(s.endpoint, req.user.id, req.sessionHash, s.p256dh, s.auth, String(req.headers.origin ?? '').slice(0, 200), Number(s.companion), Date.now())
    db.prepare('DELETE FROM push_subs WHERE user_id = ?1 AND endpoint NOT IN (SELECT endpoint FROM push_subs WHERE user_id = ?1 ORDER BY created DESC LIMIT ?2)').run(req.user.id, MAX)
    res.status(204).end()
  })
  r.delete('/push', (req, res) => {
    db.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').run(parse(z.object({ endpoint: z.string().max(1000) }), req.body).endpoint, req.user.id)
    res.status(204).end()
  })
  return { router: r, /** To all their browsers. `reminder`: not to those with a companion, which shows them itself. */ to(id: number, m: PushMessage, reminder = false) {
    for (const s of db.prepare('SELECT * FROM push_subs WHERE user_id = ?').all(id) as any[]) if (!reminder || !s.companion) send(s, m).catch(() => { /* the service is away, there's nothing to do about it */ })
  } }
}
