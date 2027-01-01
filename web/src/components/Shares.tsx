/** What this person lets friends see in their activity block. All off until chosen. */
import type { Share } from '../../../shared/types.ts'
import { setShares } from '../state/activity.ts'
import { useSession } from '../state/session.ts'
import { Audience } from './Circles.tsx'
import { Toggle } from './ui.tsx'

const SHARES: [Share, string, string][] = [
  ['saved', 'Artworks I save', 'What you add to your collection.'],
  ['watched', 'Videos I watch', 'What plays in your watchrooms, also those for only you, for a minute or longer.'],
  ['anime', 'Anime I watch', 'Episodes you tick off on your watchlist, and shows you start or finish. Imports from MyAnimeList stay out.'],
  ['finished', 'Checklist entries I tick off', 'Only from checklists you made yourself.'],
]
export function Shares() {
  const on = useSession(s => s.me!.shares)
  return <>{SHARES.map(([k, label, hint]) => <Toggle key={k} label={label} hint={hint} on={on.includes(k)} onChange={v => void setShares(v ? [...on, k] : on.filter(x => x !== k))} />)}{on.length > 0 && <Audience />}</>
}
