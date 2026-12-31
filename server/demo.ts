/** Generated sample data for DEMO=1. All names are invented. */
import type { Art, FeedKind, NewsItem, Page, Source, Stream, Traits, Tweet, TweetPage } from '../shared/types.ts'

function rng(seed: string) {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}
const pick = <T>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)]
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

const TICK = 25_000
const ARTISTS = ['mizuiro_kage', 'tsukinoha', 'orbit_neko', 'haru_pixel', 'yoru_no_ame', 'lumen_fox']
const SUBJECTS = ['Tidal moon', 'Quiet orbit', 'Lantern station', 'Rings at dusk', 'Drift season', 'Glass horizon', 'Last light on Io', 'Slow comet']
const TAGS = ['planet', 'starry_sky', 'moon', 'scenery', 'no_humans', 'rings', 'cloud', 'night', 'horizon', 'purple_theme']

export function art(source: Source, seed: string, page: number): Page<Art> {
  // One new piece every 25 seconds, so live updates can be seen in the demo too.
  const newest = Math.floor(Date.now() / TICK)
  const items = Array.from({ length: 24 }, (_, i): Art => {
    const n = newest - (page - 1) * 24 - i
    const r = rng(`${source}${seed}${n}`)
    const [w, h] = pick(r, [[600, 850], [600, 600], [800, 560], [600, 960], [700, 900]])
    const drawn = pick(r, ARTISTS), artist = ARTISTS.find((name, i) => seed.endsWith(source === 'pixiv' ? `daily${1000 + i}` : name)) ?? drawn
    const src = `/api/demo/art/${Math.floor(r() * 1e9)}-${w}x${h}.svg`
    const id = `demo-${Math.floor(r() * 1e9)}`
    return {
      key: `${source}:${id}`, source, title: pick(r, SUBJECTS), artist: source === 'pinterest' ? '' : artist.replace(/_/g, ' '), artistKey: source === 'pinterest' ? '' : source === 'pixiv' ? String(1000 + ARTISTS.indexOf(artist)) : artist,
      tags: source === 'pinterest' ? [] : [artist, ...TAGS.filter(() => r() > 0.45)], thumb: src, full: src, w, h,
      url: source === 'pixiv' ? 'https://www.pixiv.net/' : source === 'gelbooru' ? 'https://gelbooru.com/' : source === 'pinterest' ? 'https://www.pinterest.com/' : 'https://danbooru.donmai.us/', createdAt: new Date(n * TICK).toISOString(), explicit: false,
    }
  })
  return { items, next: page < 8 ? page + 1 : null, demo: true }
}

export function svg(seed: string, w: number, h: number) {
  const r = rng(seed)
  const hue = Math.floor(215 + r() * 130)
  const warm = r() > 0.6 ? 25 : hue + 40
  const horizon = h * (0.62 + r() * 0.2)
  const px = w * (0.2 + r() * 0.6), py = h * (0.2 + r() * 0.3), pr = w * (0.12 + r() * 0.22)
  const stars = Array.from({ length: 70 }, () =>
    `<circle cx="${(r() * w).toFixed(0)}" cy="${(r() * horizon).toFixed(0)}" r="${(0.5 + r() * 1.8).toFixed(1)}" opacity="${(0.3 + r() * 0.7).toFixed(2)}"/>`).join('')
  const ridge = (base: number, amp: number) => {
    let d = `M0 ${h}L0 ${base}`
    for (let x = 0; x <= w; x += w / 9) d += `L${x.toFixed(0)} ${(base - r() * amp).toFixed(0)}`
    return `${d}L${w} ${h}Z`
  }
  const hasRing = r() > 0.45, turn = (-28 + r() * 40).toFixed(0), rx = pr * 1.75, ry = pr * 0.34
  // Upper half behind the planet, lower half in front.
  const ring = (sweep: 0 | 1) => (hasRing ? `<path transform="rotate(${turn} ${px} ${py})" d="M${px - rx} ${py}A${rx} ${ry} 0 0 ${sweep} ${px + rx} ${py}" fill="none" stroke="hsl(${warm} 85% 80%)" stroke-width="${pr * 0.09}"/>` : '')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs>
<linearGradient id="s" x2="0" y2="1"><stop stop-color="hsl(${hue} 60% 9%)"/><stop offset=".7" stop-color="hsl(${hue + 20} 55% 34%)"/><stop offset="1" stop-color="hsl(${warm} 80% 72%)"/></linearGradient>
<radialGradient id="p" cx=".32" cy=".28" r=".85"><stop stop-color="hsl(${warm} 90% 86%)"/><stop offset=".5" stop-color="hsl(${hue + 15} 65% 58%)"/><stop offset="1" stop-color="hsl(${hue} 65% 14%)"/></radialGradient></defs>
<rect width="${w}" height="${h}" fill="url(#s)"/><g fill="#fff">${stars}</g>${ring(1)}<circle cx="${px}" cy="${py}" r="${pr}" fill="url(#p)"/>${ring(0)}
<path d="${ridge(horizon, h * 0.12)}" fill="hsl(${hue + 10} 45% 28%)" opacity=".8"/><path d="${ridge(horizon + h * 0.1, h * 0.1)}" fill="hsl(${hue} 50% 15%)"/><path d="${ridge(horizon + h * 0.2, h * 0.06)}" fill="hsl(${hue - 5} 55% 7%)"/></svg>`
}

export function tweets(watch: string[]): TweetPage {
  const lines = ['New key visual is done. Going to sleep for a year.', 'Stream moved to 21:00 JST, my router fell into the sea.', 'Sketchbook page from this morning', 'Karaoke tonight. Requests open for one hour.', 'Thank you for 100k! Celebration art below', 'Testing a new brush, it feels like drawing with moonlight.']
  return {
    mode: 'feed', demo: true, next: null,
    items: Array.from({ length: 18 }, (_, i): Tweet => {
      const r = rng(`tweet${i}`)
      const handle = pick(r, watch.length ? watch : ['orbit_neko'])
      return {
        id: `demo${i}`, handle: handle.replace('#', ''), name: `Sample account`, text: lines[i % lines.length], createdAt: ago(i * 41 + 3),
        media: i % 3 === 2 ? [`/api/demo/art/${i * 991}-800x500.svg`] : [], url: 'https://x.com/', likes: Math.floor(r() * 9000), reposts: Math.floor(r() * 1200),
      }
    }),
  }
}

export function news(): Page<NewsItem> {
  const titles = ['Sample headline: virtual idol group announces a planetarium concert', 'Sample headline: new talents debut this weekend', 'Sample headline: fan art contest opens for summer entries', 'Sample headline: 3D showcase draws a record crowd', 'Sample headline: indie VTuber releases first original song', 'Sample headline: collab café returns to Akihabara', 'Sample headline: motion capture kit gets cheaper', 'Sample headline: charity relay stream passes its goal']
  return { demo: true, next: null, items: titles.map((title, i) => ({ id: `n${i}`, title, url: 'https://example.com/', image: `/api/demo/art/${i + 40}-600x400.svg`,
    html: `<img src="/api/demo/art/${i + 40}-600x400.svg" alt=""><p>This is a sample article. In real use, the text and pictures of the story you clicked appear here, without the menus, ads and pop-ups around them.</p><p>Links inside an article open here too.</p>`, source: pick(rng(title), ['Sample Daily', 'Orbit Press', 'r/sample']), createdAt: ago(i * 140 + 12) })) }
}

export function streams(q: { everyone: boolean; channels: string[]; week?: boolean }): Page<Stream> {
  const names = ['Nova Kisaragi', 'Hoshino Rill', 'Umbra Vael', 'Pip Comet', 'Aoi Tessera', 'Lumi Crater']
  const titles = ['Morning coffee and chatting', 'Unarchived karaoke', 'Finishing the ice temple tonight', 'Drawing your OCs', 'Endurance: no sleep until final boss', 'Members’ movie night']
  const all = names.map((channel, i): Stream => ({
    id: 'aqz-KE-bpKQ', url: `https://www.youtube.com/watch?v=aqz-KE-bpKQ&n=${i}`, title: titles[i], channel, channelId: `demo${i}`, thumb: `/api/demo/art/${i * 77 + 5}-320x180.svg`,
    status: (i < 3 ? 'live' : i < 5 ? 'upcoming' : 'video') as Stream['status'], start: ago(i < 3 ? 50 + i * 31 : i < 5 ? -i * 47 : 400), viewers: i < 3 ? 14200 - i * 5100 : undefined,
  }))
  if (q.week) all.push(...names.flatMap((channel, i) => [1, 2, 3].map((n): Stream => ({ ...all[i], channel, id: `w${i}${n}`, url: `https://www.youtube.com/watch?v=aqz-KE-bpKQ&w=${i}${n}`, title: titles[(i + n) % 6], status: 'upcoming', start: new Date(Math.ceil(Date.now() / 3600_000) * 3600_000 + (n * 26 + i * 7) * 3600_000).toISOString(), viewers: undefined }))))
  const chosen = q.channels.map((key, i): Stream => {
    const [site, name] = key.includes(':') ? key.split(':') : ['youtube', key], live = i % 2 === 0
    return { ...all[i % 6], channelId: key, channel: site === 'youtube' ? names[i % 6] : name, title: live ? titles[i % 6] : name, url: site === 'youtube' ? `https://www.youtube.com/watch?v=aqz-KE-bpKQ&c=${key}` : `https://${site === 'kick' ? 'kick.com' : 'www.twitch.tv'}/${name}`, status: live ? 'live' : site === 'youtube' ? 'video' : 'channel' }
  })
  return { demo: true, next: null, items: [...chosen, ...(q.everyone ? all : [])] }
}
export const tagHits = (q: string) => [...ARTISTS.map(value => ({ value, count: 120, kind: 'artist' })), ...TAGS.map(value => ({ value, count: 52000, kind: 'tag' })), { value: 'virtual_youtuber', count: 410000, kind: 'tag' }].filter(t => t.value.includes(q)).slice(0, 8)

/** What a profile or board on Pinterest looks like when it's added. */
export const pinboard = (place: string) => {
  const [who, board] = place.split('/'), name = (s: string) => s.replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase())
  return { place, name: name(board ?? who), pins: 24, boards: board ? [] : ['quiet-rooms', 'night-skies', 'sketch-ideas', 'garden-plans'].map((b, i) => ({ place: `${who}/${b}`, name: name(b), cover: `/api/demo/art/${i * 41 + 7}-236x300.svg` })) }
}

export const samples: Record<FeedKind, (q: any) => Page<unknown>> = {
  pinterest: q => ({ ...art('pinterest', q.q.join(), 1), next: null }),
  gelbooru: q => art('gelbooru', q.q.join(), q.page),
  danbooru: q => q.random ? { items: art('danbooru', q.q.join() + q.random, 1).items, next: null, demo: true } : art('danbooru', q.q.join(), q.page), pixiv: q => art('pixiv', q.mode + q.ranking + q.q.join(), q.page),
  twitter: q => tweets(q.q), news: () => news(), streams: q => streams(q),
}

/** Made up, but the same for the same name. */
export function looks(name: string): Traits {
  const n = [...name].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7), of = <T,>(all: T[], i: number) => all[(n >>> i) % all.length]
  return { hair: [of(['blue', 'pink', 'black', 'white', 'purple'], 1)], eyes: [of(['red', 'green', 'yellow', 'blue'], 4)], length: [of(['short', 'long'], 7)], style: [of(['twintails', 'ponytail', 'bob cut'], 9)], features: of([['animal ears', 'cat ears'], ['glasses'], ['horns', 'tail']], 11), clothes: [], unsure: ['hat'] }
}
