/** What people suggest for VoidSync: your own, and for admins everyone's. */
import { create } from 'zustand'
import type { Suggestion, SuggestionState } from '../../../shared/types.ts'
import { api, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { useSession } from './session.ts'

export const useSuggestions = create<{ mine: Suggestion[] | null; all: Suggestion[] | null }>(() => ({ mine: null, all: null }))
const wanted = { mine: false, all: false }
export async function loadSuggestions(which: 'mine' | 'all') { wanted[which] = true; useSuggestions.setState({ [which]: await get<Suggestion[]>(which === 'all' ? '/admin/suggestions' : '/suggestions') }) }
const again = () => { for (const k of ['mine', 'all'] as const) if (wanted[k]) loadSuggestions(k).catch(() => {}) }
onLive(e => { if (e.t === 'suggestions') again() })
onReconnect(again)
useSession.subscribe((s, p) => { if (!s.me && p.me) { wanted.mine = wanted.all = false; useSuggestions.setState({ mine: null, all: null }) } })
export const suggest = (s: Pick<Suggestion, 'kind' | 'about' | 'text'>) => api<Suggestion>('POST', '/suggestions', { ...s, version: __VERSION__ })
export const takeBack = (id: string) => api('DELETE', `/suggestions/${id}`)
export const mark = (id: string, state: SuggestionState) => api('PUT', `/admin/suggestions/${id}`, { state })

export const KINDS = { idea: 'New idea', change: 'Improvement', bug: 'Something’s broken' } as const
export const STATES: Record<SuggestionState, string> = { new: 'New', planned: 'Planned', done: 'Built', declined: 'Not planned' }
/** To hand on, one after the other. */
export const asText = (list: Suggestion[]) => list.map(s => `## ${KINDS[s.kind]}${s.about ? `: ${s.about}` : ''}\n\n${s.text}\n\n_${s.name}, ${new Date(s.at).toISOString().slice(0, 10)}, version ${s.version || '?'}, ${STATES[s.state].toLowerCase()}, id ${s.id}_\n`).join('\n')
