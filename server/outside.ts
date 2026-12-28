/**
 * Reads what Epic and Steam show everyone, as neither lets a web page read it. No keys, cookies or sign-ins, a few fixed addresses,
 * and one look counts for everyone who wants the same. What someone's Steam profile hides stays hidden here too.
 */
import { Router } from 'express'
import { z } from 'zod'
import { cached, getJson, getText } from '../sources/upstream.ts'
import type { Deal, FreeGame, SteamFriend, SteamMe } from '../shared/types.ts'
import { HttpError, parse, rateLimiter } from './http.ts'

const MIN = 60_000, country = z.string().regex(/^[A-Z]{2}$/).default('US'), steamId = z.string().regex(/^7656119\d{10}$/, 'That isn’t a Steam profile.')
const plain = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/&(#x?[\da-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (m, c: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', nbsp: ' ' } as Record<string, string>)[c.toLowerCase()] ?? (c[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, Number(c[1].toLowerCase() === 'x' ? `0x${c.slice(2)}` : c.slice(1)) || 32)) : m)).replace(/\s+/g, ' ').trim()

export function epicGames(j: any, now = Date.now()): FreeGame[] {
  return (j?.data?.Catalog?.searchStore?.elements ?? []).flatMap((e: any): FreeGame[] => {
    const spans = (k: string) => (e.promotions?.[k] ?? []).flatMap((p: any) => p.promotionalOffers ?? []).filter((o: any) => o.discountSetting?.discountPercentage === 0).map((o: any) => ({ from: Date.parse(o.startDate), until: Date.parse(o.endDate) }))
    const all = [...spans('promotionalOffers'), ...spans('upcomingPromotionalOffers')].filter(s => s.until > now).sort((a, b) => a.from - b.from), s = all[0]
    if (!s) return []
    const slug = [...(e.offerMappings ?? []), ...(e.catalogNs?.mappings ?? [])].map((m: any) => m.pageSlug).concat(e.productSlug).find((x: any) => typeof x === 'string' && /^[\w/-]+$/.test(x) && x !== '[]')?.replace(/\/home$/, '')
    const image = ['OfferImageWide', 'DieselStoreFrontWide', 'featuredMedia', 'Thumbnail', 'OfferImageTall'].map(t => e.keyImages?.find((i: any) => i.type === t)?.url).find(u => typeof u === 'string' && u.startsWith('https://')), price = e.price?.totalPrice
    return [{ id: `epic-${e.id}`, title: String(e.title), store: 'Epic Games', image: image ?? null, worth: price?.originalPrice > 0 ? price.fmtPrice?.originalPrice ?? null : null, from: s.from, until: s.until, url: slug && s.from <= now ? `https://store.epicgames.com/en-US/p/${slug}` : 'https://store.epicgames.com/en-US/free-games' }]
  })
}
export function friendsIn(html: string): SteamFriend[] {
  return html.split('selectable friend_block_v2').slice(1).flatMap((b): SteamFriend[] => {
    const state = b.slice(0, 120).match(/\b(in-game|online|offline)\b/)?.[1], id = b.match(/data-steamid="(\d{17})"/)?.[1], name = b.match(/friend_block_content">([\s\S]*?)<br/)?.[1], small = b.match(/friend_small_text">([\s\S]*?)<\/span>\s*(?:<\/span>|<\/div>)/)?.[1] ?? ''
    if (!state || !id || name === undefined) return []
    return [{ id, name: plain(name), avatar: b.match(/<img src="(https:\/\/[^"]+)"/)?.[1] ?? '', state: state as SteamFriend['state'], game: state === 'in-game' ? plain(b.match(/friend_game_link">([\s\S]*?)<\/span>/)?.[1] ?? small.replace(/In-Game/i, '')) || 'A game' : null }]
  })
}
export function dealOf(i: any): Deal | null {
  if (i?.success !== 1 || !i.name || !i.appid) return null
  const p = i.best_purchase_option, a = i.assets, art = a?.asset_url_format && (a.header ?? a.main_capsule)
  return { id: i.appid, name: i.name, image: art ? `https://shared.fastly.steamstatic.com/store_item_assets/${a.asset_url_format.replace('${FILENAME}', art)}` : null, off: p?.discount_pct ?? 0, price: i.is_free ? 'Free' : p?.formatted_final_price ?? null, was: p?.discount_pct ? p.formatted_original_price ?? null : null, until: (p?.active_discounts?.[0]?.discount_end_date ?? 0) * 1000 || null, soon: i.is_coming_soon || i.release?.is_coming_soon ? i.release?.custom_release_date_message || (i.release?.steam_release_date ? new Date(i.release.steam_release_date * 1000).toISOString().slice(0, 10) : 'Coming soon') : null, adult: !!i.content_descriptorids?.some((d: number) => d === 3 || d === 4) }
}
const steam = (path: string) => `https://store.steampowered.com/${path}`
async function details(ids: number[], cc: string): Promise<Deal[]> {
  const out: Deal[] = []
  for (let n = 0; n < ids.length; n += 50) {
    const input = { ids: ids.slice(n, n + 50).map(appid => ({ appid })), context: { language: 'english', country_code: cc }, data_request: { include_assets: true, include_release: true } }
    const j = await getJson('Steam', `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`)
    out.push(...(j.response?.store_items ?? []).map(dealOf).filter(Boolean))
  }
  return out
}
const deals = (cc: string) => cached(`steam:deals:${cc}`, 20 * MIN, async () => {
  const j = await getJson('Steam', steam(`search/results/?query&start=0&count=60&specials=1&infinite=1&l=english&cc=${cc}`)), ids = [...new Set([...String(j.results_html ?? '').matchAll(/data-ds-appid="(\d+)"/g)].map(m => Number(m[1])))]
  return (await details(ids, cc)).filter(d => d.off > 0 && !d.adult)
})
const wishlist = (id: string, cc: string) => cached(`steam:wishes:${id}:${cc}`, 10 * MIN, async () => {
  const j = await getJson('Steam', `https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${id}`), all = (j.response?.items ?? []) as { appid: number; priority: number }[]
  const ids = [...all].sort((a, b) => (a.priority || 1e9) - (b.priority || 1e9)).map(i => i.appid).slice(0, 300), found = new Map((await details(ids, cc)).map(d => [d.id, d]))
  return ids.flatMap(i => found.get(i) ?? [])
})
const friends = (id: string) => cached(`steam:friends:${id}`, 80_000, async () => {
  const html = await getText('Steam', `https://steamcommunity.com/profiles/${id}/friends/?l=english`), all = friendsIn(html)
  // Without any, Steam says the same for people who hide them.
  if (!all.length && !/friends_content|friends_list/.test(html)) throw new HttpError(404, 'Steam doesn’t show this friends list.')
  return { hidden: !all.length, total: all.length, list: all.filter(f => f.state !== 'offline').slice(0, 300) }
})
async function who(text: string): Promise<SteamMe> {
  const t = text.trim().replace(/^(https?:\/\/)?(www\.)?steamcommunity\.com\//i, '').replace(/^\/+/, ''), m = t.match(/^(?:profiles\/)?(7656119\d{10})(?:[/?#]|$)/) ?? t.match(/^(?:id\/)?([\w-]{2,32})(?:[/?#]|$)/)
  if (!m) throw new HttpError(400, 'Paste the address of your Steam profile, such as steamcommunity.com/id/yourname.')
  const xml = await getText('Steam', `https://steamcommunity.com/${/^7656119\d{10}$/.test(m[1]) ? 'profiles' : 'id'}/${m[1]}/?xml=1`), one = (tag: string) => xml.match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`))?.[1] ?? '', id = one('steamID64')
  if (!/^\d{17}$/.test(id)) throw new HttpError(404, 'Steam doesn’t know this profile.')
  return { id, name: plain(one('steamID')) || 'Steam user', avatar: /^https:\/\//.test(one('avatarMedium')) ? one('avatarMedium') : '', open: one('privacyState') === 'public' }
}
export function outside() {
  const r = Router(), limit = rateLimiter(120, 5 * MIN, 'That’s a lot at once. It goes on in a few minutes.'), q = <T extends z.ZodRawShape>(shape: T, req: any) => { limit(String(req.user.id)); return parse(z.object(shape), req.query) }
  r.get('/outside/epic', async (req, res) => { const { cc } = q({ cc: country }, req); res.json(await cached(`epic:${cc}`, 15 * MIN, async () => epicGames(await getJson('Epic Games', `https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=${cc}&allowCountries=${cc}`)))) })
  r.get('/outside/steam/deals', async (req, res) => { res.json(await deals(q({ cc: country }, req).cc)) })
  r.get('/outside/steam/who', async (req, res) => { res.json(await who(q({ name: z.string().max(200) }, req).name)) })
  r.get('/outside/steam/friends', async (req, res) => { res.json(await friends(q({ id: steamId }, req).id)) })
  r.get('/outside/steam/wishlist', async (req, res) => { const { id, cc } = q({ id: steamId, cc: country }, req); res.json(await wishlist(id, cc)) })
  // By name, to pick one for a profile.
  r.get('/outside/steam/find', async (req, res) => {
    const { q: text } = q({ q: z.string().trim().min(2).max(60) }, req)
    res.json(await cached(`steam:find:${text.toLowerCase()}`, 60 * MIN, async () => {
      const j = await getJson('Steam', steam(`api/storesearch/?term=${encodeURIComponent(text)}&l=english&cc=US`)), ids = ((j.items ?? []) as any[]).filter(i => i.type === 'app' && Number.isInteger(i.id)).map(i => i.id as number).slice(0, 8)
      return ids.length ? (await details(ids, 'US')).filter(d => !d.adult).map(d => ({ name: d.name, image: d.image })) : []
    }))
  })
  return r
}
