/** The same tag on another site. Danbooru and Gelbooru share most of theirs, Pixiv's are Japanese, and Danbooru knows what those mean. */
import type { Source } from '../../../shared/types.ts'
import { get } from './api.ts'
import { findTags, onServer } from './feeds.ts'
import { asTag, asWords, bare, pickHit, withoutSeason } from './tagwords.ts'

const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/
const names = new Map<string, Promise<string[]>>()
/** Danbooru's wiki lets every website read it, so this takes no companion. Where Danbooru is blocked, the English words have to do. */
const namesOf = (tag: string) => names.get(tag) ?? names.set(tag, (onServer() ? get<string[]>(`/danbooru/names?tag=${encodeURIComponent(tag)}`)
  : fetch(`https://danbooru.donmai.us/wiki_pages/${encodeURIComponent(tag)}.json?only=other_names`, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(async r => (r.ok ? ((await r.json()).other_names ?? []) as string[] : []))).catch(() => { names.delete(tag); return [] })).get(tag)!

/** Null when the other site has no such tag, as far as anyone can tell. Several with a space between are looked up one by one. */
export async function translate(tags: string, from: Source, to: Source): Promise<string | null> {
  if (from === to || (from !== 'pixiv' && to !== 'pixiv')) return tags
  if (to === 'pixiv') {
    // Things such as rating:g and -spider only mean something on the site they're from.
    const all = tags.split(' ').filter(t => t && !/^[-~]|:/.test(t)).slice(0, 4)
    return (await Promise.all(all.map(async t => (await namesOf(t)).find(n => JAPANESE.test(n))?.replace(/_/g, ' ') ?? asWords(t)))).join(' ') || null
  }
  const q = asTag(bare(tags))
  return q ? pickHit(await findTags(q, 'danbooru'), q)?.value ?? null : null
}
/** The tag for a show, by any of its titles. */
export async function tagOfShow(titles: string[], to: Source): Promise<string | null> {
  const all = [...new Set(titles.map(withoutSeason).filter(Boolean))]
  if (to === 'pixiv') return all[0] ?? null
  for (const t of all) { const hit = pickHit(await findTags(asTag(t), 'danbooru'), asTag(t), 'series'); if (hit) return hit.value }
  return null
}
