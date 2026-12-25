/** Tags and titles as text: what's behind lib/tagnames.ts. */
/** How words look as a tag. */
export const asTag = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '_')
/** Pixiv counts bookmarks in tags: 初音ミク1000users入り. */
export const bare = (s: string) => s.replace(/\d+users入り$/i, '').trim()
/** A tag as words, without what tells two of the same name apart. */
export const asWords = (tag: string) => tag.replace(/_\([^)]*\)/g, '').replace(/_/g, ' ').trim()
/** The first season's name, as that's what art is tagged with. */
export const withoutSeason = (title: string) => {
  let s = title.trim()
  for (let was = ''; was !== s;) { was = s; s = s.replace(/[\s:：-]*(第\s*[\d一二三四五六七八九十]+\s*(期|クール|部|シーズン)|\d+(st|nd|rd|th) (season|cour)|season \d+|(the )?final season|part \d+|cour \d+|[ⅡⅢⅣⅤ]|\s(II|III|IV)|\s\d)$/i, '').trim() || was }
  return s
}
export const pickHit = (hits: { value: string; kind: string; also?: string }[], q: string, kind?: string) => {
  const fits = hits.filter(h => !kind || h.kind === kind)
  return fits.find(h => h.also === q || h.value === q) ?? (kind ? fits[0] : undefined)
}
