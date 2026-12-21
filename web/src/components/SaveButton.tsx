import { useState } from 'react'
import { Star } from 'lucide-react'
import type { Art } from '../../../shared/types.ts'
import { toggleSave, useLibrary } from '../state/library.ts'

export function SaveButton({ art, labelled }: { art: Art; labelled?: boolean }) {
  const on = useLibrary(s => s.saved.has(art.key))
  const [burst, setBurst] = useState(0)
  return (
    <button type="button" className={`save ${labelled ? 'btn' : ''} ${on ? 'on' : ''}`} aria-pressed={on} aria-label={on ? 'Remove from collection' : 'Save to collection'} title={on ? 'Remove from collection' : 'Save to collection'}
      onClick={e => { e.stopPropagation(); if (!on) setBurst(b => b + 1); void toggleSave(art) }}>
      <span className="star">
        <Star size={17} fill={on ? 'currentColor' : 'none'} key={String(on)} />
        {burst > 0 && <span className="burst" key={burst}>{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--a': `${i * 45}deg` } as any} />)}</span>}
      </span>
      {labelled && (on ? 'Saved' : 'Save')}
    </button>
  )
}
