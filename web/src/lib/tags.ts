import { findTags } from './feeds.ts'
import { compact } from './time.ts'

export const suggestTags = async (q: string) =>
  (await findTags(q))
    .map(t => ({ value: t.value, detail: `${t.kind === 'tag' ? '' : `${t.kind}, `}${compact(t.count)}` }))
/** For searches with several tags: words that aren't one tag together continue the search with the last of them. */
export async function suggestSearch(q: string) {
  const whole = await suggestTags(q), cut = q.lastIndexOf(' ') + 1, sign = q.slice(cut).match(/^[-~]*/)![0], last = q.slice(cut + sign.length)
  if (whole.length || !cut || last.length < 2) return whole
  return (await suggestTags(last)).map(h => ({ ...h, value: q.slice(0, cut) + sign + h.value }))
}
