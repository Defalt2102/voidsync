/** Guess the character: one person hosts and knows who it is, everyone else guesses, at once or in turns, alone or in teams (guess/Rules.tsx). */
import { useEffect, useRef, useState } from 'react'
import { Check, Crown, Dices, Drama, Eye, Hand, Lightbulb, PenLine, Search, Settings2, Trophy, X } from 'lucide-react'
import { COLOURS, known, tell, TRAITS } from '../../../shared/looks.ts'
import type { Character, Game, Guess, Traits } from '../../../shared/types.ts'
import { Head, Manage, Share, Start, type Kit } from '../components/Joint.tsx'
import { Avatar, IconButton, Segmented } from '../components/ui.tsx'
import { levels, randomCharacter, searchCharacters, type Level, type Wish } from '../lib/anilist.ts'
import { errorText } from '../lib/api.ts'
import { NOTHING, picky, traitsOf, WITH, type Look } from '../lib/looks.ts'
import { copyItem, offer, openMenu, shareItem } from '../lib/menu.ts'
import { useSeeing } from '../lib/seeing.ts'
import { compact } from '../lib/time.ts'
import { games } from '../state/joints.ts'
import { useSession } from '../state/session.ts'
import { called, useOnline } from '../state/social.ts'
import { Filter, Overview, type Shown } from './guess/Overview.tsx'
import { myTurn, Rules, sideOf, Teams, TEAMS, Turn, whoseTurn } from './guess/Rules.tsx'
import { usePhone } from '../components/Phone.tsx'
import type { BlockProps } from './registry.ts'
import './guess.css'

const kit: Kit<Game> = { noun: 'guessing game', path: 'games', example: 'Who’s that?', icon: Drama, detail: g => (g.round ? `Round ${g.round}` : ''), create: games.create, join: games.join, outgoing: game => ({ game }), closable: { button: 'Close for everyone', yes: 'Close it for everyone', what: 'Its points go with it.' } }
const wishOf = (c: Record<string, any>): Wish => ({ levels: c.levels ?? ['famous', 'known'], gender: c.gender ?? 'any', from: c.from ?? 'any', look: { ...NOTHING, ...c.look } })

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
    <Looks look={w.look!} onChange={look => setConfig({ look })} />
  </>
}

const label = (s: string) => s[0].toUpperCase() + s.slice(1)
/** Only characters that look a certain way. */
function Looks({ look, onChange }: { look: Look; onChange: (l: Look) => void }) {
  const row = (k: keyof Look, all: readonly string[], dots = false) => <div className="niche">{all.map(v => { const on = look[k].includes(v); return <button key={v} type="button" role="checkbox" aria-checked={on} onClick={() => onChange({ ...look, [k]: on ? look[k].filter(x => x !== v) : [...look[k], v] })}>{dots ? <i className={`tint ${v}`} /> : on && <Check size={13} />}{label(v)}</button> })}</div>
  return <>
    <div className="field"><span className="label">Hair colour</span>{row('hair', COLOURS.filter(c => c !== 'yellow'), true)}</div>
    <div className="field"><span className="label">Eye colour</span>{row('eyes', COLOURS.filter(c => c !== 'blonde'), true)}</div>
    <div className="field"><span className="label">With</span>{row('has', WITH)}
      <small>Of several colours, one is enough. Everything under “With” has to fit. Looks come from Danbooru, so finding someone takes a little longer, and lesser known characters may be missing.</small>
      {picky(look) && <button type="button" className="btn" onClick={() => onChange(NOTHING)}>Any looks</button>}</div>
  </>
}
const kindOf = (g: Guess) => (g.ask === 'looks' ? TRAITS.find(t => t[0] === g.trait)?.[1].toLowerCase() : { series: 'the series', gender: 'the gender', letters: 'the first letters', picture: 'the picture' }[g.ask as string])
/** What to say about a hint, or a request for one, in one line. */
function news(g: Guess, who: string) {
  if (g.ask) return <span><b>{who}</b> {who === 'You' ? 'ask' : 'asks'} for a hint{g.ask !== 'any' && <>: <b>{kindOf(g)}</b></>}</span>
  return <span><b>{who}</b> {g.hint ? 'gave a hint' : `asked about ${g.text.replace('?', '').toLowerCase()}`}{(g.hint && g.text || g.reply) && ': '}{g.hint && g.text}{g.hint && g.text && g.reply && ', '}{g.reply && <b className={g.text === 'First letters' ? 'letters' : ''}>{g.reply}</b>}</span>
}
/** Shows up for a moment when someone uses a hint. */
function Announce({ it, name }: { it: Game; name: (id: number) => string }) {
  const last = it.guesses.at(-1), told = useRef(new Set(it.guesses.map(g => g.id))), [now, setNow] = useState<Guess | null>(null)
  useEffect(() => {
    const fresh = it.guesses.filter(g => !told.current.has(g.id)); for (const g of fresh) told.current.add(g.id)
    const g = fresh.findLast(g => g.hint || g.ask)
    if (g) setNow(g)
  }, [last?.id])
  useEffect(() => { if (!now) return; const t = setTimeout(() => setNow(null), 5000); return () => clearTimeout(t) }, [now])
  return <div className="announce" role="status">{now && it.guesses.some(g => g.id === now.id) && <p key={now.id}>{now.ask ? <Hand size={16} /> : <Lightbulb size={16} />}{news(now, name(now.by))}</p>}</div>
}
const Told = ({ t }: { t: Traits | null | undefined }) => (known(t).length ? <ul className="looks">{known(t).map(k => <li key={k}><small>{TRAITS.find(x => x[0] === k)![1]}</small>{tell(t!, k)}</li>)}</ul> : null)

function Table({ it, config, setConfig }: { it: Game } & Pick<BlockProps, 'config' | 'setConfig'>) {
  const me = useSession(s => s.me)!, [share, setShare] = useState(false), [picking, setPicking] = useState(false), [text, setText] = useState('')
  const hosting = it.host === me.id, going = it.on && !it.open, host = it.members.find(m => m.id === it.host), list = useRef<HTMLDivElement>(null), who = (id: number) => it.members.find(m => m.id === id)
  const phone = usePhone(), [picked, setPicked] = useState<Shown>('all'), only = phone ? picked : 'all', guesses = only === 'all' ? it.guesses : it.guesses.filter(g => g.answer === only)
  useEffect(() => setPicked('all'), [it.round])
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' }) }, [it.guesses.length, it.round, it.open, picked])
  const wins = Object.entries(it.wins).filter(([id]) => who(+id)).sort((a, b) => b[1] - a[1])
  const answer = (g: Guess, a: Guess['answer']) => void games.call('PATCH', `${it.id}/guesses/${g.id}`, { answer: g.answer === a ? null : a })
  const may = myTurn(it, me.id)
  async function guess() { const t = text.trim(); if (!t || !may) return; setText(''); setPicked('all'); if (!await games.call('POST', `${it.id}/guesses`, { text: t })) setText(t) }
  const hint = (hint: string, more?: object) => () => games.call('POST', `${it.id}/hint`, { hint, ...more }), h = it.hints
  const [own, setOwn] = useState<string | null>(null), next = who(it.next ?? 0), nextOn = useOnline(it.next ?? undefined), mayPass = !going && it.on && (hosting || it.next === me.id) && it.members.length > 1
  const waiting = it.guesses.some(g => g.ask && !g.done && g.by === me.id), name = (k: string) => TRAITS.find(t => t[0] === k)![1]
  // The host's browser looks up what they look like. Questions about it are then answered at once.
  const secret = hosting && going ? it.secret : null, missing = !!secret && secret.traits === undefined
  useEffect(() => {
    if (!missing) return
    let on = true
    traitsOf(secret!).then(traits => { if (on) void games.call('PUT', `${it.id}/traits`, { of: secret!.id, traits }) }, () => { /* the host answers by hand */ })
    return () => { on = false }
  }, [missing, secret?.id])
  useEffect(() => { if (!going) setOwn(null) }, [going])
  async function tellOwn() { const t = own?.trim(); if (t && await games.call('POST', `${it.id}/hint`, { hint: 'own', text: t })) setOwn(null) }
  const byName = (id: number) => { const u = who(id); return id === me.id ? 'You' : u ? called(u) : 'Someone who left' }
  const hints = (by: Element) => openMenu(by, [!h.series && { label: 'Tell the series', run: hint('series') }, !h.gender && { label: 'Tell the gender', run: hint('gender') }, !h.letters && { label: 'Show the first letters', run: hint('letters') }, it.asks.length > 0 && { label: 'Tell how they look', more: it.asks.map(k => ({ label: `${name(k)}: ${tell(it.secret!.traits!, k)}`, run: hint('looks', { trait: k }) })) }, (h.picture?.step ?? 0) < 3 && { label: h.picture ? 'Make the picture clearer' : 'Show a blurred picture', run: hint('picture') }], [{ label: 'Write your own', icon: PenLine, run: () => setOwn('') }])
  /** What a request is about can be given with one click, unless only the host can say it. */
  const give = (g: Guess) => (e: { currentTarget: Element }) => { if (g.ask === 'any' || (g.ask === 'looks' && !it.asks.includes(g.trait!))) hints(e.currentTarget); else void hint(g.ask!, { trait: g.trait })() }
  const ask = (ask: string, trait?: string) => () => void games.call('POST', `${it.id}/asks`, { ask, trait })
  const pass = (to: number | null) => () => void games.call('PUT', `${it.id}/next`, { to })
  const passTo = [...it.members].filter(m => m.id !== me.id).sort((a, b) => +(b.id === it.winner) - +(a.id === it.winner))
  if (picking) return <Picker it={it} config={config} setConfig={setConfig} onDone={() => setPicking(false)} />
  return (
    <div className="joint guess" onContextMenu={e => offer(e, [shareItem({ attachment: { game: it.id } }), copyItem('Copy code', it.code)])}>
      <Head kit={kit} it={it} share={share} onShare={setShare} />
      {it.on && !phone && <Overview it={it} />}
      <Announce it={it} name={byName} />
      {share && <Share kit={kit} it={it} />}
      <div className="stage">
        {it.secret ? <Face c={it.secret} />
          : <div className="face hidden">{h.picture ? <img src={h.picture.src} alt="" draggable={false} style={{ filter: `blur(${[0, 22, 12, 5][h.picture.step]}px)` }} /> : <b>?</b>}</div>}
        <div className="about">
          {!it.on ? <><h3>Who will it be?</h3><p className="dim">Host a round to get a character only you can see. The others ask questions and guess the name.</p></>
            : it.secret ? <><h3>{it.secret.name}</h3><p>{it.secret.series}<small>{[it.secret.kind, it.secret.gender, `liked by ${compact(it.secret.fans)}`].filter(Boolean).join(', ')}</small></p>
              {it.open ? <p className="won">{it.winner && who(it.winner) ? <><Trophy size={15} />{it.winner === me.id ? 'You got it' : `${called(who(it.winner)!)} got it`}{it.teams && sideOf(it, it.winner) !== null && `, a point for ${TEAMS[sideOf(it, it.winner)!].toLowerCase()}`}</> : 'Nobody got it this time.'}</p> : <><p className="dim">Only you see this.</p><Told t={it.secret.traits} /></>}</>
            : <><h3>{host ? called(host) : 'Someone'} is hosting</h3><p className="dim">Ask questions or guess the name.</p></>}
          {!going && it.on && next && <p className="turn"><Crown size={15} />{next.id === me.id ? 'It’s your turn to host' : `${called(next)} hosts next`}</p>}
          {going && !it.secret && (h.series || h.gender || h.letters || h.traits || h.own) && <ul className="hints">{h.series && <li>From <b>{h.series}</b></li>}{h.gender && <li>Gender: <b>{h.gender}</b></li>}{h.letters && <li><code>{h.letters}</code></li>}{TRAITS.map(([k, l]) => h.traits?.[k] && <li key={k}>{l}: <b>{h.traits[k]}</b></li>)}{h.own?.map((t, i) => <li key={`o${i}`} className="own">{t}</li>)}</ul>}
          <div className="row">
            {(hosting && going || !going && (!next || next.id === me.id || !nextOn)) && <button type="button" className={`btn ${going || (next && next.id !== me.id) ? '' : 'primary'}`} onClick={() => setPicking(true)}><Dices size={15} />{going ? 'New character' : 'Host a round'}</button>}
            {going && hosting && <><button type="button" className="btn" onClick={e => hints(e.currentTarget)}><Lightbulb size={15} />Hint</button>
              <button type="button" className="btn" onClick={() => void games.call('POST', `${it.id}/reveal`)}><Eye size={15} />Reveal</button></>}
            {mayPass && <button type="button" className="btn" onClick={e => openMenu(e.currentTarget, passTo.map(m => ({ label: m.id === it.winner ? `${called(m)}, who got it` : called(m), icon: m.id === it.winner ? Trophy : undefined, run: pass(m.id) })), [hosting && it.next !== null && { label: 'Take it back', run: pass(null) }])}><Crown size={15} />Hand over hosting</button>}
            {going && !hosting && host === undefined && <button type="button" className="btn" onClick={() => setPicking(true)}><Dices size={15} />Host a round</button>}
          </div>
        </div>
      </div>
      {going && hosting && own !== null && <form className="own-hint" onSubmit={e => { e.preventDefault(); void tellOwn() }}><input value={own} autoFocus maxLength={200} placeholder="Write a hint for everyone" aria-label="Your hint" autoComplete="off" onChange={e => setOwn(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setOwn(null) } }} /><button className="btn primary" disabled={!own.trim()}>Give hint</button><IconButton label="Cancel" type="button" onClick={() => setOwn(null)}><X size={16} /></IconButton></form>}
      {!going && <Rules it={it} />}
      <Teams it={it} going={going} />
      {going && <Turn it={it} />}
      {wins.length > 0 && <div className="wins"><Trophy size={14} />{wins.slice(0, 8).map(([id, n]) => <span key={id}>{called(who(+id)!)} <b>{n}</b></span>)}</div>}
      {it.on && phone && it.guesses.length > 0 && <Filter it={it} shown={only} onShow={setPicked} />}
      <div className="guesses" ref={list} aria-live="polite">
        {guesses.map(g => { const u = who(g.by); return g.hint || g.trait || g.ask ? <div key={g.id} className={`used-hint ${g.ask && !g.done ? 'open' : ''}`}>{g.ask ? <Hand size={14} /> : <Lightbulb size={14} />}{news(g, byName(g.by))}
          {g.ask && (g.done ? <em>{g.done === 'given' ? 'Given' : 'Not now'}</em> : hosting && going && <><button type="button" className="btn primary" onClick={give(g)}>Give</button><button type="button" className="btn" onClick={() => void games.call('POST', `${it.id}/asks/${g.id}/decline`)}>Not now</button></>)}</div> : (
          <div key={g.id} className={`said-guess ${g.answer ?? ''}`}>{u && <Avatar user={u} size={24} />}<p><small>{u ? called(u) : 'Someone who left'}</small>{g.text}</p>
            {hosting && going ? <span className="answers">{([['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={g.answer === k} title={g.auto && g.answer === k ? 'Answered by VoidSync. Pick another if it’s wrong' : undefined} onClick={() => answer(g, k)}>{l}</button>)}<IconButton label="That’s right, they win" onClick={() => answer(g, 'right')}><Trophy size={15} /></IconButton></span>
              : g.answer && <em title={g.auto ? 'Answered by VoidSync' : undefined}>{{ yes: 'Yes', no: 'No', partly: 'Partly', right: 'Correct' }[g.answer]}</em>}</div>) })}
        {only !== 'all' && !guesses.length && <p className="dim">{only === 'partly' ? 'Nothing was partly right yet.' : `No question was answered with ${only} yet.`}</p>}
        {going && !it.guesses.length && <p className="dim">{hosting ? (it.members.length > 1 ? 'Waiting for the first guess.' : 'Share the game, so there’s someone to guess.') : 'Is it a hero? Do they have blue hair? Go on.'}</p>}
      </div>
      {going && !hosting && <form onSubmit={e => { e.preventDefault(); void guess() }}><IconButton type="button" label={waiting ? 'The host hasn’t answered your request yet' : 'Ask the host for a hint'} disabled={waiting} onClick={e => openMenu(e.currentTarget, [{ label: 'Any hint', icon: Hand, run: ask('any') }],
        [!h.series && { label: 'The series', run: ask('series') }, !h.gender && { label: 'The gender', run: ask('gender') }, !h.letters && { label: 'The first letters', run: ask('letters') }, (h.picture?.step ?? 0) < 3 && { label: h.picture ? 'A clearer picture' : 'A blurred picture', run: ask('picture') }, it.asks.length > 0 && { label: 'How they look', more: it.asks.map(k => ({ label: name(k), run: ask('looks', k) })) }])}><Hand size={18} /></IconButton><input value={text} maxLength={200} placeholder={may ? 'Ask or guess' : `Wait for ${whoseTurn(it)}`} aria-label="Ask or guess" autoComplete="off" onChange={e => setText(e.target.value)} /><button className="btn primary" disabled={!text.trim() || !may}>Send</button></form>}
    </div>
  )
}
const Face = ({ c }: { c: Character }) => <a className="face" href={c.url} target="_blank" rel="noreferrer" title={`${c.name} on AniList`}><img src={c.image} alt={c.name} draggable={false} /></a>

/** Only the host's browser knows what's shown here, until they start the round. */
function Picker({ it, config, setConfig, onDone }: { it: Game; onDone: () => void } & Pick<BlockProps, 'config' | 'setConfig'>) {
  const [c, setC] = useState<Character | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [tune, setTune] = useState(false), [checked, setChecked] = useState(0), [looks, setLooks] = useState<Traits | null | undefined>(undefined), [q, setQ] = useState(''), [hits, setHits] = useState<Character[] | null>(null)
  const seen = useRef<number[]>([]), n = useRef(0), box = useRef<HTMLDivElement>(null)
  // Still at the table while choosing.
  useSeeing(`${kit.path}:${it.id}`, box)
  async function draw() {
    const mine = ++n.current
    setBusy(true); setError(''); setHits(null); setChecked(0)
    try { const next = await randomCharacter(wishOf(config), [...it.used, ...seen.current], k => { if (mine === n.current) setChecked(k); return mine === n.current }); if (mine === n.current) { seen.current.push(next.id); setC(next) } } catch (e) { if (mine === n.current) setError(errorText(e)) } finally { if (mine === n.current) setBusy(false) }
  }
  useEffect(() => { void draw(); return () => { n.current++ } }, [])
  useEffect(() => { setLooks(undefined); if (!c) return; let on = true; traitsOf(c).then(t => { if (on) setLooks(t) }, () => { if (on) setLooks(null) }); return () => { on = false } }, [c])
  async function find() { if (!q.trim()) return; const mine = ++n.current; setBusy(true); setError(''); try { const h = await searchCharacters(q.trim()); if (mine === n.current) setHits(h) } catch (e) { if (mine === n.current) setError(errorText(e)) } finally { if (mine === n.current) setBusy(false) } }
  return (
    <div className="joint guess picker" ref={box}>
      <header><h3>Pick a character</h3><IconButton label="Who it may be" aria-expanded={tune} onClick={() => setTune(!tune)}><Settings2 size={17} /></IconButton><IconButton label="Back" onClick={onDone}><X size={17} /></IconButton></header>
      <div className="scroll">
        {tune && <div className="tune-in"><Wishes id={`p${it.id}`} config={config} setConfig={setConfig} /></div>}
        <form onSubmit={e => { e.preventDefault(); void find() }}><input value={q} placeholder="Or look for someone by name" aria-label="Look for a character" autoComplete="off" onChange={e => { setQ(e.target.value); if (!e.target.value) setHits(null) }} /><IconButton label="Search" onClick={() => void find()}><Search size={17} /></IconButton></form>
        {error && <p className="error" role="alert">{error}</p>}
        {busy && checked > 0 && <p className="dim checking" role="status">Looking for someone who fits. {checked} checked so far.</p>}
        {hits ? <div className="found">{hits.map(h => <button key={h.id} type="button" onClick={() => { n.current++; setC(h); setHits(null); setQ('') }}><img src={h.image} alt="" loading="lazy" /><span><b>{h.name}</b><small>{h.series}</small></span></button>)}{!hits.length && <p className="dim">Nobody by that name.</p>}</div>
          : c && <div className={`stage ${busy ? 'busy' : ''}`}><Face key={c.id} c={c} /><div className="about"><h3>{c.name}</h3>{c.native && <p className="dim">{c.native}</p>}<p>{c.series}<small>{[c.kind, c.gender, `liked by ${compact(c.fans)}`].filter(Boolean).join(', ')}</small></p>
            {looks === undefined ? <p className="dim">Looking up how they look…</p> : looks ? <Told t={looks} /> : <p className="dim">Danbooru doesn’t know their looks, so you answer questions about them yourself.</p>}</div></div>}
      </div>
      <footer><button type="button" className="btn" disabled={busy} onClick={() => void draw()}><Dices size={15} />Someone else</button>
        <button type="button" className="btn primary" disabled={busy || !c || !!hits} onClick={async () => { if (c && await games.call('PUT', `${it.id}/character`, c)) onDone() }}>Use this character</button></footer>
    </div>
  )
}
