/** Asks Mozilla whether the keys for signing the companion work, and belong to the account that owns it. Changes nothing, never prints the keys. */
import { createHmac, randomUUID } from 'node:crypto'

const issuer = process.env.WEB_EXT_API_KEY, secret = process.env.WEB_EXT_API_SECRET
const say = (kind: 'notice' | 'warning', text: string) => console.log(`::${kind} title=Signing for Firefox::${text}`)
const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')

if (!issuer && !secret) say('notice', 'No keys saved. Companion versions are signed by hand.')
else if (!issuer || !secret) say('warning', `${issuer ? 'AMO_SECRET' : 'AMO_ISSUER'} is missing.`)
else try {
  const now = Math.floor(Date.now() / 1000), body = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ iss: issuer, jti: randomUUID(), iat: now, exp: now + 60 })}`
  const token = `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`
  const { status } = await fetch('https://addons.mozilla.org/api/v5/addons/addon/companion@voidsync/versions/?filter=all_with_unlisted', { headers: { Authorization: `JWT ${token}` }, signal: AbortSignal.timeout(15_000) })
  if (status === 200) say('notice', 'The keys work, and the companion belongs to their account.')
  else if (status === 401) say('warning', 'Mozilla refused the keys. Check AMO_ISSUER and AMO_SECRET.')
  else if (status === 403 || status === 404) say('warning', `The keys are from an account that doesn’t own the companion (${status}).`)
  else say('warning', `Mozilla answered ${status}, so the keys couldn’t be checked.`)
} catch { say('warning', 'Mozilla couldn’t be reached, so the keys weren’t checked.') }
