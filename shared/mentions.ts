/** Pings: "@username" of someone in the chat, or "@everyone" by whoever owns the group. */
export const EVERYONE = 'everyone'
const plain = (s: string) => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')
/** Finds pings of these people. The name is the first group. Null when there's nobody to ping. */
export const mentionPattern = (usernames: string[]) => (usernames.length
  // Longer names first, so @mia.s isn't read as @mia.
  ? new RegExp(`(?<![\\w@./-])@(${[...usernames].sort((a, b) => b.length - a.length).map(plain).join('|')})(?![\\w-])`, 'gi') : null)
export function mentioned(body: string, people: { id: number; username: string }[]): number[] {
  const pattern = body.includes('@') && mentionPattern(people.map(p => p.username))
  if (!pattern) return []
  const names = new Set([...body.matchAll(pattern)].map(m => m[1].toLowerCase()))
  return people.filter(p => names.has(p.username.toLowerCase())).map(p => p.id)
}
export const meansEveryone = (body: string) => mentioned(body, [{ id: 0, username: EVERYONE }]).length > 0
