/** News: Google News topics, and subreddits as far as Google News has them. Reddit ended its own feeds in November 2026. */
import type { NewsItem, Page } from '../shared/types.ts'
import { byDate, cached, gather, getText, uniqueBy } from './upstream.ts'
import { iso, isWeb, list, stripHtml, text, xml } from './xml.ts'

/** So that busy subreddits don't push the headlines out. */
const POSTS = 30

export function parseNews(body: string): NewsItem[] {
  return list(xml.parse(body).rss?.channel?.item).map((i): NewsItem => {
    const source = text(i.source) || 'Google News'
    // Some feeds append " - Publisher" to every headline.
    const title = stripHtml(text(i.title))
    return {
      id: text(i.guid) || text(i.link), url: text(i.link), source, createdAt: iso(i.pubDate),
      title: title.endsWith(` - ${source}`) ? title.slice(0, -source.length - 3) : title,
    }
  }).filter(n => n.title && isWeb(n.url))
}
const search = (q: string) => {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:14d`)}&hl=en-US&gl=US&ceid=US:en`
  return cached(`news:${url}`, 100_000, async () => parseNews(await getText('Google News', url)))
}
const posts = async (sub: string) => (await search(`site:reddit.com/r/${sub}`)).sort(byDate).slice(0, POSTS)
  .map(n => ({ ...n, source: `r/${sub}`, title: n.title.replace(/^r\/\w+ on Reddit: /, '') }))

export async function news(topics: string[], subs: string[]): Promise<Page<NewsItem>> {
  const quiet: string[] = []
  const feeds = [
    ...topics.map(t => ({ label: t, load: () => search(t) })),
    ...subs.map(s => ({ label: `r/${s}`, load: async () => { const p = await posts(s); if (!p.length) quiet.push(`r/${s}`); return p } })),
  ]
  const { results, failed } = await gather(feeds, f => f.load())
  return {
    items: uniqueBy(results.flat(), n => n.title.toLowerCase()).sort(byDate).slice(0, 120), next: null,
    notice: [failed.length && `Couldn’t load: ${failed.map(f => f.label).join(', ')}.`, quiet.length && `Google News has no recent posts from ${quiet.join(', ')}.`].filter(Boolean).join(' ') || undefined,
  }
}
