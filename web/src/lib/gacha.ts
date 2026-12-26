/**
 * Gacha dailies: the games, and when their days and weeks begin. Only arithmetic, tested in test/gacha.test.ts.
 * To add a game: an entry in GAMES. `hour` is when the day begins on the game's own clock, `servers` how far that clock is from UTC.
 */
export interface Game {
  name: string; hue: number; hour: number; servers: Record<string, number>
  /** The day a week begins, 0 is Sunday. Monday if left out. */
  week?: number
  daily: string[]; weekly: string[]
  /** What fills up by itself: its name, the most it holds, and the minutes for one. */
  energy?: [string, number, number]
  /** Nobody could confirm the time. People are asked to compare it with the game. */
  unsure?: true
}
const THREE = { Europe: 1, America: -5, Asia: 8 }, ONE = (offset: number) => ({ Global: offset })
const D = (...more: string[]) => ['Daily missions', ...more], W = (...more: string[]) => ['Weekly missions', ...more]
export const GAMES: Record<string, Game> = {
  genshin: { name: 'Genshin Impact', hue: 210, hour: 4, servers: { ...THREE, 'TW, HK, MO': 8 }, daily: ['Commissions', 'Spend resin'], weekly: ['Weekly bosses', 'Reputation'], energy: ['Resin', 200, 8] },
  starrail: { name: 'Honkai: Star Rail', hue: 285, hour: 4, servers: { ...THREE, 'TW, HK, MO': 8 }, daily: ['Daily training', 'Spend power', 'Assignments'], weekly: ['Echo of War', 'Universe points'], energy: ['Trailblaze Power', 300, 6] },
  zenless: { name: 'Zenless Zone Zero', hue: 95, hour: 4, servers: { ...THREE, 'TW, HK, MO': 8 }, daily: ['Daily errands', 'Spend battery'], weekly: ['Notorious Hunt', 'Hollow Zero'], energy: ['Battery', 240, 6] },
  honkai3: { name: 'Honkai Impact 3rd', hue: 255, hour: 4, servers: THREE, daily: D('Spend stamina'), weekly: W(), unsure: true },
  wuwa: { name: 'Wuthering Waves', hue: 190, hour: 4, servers: { ...THREE, SEA: 8, 'TW, HK, MO': 8 }, daily: ['Daily activity', 'Spend waveplates'], weekly: ['Weekly bosses', 'Thousand Gateways'], energy: ['Waveplates', 240, 6] },
  nte: { name: 'Neverness to Everness', hue: 320, hour: 5, servers: { ...THREE, SEA: 8 }, daily: D('Spend stamina'), weekly: W('Weekly bosses') },
  endfield: { name: 'Arknights: Endfield', hue: 75, hour: 4, servers: { 'America, Europe': -5, Asia: 8 }, daily: D('Spend sanity'), weekly: W() },
  arknights: { name: 'Arknights', hue: 230, hour: 4, servers: { Global: -7, 'Japan, Korea': 9 }, daily: D('Spend sanity', 'Base'), weekly: W('Annihilation') },
  nikke: { name: 'Nikke: Goddess of Victory', hue: 20, hour: 5, servers: ONE(9), daily: D('Interception', 'Outpost'), weekly: W(), unsure: true },
  bluearchive: { name: 'Blue Archive', hue: 220, hour: 4, servers: { 'Global, Japan': 9 }, daily: D('Spend AP', 'Café', 'Tactical challenge'), weekly: W() },
  umamusume: { name: 'Umamusume: Pretty Derby', hue: 350, hour: 0, servers: ONE(9), daily: D('Daily races', 'Team trials'), weekly: ['Club goals'] },
  fgo: { name: 'Fate/Grand Order', hue: 45, hour: 4, servers: { America: 0, Japan: 9 }, daily: D('Spend AP', 'Friend summon'), weekly: ['Master missions'], unsure: true },
  limbus: { name: 'Limbus Company', hue: 30, hour: 6, servers: ONE(9), week: 4, daily: D('Luxcavations'), weekly: ['Mirror Dungeon', 'Weekly missions'], unsure: true },
  czn: { name: 'Chaos Zero Nightmare', hue: 300, hour: 18, servers: ONE(0), week: 0, daily: D('Spend stamina'), weekly: W('Weekly chaos') },
  pocket: { name: 'Pokémon TCG Pocket', hue: 55, hour: 6, servers: ONE(0), daily: ['Open packs', 'Wonder pick', 'Daily missions'], weekly: ['Shop tickets'] },
  gfl2: { name: 'Girls’ Frontline 2: Exilium', hue: 40, hour: 5, servers: { 'America, Europe': -5, Asia: 8 }, daily: D('Spend stamina'), weekly: W('Boss Fight'), unsure: true },
  reverse: { name: 'Reverse: 1999', hue: 65, hour: 5, servers: ONE(-5), daily: D('Spend activity', 'Wilderness'), weekly: W(), unsure: true },
  deepspace: { name: 'Love and Deepspace', hue: 310, hour: 5, servers: THREE, daily: D('Spend stamina'), weekly: W(), unsure: true },
  nikki: { name: 'Infinity Nikki', hue: 340, hour: 4, servers: { 'America, Europe': -7, Asia: 8 }, daily: ['Daily wishes', 'Spend vital energy'], weekly: W(), unsure: true },
  dna: { name: 'Duet Night Abyss', hue: 270, hour: 5, servers: THREE, daily: D(), weekly: W(), unsure: true },
  outlanders: { name: 'Monster Hunter Outlanders', hue: 130, hour: 4, servers: THREE, daily: D(), weekly: W(), unsure: true },
  hololive: { name: 'hololive Dreams', hue: 200, hour: 4, servers: ONE(9), daily: D('Play songs'), weekly: W(), unsure: true },
  azurlane: { name: 'Azur Lane', hue: 215, hour: 0, servers: { America: -7, Japan: 9 }, daily: D('Hard mode', 'Exercises'), weekly: W(), unsure: true },
  pgr: { name: 'Punishing: Gray Raven', hue: 5, hour: 7, servers: ONE(0), daily: D('Spend serum'), weekly: ['Phantom Pain Cage', 'War Zone'], unsure: true },
  epicseven: { name: 'Epic Seven', hue: 260, hour: 5, servers: { Global: -5, Europe: 1, Asia: 9 }, daily: D('Arena'), weekly: W('Guild war'), unsure: true },
  browndust: { name: 'Brown Dust 2', hue: 25, hour: 0, servers: ONE(0), daily: D(), weekly: W(), unsure: true },
  stellasora: { name: 'Stella Sora', hue: 175, hour: 5, servers: { Global: -7, Japan: 9 }, daily: D(), weekly: W(), unsure: true },
  fantasy: { name: 'Tower of Fantasy', hue: 165, hour: 5, servers: { ...THREE, SEA: 8 }, daily: D('Spend vitality'), weekly: W(), unsure: true },
}

/** One game on someone's list. Everything here is only about them. */
export interface Mine {
  /** Events from outside that shouldn't show up, by id. */
  skip?: string[]
  id: string; server: string
  /** The reset as minutes of the UTC day, once somebody changed or confirmed it. */
  at?: number
  daily?: string[]; weekly?: string[]
  /** When each thing was last ticked off, by its name. */
  done?: Record<string, number>
  energy?: { v: number; at: number }
  events?: { id: string; name: string; end: number }[]
}
const DAY = 86_400_000, MIN = 60_000, mod = (a: number, b: number) => ((a % b) + b) % b
const offsetOf = (m: Mine) => { const { servers } = GAMES[m.id]; return servers[m.server] ?? Object.values(servers)[0] }
/** When the day begins, in minutes of the UTC day. */
export const resetAt = (m: Mine) => m.at ?? mod((GAMES[m.id].hour - offsetOf(m)) * 60, 1440)
export const dayBegan = (m: Mine, now: number) => { const r = resetAt(m) * MIN; return Math.floor((now - r) / DAY) * DAY + r }
export const dayEnds = (m: Mine, now: number) => dayBegan(m, now) + DAY
export function weekBegan(m: Mine, now: number) {
  // Midnight may lie between the server's date and that of UTC.
  let t = dayBegan(m, now)
  while (new Date(t + offsetOf(m) * 3_600_000).getUTCDay() !== (GAMES[m.id].week ?? 1)) t -= DAY
  return t
}
export const weekEnds = (m: Mine, now: number) => weekBegan(m, now) + 7 * DAY
export const tasks = (m: Mine, which: 'daily' | 'weekly') => m[which] ?? GAMES[m.id][which]
export const isDone = (m: Mine, which: 'daily' | 'weekly', task: string, now: number) => (m.done?.[`${which}:${task}`] ?? 0) >= (which === 'daily' ? dayBegan : weekBegan)(m, now)
export const open = (m: Mine, now: number) => tasks(m, 'daily').filter(t => !isDone(m, 'daily', t, now))
export function energy(m: Mine, now: number): { v: number; full: number } | null {
  const e = GAMES[m.id].energy
  if (!e || !m.energy) return null
  const [, max, mins] = e, full = m.energy.at + Math.max(0, max - m.energy.v) * mins * MIN
  return { v: m.energy.v >= max ? m.energy.v : Math.min(max, m.energy.v + Math.max(0, Math.floor((now - m.energy.at) / (mins * MIN)))), full }
}
/** What's in a block's settings, without anything this version doesn't know. */
export const listOf = (config: Record<string, any>): Mine[] => (Array.isArray(config.mine) ? config.mine : []).filter((m: Mine) => m && Object.hasOwn(GAMES, m.id))
