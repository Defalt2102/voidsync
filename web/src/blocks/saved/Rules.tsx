/** Sets what a folder fills itself with. */
import { useState } from 'react'
import { Hash, UserRound, X } from 'lucide-react'
import type { Art, Folder, FolderRule } from '../../../../shared/types.ts'
import { pretty, same, suggest } from '../../lib/sift.ts'
import { setAuto } from '../../state/library.ts'

const icon = (r: FolderRule) => (r.kind === 'artist' ? <UserRound size={13} /> : <Hash size={13} />)
export function Rules({ folder, saves, onDone }: { folder: Folder; saves: Art[]; onDone: () => void }) {
  const [q, setQ] = useState(''), rules = folder.auto ?? [], typed = q.trim(), hints = suggest(saves, rules, q)
  const add = (r: FolderRule) => { setQ(''); if (!rules.some(x => same(x, r))) void setAuto(folder, [...rules, { kind: r.kind, value: r.value }]) }
  const full = rules.length >= 20
  return <div className="scroll pad rules sift">
    <h4>“{folder.name}” fills itself</h4>
    <p className="dim">Stars by these artists or with these tags go in here{folder.sfw ? ', if they are SFW' : ''}. What’s already in another folder stays there.</p>
    {rules.length > 0 && <div className="chosen">{rules.map(r => <button key={`${r.kind} ${r.value}`} type="button" className="pick" title="Remove" onClick={() => void setAuto(folder, rules.filter(x => !same(x, r)))}>{icon(r)}<span>{pretty(r.value)}</span><X size={12} /></button>)}</div>}
    {full ? <p className="dim">That’s the most one folder can have (20).</p> : <label><input autoFocus value={q} maxLength={100} placeholder="A tag or artist" aria-label="A tag or artist" onChange={e => setQ(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && typed) add(hints[0] ?? { kind: 'tag', value: typed }); if (e.key === 'Escape') { e.stopPropagation(); if (q) setQ(''); else onDone() } }} /></label>}
    {!full && typed && <div className="hints" role="group" aria-label="Tags and artists to add">
      {hints.map(h => <button key={`${h.kind} ${h.value}`} type="button" onClick={() => add(h)}>{icon(h)}<span>{pretty(h.value)}</span><small>{h.n}</small></button>)}
      {(['tag', 'artist'] as const).filter(kind => !hints.some(h => same(h, { kind, value: typed }))).map(kind => <button key={kind} type="button" onClick={() => add({ kind, value: typed })}>{icon({ kind, value: typed })}<span>Add {kind} “{typed}”</span></button>)}
    </div>}
    <button type="button" className="btn" onClick={onDone}>Done</button>
  </div>
}
