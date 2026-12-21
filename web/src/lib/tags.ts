import { get } from './api.ts'
import { compact } from './time.ts'

export const suggestTags = async (q: string) =>
  (await get<{ value: string; count: number; kind: string }[]>(`/danbooru/tags?q=${encodeURIComponent(q)}`))
    .map(t => ({ value: t.value, detail: `${t.kind === 'tag' ? '' : `${t.kind}, `}${compact(t.count)}` }))
