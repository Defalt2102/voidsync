/**
 * Internet radio from radio-browser.info, a free directory anyone may ask without a key. The ones shown first for a genre
 * were picked by hand, since the directory's own order is mostly about how often robots listen.
 */
import { get } from './api.ts'
import { useSession } from '../state/session.ts'
import { clean, type Station } from './stationlist.ts'

export type { Station }

export interface Genre { name: string; tag: string; /** Ids in the directory, the best first. */ picked: string[] }
export const GENRES: Genre[] = [
  { name: 'Lofi', tag: 'lofi', picked: ['e44b3091-c21e-435a-aaef-88bbbe2a6ce5', 'c6c669a7-6db3-42e2-a38d-02405e882699'] },
  { name: 'Anime', tag: 'anime', picked: ['a72e7bd3-72a5-462f-8bcd-edeeb60fb063'] },
  { name: 'J-pop', tag: 'jpop', picked: ['5e073f34-e94e-4dd3-9e09-f2aa42e72309'] },
  { name: 'K-pop', tag: 'kpop', picked: ['2e53ff8e-1d21-4e04-b0e9-f68257c4e7e9', '7e0188a0-b332-405d-af8f-57da3223369b'] },
  { name: 'Synthwave', tag: 'synthwave', picked: ['e50b0b40-c0a2-4953-bf77-689890f60ce1', '241e1e0d-dbd0-4797-9fb9-ed3b391ac60a'] },
  { name: 'Game music', tag: 'video game music', picked: ['0347b46a-91c7-4fe3-943d-a9eb02cdd9b9'] },
  { name: 'Hits', tag: 'top 40', picked: ['1a6f3ee6-f381-4705-a158-d2561b71556a', '4e948485-984b-4ec3-9983-16e5d83c4b85'] },
  { name: 'Chill', tag: 'chillout', picked: ['960cf833-0601-11e8-ae97-52543be04c81', 'c6c669a7-6db3-42e2-a38d-02405e882699'] },
  { name: '80s', tag: '80s', picked: ['9614b5e5-0601-11e8-ae97-52543be04c81'] },
  { name: 'Indie', tag: 'indie', picked: ['96394224-0601-11e8-ae97-52543be04c81'] },
  { name: 'Rock', tag: 'rock', picked: ['e5b81ad3-bb7d-41a5-a3d3-0f715434778e'] },
  { name: 'House', tag: 'house', picked: ['962cc6df-0601-11e8-ae97-52543be04c81'] },
  { name: 'Drum & bass', tag: 'drum and bass', picked: ['96309e77-0601-11e8-ae97-52543be04c81'] },
  { name: 'Ambient', tag: 'ambient', picked: ['a807ecc5-8410-4704-bac4-aed64ba76742'] },
  { name: 'Jazz', tag: 'jazz', picked: ['766a0b33-3936-458b-ab92-db8500dccaf9'] },
  { name: 'Classical', tag: 'classical', picked: ['8e026737-4219-4681-aba8-77db205024da'] },
  { name: 'Christmas', tag: 'christmas', picked: ['c0c02d01-f94e-11e8-a97a-52543be04c81'] },
]
/** The directory runs on several computers. `all` leads to one of them, and the others help when it's down. */
const HOMES = ['https://de1.api.radio-browser.info', 'https://fi1.api.radio-browser.info', 'https://all.api.radio-browser.info']
let home = 0
async function ask(path: string): Promise<any[]> {
  for (let n = 0; n < HOMES.length; n++) {
    try {
      const r = await fetch(`${HOMES[home]}/json/${path}`, { signal: AbortSignal.timeout(8000), credentials: 'omit', referrerPolicy: 'no-referrer' })
      if (r.ok) { const b = await r.json(); if (Array.isArray(b)) return b }
    } catch { /* the next one */ }
    home = (home + 1) % HOMES.length
  }
  // Blocked here, perhaps, but not for the server.
  const [at, q = ''] = path.split('?')
  if (useSession.getState().features.stations) try { return await get<any[]>(`/stations/directory?${new URLSearchParams({ path: at, q })}`) } catch { /* said below */ }
  throw new Error('The list of stations can’t be reached right now.')
}
const kept = new Map<string, Promise<Station[]>>()
function once(key: string, job: () => Promise<Station[]>) {
  const old = kept.get(key)
  if (old) return old
  const now = job()
  kept.set(key, now); now.catch(() => kept.delete(key))
  if (kept.size > 100) kept.delete(kept.keys().next().value!)
  return now
}
const COMMON = 'hidebroken=true&is_https=true&order=votes&reverse=true'
export const pickedFor = (g: Genre) => once(`p:${g.name}`, async () => { const all = clean(await ask(`stations/byuuid?uuids=${g.picked.join()}`)); return g.picked.flatMap(id => all.find(s => s.id === id) ?? []) })
export const stationsFor = (g: Genre) => once(`g:${g.name}`, async () => {
  const [picked, more] = await Promise.all([pickedFor(g).catch(() => []), ask(`stations/search?tag=${encodeURIComponent(g.tag)}&${COMMON}&limit=40`).then(clean)])
  return [...picked, ...more.filter(s => !picked.some(p => p.id === s.id || p.name === s.name))].slice(0, 30)
})
export const findStations = (name: string) => once(`n:${name.toLowerCase()}`, async () => clean(await ask(`stations/search?name=${encodeURIComponent(name)}&${COMMON}&limit=20`)).slice(0, 8))
/** The directory asks to be told what's listened to. Without waiting, and without saying who. */
export const heardStation = (id: string) => { void fetch(`${HOMES[home]}/json/url/${encodeURIComponent(id)}`, { credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => {}) }

/* Stations that didn't work directly run through the server for a while, see server/stations.ts. Then the direct way gets another chance: people travel, and blocks end. */
const FOR = 12 * 3600_000, KEY = 'voidsync-stations'
const roundabout = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
export const viaServer = (url: string) => useSession.getState().features.stations && (roundabout()[url] ?? 0) > Date.now()
export function goVia(url: string, server: boolean) {
  const all = Object.fromEntries(Object.entries(roundabout()).filter(([u, t]) => u !== url && t > Date.now()))
  if (server) all[url] = Date.now() + FOR
  try { localStorage.setItem(KEY, JSON.stringify(all)) } catch { /* private mode. It's found out again each time. */ }
}
export const soundOf = (room: number, station: string) => `/api/rooms/${room}/stations/${station}/sound`
