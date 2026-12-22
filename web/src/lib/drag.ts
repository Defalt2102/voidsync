/** What blocks put on a drag, so a chat gets the post itself and not just a picture of it. */
import type { DragEvent } from 'react'
import type { Art, Pic } from '../../../shared/types.ts'

export const ART = 'application/x-voidsync-art', NOTE = 'application/x-voidsync-note', PIC = 'application/x-voidsync-picture'
export const picData = ({ src, title, link, explicit, art }: Pick<Pic, 'src' | 'title' | 'link' | 'explicit' | 'art'>) => JSON.stringify({ src, title, link, explicit, art })
export function dragPic(e: DragEvent, p: Pick<Pic, 'src' | 'title' | 'link' | 'explicit' | 'art'>) { e.stopPropagation(); e.dataTransfer.setData(PIC, picData(p)); e.dataTransfer.effectAllowed = 'copy' }
export function dragArt(e: DragEvent, art: Art) { e.stopPropagation(); e.dataTransfer.setData(ART, JSON.stringify(art)); e.dataTransfer.effectAllowed = 'copy' }
export function dragLink(e: DragEvent, url: string, title = '') {
  e.dataTransfer.setData(NOTE, title ? `${title}\n${url}` : url)
  e.dataTransfer.setData('text/uri-list', url)
  e.dataTransfer.effectAllowed = 'copyLink'
}
