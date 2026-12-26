/** Games that cost nothing right now, from Epic, GOG, Steam and smaller shops. Loading: lib/games.ts. */
import { AnimatePresence, motion } from 'motion/react'
import { Check, Gift } from 'lucide-react'
import type { FreeGame } from '../../../shared/types.ts'
import { IconButton, spring } from '../components/ui.tsx'
import { COUNTRIES, countryOf, freeGames } from '../lib/games.ts'
import { copyItem, offer } from '../lib/menu.ts'
import { usePolled } from '../lib/polled.ts'
import { useNow } from '../lib/time.ts'
import type { BlockProps } from './registry.ts'
import './free.css'

const BIG = ['Epic Games', 'GOG', 'Steam'], day = (t: number) => new Date(t).toLocaleDateString('en', { month: 'short', day: 'numeric' })
const until = (g: FreeGame, now: number) => { const h = (g.until! - now) / 3_600_000; return g.day ? (h < 24 ? 'Ends today' : `Until ${day(g.until!)}`) : h < 1 ? 'Less than an hour left' : h < 48 ? `${Math.floor(h)} hour${Math.floor(h) === 1 ? '' : 's'} left` : `${Math.floor(h / 24)} days left` }

export function View({ config, setConfig }: BlockProps) {
  const cc = countryOf(config), { value, error } = usePolled(`free:${cc}`, 20 * 60_000, () => freeGames(cc)), now = useNow(), got: Record<string, number> = config.mine ?? {}, only: string = config.store ?? ''
  if (!value) return <div className="free">{error ? <div className="state"><p>{error}</p></div> : <div className="skeleton" aria-label="Loading">{Array.from({ length: 4 }, (_, i) => <i key={i} />)}</div>}</div>
  const live = value.filter(g => !g.until || g.until > now), here = live.filter(g => g.from <= now && (!only || (only === 'small' ? !BIG.includes(g.store) : g.store === only))), next = live.filter(g => g.from > now && (!only || g.store === only)).sort((a, b) => a.from - b.from)
  const rank = (g: FreeGame) => (got[g.id] ? 10 : 0) + (BIG.includes(g.store) ? 0 : 5), order = [...here].sort((a, b) => rank(a) - rank(b) || Number(a.store !== 'Epic Games') - Number(b.store !== 'Epic Games') || (a.until ?? Infinity) - (b.until ?? Infinity))
  // Whatever is over is forgotten on the way.
  const flip = (g: FreeGame) => { const { [g.id]: was, ...rest } = Object.fromEntries(Object.entries(got).filter(([id]) => value.some(v => v.id === id))); setConfig({ mine: was ? rest : { ...rest, [g.id]: Date.now() } }) }
  const stores = [['', 'All'], ...BIG.filter(s => live.some(g => g.store === s)).map(s => [s, s.replace(' Games', '')]), ...(live.some(g => !BIG.includes(g.store)) ? [['small', 'Smaller shops']] : [])]
  return (
    <div className="free">
      <div className="shops" role="group" aria-label="Which shops">{stores.map(([k, l]) => <button key={k} aria-pressed={only === k} onClick={() => setConfig({ store: k })}>{l}</button>)}</div>
      <div className="page scroll">
        <div className="shelf"><AnimatePresence initial={false}>{order.map(g => (
          <motion.article key={g.id} layout="position" transition={spring} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={`${got[g.id] ? 'got' : ''} ${BIG.includes(g.store) ? '' : 'small'}`} onContextMenu={e => offer(e, [copyItem('Copy link', g.url), { label: got[g.id] ? 'Not claimed after all' : 'I’ve got it', icon: Check, run: () => flip(g) }])}>
            <a href={g.url} target="_blank" rel="noreferrer">{g.image ? <img src={g.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.visibility = 'hidden' }} /> : <span className="none"><Gift size={26} /></span>}
              <span className="what"><b>{g.title}</b><small>{g.store}{g.worth && <s>{g.worth}</s>}</small>{g.until && <small className={g.until - now < 36 * 3_600_000 ? 'soon' : ''}>{until(g, now)}</small>}</span></a>
            <IconButton label={got[g.id] ? 'Not claimed after all' : 'I’ve got it'} aria-pressed={!!got[g.id]} onClick={() => flip(g)}><Check size={16} strokeWidth={2.6} /></IconButton>
          </motion.article>))}</AnimatePresence></div>
        {!order.length && <p className="nothing dim">Nothing is free here right now. New ones show up by themselves.</p>}
        {next.length > 0 && <section><h3>Coming up</h3>{next.map(g => <p key={g.id} className="next"><Gift size={15} /><b>{g.title}</b><small>from {new Date(g.from).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })}</small></p>)}</section>}
        <p className="from">Partly gathered by <a href="https://www.gamerpower.com" target="_blank" rel="noreferrer">GamerPower</a></p>
      </div>
    </div>
  )
}
export const Country = ({ config, setConfig }: Pick<BlockProps, 'config' | 'setConfig'>) => <label className="field"><span className="label">Your country</span><select value={countryOf(config)} onChange={e => setConfig({ cc: e.target.value })}>{Object.entries(COUNTRIES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
export const Settings = (p: BlockProps) => <Country {...p} />
