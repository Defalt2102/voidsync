/** Asks Mozilla whether the keys for signing the companion work, and belong to the account that owns it. Changes nothing, never prints the keys. */
import { createHmac, randomUUID } from 'node:crypto'

// Pasted keys easily bring a space or line break along; the workflow leaves those out too
const issuer = process.env.WEB_EXT_API_KEY?.trim(), secret = process.env.WEB_EXT_API_SECRET?.trim()
const say = (kind: 'notice' | 'warning', text: string) => console.log(`::${kind} title=Signing for Firefox::${text}`)
const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')

if (!issuer && !secret) say('notice', 'No keys saved. Companion versions are signed by hand.')
else if (!issuer || !secret) say('warning', `${issuer ? 'AMO_SECRET' : 'AMO_ISSUER'} is missing.`)
else try {
  const now = Math.floor(Date.now() / 1000), body = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ iss: issuer, jti: randomUUID(), iat: now, exp: now + 60 })}`
  const token = `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`
  const answer = await fetch('https://addons.mozilla.org/api/v5/addons/addon/companion@voidsync/versions/?filter=all_with_unlisted', { headers: { Authorization: `JWT ${token}` }, signal: AbortSignal.timeout(15_000) })
  const { status } = answer
  // What's wrong with them, without saying what they are
  const hints = [!/^user:\d+:\d+$/.test(issuer) && 'AMO_ISSUER doesn’t look like user:123:456', !/^[0-9a-f]{64}$/.test(secret) && `AMO_SECRET doesn’t look like 64 letters and digits${/\s/.test(secret) ? ' (there’s a space or line break inside)' : secret.length < 64 ? ' (too short)' : secret.length > 64 ? ' (too long)' : ''}`,
    /^user:/.test(secret) && 'they look swapped'].filter(Boolean)
  if (status === 200) say('notice', 'The keys work, and the companion belongs to their account.')
  else if (status === 401) say('warning', `Mozilla refused the keys: ${((await answer.json().catch(() => null)) as { detail?: string } | null)?.detail ?? 'no reason given'} ${hints.length ? `Noticed: ${hints.join(', ')}.` : 'Both have the right form.'}`)
  else if (status === 403 || status === 404) say('warning', `The keys are from an account that doesn’t own the companion (${status}).`)
  else say('warning', `Mozilla answered ${status}, so the keys couldn’t be checked.`)
} catch { say('warning', 'Mozilla couldn’t be reached, so the keys weren’t checked.') }
