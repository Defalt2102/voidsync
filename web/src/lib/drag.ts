/** What blocks put on a drag, so a chat gets the post itself and not just a picture of it. */
import type { DragEvent } from 'react'
import type { Art, Pic } from '../../../shared/types.ts'

export const ART = 'application/x-voidsync-art', NOTE = 'application/x-voidsync-note', PIC = 'application/x-voidsync-picture'
export const picData = ({ src, title, link, explicit, art }: Pick<Pic, 'src' | 'title' | 'link' | 'explicit' | 'art'>) => JSON.stringify({ src, title, link, explicit, art })
export function dragPic(e: DragEvent, p: Pick<Pic, 'src' | 'title' | 'link' | 'explicit' | 'art'>) { e.stopPropagation(); e.dataTransfer.setData(PIC, picData(p)); e.dataTransfer.effectAllowed = 'copy' }
/** Says that more than the one artwork is carried. All of them stay in this page, as that can be a lot. */
const MANY = 'application/x-voidsync-many'
let many: Art[] = []
export function dragArt(e: DragEvent, art: Art, all: Art[] = [art]) {
  e.stopPropagation(); e.dataTransfer.setData(ART, JSON.stringify(art)); e.dataTransfer.effectAllowed = 'copy'
  many = all
  if (all.length < 2) return
  e.dataTransfer.setData(MANY, String(all.length))
  // The browser takes a picture of this at once.
  const pile = document.createElement('div'), pic = e.currentTarget.querySelector('img')?.cloneNode() as HTMLImageElement | undefined
  pile.className = 'drag-pile'
  if (pic) pile.append(pic)
  pile.append(Object.assign(document.createElement('b'), { textContent: String(all.length) }))
  document.body.append(pile)
  e.dataTransfer.setDragImage(pile, 30, 30)
  setTimeout(() => pile.remove())
}
/** The artworks that were dropped. */
export function artsIn(data: DataTransfer): Art[] {
  const raw = data.getData(ART)
  if (!raw) return []
  const art = JSON.parse(raw) as Art
  return data.getData(MANY) && many.some(a => a.key === art.key) ? many : [art]
}
/** Also those behind pictures of a gallery or chat. */
export function artsBehind(data: DataTransfer): Art[] {
  const pic = data.getData(PIC), { art } = pic ? JSON.parse(pic) as Pic : {}
  return art ? [art] : artsIn(data)
}
export function dragLink(e: DragEvent, url: string, title = '') {
  e.dataTransfer.setData(NOTE, title ? `${title}\n${url}` : url)
  e.dataTransfer.setData('text/uri-list', url)
  e.dataTransfer.effectAllowed = 'copyLink'
}
