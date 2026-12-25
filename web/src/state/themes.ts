/** Themes people made: one's own, those of friends, and trying one on before keeping it. */
import { create } from 'zustand'
import type { Look } from '../../../shared/look.ts'
import type { OwnTheme, Theme } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { copyBackground } from '../lib/background.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { useSession, wear } from './session.ts'
import { toast } from './ui.ts'

interface Worn { theme: Theme; accent: number; look: Look }
export const useThemes = create<{ mine: OwnTheme[]; friends: OwnTheme[]; loaded: boolean; /** What's tried on, and what was worn before. */ trying: { it: OwnTheme; before: Worn } | null }>(() => ({ mine: [], friends: [], loaded: false, trying: null }))
export const loadThemes = async () => { useThemes.setState({ ...await get<Pick<ReturnType<typeof useThemes.getState>, 'mine' | 'friends'>>('/themes'), loaded: true }) }
const again = () => { if (useThemes.getState().loaded) void loadThemes().catch(() => {}) }
onLive(e => { if (e.t === 'themes') again() })
onReconnect(again)
useSession.subscribe((s, p) => { if (s.me?.id !== p.me?.id) useThemes.setState({ mine: [], friends: [], loaded: false, trying: null }) })

const now = (): Worn => { const { theme, accent, look } = useSession.getState(); return { theme, accent, look } }
/** What has to do with reading stays as it is, and so does a background picture that isn't shown. */
const dressed = (t: OwnTheme): Worn => { const { look } = useSession.getState(); return { theme: t.theme, accent: t.accent, look: { ...look, ...t.look, text: look.text, calm: look.calm, pic: t.look.pic ?? look.pic } } }
export const wearsOwn = (t: OwnTheme, w: Worn) => JSON.stringify([t.theme, t.accent, { ...t.look, text: 0, calm: 0 }]) === JSON.stringify([w.theme, w.accent, { ...w.look, text: 0, calm: 0, pic: t.look.pic ? w.look.pic : null }])

export function putOn(t: OwnTheme, from: DOMRect) {
  const before = useThemes.getState().trying?.before ?? now()
  useThemes.setState({ trying: null })
  wear(dressed(t), from)
  toast(`You’re wearing ${t.name}.`, { label: 'Undo', run: () => wear(before, from) })
}
/** Only seen here, and nothing is saved until it's kept. */
export function tryOn(it: OwnTheme, from: DOMRect) {
  const before = useThemes.getState().trying?.before ?? now()
  useThemes.setState({ trying: { it, before } })
  wear(dressed(it), from, false)
}
export function takeOff(from: DOMRect) {
  const t = useThemes.getState().trying
  useThemes.setState({ trying: null })
  if (t) wear(t.before, from, false)
}
export async function keepOn(from: DOMRect) {
  const t = useThemes.getState().trying
  if (!t) return
  try {
    const w = dressed(t.it), file = t.it.look.pic?.file
    if (file) w.look = { ...w.look, pic: { ...w.look.pic!, file: await copyBackground(file) } }
    useThemes.setState({ trying: null })
    wear(w, from)
    toast(`You’re wearing ${t.it.name}.`, { label: 'Undo', run: () => wear(t.before, from) })
  } catch (e) { toast(errorText(e)) }
}
export const saveTheme = (name: string, open: boolean) => api<OwnTheme>('POST', '/themes', { name, open, ...now() })
export const findTheme = (code: string) => api<OwnTheme>('POST', '/themes/find', { code })
