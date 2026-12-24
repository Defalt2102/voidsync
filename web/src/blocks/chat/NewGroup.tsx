import { useState, type FormEvent } from 'react'
import { errorText } from '../../lib/api.ts'
import { createGroup, joinGroup, useSocial } from '../../state/social.ts'
import { PickFriends } from './PickFriends.tsx'

export function NewGroup({ onDone }: { onDone: (id: number) => void }) {
  const friends = useSocial(s => s.friends)
  const [name, setName] = useState(''), [code, setCode] = useState('')
  const [picked, pick] = useState<number[]>([])
  const [error, setError] = useState<{ at: 'join' | 'new'; text: string } | null>(null)
  const run = (at: 'join' | 'new', job: () => Promise<number>) => async (e: FormEvent) => {
    e.preventDefault(); setError(null)
    try { onDone(await job()) } catch (err) { setError({ at, text: errorText(err) }) }
  }
  return (
    <div className="new-group">
      <form onSubmit={run('join', () => joinGroup(code))}>
        <label className="field"><span className="label">Join with a code</span><span className="row"><input className="code" value={code} maxLength={12} placeholder="ABCD-2345" autoComplete="off" spellCheck={false} onChange={e => setCode(e.target.value.toUpperCase())} />
          <button className="btn" disabled={code.replace(/[^A-Z0-9]/g, '').length !== 8}>Join</button></span></label>
        {error?.at === 'join' && <p className="error" role="alert">{error.text}</p>}
      </form>
      {!friends.length ? <p className="dim none">To start a group of your own, add friends first.</p> : (
        <form className="make" onSubmit={run('new', () => createGroup(name, picked))}>
          <label className="field"><span className="label">New group</span><input value={name} maxLength={50} onChange={e => setName(e.target.value)} placeholder="Karaoke night" /></label>
          <div className="scroll"><PickFriends friends={friends} picked={picked} onChange={pick} /></div>
          {error?.at === 'new' && <p className="error" role="alert">{error.text}</p>}
          <button className="btn primary" disabled={!name.trim() || !picked.length}>{picked.length ? `Create group with ${picked.length}` : 'Create group'}</button>
        </form>
      )}
    </div>
  )
}
