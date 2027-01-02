import { ChartColumn, Copy, Hash, Search as Glass, UserRound, X } from 'lucide-react'
import type { Art } from '../../../../shared/types.ts'
import { IconButton } from '../../components/ui.tsx'
import { pretty, same, suggest, type Pick } from '../../lib/sift.ts'

export type Panel = 'stats' | 'twins' | 'auto' | null
/** Above the folders: what to look for, and what to look at. */
export function Search({ items, q, picks, onLook, panel, onPanel }: { items: Art[]; q: string; picks: Pick[]; onLook: (picks: Pick[], q: string) => void; panel: Panel; onPanel: (p: Panel) => void }) {
  const hints = panel ? [] : suggest(items, picks, q), any = q || picks.length > 0
  const add = (p: Pick) => onLook([...picks.filter(x => !same(x, p)), { kind: p.kind, value: p.value }], '')
  return <div className="sift">
    <div className="line">
      <label><Glass size={15} />{picks.map(p => <button key={`${p.kind} ${p.value}`} type="button" className="pick" title="Remove" onClick={() => onLook(picks.filter(x => !same(x, p)), q)}>{p.kind === 'artist' ? <UserRound size={13} /> : <Hash size={13} />}<span>{pretty(p.value)}</span><X size={12} /></button>)}
        <input value={q} placeholder={picks.length ? 'And…' : 'Search artists, tags and titles'} aria-label="Search the collection" maxLength={100} onChange={e => onLook(picks, e.target.value)}
          onKeyDown={e => { if (e.key === 'Escape' && any) { e.stopPropagation(); onLook([], '') } if (e.key === 'Backspace' && !q && picks.length) onLook(picks.slice(0, -1), ''); if (e.key === 'Enter' && !e.nativeEvent.isComposing && hints[0]) add(hints[0]) }} />
        {any && <button type="button" className="clear" aria-label="Clear the search" onClick={() => onLook([], '')}><X size={14} /></button>}</label>
      <IconButton label="Find duplicates" aria-pressed={panel === 'twins'} onClick={() => onPanel(panel === 'twins' ? null : 'twins')}><Copy size={16} /></IconButton>
      <IconButton label="Statistics" aria-pressed={panel === 'stats'} onClick={() => onPanel(panel === 'stats' ? null : 'stats')}><ChartColumn size={16} /></IconButton>
    </div>
    {hints.length > 0 && <div className="hints" role="group" aria-label="Artists and tags that fit">{hints.map(h => <button key={`${h.kind} ${h.value}`} type="button" onClick={() => add(h)}>{h.kind === 'artist' ? <UserRound size={13} /> : <Hash size={13} />}<span>{pretty(h.value)}</span><small>{h.n}</small></button>)}</div>}
  </div>
}
