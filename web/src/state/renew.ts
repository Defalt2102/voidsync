/** An admin asked everyone with an old page to reload. The popup is components/Renew.tsx. */
import { create } from 'zustand'
import type { ReleaseInfo } from '../../../shared/types.ts'
import { onLive } from '../lib/live.ts'

export interface Renewal extends Pick<ReleaseInfo, 'version' | 'news'> { at: number; /** An admin looks at the popup. Nothing is reloaded. */ preview?: boolean }
/** `later`: put off. A button in the bar at the top stays. */
export const useRenew = create<{ now: Renewal | null; later: boolean }>(() => ({ now: null, later: false }))
onLive(e => {
  // Said again on every new connection. Whoever put it off isn't asked twice for the same.
  if (e.t === 'renew' && (useRenew.getState().now?.preview || (useRenew.getState().now?.at ?? 0) < e.at)) useRenew.setState({ now: { version: e.version, news: e.news, at: e.at }, later: false })
})
