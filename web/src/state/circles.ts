/** Friends sorted into circles. Only you know about them. */
import { create } from 'zustand'
import type { Circle, Me } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const useCircles = create<{ list: Circle[]; loaded: boolean }>(() => ({ list: [], loaded: false }))
const load = () => get<Circle[]>('/circles').then(list => useCircles.setState({ list, loaded: true }), () => {})
export const needCircles = () => { if (!useCircles.getState().loaded) void load() }
const call = async (method: string, path: string, body?: unknown) => { try { const list = await api<Circle[]>(method, `/circles${path}`, body); useCircles.setState({ list, loaded: true }); return list } catch (e) { toast(errorText(e)); return null } }
export const addCircle = async (name: string) => (await call('POST', '', { name }))?.at(-1)
export const changeCircle = (id: number, p: { name?: string; people?: number[] }) => call('PATCH', `/${id}`, p)
export const dropCircle = (id: number) => call('DELETE', `/${id}`)
/** Whom your activity is for. `null` is all friends. */
export async function shareTo(to: number[] | null) { try { useSession.setState({ me: await api<Me>('PUT', '/activity/to', { to }) }) } catch (e) { toast(errorText(e)) } }

onLive(e => { if (e.t === 'circles') useCircles.setState({ list: e.circles, loaded: true }); if (e.t === 'social' && !e.only && !e.user && useCircles.getState().loaded) void load() })
onReconnect(() => { if (useCircles.getState().loaded) void load() })
useSession.subscribe((s, p) => { if (!s.me && p.me) useCircles.setState({ list: [], loaded: false }) })
