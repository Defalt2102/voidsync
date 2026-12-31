/** The star on pictures of galleries and frames: what goes into the collection for one. */
import type { Art, Pic, SiteArt, TagSite } from '../../../shared/types.ts'

/** An artwork from a site is saved as that. Anything else as a picture of one's own, of which the server makes a copy (`adopt` in server/board.ts). People's own videos can't be saved. */
export function starOf(p: Pic): Art | null {
  if (p.art) return p.explicit && !p.art.explicit ? { ...p.art, explicit: true } : p.art
  if (p.video) return null
  return { key: `own:${p.id}`, source: 'own', title: p.title || 'Picture', artist: '', artistKey: '', tags: [], thumb: p.thumb ?? p.src, full: p.src, w: p.w, h: p.h, url: p.link ?? '', createdAt: '', explicit: !!p.explicit }
}
/** Others can't load someone's own pictures, so these never go into shared things. */
export const fromSite = (a: Art): a is SiteArt => a.source !== 'own'
/** Pins have neither an artist nor tags. */
export const hasTags = (a: Art): a is Art & { source: TagSite } => a.source !== 'own' && a.source !== 'pinterest'
