/** Free games and what goes on in Hoyoverse's games, read straight from sites that let browsers do that. Epic and Steam come through server/outside.ts. Tested in test/outside.test.ts. */
import type { FreeGame } from '../../../shared/types.ts'
import { get } from './api.ts'

export const COUNTRIES: Record<string, string> = { US: 'United States', DE: 'Germany', AT: 'Austria', CH: 'Switzerland', GB: 'United Kingdom', FR: 'France', ES: 'Spain', IT: 'Italy', NL: 'Netherlands', PL: 'Poland', SE: 'Sweden', NO: 'Norway', DK: 'Denmark', FI: 'Finland', PT: 'Portugal', BE: 'Belgium', IE: 'Ireland', CZ: 'Czechia', TR: 'Türkiye', UA: 'Ukraine', CA: 'Canada', MX: 'Mexico', BR: 'Brazil', AR: 'Argentina', JP: 'Japan', KR: 'South Korea', TW: 'Taiwan', HK: 'Hong Kong', SG: 'Singapore', PH: 'Philippines', ID: 'Indonesia', MY: 'Malaysia', TH: 'Thailand', VN: 'Vietnam', IN: 'India', AU: 'Australia', NZ: 'New Zealand', ZA: 'South Africa' }
/** Where someone lives decides about prices and what's given away. */
export function countryOf(config: Record<string, any>): string {
  if (COUNTRIES[config.cc]) return config.cc
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, near: Record<string, string> = { 'Europe/Berlin': 'DE', 'Europe/Vienna': 'AT', 'Europe/Zurich': 'CH', 'Europe/London': 'GB', 'Europe/Paris': 'FR', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL', 'Europe/Warsaw': 'PL', 'Europe/Stockholm': 'SE' }, said = navigator.language.split('-')[1]?.toUpperCase()
  return near[zone] ?? (COUNTRIES[said] ? said : 'US')
}

const key = (t: string) => t.toLowerCase().replace(/[^\p{L}\d]/gu, '')
/** From gamerpower.com, which gathers what all the others give away. Its days end at midnight UTC or so. */
export function gathered(list: any[], now = Date.now()): FreeGame[] {
  return list.flatMap((g): FreeGame[] => {
    const until = g.end_date && g.end_date !== 'N/A' ? Date.parse(`${g.end_date.replace(' ', 'T')}Z`) : null, named = String(g.title).match(/^(.*?)\s*\(([^()]*)\)\s*(?:Giveaway|Free|Key)?.*$/i), from = `${named?.[2] ?? ''} ${g.platforms ?? ''}`
    if (g.status !== 'Active' || (until && until < now) || !/^https:\/\/www\.gamerpower\.com\//.test(g.open_giveaway_url ?? '')) return []
    const store = /epic/i.test(from) ? 'Epic Games' : /\bgog\b/i.test(from) ? 'GOG' : /itch/i.test(from) ? 'itch.io' : /indiegala/i.test(from) ? 'IndieGala' : /steam/i.test(from) ? 'Steam' : /android|ios/i.test(from) ? 'Mobile' : /playstation|xbox|switch/i.test(from) ? 'Consoles' : 'Others'
    return [{ id: `gp-${g.id}`, title: (named?.[1] || String(g.title).replace(/\s*Giveaway$/i, '')).trim(), store, image: g.thumbnail ?? null, worth: g.worth && g.worth !== 'N/A' ? g.worth : null, from: 0, until, url: g.open_giveaway_url, day: true }]
  })
}
/** Epic knows its own best, down to the hour. */
export function joined(epic: FreeGame[], rest: FreeGame[]): FreeGame[] {
  const same = new Map(rest.filter(g => g.store === 'Epic Games').map(g => [key(g.title), g])), own = epic.map(e => ({ ...e, worth: e.worth ?? same.get(key(e.title))?.worth ?? null })), known = new Set(own.map(e => key(e.title)))
  return [...own, ...rest.filter(g => g.store !== 'Epic Games' || !known.has(key(g.title)))]
}
export async function freeGames(cc: string): Promise<FreeGame[]> {
  const [epic, rest] = await Promise.allSettled([get<FreeGame[]>(`/outside/epic?cc=${cc}`), fetch('https://www.gamerpower.com/api/giveaways?type=game', { signal: AbortSignal.timeout(15_000), credentials: 'omit', referrerPolicy: 'no-referrer' }).then(r => (r.ok ? r.json() : r.status === 201 ? [] : Promise.reject(new Error('GamerPower doesn’t answer right now.'))))])
  if (epic.status === 'rejected' && rest.status === 'rejected') throw new Error('Neither Epic nor GamerPower answers right now. It goes on by itself.')
  return joined(epic.status === 'fulfilled' ? epic.value : [], rest.status === 'fulfilled' && Array.isArray(rest.value) ? gathered(rest.value) : [])
}

export interface GameEvent { id: string; name: string; start: number; end: number; banner: boolean }
export const HOYO = ['genshin', 'starrail', 'zenless']
/** From api.ennead.cc, a project by fans. Its times are those of one server, so they can be off by some hours on others. */
export function happeningIn(j: any, now = Date.now()): GameEvent[] {
  const all: GameEvent[] = [], add = (id: string, name: string, e: any, banner: boolean) => { const start = (e.start_time ?? 0) * 1000, end = (e.end_time ?? 0) * 1000; if (name && end > now && !all.some(x => x.name === name && x.end === end)) all.push({ id, name: name.slice(0, 120), start, end, banner }) }
  for (const b of j?.banners ?? []) {
    const best = [...(b.characters ?? []), ...(b.agents ?? [])].filter((c: any) => c.rarity === 5 || c.rarity === '5' || c.rarity === 'S').map((c: any) => c.name)
    if (best.length) add(`b-${best.join()}-${b.end_time}`, best.join(', '), b, true)
  }
  for (const e of j?.events ?? []) add(`e-${e.id}`, String(e.name ?? '').replace(/^"+|"+$/g, '').trim(), e, false)
  for (const e of j?.challenges ?? []) add(`c-${e.type_name}-${e.id}-${e.end_time}`, String(e.name ?? '').trim(), e, false)
  return all.sort((a, b) => a.end - b.end)
}
export async function hoyo(games: string[]): Promise<Record<string, GameEvent[]>> {
  const out: Record<string, GameEvent[]> = {}
  // One after the other, as the site asks for.
  for (const g of games) { const r = await fetch(`https://api.ennead.cc/mihoyo/${g}/calendar`, { signal: AbortSignal.timeout(15_000), credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error('The calendar of events doesn’t answer right now.'); out[g] = happeningIn(await r.json()); if (games.length > 1) await new Promise(d => setTimeout(d, 600)) }
  return out
}
