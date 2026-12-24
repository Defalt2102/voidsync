import { create } from 'zustand'
import type { AdminView } from '../../../shared/types.ts'
import { api, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'

/** Loaded once the admin panel is opened, and kept up to date from then on. */
export const useAdmin = create<{ view: AdminView | null }>(() => ({ view: null }))
let wanted = false
export async function loadAdmin() { wanted = true; useAdmin.setState({ view: await get<AdminView>('/admin') }) }
const again = () => { if (wanted) loadAdmin().catch(() => { wanted = false; useAdmin.setState({ view: null }) }) }
onLive(e => { if (e.t === 'admin') again() })
onReconnect(again)

export const resetPassword = async (id: number) => (await api<{ password: string }>('POST', `/admin/users/${id}/password`)).password
export const lock = (id: number, on: boolean) => api('PUT', `/admin/users/${id}/lock`, { on })
export const setSpotify = (client: string | null) => api('PUT', '/admin/spotify', { client })
export const setDiscordFriends = (on: boolean) => api('PUT', '/admin/discord-friends', { on })
export const setYoutube = (key: string | null) => api('PUT', '/admin/youtube', { key })
export const maintain = (on: boolean, message?: string) => api('PUT', '/admin/maintenance', { on, message })
