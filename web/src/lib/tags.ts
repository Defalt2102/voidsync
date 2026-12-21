import { findTags } from './feeds.ts'
import { compact } from './time.ts'

export const suggestTags = async (q: string) =>
  (await findTags(q))
    .map(t => ({ value: t.value, detail: `${t.kind === 'tag' ? '' : `${t.kind}, `}${compact(t.count)}` }))
