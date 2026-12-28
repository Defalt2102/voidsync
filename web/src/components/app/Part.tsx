/** A part of the sidebar that can be folded. */
import type { ReactNode } from 'react'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { useApp } from '../../state/app.ts'
import { IconButton } from '../ui.tsx'

export const fold = (id: string) => useApp.setState(s => ({ shut: s.shut.includes(id) ? s.shut.filter(x => x !== id) : [...s.shut, id] }))
export function Part({ id, name, add, children }: { id: string; name: string; add?: { label: string; run: () => void }; children: ReactNode }) {
  const shut = useApp(s => s.shut.includes(id))
  return (
    <section>
      <h3><button type="button" data-spring aria-expanded={!shut} onClick={() => fold(id)}>{shut ? <ChevronRight size={13} /> : <ChevronDown size={13} />}<span>{name}</span></button>{add && <IconButton label={add.label} onClick={add.run}><Plus size={16} /></IconButton>}</h3>
      {!shut && children}
    </section>
  )
}
