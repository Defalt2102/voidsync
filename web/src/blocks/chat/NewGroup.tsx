import { useState, type FormEvent } from 'react'
import { errorText } from '../../lib/api.ts'
import { createGroup, useSocial } from '../../state/social.ts'
import { PickFriends } from './PickFriends.tsx'

export function NewGroup({ onDone }: { onDone: (id: number) => void }) {
  const friends = useSocial(s => s.friends)
  const [name, setName] = useState('')
  const [picked, pick] = useState<number[]>([])
  const [error, setError] = useState('')
  async function create(e: FormEvent) {
    e.preventDefault()
    try { onDone(await createGroup(name, picked)) } catch (err) { setError(errorText(err)) }
  }
  if (!friends.length) return <div className="state"><p>Groups are made of friends.</p><p className="dim">Add someone in the Friends tab first.</p></div>
  return (
    <form className="scroll new-group" onSubmit={create}>
      <label className="field"><span className="label">Group name</span><input value={name} maxLength={50} onChange={e => setName(e.target.value)} placeholder="Karaoke night" /></label>
      <span className="label">Who’s in?</span>
      <PickFriends friends={friends} picked={picked} onChange={pick} />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" disabled={!name.trim() || !picked.length}>Create group</button>
    </form>
  )
}
