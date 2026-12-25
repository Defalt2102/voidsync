/**
 * Whether GitHub built an installer: while building, GitHub signs a short text that says from which repository, branch and
 * workflow it comes, and carries the file's hash. Nobody has a key for that, so nothing can be stolen, and neither a
 * hacked VoidSync server nor someone on the way to it can hand out another program.
 */
import { createPublicKey, verify } from 'node:crypto'

const FROM = 'https://token.actions.githubusercontent.com', REPO = 'defalt2102/voidsync', BRANCH = 'refs/heads/desktop'
export const KEYS = `${FROM}/.well-known/jwks`
export const purpose = (version, sha256) => `voidsync-desktop/${version}/${sha256}`
const read = part => JSON.parse(Buffer.from(part, 'base64url').toString())
/** `keys` are GitHub's public ones, from KEYS. It says until when it's valid, but that's about signing in, not about files. */
export function proven({ version, sha256, proof }, keys) {
  try {
    const [head, body, sign] = proof.split('.'), { alg, kid } = read(head), key = keys.find(k => k.kid === kid && k.kty === 'RSA')
    if (alg !== 'RS256' || !key || !verify('RSA-SHA256', Buffer.from(`${head}.${body}`), createPublicKey({ key, format: 'jwk' }), Buffer.from(sign, 'base64url'))) return false
    const c = read(body)
    return c.iss === FROM && c.aud === purpose(version, sha256) && c.event_name === 'push' && c.ref === BRANCH && c.repository.toLowerCase() === REPO && c.workflow_ref.toLowerCase() === `${REPO}/.github/workflows/desktop.yml@${BRANCH}`
  } catch { return false }
}
