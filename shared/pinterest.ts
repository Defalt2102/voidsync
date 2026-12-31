/** What someone types or pastes to say whose pins they want. The same for the page and the source. */

/** `name`, `name/board` or `name/board/section`, as in the address on Pinterest. */
export const PLACE = /^\w{2,60}(\/[^\s/,?#]{1,120}){0,2}$/
export type Pasted = { place: string } | { pin: string } | { short: string } | null
/** Pages of a profile that aren't boards, and pages of Pinterest's that aren't people. */
const TABS = /^(_\w+|pins|boards|followers|following|created|saved)$/i, PAGES = /^(ideas|search|today|settings|business|login|signup|about|_\w*|explore|topics|resource|password|shopping|videos)$/i

export function pasted(raw: string): Pasted {
  // Sharing from the app brings some words along.
  const text = raw.trim(), link = text.match(/(?<![\w-])(?:https?:\/\/)?(?:[\w-]+\.)*(?:pinterest\.[a-z]{2,3}(?:\.[a-z]{2})?|pin\.it)\/\S*/i)?.[0]
  if (!link) { const place = text.replace(/^@|\/+$/g, ''); return PLACE.test(place) ? { place } : null }
  let u: URL
  try { u = new URL(link.replace(/^(https?:\/\/)?/i, 'https://')) } catch { return null }
  const parts = u.pathname.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p) } catch { return p } })
  if (/(^|\.)pin\.it$/i.test(u.hostname)) return /^\w{4,20}$/.test(parts[0] ?? '') ? { short: parts[0] } : null
  if (parts[0] === 'pin') { const pin = parts[1]?.match(/(?:^|--)(\d{6,25})$/)?.[1]; return pin ? { pin } : null }
  if (!parts.length || PAGES.test(parts[0])) return null
  const place = (parts[1] && TABS.test(parts[1]) ? parts.slice(0, 1) : parts.slice(0, 3)).join('/')
  return PLACE.test(place) ? { place } : null
}
