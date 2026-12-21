/** News: Google News topics and subreddits. */
import type { NewsItem, Page } from '../shared/types.ts'
import { byDate, cached, gather, getText, uniqueBy } from './upstream.ts'
import { iso, isWeb, list, stripHtml, text, xml } from './xml.ts'

const picture = (u: string) => (isWeb(u) ? u.replace(/^http:/, 'https:') : undefined)

export function parseNews(body: string, fallback: string): NewsItem[] {
  const doc = xml.parse(body)
  const rss = list(doc.rss?.channel?.item).map((i): NewsItem => {
    const source = text(i.source) || fallback
    // Some feeds append " - Publisher" to every headline.
    const title = stripHtml(text(i.title))
    return {
      id: text(i.guid) || text(i.link), url: text(i.link), source, createdAt: iso(i.pubDate),
      title: title.endsWith(` - ${source}`) ? title.slice(0, -source.length - 3) : title,
    }
  })
  const atom = list(doc.feed?.entry).map((e): NewsItem => ({
    id: text(e.id), title: stripHtml(text(e.title)), source: fallback, createdAt: iso(e.published ?? e.updated),
    url: list(e.link)[0]?.['@href'] ?? '', html: text(e.content) || undefined, image: picture(text(e.content).match(/<img[^>]+src="([^"]+)"/)?.[1]?.replace(/&amp;/g, '&') ?? ''),
  }))
  return [...rss, ...atom].filter(n => n.title && isWeb(n.url))
}

export async function news(topics: string[], subs: string[]): Promise<Page<NewsItem>> {
  const feeds = [
    ...topics.map(t => ({ name: 'Google News', label: t, url: `https://news.google.com/rss/search?q=${encodeURIComponent(`${t} when:14d`)}&hl=en-US&gl=US&ceid=US:en` })),
    ...subs.map(s => ({ name: 'Reddit', label: `r/${s}`, url: `https://www.reddit.com/r/${s}/hot.rss?limit=30` })),
  ]
  const { results, failed } = await gather(feeds, f =>
    cached(`news:${f.url}`, 100_000, async () => parseNews(await getText(f.name, f.url), f.name === 'Reddit' ? f.label : f.name)))
  return {
    items: uniqueBy(results.flat(), n => n.title.toLowerCase()).sort(byDate).slice(0, 120), next: null,
    notice: failed.length ? `Couldn’t load: ${failed.map(f => f.label).join(', ')}` : undefined,
  }
}
