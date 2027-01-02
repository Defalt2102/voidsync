/** What the bell and notifications say. */
import type { Notice } from './types.ts'

export function headline(n: Pick<Notice, 'kind' | 'what' | 'count'>, name: string): string {
  if (n.kind === 'ping') return n.count > 1 ? `${n.count} pings${n.what ? ` in ${n.what}` : ` from ${name}`}` : `${name} pinged you${n.what ? ` in ${n.what}` : ''}`
  if (n.kind === 'request') return `${name} wants to be friends`
  if (n.kind === 'friend') return `You and ${name} are friends now`
  if (n.kind === 'group') return `${name} added you to ${n.what}`
  if (n.kind === 'invite') return `${name} invited you to “${n.what}”`
  if (n.kind === 'focus') return `${name} asks you to focus along`
  if (n.kind === 'live') return `${name} is live${n.what ? ` on ${n.what}` : ''}`
  return n.what
}
