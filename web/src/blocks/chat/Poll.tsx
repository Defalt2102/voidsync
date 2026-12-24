/** Polls: writing one, and voting in one. */
import { useState } from 'react'
import { Check, Plus, X } from 'lucide-react'
import type { Attachment, Message, User } from '../../../../shared/types.ts'
import { IconButton, Toggle } from '../../components/ui.tsx'
import { several } from '../../lib/crowd.ts'
import { useSession } from '../../state/session.ts'
import { vote } from '../../state/social.ts'
import './poll.css'

export type NewPoll = { title: string; options: string[]; multi: boolean }
export function PollForm({ onSend, onClose }: { onSend: (p: NewPoll) => void; onClose: () => void }) {
  const [title, setTitle] = useState(''), [options, setOptions] = useState(['', '']), [multi, setMulti] = useState(false)
  const given = options.map(o => o.trim()).filter(Boolean)
  const ready = !!title.trim() && given.length > 1
  return (
    <form className="poll-form" aria-label="New poll" onSubmit={e => { e.preventDefault(); if (ready) onSend({ title: title.trim(), options: given, multi }) }}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <div className="row"><b className="grow">New poll</b><IconButton label="Close" onClick={onClose}><X size={16} /></IconButton></div>
      <div className="scroll">
        <input autoFocus value={title} maxLength={200} placeholder="What do we watch tonight?" aria-label="Question" onChange={e => setTitle(e.target.value)} />
        {options.map((o, i) => (
          <div className="row" key={i}><input value={o} maxLength={100} placeholder={`Answer ${i + 1}`} aria-label={`Answer ${i + 1}`} onChange={e => setOptions(options.map((x, k) => (k === i ? e.target.value : x)))} />
            {options.length > 2 && <IconButton label={`Remove answer ${i + 1}`} onClick={() => setOptions(options.filter((_, k) => k !== i))}><X size={15} /></IconButton>}</div>))}
        {options.length < 10 && <button type="button" className="btn ghost" onClick={() => setOptions([...options, ''])}><Plus size={15} />Another answer</button>}
        <Toggle label="Allow several answers" on={multi} onChange={setMulti} />
      </div>
      <button className="btn primary" disabled={!ready}>Send poll</button>
    </form>
  )
}

export function Poll({ m, a, people, readOnly }: { m: Message; a: Extract<Attachment, { kind: 'poll' }>; people: Map<number, User>; readOnly: boolean }) {
  const me = useSession(s => s.me!.id), votes = m.votes ?? []
  const voters = new Set(votes.flat()).size, mine = votes.flatMap((v, i) => (v.includes(me) ? [i] : []))
  const choose = (i: number) => void vote(m, mine.includes(i) ? mine.filter(x => x !== i) : a.multi ? [...mine, i] : [i])
  return (
    <div className="shared poll" role="group" aria-label={`Poll: ${a.title}`}>
      <b>{a.title}</b>
      {a.options.map((o, i) => {
        const who = votes[i] ?? [], on = mine.includes(i), names = several(who.map(id => (id === me ? 'You' : people.get(id)?.displayName ?? 'Former member')))
        return (
          <button type="button" key={i} disabled={readOnly} role={a.multi ? 'checkbox' : 'radio'} aria-checked={on} title={names || 'No votes yet'} onClick={() => choose(i)}>
            <i style={{ width: `${voters ? (100 * who.length) / voters : 0}%` }} />
            <em>{on && <Check size={13} />}</em><span>{o}</span><small>{who.length}</small>
          </button>
        )
      })}
      <small>{voters === 1 ? '1 vote' : `${voters} people voted`.replace(/^0 people voted$/, 'No votes yet')}{a.multi && ', several answers allowed'}</small>
    </div>
  )
}
