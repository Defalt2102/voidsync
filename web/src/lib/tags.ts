import { findTags } from './feeds.ts'
import { compact } from './time.ts'

function forSite(site: 'danbooru' | 'gelbooru') {
  const tags = async (q: string) =>
    (await findTags(q, site)).map(t => ({ value: t.value, detail: `${t.kind === 'tag' ? '' : `${t.kind}, `}${compact(t.count)}` }))
  /** For searches with several tags: words that aren't one tag together continue the search with the last of them. */
  async function search(q: string) {
    const whole = await tags(q), cut = q.lastIndexOf(' ') + 1, sign = q.slice(cut).match(/^[-~]*/)![0], last = q.slice(cut + sign.length)
    if (whole.length || !cut || last.length < 2) return whole
    return (await tags(last)).map(h => ({ ...h, value: q.slice(0, cut) + sign + h.value }))
  }
  return { tags, search }
}
export const suggest = { danbooru: forSite('danbooru'), gelbooru: forSite('gelbooru') }
