/** Ready-made looks. Each is only a set of what can also be chosen one by one, so changing something afterwards just works. */
import { LOOK, type Look } from '../../../shared/look.ts'
import { ACCENT, type Theme } from '../../../shared/types.ts'

export interface Dress { id: string; name: string; theme: Theme; accent: number; look: Pick<Look, 'back' | 'clear' | 'round' | 'skin' | 'tint'> }
const dress = (id: string, name: string, theme: Theme, accent: number, look: Partial<Dress['look']> = {}): Dress => ({ id, name, theme, accent, look: { back: LOOK.back, clear: LOOK.clear, round: LOOK.round, skin: LOOK.skin, tint: LOOK.tint, ...look } })
export const themes: Dress[] = [
  dress('void', 'Void', 'dark', ACCENT),
  dress('nebula', 'Nebula', 'dark', 335, { back: 'nebula', skin: 'glass', tint: [315, 1.25] }),
  dress('aurora', 'Aurora', 'dark', 165, { back: 'aurora', skin: 'glass', tint: [215, 0.9] }),
  dress('retro', 'Retrowave', 'dark', 345, { back: 'retro', skin: 'neon', round: 0.3, tint: [290, 1.7] }),
  dress('terminal', 'Terminal', 'dark', 145, { back: 'grid', skin: 'crt', round: 0.3, tint: [150, 0.6] }),
  dress('sea', 'Deep sea', 'dark', 220, { back: 'stars', round: 1.5, tint: [240, 1.3] }),
  dress('paper', 'Paper', 'light', 35, { back: 'paper', skin: 'paper', round: 0.3, tint: [80, 1.6] }),
  dress('sakura', 'Sakura', 'light', 0, { round: 1.5, tint: [0, 1.7] }),
]
const KEYS = ['back', 'clear', 'round', 'skin', 'tint'] as const
export const worn = (theme: Theme, accent: number, look: Look) => themes.find(t => t.theme === theme && t.accent === accent && KEYS.every(k => JSON.stringify(t.look[k]) === JSON.stringify(look[k])))
