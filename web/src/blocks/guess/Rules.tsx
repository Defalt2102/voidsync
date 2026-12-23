/** How a guessing game is played: everyone at once or one after the other, alone or in two teams. And whose turn it is. */
import { useEffect, useState } from 'react'
import { Shuffle, SkipForward, Timer } from 'lucide-react'
import type { Game } from '../../../../shared/types.ts'
import { Avatar, IconButton, Segmented } from '../../components/ui.tsx'
import { askClock, serverNow } from '../../lib/clock.ts'
import { useSeen } from '../../lib/seeing.ts'
import { games } from '../../state/joints.ts'
import { useSession } from '../../state/session.ts'
import { called } from '../../state/social.ts'

/** As on the server: after this long, anyone can skip someone. */
const TURN = 45_000
export const TEAMS = ['Team one', 'Team two'] as const
export const sideOf = (it: Game, id: number) => (it.teams?.[0].includes(id) ? 0 : it.teams?.[1].includes(id) ? 1 : null)
/** Whether this person may ask or guess right now. */
export const myTurn = (it: Game, me: number) => !it.turns || (it.teams ? it.side === null || sideOf(it, me) === it.side : it.turn === null || it.turn === me)
export const whoseTurn = (it: Game) => { const u = it.members.find(m => m.id === it.turn); return it.teams ? (it.side === null ? '' : TEAMS[it.side]) : u ? called(u) : '' }

export function Rules({ it }: { it: Game }) {
  const set = (rules: object) => void games.call('PUT', `${it.id}/rules`, rules)
  return <div className="rules" role="group" aria-label="How to play">
    <Segmented label={`Order ${it.id}`} value={it.turns ? 'turns' : 'free'} onChange={v => set({ turns: v === 'turns' })} options={[['free', 'Free for all'], ['turns', 'Turn based']]} />
    <Segmented label={`Sides ${it.id}`} value={it.teams ? 'teams' : 'solo'} onChange={v => set({ teams: v === 'teams' })} options={[['solo', 'Solo'], ['teams', 'Teams']]} />
  </div>
}
export function Teams({ it, going }: { it: Game; going: boolean }) {
  const me = useSession(s => s.me!.id), mine = sideOf(it, me), stuck = going && it.host !== me && mine !== null
  if (!it.teams) return null
  return <div className="teams">{([0, 1] as const).map(n => {
    const people = it.teams![n].flatMap((id): Game['members'] => { const u = it.members.find(m => m.id === id); return u ? [u] : [] })
    return <section key={n} className={`${n ? 'two' : ''} ${mine === n ? 'mine' : ''} ${going && it.turns && it.side === n ? 'now' : ''}`} aria-label={TEAMS[n]}>
      <header><b>{TEAMS[n]}</b>{!stuck && mine !== n && <button type="button" onClick={() => void games.call('PUT', `${it.id}/team`, { to: n })}>Join</button>}<strong key={it.points[n]}>{it.points[n]}</strong></header>
      <div>{people.map(u => <span key={u.id} title={u.id === it.host && going ? `${called(u)} is hosting` : called(u)} className={u.id === it.host && going ? 'out' : ''}><Avatar user={u} size={24} /></span>)}{!people.length && <small>Nobody yet</small>}</div>
    </section> })}
    {!going && <IconButton label="Shuffle the teams" onClick={() => void games.call('PUT', `${it.id}/rules`, { shuffle: true })}><Shuffle size={16} /></IconButton>}
  </div>
}
/** While a round is on. */
export function Turn({ it }: { it: Game }) {
  const me = useSession(s => s.me!.id), u = it.members.find(m => m.id === it.turn), mine = it.host !== me && myTurn(it, me), [, tick] = useState(0)
  useEffect(() => { void askClock(); const left = it.turnAt + TURN - serverNow(); if (left <= 0) return; const t = setTimeout(() => tick(n => n + 1), left + 300); return () => clearTimeout(t) }, [it.turnAt])
  const here = useSeen(`games:${it.id}`)
  if (!it.turns || (it.turn === null && it.side === null)) return null
  const late = serverNow() - it.turnAt >= TURN, may = mine || it.host === me || late || (it.turn !== null && !here.includes(it.turn))
  return <div className={`whose ${mine ? 'mine' : ''} ${it.side ? 'two' : ''}`} role="status" key={`${it.turn} ${it.side} ${it.turnAt}`}>{u ? <Avatar user={u} size={22} /> : <Timer size={16} />}
    <b>{mine ? (it.teams ? 'Your team’s turn' : 'It’s your turn') : `${whoseTurn(it)}’s turn`}</b><span>{mine ? 'One question or guess' : ''}</span>
    {may && <button type="button" className="btn" onClick={() => void games.call('POST', `${it.id}/skip`)}><SkipForward size={14} />{mine ? 'Pass' : 'Skip'}</button>}</div>
}
