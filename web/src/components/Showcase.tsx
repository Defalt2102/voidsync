/** The tour through one big release, instead of its notes. Shown once to those who update, and from the notes again. */
import { useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { addBlock, offered } from '../state/board.ts'
import { scenes } from './showcase/scenes.tsx'
import { Tour } from './Tour.tsx'

const pages = scenes.map(s => ({ ...s, warm: s.rework, kind: `${s.rework ? 'Reworked' : 'New block'}: ${s.name}` }))
export default function Showcase({ onClose, onNotes }: { onClose: () => void; onNotes: () => void }) {
  const [added, setAdded] = useState<string[]>([])
  return <Tour title="Seven new blocks" intro="And notes, the collection and the guessing game, rebuilt. Have a look around, it takes about a minute." onClose={onClose}
    groups={[{ name: 'New blocks', pages: pages.filter(p => !p.rework) }, { name: 'Reworked', pages: pages.filter(p => p.rework) }]}
    action={(s, hold) => offered().includes(s.type) && <button className="btn" disabled={added.includes(s.id)} onClick={() => { hold(); if (addBlock(s.type)) setAdded([...added, s.id]) }}>{added.includes(s.id) ? <><Check size={16} />On your board</> : <><Plus size={16} />Add to board</>}</button>}
    end={<button className="btn" onClick={onNotes}>All release notes</button>} />
}
