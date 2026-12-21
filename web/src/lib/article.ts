/** Fetches a web page through the companion and keeps the article: text, headings and pictures. */
import { Readability } from '@mozilla/readability'
import DOMPurify from 'dompurify'
import { viaCompanion } from './companion.ts'
import { parseVideo } from './video.ts'

export interface Article { title: string; byline: string; site: string; html: string }
const secure = (u: string) => u.replace(/^http:/, 'https:')

/** Only text and pictures survive. Nothing from the page can run or restyle VoidSync. */
export function clean(html: string, base: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const absolute = (v: string | null) => { try { const u = new URL(v ?? '', base); return /^https?:$/.test(u.protocol) ? u.href : null } catch { return null } }
  for (const f of doc.querySelectorAll('iframe')) {
    const src = absolute(f.getAttribute('src'))
    if (!src || !parseVideo(src)) { f.remove(); continue }
    const a = doc.createElement('a')
    a.href = src; a.textContent = 'Watch the video'
    f.replaceWith(a)
  }
  for (const a of doc.querySelectorAll('a')) { const u = absolute(a.getAttribute('href')); if (u) a.setAttribute('href', u); else a.removeAttribute('href') }
  for (const i of doc.querySelectorAll('img')) { const u = absolute(i.getAttribute('src')); if (u) i.setAttribute('src', secure(u)); else i.remove() }
  const safe = DOMPurify.sanitize(doc.body, {
    ALLOWED_TAGS: ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'figure', 'figcaption', 'picture', 'img', 'a', 'strong', 'b', 'em', 'i', 's', 'sub', 'sup', 'br', 'hr', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'div', 'span'],
    ALLOWED_ATTR: ['href', 'src', 'alt'], ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false, RETURN_DOM: true,
  }) as HTMLElement
  for (const a of safe.querySelectorAll('a[href]')) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noreferrer') }
  for (const i of safe.querySelectorAll('img')) { i.setAttribute('loading', 'lazy'); i.setAttribute('referrerpolicy', 'no-referrer') }
  return safe.innerHTML
}

const read = new Map<string, Article>()
export async function readArticle(url: string): Promise<Article> {
  const known = read.get(url)
  if (known) return known
  const res = await viaCompanion(url, undefined, true).catch(() => { throw new Error('This page couldn’t be reached.') })
  if (!res.ok) throw new Error('This site doesn’t let its article be read here.')
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html')
  const final = res.headers.get('X-Final-Url') || url
  // Addresses are completed here, because the reader would complete them with VoidSync's own.
  let base = final
  try { base = new URL(doc.querySelector('base')?.getAttribute('href') ?? '', final).href } catch { /* a broken base tag */ }
  for (const e of doc.querySelectorAll('a, img, iframe')) for (const { name, value } of [...e.attributes]) {
    if (/^href$|src$|^data-(original|lazy)$/.test(name) && value && !/^data:/.test(value)) try { e.setAttribute(name, new URL(value, base).href) } catch { /* not an address */ }
  }
  const cover = doc.querySelector<HTMLMetaElement>('meta[property="og:image"]')?.content
  const a = new Readability(doc).parse()
  if (!a?.content || (a.textContent ?? '').trim().length < 200) throw new Error('There’s no readable article on this page.')
  let html = clean(a.content, base)
  if (cover && !html.includes('<img')) {
    const img = doc.createElement('img')
    img.setAttribute('src', cover)
    html = clean(img.outerHTML, base) + html
  }
  const article = { title: a.title ?? '', byline: a.byline ?? '', site: a.siteName || new URL(final).hostname.replace(/^www\./, ''), html }
  read.set(url, article)
  if (read.size > 30) read.delete(read.keys().next().value!)
  return article
}
