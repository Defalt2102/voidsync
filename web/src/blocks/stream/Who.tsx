/** Whom someone shows their stream. Kept for the next ones, and the server sees to it. */
import { useState } from 'react'
import type { Audience } from '../../../../shared/types.ts'
import { Segmented } from '../../components/ui.tsx'
import { deskId, desks } from '../../state/desks.ts'
import { useSocial } from '../../state/social.ts'
import { audienceOn, setAudience, useStreams } from '../../state/streams.ts'
import { PickFriends } from '../chat/PickFriends.tsx'

export function Who({ board }: { board?: string }) {
  const who = useStreams(s => s.who), all = desks.use(s => s.all), friends = useSocial(s => s.friends), a = audienceOn(who, board), boards = Object.values(all)
  // Coming back from another choice finds the same people again.
  const [picked, setPicked] = useState(a.kind === 'people' ? a.people : []), pick = (people: number[]) => { setPicked(people); setAudience({ kind: 'people', people }) }
  const choose = (k: Audience['kind']) => { if (k !== a.kind) setAudience(k === 'people' ? { kind: k, people: picked } : k === 'board' ? { kind: k, desk: deskId(board) ?? boards[0].id } : { kind: k }) }
  return (
    <div className="live-who-may">
      <span className="label">Who can watch your stream</span>
      <Segmented label="Who can watch your stream" value={a.kind} options={[['everyone', 'Everyone'], ['friends', 'Friends'], ['people', 'Picked'], ...(boards.length ? [['board', 'A board'] as [Audience['kind'], string]] : [])]} onChange={choose} />
      {a.kind === 'board' && <select aria-label="Board" value={a.desk} onChange={e => setAudience({ kind: 'board', desk: Number(e.target.value) })}>{boards.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
      {a.kind === 'people' && (friends.length ? <div className="live-pick"><PickFriends friends={friends} picked={a.people.filter(id => friends.some(f => f.id === id))} onChange={pick} /></div> : <p className="dim">Add friends first, then you can pick them here.</p>)}
      <small className="dim">{a.kind === 'everyone' ? 'Everyone with an account here sees it in their User Streams block. Your friends also get a notification.' : a.kind === 'friends' ? 'All your friends see it, and get a notification.' : a.kind === 'people' ? 'Only those you pick see it. Nobody else learns that you’re live.' : 'Only people on that board see it.'} People you blocked never see it.</small>
    </div>
  )
}
