/** Guess the character: one person hosts and knows who it is, everyone else guesses. No turns. */
import { useEffect, useRef, useState } from 'react'
import { Check, Dices, Drama, Eye, Lightbulb, Search, Settings2, Trophy, X } from 'lucide-react'
import type { Character, Game, Guess } from '../../../shared/types.ts'
import { Head, Manage, Share, Start, type Kit } from '../components/Joint.tsx'
import { Avatar, IconButton, Segmented } from '../components/ui.tsx'
import { levels, randomCharacter, searchCharacters, type Level, type Wish } from '../lib/anilist.ts'
import { errorText } from '../lib/api.ts'
import { copyItem, offer, openMenu, shareItem } from '../lib/menu.ts'
import { compact } from '../lib/time.ts'
import { games } from '../state/joints.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import type { BlockProps } from './registry.ts'
import './guess.css'

const kit: Kit<Game> = { noun: 'guessing game', path: 'games', example: 'Who’s that?', icon: Drama, detail: g => (g.round ? `Round ${g.round}` : ''), create: games.create, join: games.join, outgoing: game => ({ game }) }
const wishOf = (c: Record<string, any>): Wish => ({ levels: c.levels ?? ['famous', 'known'], gender: c.gender ?? 'any', from: c.from ?? 'any' })

export function View({ config, setConfig }: BlockProps) {
  const it = games.use(s => s.all[config.id]), all = games.use(s => s.all), loaded = games.use(s => s.loaded)
  useEffect(games.need, [])
  if (!loaded) return null
  if (it) return <Table key={it.id} it={it} config={config} setConfig={setConfig} />
  return <div className="scroll pad"><Start kit={kit} mine={all} gone={!!config.id} onPick={id => setConfig({ id })} /></div>
}
export function Settings({ block, config, setConfig }: BlockProps) {
  const all = games.use(s => s.all)
  return <>{all[config.id] && <Wishes id={block.id} config={config} setConfig={setConfig} />}<Manage kit={kit} mine={all} id={config.id} onPick={id => setConfig({ id })} /></>
}
/** How well known the characters are that the host gets. */
function Wishes({ id, config, setConfig }: { id: string } & Pick<BlockProps, 'config' | 'setConfig'>) {
  const w = wishOf(config)
  return <>
    <div className="field"><span className="label">How well known?</span>
      <div className="niche">{(Object.keys(levels) as Level[]).map(l => { const on = w.levels.includes(l); return <button key={l} type="button" role="checkbox" aria-checked={on} onClick={() => { const next = on ? w.levels.filter(x => x !== l) : [...w.levels, l]; if (next.length) setConfig({ levels: next }) }}>{on && <Check size={13} />}{levels[l][0]}</button> })}</div>
      <small>Goes by how many people on AniList like a character. Deep cuts come from lesser known shows, side characters included.</small></div>
    <div className="field"><span className="label">From</span><Segmented<Wish['from']> label={`From ${id}`} value={w.from} onChange={from => setConfig({ from })} options={[['any', 'Both'], ['ANIME', 'Anime'], ['MANGA', 'Manga']]} /></div>
    <div className="field"><span className="label">Gender</span><Segmented<Wish['gender']> label={`Gender ${id}`} value={w.gender} onChange={gender => setConfig({ gender })} options={[['any', 'Any'], ['Female', 'Female'], ['Male', 'Male']]} /></div>
  </>
}

function Table({ it, config, setConfig }: { it: Game } & Pick<BlockProps, 'config' | 'setConfig'>) {
  const me = useSession(s => s.me)!, [share, setShare] = useState(false), [picking, setPicking] = useState(false), [text, setText] = useState('')
  const hosting = it.host === me.id, going = it.on && !it.open, host = it.members.find(m => m.id === it.host), list = useRef<HTMLDivElement>(null), who = (id: number) => it.members.find(m => m.id === id)
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }) }, [it.guesses.length, it.round, it.open])
  const wins = Object.entries(it.wins).filter(([id]) => who(+id)).sort((a, b) => b[1] - a[1])
  const answer = (g: Guess, a: Guess['answer']) => void games.call('PATCH', `${it.id}/guesses/${g.id}`, { answer: g.answer === a ? null : a })
  async function guess() { const t = text.trim(); if (!t) return; setText(''); if (!await games.call('POST', `${it.id}/guesses`, { text: t })) setText(t) }
  const hint = (hint: string) => () => games.call('POST', `${it.id}/hint`, { hint }), h = it.hints
  if (picking) return <Picker it={it} config={config} setConfig={setConfig} onDone={() => setPicking(false)} />
  return (
    <div className="joint guess" onContextMenu={e => offer(e, [shareItem({ attachment: { game: it.id } }), copyItem('Copy code', it.code)])}>
      <Head kit={kit} it={it} share={share} onShare={setShare} />
      {share && <Share kit={kit} it={it} />}
      <div className="stage">
        {it.secret ? <Face c={it.secret} />
          : <div className="face hidden">{h.picture ? <img src={h.picture.src} alt="" draggable={false} style={{ filter: `blur(${[0, 22, 12, 5][h.picture.step]}px)` }} /> : <b>?</b>}</div>}
        <div className="about">
          {!it.on ? <><h3>Who will it be?</h3><p className="dim">Host a round to get a character only you can see. The others guess, in any order, as often as they like.</p></>
            : it.secret ? <><h3>{it.secret.name}</h3><p>{it.secret.series}<small>{[it.secret.kind, it.secret.gender, `liked by ${compact(it.secret.fans)}`].filter(Boolean).join(', ')}</small></p>
              {it.open ? <p className="won">{it.winner && who(it.winner) ? <><Trophy size={15} />{it.winner === me.id ? 'You got it' : `${called(who(it.winner)!)} got it`}</> : 'Nobody got it this time.'}</p> : <p className="dim">Only you see this.</p>}</>
            : <><h3>{host ? called(host) : 'Someone'} is hosting</h3><p className="dim">Ask questions or guess the name.</p></>}
          {going && (h.series || h.gender || h.letters) && <ul className="hints">{h.series && <li>From <b>{h.series}</b></li>}{h.gender && <li>Gender: <b>{h.gender}</b></li>}{h.letters && <li><code>{h.letters}</code></li>}</ul>}
          <div className="row">
            {(!going || hosting) && <button type="button" className={`btn ${going ? '' : 'primary'}`} onClick={() => setPicking(true)}><Dices size={15} />{going ? 'New character' : 'Host a round'}</button>}
            {going && hosting && <><button type="button" className="btn" onClick={e => openMenu(e.currentTarget, [!h.series && { label: 'Tell the series', run: hint('series') }, !h.gender && { label: 'Tell the gender', run: hint('gender') }, !h.letters && { label: 'Show the first letters', run: hint('letters') }, (h.picture?.step ?? 0) < 3 && { label: h.picture ? 'Make the picture clearer' : 'Show a blurred picture', run: hint('picture') }])}><Lightbulb size={15} />Hint</button>
              <button type="button" className="btn" onClick={() => void games.call('POST', `${it.id}/reveal`)}><Eye size={15} />Reveal</button></>}
            {going && !hosting && host === undefined && <button type="button" className="btn" onClick={() => setPicking(true)}><Dices size={15} />Host a round</button>}
          </div>
        </div>
      </div>
      {wins.length > 0 && <div className="wins"><Trophy size={14} />{wins.slice(0, 8).map(([id, n]) => <span key={id}>{called(who(+id)!)} <b>{n}</b></span>)}</div>}
      <div className="guesses" ref={list} aria-live="polite">
        {it.guesses.map(g => { const u = who(g.by); return (
          <div key={g.id} className={`said-guess ${g.answer ?? ''}`}>{u && <Avatar user={u} size={24} />}<p><small>{u ? called(u) : 'Someone who left'}</small>{g.text}</p>
            {hosting && going ? <span className="answers">{([['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={g.answer === k} onClick={() => answer(g, k)}>{l}</button>)}<IconButton label="That’s right, they win" onClick={() => answer(g, 'right')}><Trophy size={15} /></IconButton></span>
              : g.answer && <em>{{ yes: 'Yes', no: 'No', partly: 'Partly', right: 'Correct' }[g.answer]}</em>}</div>) })}
        {going && !it.guesses.length && <p className="dim">{hosting ? (it.members.length > 1 ? 'Waiting for the first guess.' : 'Share the game, so there’s someone to guess.') : 'Is it a hero? Do they have blue hair? Go on.'}</p>}
      </div>
      {going && !hosting && <form onSubmit={e => { e.preventDefault(); void guess() }}><input value={text} maxLength={200} placeholder="Ask or guess" aria-label="Ask or guess" autoComplete="off" onChange={e => setText(e.target.value)} /><button className="btn primary" disabled={!text.trim()}>Send</button></form>}
    </div>
  )
}
const Face = ({ c }: { c: Character }) => <a className="face" href={c.url} target="_blank" rel="noreferrer" title={`${c.name} on AniList`}><img src={c.image} alt={c.name} draggable={false} /></a>

/** Only the host's browser knows what's shown here, until they start the round. */
function Picker({ it, config, setConfig, onDone }: { it: Game; onDone: () => void } & Pick<BlockProps, 'config' | 'setConfig'>) {
  const [c, setC] = useState<Character | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [tune, setTune] = useState(false), [q, setQ] = useState(''), [hits, setHits] = useState<Character[] | null>(null)
  const seen = useRef<number[]>([]), n = useRef(0)
  async function draw() {
    const mine = ++n.current
    setBusy(true); setError(''); setHits(null)
    try { const next = await randomCharacter(wishOf(config), [...it.used, ...seen.current]); if (mine === n.current) { seen.current.push(next.id); setC(next) } } catch (e) { if (mine === n.current) setError(errorText(e)) } finally { if (mine === n.current) setBusy(false) }
  }
  useEffect(() => { void draw() }, [])
  async function find() { if (!q.trim()) return; const mine = ++n.current; setBusy(true); setError(''); try { const h = await searchCharacters(q.trim()); if (mine === n.current) setHits(h) } catch (e) { if (mine === n.current) setError(errorText(e)) } finally { if (mine === n.current) setBusy(false) } }
  return (
    <div className="joint guess picker">
      <header><h3>Pick a character</h3><IconButton label="How well known they are" aria-expanded={tune} onClick={() => setTune(!tune)}><Settings2 size={17} /></IconButton><IconButton label="Back" onClick={onDone}><X size={17} /></IconButton></header>
      <div className="scroll">
        {tune && <div className="tune-in"><Wishes id={`p${it.id}`} config={config} setConfig={setConfig} /></div>}
        <form onSubmit={e => { e.preventDefault(); void find() }}><input value={q} placeholder="Or look for someone by name" aria-label="Look for a character" autoComplete="off" onChange={e => { setQ(e.target.value); if (!e.target.value) setHits(null) }} /><IconButton label="Search" onClick={() => void find()}><Search size={17} /></IconButton></form>
        {error && <p className="error" role="alert">{error}</p>}
        {hits ? <div className="found">{hits.map(h => <button key={h.id} type="button" onClick={() => { n.current++; setC(h); setHits(null); setQ('') }}><img src={h.image} alt="" loading="lazy" /><span><b>{h.name}</b><small>{h.series}</small></span></button>)}{!hits.length && <p className="dim">Nobody by that name.</p>}</div>
          : c && <div className={`stage ${busy ? 'busy' : ''}`}><Face key={c.id} c={c} /><div className="about"><h3>{c.name}</h3>{c.native && <p className="dim">{c.native}</p>}<p>{c.series}<small>{[c.kind, c.gender, `liked by ${compact(c.fans)}`].filter(Boolean).join(', ')}</small></p></div></div>}
      </div>
      <footer><button type="button" className="btn" disabled={busy} onClick={() => void draw()}><Dices size={15} />Someone else</button>
        <button type="button" className="btn primary" disabled={busy || !c || !!hits} onClick={async () => { if (c && await games.call('PUT', `${it.id}/character`, c)) onDone() }}>Use this character</button></footer>
    </div>
  )
}
