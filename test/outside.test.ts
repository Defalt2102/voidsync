import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dealOf, epicGames, friendsIn } from '../server/outside.ts'
import { gathered, happeningIn, joined } from '../web/src/lib/games.ts'

const now = Date.parse('2026-12-25T18:00Z'), offer = (a: string, b: string, p = 0) => [{ promotionalOffers: [{ startDate: a, endDate: b, discountSetting: { discountPercentage: p } }] }]
const game = (title: string, promotions: any, more = {}) => ({ id: title, title, keyImages: [{ type: 'OfferImageWide', url: 'https://cdn/x' }], productSlug: 'slug/home', promotions, ...more }), epic = (...elements: any[]) => ({ data: { Catalog: { searchStore: { elements } } } })
test('Epic: free now, coming up, and nothing that only costs less', () => {
  const l = epicGames(epic(game('Now', { promotionalOffers: offer('2026-12-25T16:00:00Z', '2026-12-26T16:00:00Z'), upcomingPromotionalOffers: [] }), game('Next', { promotionalOffers: [], upcomingPromotionalOffers: offer('2026-12-26T16:00:00Z', '2026-12-27T16:00:00Z') }), game('Half', { promotionalOffers: offer('2026-12-25T16:00:00Z', '2026-12-26T16:00:00Z', 50), upcomingPromotionalOffers: [] }), game('Over', { promotionalOffers: offer('2026-12-20T16:00:00Z', '2026-12-21T16:00:00Z') }), game('None', null)), now)
  assert.deepEqual(l.map(g => [g.title, g.from > now, g.url]), [['Now', false, 'https://store.epicgames.com/en-US/p/slug'], ['Next', true, 'https://store.epicgames.com/en-US/free-games']])
  assert.deepEqual(epicGames(null), [])
})
test('others: shops, prices, days, and Epic’s own only once', () => {
  const g = (id: number, title: string, platforms: string, end = '2026-12-28 23:59:00', more = {}) => ({ id, title, platforms, end_date: end, worth: '$5.00', status: 'Active', thumbnail: 'https://t', open_giveaway_url: 'https://www.gamerpower.com/open/x', ...more })
  const rest = gathered([g(1, 'NOW! (Epic Games) Giveaway', 'PC, Epic Games Store'), g(2, 'Memoria (GOG) Giveaway', 'PC, GOG'), g(3, 'Tiny (itchio) Giveaway', 'PC, Itch.io', 'N/A'), g(4, 'Old (Steam) Giveaway', 'PC, Steam', '2026-12-24 23:59:00'), g(5, 'Bad (Steam) Giveaway', 'PC, Steam', 'N/A', { open_giveaway_url: 'javascript:x' })], now)
  assert.deepEqual(rest.map(r => [r.title, r.store, r.until === null]), [['NOW!', 'Epic Games', false], ['Memoria', 'GOG', false], ['Tiny', 'itch.io', true]])
  const all = joined(epicGames(epic(game('Now', { promotionalOffers: offer('2026-12-25T16:00:00Z', '2026-12-26T16:00:00Z') })), now), rest); assert.deepEqual(all.map(a => [a.title, a.worth]), [['Now', '$5.00'], ['Memoria', '$5.00'], ['Tiny', '$5.00']])
})
test('Steam: friends and prices', () => {
  const one = (state: string, id: string, name: string, small: string) => `<div class="selectable friend_block_v2 persona ${state} " id="fr_1" data-steamid="${id}"><a href="x"></a><div class="player_avatar"><img src="https://a/b.jpg"></div><div class="friend_block_content">${name}<br><span class="friend_small_text">${small}</span></div></div>`
  assert.deepEqual(friendsIn(one('in-game', '76561197960000001', 'A &amp; &lt;b&gt;', '<span class="friend_game_link">Portal 2</span>') + one('online', '76561197960000002', 'Jo', '') + one('offline', '76561197960000003', 'Mi', 'Last Online 3 hrs ago')).map(f => [f.name, f.state, f.game]), [['A & <b>', 'in-game', 'Portal 2'], ['Jo', 'online', null], ['Mi', 'offline', null]])
  assert.deepEqual(friendsIn('<html>private</html>'), [])
  const item = { success: 1, appid: 620, name: 'Portal 2', assets: { asset_url_format: 'steam/apps/620/${FILENAME}?t=1', header: 'h.jpg' }, best_purchase_option: { discount_pct: 40, formatted_final_price: '$6', formatted_original_price: '$10', active_discounts: [{ discount_end_date: 1799085600 }] } }, d = dealOf(item)!
  assert.deepEqual([d.image, d.off, d.price, d.was, d.until, d.soon, d.adult], ['https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/h.jpg?t=1', 40, '$6', '$10', 1799085600000, null, false])
  assert.equal(dealOf({ success: 2 }), null); assert.equal(dealOf({ ...item, content_descriptorids: [4] })!.adult, true); assert.equal(dealOf({ ...item, is_free: true, best_purchase_option: undefined })!.price, 'Free')
})
test('Hoyoverse: banners by their best, no weapons, nothing that’s over', () => {
  const t = now / 1000, l = happeningIn({ banners: [{ characters: [{ name: 'Ann', rarity: 5 }, { name: 'Bo', rarity: 4 }], start_time: t - 9, end_time: t + 99 }, { weapons: [{ name: 'Sword', rarity: 5 }], end_time: t + 99 }, { agents: [{ name: 'Cy', rarity: 'S' }], end_time: t - 1 }], events: [{ id: 1, name: '"Fair"', end_time: t + 50 }, { id: 2, name: 'Forever', end_time: null }], challenges: null }, now)
  assert.deepEqual(l.map(e => [e.name, e.banner]), [['Fair', false], ['Ann', true]])
})
