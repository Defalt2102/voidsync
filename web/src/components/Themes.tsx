/** Choosing one of the ready-made looks. */
import { Check } from 'lucide-react'
import { themes, worn } from '../lib/themes.ts'
import { useSession, wear } from '../state/session.ts'
import { toast } from '../state/ui.ts'

export function Themes() {
  const { theme, accent, look } = useSession(), now = worn(theme, accent, look)
  return (
    <div className="field"><span className="label">Themes</span>
      <div className="dresses" role="radiogroup" aria-label="Themes">{themes.map(t => (
        <button key={t.id} type="button" role="radio" aria-checked={now === t} data-light={t.theme === 'light' ? '' : undefined} data-look={t.id} style={{ '--hue': t.accent, '--h': t.look.tint?.[0] ?? 297, '--c': t.look.tint?.[1] ?? 1 } as object}
          onClick={e => {
            if (now === t) return
            const from = e.currentTarget.getBoundingClientRect(), before = { theme, accent, look }
            wear({ theme: t.theme, accent: t.accent, look: { ...look, ...t.look } }, from)
            toast(`You’re wearing ${t.name}.`, { label: 'Undo', run: () => wear(before, from) })
          }}>
          <i className="scene" aria-hidden><i /><i /></i><span>{now === t && <Check size={13} />}{t.name}</span></button>))}</div>
      <small>A theme sets everything below at once. You can still change each part.</small></div>
  )
}
