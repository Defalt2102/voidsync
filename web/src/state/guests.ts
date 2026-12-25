/** Guest links of the boards someone looked at. A link is over by itself after a day. */
import { create } from 'zustand'
import type { GuestLink } from '../../../shared/types.ts'
import { api, get } from '../lib/api.ts'
import { onLive } from '../lib/live.ts'
import { useSession } from './session.ts'

export const useGuests = create<Record<string, GuestLink | null>>(() => ({}))
const put = (board: string, link: GuestLink | null) => useGuests.setState({ [board]: link })
export const askGuests = async (board: string) => put(board, await get<GuestLink | null>(`/guests?board=${encodeURIComponent(board)}`))
export const letGuestsIn = async (board: string) => put(board, await api<GuestLink>('POST', '/guests', { board }))
export const endGuests = async (board: string) => { await api('DELETE', `/guests?board=${encodeURIComponent(board)}`); put(board, null) }
export const addressOf = (l: GuestLink) => `${location.origin}/?guest=${l.token}`
onLive(e => { if (e.t === 'guests') put(e.board, e.link) })
useSession.subscribe((s, p) => { if (!s.me && p.me) useGuests.setState({}, true) })
