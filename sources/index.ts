/**
 * The feed registry. A feed is addressed as "kind?query" by both loading and the
 * live watcher. To add a source: write a module, add an entry here.
 */
import { z } from 'zod'
import type { FeedKind, Page } from '../shared/types.ts'
import { parse } from '../shared/error.ts'
import { PLACE } from '../shared/pinterest.ts'
import * as danbooru from './danbooru.ts'
import * as gelbooru from './gelbooru.ts'
import { news } from './news.ts'
import { pins } from './pinterest.ts'
import * as pixiv from './pixiv.ts'
import { streams } from './streams.ts'
import { tweets } from './twitter.ts'

/** Comma-separated query parameter, deduplicated and capped. */
const csv = (item: RegExp, max: number, message: string) => z.string().max(6000).default('').transform((s, ctx) => {
  const out = [...new Set(s.split(',').map(x => x.trim()).filter(Boolean))]
  if (out.length > max) ctx.addIssue({ code: 'custom', message: `One block can watch up to ${max} at once.` })
  const bad = out.find(x => !item.test(x))
  if (bad) ctx.addIssue({ code: 'custom', message: `“${bad}” ${message}` })
  return out
})
const flag = z.enum(['0', '1']).default('0').transform(v => v === '1')
const page = z.coerce.number().int().min(1).max(100).default(1)
const empty: Page<never> = { items: [], next: null }

/** `every` is how often a watched feed is checked for news, in ms. */
interface Def<Q> { every: number; query: z.ZodType<Q>; load: (q: Q) => Promise<Page<unknown>> }
const define = <Q>(d: Def<Q>) => d

const registry: Record<FeedKind, Def<any>> = {
  danbooru: define({
    every: 30_000,
    query: z.object({
      trend: z.enum(['now', 'week', 'month']).optional(),
      q: csv(/^[^\s,]+( [^\s,]+){0,11}$/, 40, 'has too many tags. Up to 12 fit in one search.'),
      hide: csv(/^[^\s,]+$/, 100, 'isn’t a single tag.'), sensitive: flag, explicit: flag, page,
      /** Another value for each new draw. */
      random: z.string().max(20).optional(),
    }),
    load: q => q.random ? danbooru.random({ queries: q.q, hide: q.hide, sensitive: q.sensitive, explicit: q.explicit }) : danbooru.posts({ trend: q.trend, queries: q.q, hide: q.hide, sensitive: q.sensitive, explicit: q.explicit, page: q.page }),
  }),
  gelbooru: define({
    every: 60_000,
    query: z.object({
      /** Everything about one picture, rather than a list. */
      post: z.coerce.number().int().positive().optional(),
      trend: z.enum(['now', 'week', 'month']).optional(),
      q: csv(/^[^\s,]+( [^\s,]+){0,11}$/, 40, 'has too many tags. Up to 12 fit in one search.'),
      hide: csv(/^[^\s,]+$/, 100, 'isn’t a single tag.'), sensitive: flag, explicit: flag, page,
    }),
    load: async q => (q.post ? { items: [await gelbooru.post(q.post)], next: null } : gelbooru.posts({ trend: q.trend, queries: q.q, hide: q.hide, sensitive: q.sensitive, explicit: q.explicit, page: q.page })),
  }),
  pixiv: define({
    every: 120_000,
    query: z.object({
      mode: z.enum(['ranking', 'tags', 'artists']),
      ranking: z.enum(['daily', 'weekly', 'monthly', 'rookie', 'original']).default('daily'),
      q: csv(/^[^,]{1,80}$/, 25, 'is too long.'), sensitive: flag, explicit: flag, ai: flag, page,
    }).refine(q => q.mode !== 'artists' || q.q.every(id => /^\d{1,12}$/.test(id)), 'Pixiv artists are followed by their numeric ID.'),
    load: async q => (q.mode === 'ranking' ? pixiv.ranking(q.ranking, q) : !q.q.length ? empty : q.mode === 'tags' ? pixiv.byTags(q.q, q) : pixiv.byArtists(q.q, q)),
  }),
  pinterest: define({
    every: 120_000,
    query: z.object({ q: csv(PLACE, 20, 'isn’t a board or profile on Pinterest.') }),
    load: async q => (q.q.length ? pins(q.q) : empty),
  }),
  twitter: define({
    every: 120_000,
    query: z.object({ q: csv(/^(\w{1,15}|#[\p{L}\p{N}_]{1,60})$/u, 25, 'isn’t an account name or hashtag.') }),
    load: async q => (q.q.length ? tweets(q.q) : { ...empty, mode: 'feed' }),
  }),
  news: define({
    every: 120_000,
    query: z.object({ topics: csv(/^[^,]{2,60}$/, 8, 'is too short or too long.'), subs: csv(/^\w{2,30}$/, 8, 'isn’t a subreddit name.') }),
    load: q => news(q.topics, q.subs),
  }),
  streams: define({
    every: 30_000,
    query: z.object({
      org: z.enum(['', 'Hololive', 'Nijisanji', 'VSpo', 'Phase Connect', 'Independents']).default(''),
      /** Looks a week ahead, for the calendar. */
      week: flag,
      everyone: flag, channels: csv(/^(UC[\w-]{22}|(twitch|kick):[\w-]{2,40})$/, 60, 'isn’t a channel VoidSync knows.'),
    }),
    load: q => streams(q),
  }),
}

export type Feeds = (address: string) => { every: number; load: () => Promise<Page<unknown>> } | null

/** `sample` replaces every source with generated data. */
export const createFeeds = (sample?: Record<FeedKind, (q: any) => Page<unknown>>): Feeds => address => {
  const i = address.indexOf('?')
  const kind = i < 0 ? address : address.slice(0, i)
  if (!Object.hasOwn(registry, kind)) return null
  const def = registry[kind as FeedKind]
  const q = parse(def.query, Object.fromEntries(new URLSearchParams(i < 0 ? '' : address.slice(i + 1))))
  return { every: def.every, load: async () => (sample ? sample[kind as FeedKind](q) : def.load(q)) }
}
