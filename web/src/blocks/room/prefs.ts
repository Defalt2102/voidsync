/** How this person likes their watchrooms. Stays in this browser. */
import { create } from 'zustand'

export interface Prefs {
  /** Light around the picture, and how strong, in percent. */
  light: boolean; glow: number
  volume: number; muted: boolean
  /** The site's own buttons in its player too, for subtitles and quality. */
  own: boolean
  /** The chat, beside the picture and below it. `null` leaves it to the room there is. */
  beside: boolean | null; below: boolean | null
}
const KEY = 'voidsync-watch'
const kept = (): Partial<Prefs> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
export const usePrefs = create<Prefs>(() => ({ light: true, glow: 70, volume: 0.8, muted: false, own: false, beside: null, below: null, ...kept() }))
export function prefer(p: Partial<Prefs>) {
  usePrefs.setState(p)
  try { localStorage.setItem(KEY, JSON.stringify(usePrefs.getState())) } catch { /* private mode */ }
}
